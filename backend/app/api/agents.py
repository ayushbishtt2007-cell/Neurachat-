import logging
from typing import List, Optional
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.services.agents.orchestrator import agent_orchestrator

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/agents", tags=["AI Agent Orchestrator"])


class AgentPlanRequest(BaseModel):
    goal: str = Field(..., min_length=2, description="User goal or multi-step objective.")
    project_id: Optional[str] = Field(default="proj_default")
    selected_agents: Optional[List[str]] = Field(default=None, description="Optional manual override of agent IDs.")


class AgentRunRequest(BaseModel):
    goal: str = Field(..., min_length=2, description="User goal or multi-step objective.")
    project_id: Optional[str] = Field(default="proj_default")
    model_id: Optional[str] = Field(default="Qwen/Qwen2.5-0.5B-Instruct")
    selected_agents: Optional[List[str]] = Field(default=None, description="Optional manual list of agent IDs.")
    auto_approve_tools: bool = Field(default=False, description="Allow System Agent to run approval-gated MCP tools.")


@router.get("")
def list_agents():
    """Returns the catalog of all 10 specialized NeuraChat AI agents."""
    agents = agent_orchestrator.list_agents()
    return {"count": len(agents), "agents": agents}


@router.post("/plan")
def preview_agent_plan(req: AgentPlanRequest):
    """Generates and returns a structured multi-agent workflow plan without executing."""
    plan = agent_orchestrator.plan_workflow(
        goal=req.goal,
        project_id=req.project_id or "proj_default",
        forced_agents=req.selected_agents
    )
    return {
        "goal": req.goal,
        "steps_count": len(plan),
        "plan": plan
    }


@router.post("/run")
async def run_agents_sync(req: AgentRunRequest):
    """Executes an orchestrated multi-agent run and returns the complete result."""
    res = await agent_orchestrator.execute_run(
        goal=req.goal,
        project_id=req.project_id or "proj_default",
        model_id=req.model_id or "Qwen/Qwen2.5-0.5B-Instruct",
        forced_agents=req.selected_agents,
        auto_approve_tools=req.auto_approve_tools
    )
    return res


@router.post("/run/stream")
async def run_agents_stream(req: AgentRunRequest):
    """Streams real-time SSE events for multi-agent workflow planning, step execution, and synthesis."""
    return StreamingResponse(
        agent_orchestrator.execute_stream(
            goal=req.goal,
            project_id=req.project_id or "proj_default",
            model_id=req.model_id or "Qwen/Qwen2.5-0.5B-Instruct",
            forced_agents=req.selected_agents,
            auto_approve_tools=req.auto_approve_tools
        ),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )


@router.get("/runs")
def list_agent_runs(
    project_id: Optional[str] = Query(None),
    limit: int = Query(30, ge=1, le=100)
):
    """Lists recent orchestrated multi-agent runs."""
    runs = agent_orchestrator.list_runs(project_id=project_id, limit=limit)
    return {"count": len(runs), "runs": runs}


@router.get("/runs/{run_id}")
def get_agent_run_detail(run_id: str):
    """Retrieves full execution trace and final output for a specific agent run."""
    run = agent_orchestrator.get_run(run_id)
    if not run:
        raise HTTPException(status_code=404, detail="Agent run not found.")
    return run


@router.delete("/runs/{run_id}")
def delete_agent_run(run_id: str):
    """Deletes an agent execution record."""
    deleted = agent_orchestrator.delete_run(run_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Agent run not found.")
    return {"success": True, "message": "Agent run deleted."}
