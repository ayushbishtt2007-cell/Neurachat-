import asyncio
import json
from app.database.connection import init_db
from app.services.tools.registry import tool_registry
from app.services.tools.mcp_client import mcp_manager
from app.services.tools.chat_orchestrator import chat_tool_orchestrator

init_db()

async def run_all_tests():
    print("--- 1. Testing Calculator Tool ---")
    c_res = await tool_registry.execute_tool("calculator", {"expression": "sqrt(144) + 2^5"})
    print("Calculator:", c_res)
    assert c_res["status"] == "success"
    assert c_res["result"]["result"] == 44.0

    print("\n--- 2. Testing Parameter Validation ---")
    val_err = await tool_registry.execute_tool("calculator", {})
    print("Validation Error:", val_err)
    assert val_err["status"] == "error"
    assert "Missing required parameter" in val_err["error"]

    print("\n--- 3. Testing Python Sandbox Tool (with recursion) ---")
    code = "def fib(n):\n    return n if n <= 1 else fib(n-1) + fib(n-2)\nprint([fib(i) for i in range(8)])"
    py_res = await tool_registry.execute_tool("python_sandbox", {"code": code})
    print("Python Output:", py_res["result"]["output"].strip())
    assert py_res["status"] == "success"
    assert "[0, 1, 1, 2, 3, 5, 8, 13]" in py_res["result"]["output"]

    print("\n--- 4. Testing Python Sandbox Safety Blocker ---")
    bad_code = "import os\nos.system('dir')"
    bad_res = await tool_registry.execute_tool("python_sandbox", {"code": bad_code})
    print("Blocked Status:", bad_res["status"])
    print("Blocked Reason:", bad_res["result"]["error"])
    assert bad_res["status"] == "error"
    assert "Laptop Safety Violation" in bad_res["result"]["error"]

    print("\n--- 5. Testing System Clock Tool ---")
    clock_res = await tool_registry.execute_tool("system_clock", {"action": "current_time"})
    print("Current UTC ISO:", clock_res["result"]["utc_iso"])
    assert clock_res["status"] == "success"

    print("\n--- 6. Testing Real MCP Stdio Handshake & Tool/Resource/Prompt Discovery ---")
    sync_res = await mcp_manager.sync_server("mcp_neuratools_local")
    print("MCP Sync Status:", sync_res["status"], "Tools:", sync_res["tool_count"], "Resources:", sync_res["resource_count"], "Prompts:", sync_res["prompt_count"])
    assert sync_res["status"] == "connected"
    assert sync_res["tool_count"] >= 3
    assert sync_res["resource_count"] >= 1
    assert sync_res["prompt_count"] >= 1

    print("\n--- 7. Testing MCP Approval Gate Enforcement ---")
    unapproved = await tool_registry.execute_tool("mcp_text_stats", {"text": "Hello NeuraChat MCP world!"}, user_approved=False)
    print("Unapproved MCP response:", unapproved["status"])
    assert unapproved["status"] == "approval_required"

    print("\n--- 8. Testing Live MCP Stdio Tool Execution (Approved) ---")
    mcp_exec = await tool_registry.execute_tool(
        "mcp_text_stats",
        {"text": "NeuraChat AI integrates local models with sandboxed MCP tools cleanly."},
        user_approved=True
    )
    print("MCP Execution Status:", mcp_exec["status"], "Time:", mcp_exec["execution_time_ms"], "ms")
    assert mcp_exec["status"] == "success"
    raw_content_text = mcp_exec["result"]["result"]["content"][0]["text"]
    stats = json.loads(raw_content_text)
    print("MCP Text Stats:", stats)
    assert stats["words"] == 10

    print("\n--- 9. Testing Chat Tool Orchestrator Pre-Execution & <tool_call> Extraction ---")
    acts = await chat_tool_orchestrator.pre_execute_safe_tools("Please calculate sqrt(256) + 10")
    assert len(acts) == 1 and acts[0]["result"]["result"] == 26.0
    parsed = chat_tool_orchestrator.extract_tool_calls('<tool_call>{"name": "calculator", "arguments": {"expression": "7*8"}}</tool_call>')
    assert parsed == [("calculator", {"expression": "7*8"})]

    all_tools = tool_registry.list_tools()
    print("\nTotal Tools in Registry (built-in + MCP):", len(all_tools))
    for t in all_tools:
        print(f"  - [{t['source'].upper()} / {t['category']}] {t['name']}")
    assert len(all_tools) >= 8

    print("\n=== ALL PHASE 6 TESTS PASSED SUCCESSFULLY! ===")

if __name__ == "__main__":
    asyncio.run(run_all_tests())
