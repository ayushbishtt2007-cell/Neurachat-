import asyncio
import json
from app.database.connection import init_db
from app.services.agents.orchestrator import agent_orchestrator

init_db()


async def test_phase7():
    print("--- 1. Verifying 10 Specialized Agents ---")
    agents = agent_orchestrator.list_agents()
    print("Registered Agents:", [a["id"] for a in agents])
    assert len(agents) == 10
    expected_ids = {
        "research", "coding", "mathematics", "document", "data_analyst",
        "writing", "learning", "web", "system", "planning"
    }
    assert {a["id"] for a in agents} == expected_ids

    print("\n--- 2. Verifying Multi-Agent Workflow Planning & Loop Caps ---")
    plan1 = agent_orchestrator.plan_workflow("Research cloud computing and create a presentation")
    print("Plan 1:", [(p["step_index"], p["agent_id"]) for p in plan1])
    assert 2 <= len(plan1) <= 4
    assert len({p["agent_id"] for p in plan1}) == len(plan1)  # deduplicated

    # Verify hard cap <= 4 even if user passes 6 agents
    plan_capped = agent_orchestrator.plan_workflow(
        "Complex project",
        forced_agents=["planning", "research", "coding", "mathematics", "writing", "learning"]
    )
    print("Capped Plan Length:", len(plan_capped))
    assert len(plan_capped) == 4

    print("\n--- 3. Verifying System Agent Approval Gate ---")
    from app.services.tools.mcp_client import mcp_manager
    await mcp_manager.sync_server("mcp_neuratools_local")

    gated_run = await agent_orchestrator.execute_run(
        goal="Run mcp_text_stats on workspace overview",
        forced_agents=["system"],
        auto_approve_tools=False
    )
    print("Gated Run Status:", gated_run["status"])
    assert gated_run["status"] == "awaiting_approval"

    print("\n--- 4. Verifying Live Multi-Agent Execution (Mathematics + Writing) ---")
    live_run = await agent_orchestrator.execute_run(
        goal="Calculate sqrt(144) + 2^4 and summarize the result briefly",
        forced_agents=["mathematics", "writing"],
        model_id="Qwen/Qwen2.5-0.5B-Instruct",
        auto_approve_tools=False
    )
    print("Live Run Status:", live_run["status"], "| Steps:", len(live_run["steps"]), "| Total ms:", live_run["total_latency_ms"])
    assert live_run["status"] == "completed"
    assert len(live_run["steps"]) == 2
    assert live_run["steps"][0]["tools_used"][0]["tool_name"] == "calculator"
    assert len(live_run["final_output"]) > 20

    print("\n--- 5. Verifying SQLite Run Persistence ---")
    runs = agent_orchestrator.list_runs()
    assert any(r["id"] == live_run["run_id"] for r in runs)
    detail = agent_orchestrator.get_run(live_run["run_id"])
    assert detail is not None and detail["id"] == live_run["run_id"]

    print("\n=== ALL PHASE 7 MULTI-AGENT TESTS PASSED! ===")


if __name__ == "__main__":
    asyncio.run(test_phase7())
