import json
import time
import uuid
import logging
from datetime import datetime
from typing import Any, AsyncGenerator, Dict, List, Optional

from app.database.connection import get_db_connection
from app.services.agents.base import AgentStepResult
from app.services.agents.specialists import AGENT_REGISTRY, AGENT_SPECS
from app.services.llm.base import LLMMessage
from app.services.llm.manager import multi_model_manager

logger = logging.getLogger(__name__)

MAX_PIPELINE_STEPS = 4
LOGICAL_STAGE_ORDER = [
    "planning",
    "web",
    "research",
    "document",
    "system",
    "mathematics",
    "data_analyst",
    "coding",
    "learning",
    "writing",
]


class AgentOrchestrator:
    """
    Central AI Agent Orchestrator coordinating 10 specialized agents with loop prevention,
    deduplication, context handoff, approval protection, and execution tracking.
    """

    def list_agents(self) -> List[Dict[str, Any]]:
        """Returns metadata and capabilities for all 10 specialized agents."""
        return [
            {
                "id": spec.id,
                "name": spec.name,
                "role": spec.role,
                "description": spec.description,
                "category": spec.category,
                "color": spec.color,
                "capabilities": spec.capabilities,
                "allowed_tools": spec.allowed_tools,
            }
            for spec in AGENT_SPECS
        ]

    def plan_workflow(
        self,
        goal: str,
        project_id: str = "proj_default",
        forced_agents: Optional[List[str]] = None
    ) -> List[Dict[str, str]]:
        """
        Deterministically selects and orders an optimal deduplicated multi-agent workflow
        (capped at MAX_PIPELINE_STEPS to prevent infinite loops and CPU overload).
        """
        clean_goal = (goal or "").strip()
        goal_lower = clean_goal.lower()
        chosen_ids: List[str] = []

        if forced_agents:
            for aid in forced_agents:
                if aid in AGENT_REGISTRY and aid not in chosen_ids:
                    chosen_ids.append(aid)
        else:
            # Score each specialist against the goal
            scored: List[tuple[int, str]] = []
            for spec in AGENT_SPECS:
                score = sum(2 if len(kw) > 5 else 1 for kw in spec.trigger_keywords if kw in goal_lower)
                if score > 0:
                    scored.append((score, spec.id))

            scored.sort(key=lambda x: x[0], reverse=True)
            for _, aid in scored:
                if aid not in chosen_ids:
                    chosen_ids.append(aid)

            # Ensure complex multi-part goals include planning + writing synthesis if appropriate
            is_complex = len(clean_goal.split()) >= 10 or " and " in goal_lower or "," in goal_lower
            if is_complex and len(chosen_ids) >= 2 and "planning" not in chosen_ids and len(chosen_ids) < MAX_PIPELINE_STEPS:
                chosen_ids.insert(0, "planning")

            if not chosen_ids:
                # Default balanced duo: Planning + Writing (or Research if question-like)
                if any(w in goal_lower for w in ["why", "how", "what", "compare", "explain", "trends"]):
                    chosen_ids = ["research", "writing"]
                else:
                    chosen_ids = ["planning", "writing"]

        # Sort selected agents into logical execution stage order & cap at MAX_PIPELINE_STEPS
        stage_rank = {aid: idx for idx, aid in enumerate(LOGICAL_STAGE_ORDER)}
        chosen_ids = sorted(chosen_ids, key=lambda x: stage_rank.get(x, 99))[:MAX_PIPELINE_STEPS]

        # Build tailored sub-task instructions per selected agent
        steps: List[Dict[str, str]] = []
        for idx, aid in enumerate(chosen_ids):
            agent = AGENT_REGISTRY[aid]
            if aid == "planning":
                subtask = f"Decompose this goal into clear milestones and coordination notes for downstream agents: {clean_goal}"
            elif aid in ("research", "web"):
                subtask = f"Gather verified facts, references, and live web findings relevant to: {clean_goal}"
            elif aid == "document":
                subtask = f"Search project documents and extract relevant grounded excerpts/citations for: {clean_goal}"
            elif aid == "mathematics":
                subtask = f"Perform and verify all mathematical calculations, formulas, or quantitative steps for: {clean_goal}"
            elif aid == "data_analyst":
                subtask = f"Analyze relevant dataset structure, metrics, trends, and visualization recommendations for: {clean_goal}"
            elif aid == "coding":
                subtask = f"Design and write clean code or technical implementation details for: {clean_goal}"
            elif aid == "system":
                subtask = f"Inspect connected MCP tools/system context and run authorized checks needed for: {clean_goal}"
            elif aid == "learning":
                subtask = f"Create clear explanations, study notes, and comprehension checks for: {clean_goal}"
            elif aid == "writing":
                subtask = f"Synthesize upstream findings into a structured, polished deliverable answering: {clean_goal}"
            else:
                subtask = clean_goal

            steps.append({
                "step_index": idx + 1,
                "agent_id": agent.spec.id,
                "agent_name": agent.spec.name,
                "role": agent.spec.role,
                "task": subtask
            })

        return steps

    def _synthesize_final_output(
        self,
        goal: str,
        step_results: List[AgentStepResult],
        model_id: str
    ) -> str:
        """Combines multi-agent outputs into one cohesive final deliverable."""
        if not step_results:
            return "No agents executed."
        if len(step_results) == 1:
            return step_results[0].output

        # If final step was Writing or Learning Agent and succeeded, it already saw upstream context;
        # still provide clean attribution summary or quick synthesis if needed.
        completed_steps = [s for s in step_results if s.status == "completed"]
        if not completed_steps:
            return "\n\n".join(f"### {s.agent_name} ({s.status})\n{s.output}" for s in step_results)

        last_step = completed_steps[-1]
        if last_step.agent_id in ("writing", "learning") and len(last_step.output) > 120:
            summary_header = (
                f"> **Multi-Agent Collaboration Summary** — Completed by "
                + " -> ".join(s.agent_name for s in step_results)
                + "\n\n"
            )
            # Include brief technical artifacts if Coding/Math ran alongside Writing
            extra_sections = []
            for s in completed_steps[:-1]:
                if s.agent_id in ("coding", "mathematics", "data_analyst"):
                    extra_sections.append(f"---\n### {s.agent_name} Output\n{s.output}")
            return summary_header + last_step.output + ("\n\n" + "\n\n".join(extra_sections) if extra_sections else "")

        # Otherwise combine concisely with LLM or structured merge
        agent_summaries = "\n\n".join(
            f"### Step {s.step_index}: {s.agent_name} ({s.status})\n{s.output[:1100]}"
            for s in step_results
        )
        synth_prompt = (
            f"User Goal: {goal}\n\n"
            f"Specialist Agent Contributions:\n{agent_summaries}\n\n"
            "Merge these contributions into one clear, unified final answer without redundancy."
        )
        try:
            tokens = list(multi_model_manager.stream_chat(
                messages=[LLMMessage(role="user", content=synth_prompt)],
                model_id=model_id,
                response_mode="balanced",
                custom_instructions="You are NeuraChat's Lead Synthesis Editor. Combine specialist agent outputs cleanly.",
                temperature=0.25,
                max_tokens=500
            ))
            merged = "".join(tokens).strip()
            if merged:
                return merged
        except Exception as e:
            logger.warning("Final LLM synthesis fallback to structured merge: %s", e)

        return agent_summaries

    def _save_run_record(
        self,
        run_id: str,
        project_id: str,
        goal: str,
        mode: str,
        selected_agents: List[str],
        model_id: str,
        status: str,
        steps: List[Dict[str, Any]],
        final_output: str,
        total_latency_ms: float,
        completed_at: str = ""
    ) -> None:
        conn = get_db_connection()
        conn.execute("""
            INSERT INTO agent_runs (
                id, project_id, goal, mode, selected_agents_json, model_id,
                status, steps_json, final_output, total_latency_ms, created_at, completed_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), ?)
            ON CONFLICT(id) DO UPDATE SET
                status = excluded.status,
                steps_json = excluded.steps_json,
                final_output = excluded.final_output,
                total_latency_ms = excluded.total_latency_ms,
                completed_at = excluded.completed_at
        """, (
            run_id,
            project_id or "proj_default",
            goal,
            mode,
            json.dumps(selected_agents),
            model_id,
            status,
            json.dumps(steps, ensure_ascii=False),
            final_output,
            total_latency_ms,
            completed_at
        ))
        conn.commit()
        conn.close()

    async def execute_stream(
        self,
        goal: str,
        project_id: str = "proj_default",
        model_id: str = "Qwen/Qwen2.5-0.5B-Instruct",
        forced_agents: Optional[List[str]] = None,
        auto_approve_tools: bool = False
    ) -> AsyncGenerator[str, None]:
        """
        Executes a multi-agent workflow and streams Server-Sent Events (SSE) for live UI dashboard updates.
        """
        run_id = f"arun_{uuid.uuid4().hex[:10]}"
        t_start = time.perf_counter()
        mode = "custom" if forced_agents else "auto"
        plan = self.plan_workflow(goal, project_id, forced_agents)
        selected_ids = [p["agent_id"] for p in plan]

        self._save_run_record(
            run_id=run_id,
            project_id=project_id,
            goal=goal,
            mode=mode,
            selected_agents=selected_ids,
            model_id=model_id,
            status="running",
            steps=[],
            final_output="",
            total_latency_ms=0.0
        )

        yield f"data: {json.dumps({'stage': 'plan', 'run_id': run_id, 'goal': goal, 'plan': plan})}\n\n"

        step_results: List[AgentStepResult] = []
        upstream_context_parts: List[str] = []
        overall_status = "completed"

        for step in plan:
            aid = step["agent_id"]
            agent = AGENT_REGISTRY[aid]

            yield f"data: {json.dumps({'stage': 'step_start', 'run_id': run_id, 'step': step})}\n\n"

            result = await agent.run(
                step_index=int(step["step_index"]),
                task=step["task"],
                upstream_context="\n\n".join(upstream_context_parts),
                model_id=model_id,
                project_id=project_id,
                auto_approve_tools=auto_approve_tools
            )
            step_results.append(result)

            if result.status == "awaiting_approval":
                overall_status = "awaiting_approval"
            elif result.status == "completed":
                upstream_context_parts.append(f"[{result.agent_name} Findings]:\n{result.output[:900]}")

            step_dict = result.model_dump()
            yield f"data: {json.dumps({'stage': 'step_complete', 'run_id': run_id, 'result': step_dict})}\n\n"

        yield f"data: {json.dumps({'stage': 'synthesizing', 'run_id': run_id, 'message': 'Synthesizing multi-agent deliverable...'})}\n\n"

        final_output = self._synthesize_final_output(goal, step_results, model_id)
        total_ms = round((time.perf_counter() - t_start) * 1000, 2)
        completed_at = datetime.now().isoformat()

        serialized_steps = [s.model_dump() for s in step_results]
        self._save_run_record(
            run_id=run_id,
            project_id=project_id,
            goal=goal,
            mode=mode,
            selected_agents=selected_ids,
            model_id=model_id,
            status=overall_status,
            steps=serialized_steps,
            final_output=final_output,
            total_latency_ms=total_ms,
            completed_at=completed_at
        )

        yield f"data: {json.dumps({'stage': 'completed', 'run_id': run_id, 'status': overall_status, 'steps': serialized_steps, 'final_output': final_output, 'total_latency_ms': total_ms})}\n\n"

    async def execute_run(
        self,
        goal: str,
        project_id: str = "proj_default",
        model_id: str = "Qwen/Qwen2.5-0.5B-Instruct",
        forced_agents: Optional[List[str]] = None,
        auto_approve_tools: bool = False
    ) -> Dict[str, Any]:
        """Runs full orchestration synchronously-awaitable and returns the final run object."""
        final_payload: Dict[str, Any] = {}
        async for chunk in self.execute_stream(
            goal=goal,
            project_id=project_id,
            model_id=model_id,
            forced_agents=forced_agents,
            auto_approve_tools=auto_approve_tools
        ):
            if chunk.startswith("data: "):
                evt = json.loads(chunk[6:].strip())
                if evt.get("stage") == "completed":
                    final_payload = evt
        return final_payload

    def list_runs(self, project_id: Optional[str] = None, limit: int = 30) -> List[Dict[str, Any]]:
        conn = get_db_connection()
        if project_id and project_id != "all":
            rows = conn.execute(
                "SELECT * FROM agent_runs WHERE project_id = ? ORDER BY created_at DESC LIMIT ?",
                (project_id, limit)
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM agent_runs ORDER BY created_at DESC LIMIT ?",
                (limit,)
            ).fetchall()
        conn.close()

        return [
            {
                "id": r["id"],
                "project_id": r["project_id"],
                "goal": r["goal"],
                "mode": r["mode"],
                "selected_agents": json.loads(r["selected_agents_json"] or "[]"),
                "model_id": r["model_id"],
                "status": r["status"],
                "steps_count": len(json.loads(r["steps_json"] or "[]")),
                "total_latency_ms": r["total_latency_ms"],
                "created_at": r["created_at"],
                "completed_at": r["completed_at"]
            }
            for r in rows
        ]

    def get_run(self, run_id: str) -> Optional[Dict[str, Any]]:
        conn = get_db_connection()
        r = conn.execute("SELECT * FROM agent_runs WHERE id = ?", (run_id,)).fetchone()
        conn.close()
        if not r:
            return None
        return {
            "id": r["id"],
            "project_id": r["project_id"],
            "goal": r["goal"],
            "mode": r["mode"],
            "selected_agents": json.loads(r["selected_agents_json"] or "[]"),
            "model_id": r["model_id"],
            "status": r["status"],
            "steps": json.loads(r["steps_json"] or "[]"),
            "final_output": r["final_output"],
            "total_latency_ms": r["total_latency_ms"],
            "created_at": r["created_at"],
            "completed_at": r["completed_at"]
        }

    def delete_run(self, run_id: str) -> bool:
        conn = get_db_connection()
        res = conn.execute("DELETE FROM agent_runs WHERE id = ?", (run_id,))
        conn.commit()
        conn.close()
        return res.rowcount > 0


agent_orchestrator = AgentOrchestrator()
