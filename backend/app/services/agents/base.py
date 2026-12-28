import time
import json
import logging
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field

from app.services.llm.base import LLMMessage
from app.services.llm.manager import multi_model_manager

logger = logging.getLogger(__name__)


class AgentSpec(BaseModel):
    """Metadata and configuration for a specialized NeuraChat AI Agent."""
    id: str
    name: str
    role: str
    description: str
    category: str
    color: str
    capabilities: List[str] = Field(default_factory=list)
    allowed_tools: List[str] = Field(default_factory=list)
    trigger_keywords: List[str] = Field(default_factory=list)
    system_prompt: str


class AgentStepResult(BaseModel):
    """Structured execution result for a single agent step in an orchestrated pipeline."""
    step_index: int
    agent_id: str
    agent_name: str
    task: str
    status: str  # completed, failed, awaiting_approval
    tools_used: List[Dict[str, Any]] = Field(default_factory=list)
    output: str = ""
    error: Optional[str] = None
    latency_ms: float = 0.0


class BaseSpecializedAgent:
    """
    Shared execution engine for specialized agents.
    Gathers domain-specific live tool/RAG/memory evidence, invokes the selected LLM,
    and returns a structured AgentStepResult with strict latency and token guards.
    """

    def __init__(self, spec: AgentSpec):
        self.spec = spec

    async def gather_domain_evidence(
        self,
        task: str,
        project_id: str,
        auto_approve_tools: bool = False
    ) -> Dict[str, Any]:
        """
        Subclasses or domain handlers override or extend this to run real tools
        (RAG search, web search, safe math/Python, MCP tools) before LLM synthesis.
        """
        return {"context_blocks": [], "tools_used": [], "awaiting_approval": False}

    async def run(
        self,
        step_index: int,
        task: str,
        upstream_context: str,
        model_id: str,
        project_id: str = "proj_default",
        auto_approve_tools: bool = False,
        max_tokens: int = 380
    ) -> AgentStepResult:
        t0 = time.perf_counter()
        tools_used: List[Dict[str, Any]] = []

        try:
            evidence = await self.gather_domain_evidence(
                task=task,
                project_id=project_id,
                auto_approve_tools=auto_approve_tools
            )
            tools_used = evidence.get("tools_used", [])
            context_blocks = evidence.get("context_blocks", [])

            if evidence.get("awaiting_approval"):
                duration_ms = round((time.perf_counter() - t0) * 1000, 2)
                return AgentStepResult(
                    step_index=step_index,
                    agent_id=self.spec.id,
                    agent_name=self.spec.name,
                    task=task,
                    status="awaiting_approval",
                    tools_used=tools_used,
                    output=evidence.get("approval_message", "Action paused awaiting explicit user approval."),
                    latency_ms=duration_ms
                )

            prompt_parts = [f"### ASSIGNED SUB-TASK\n{task}"]
            if upstream_context.strip():
                prompt_parts.append(f"### UPSTREAM COLLABORATION CONTEXT\n{upstream_context[:2200]}")
            if context_blocks:
                prompt_parts.append("### VERIFIED DOMAIN TOOL & KNOWLEDGE EVIDENCE\n" + "\n\n".join(context_blocks)[:2400])
            prompt_parts.append(
                "### DELIVERABLE INSTRUCTIONS\n"
                "Provide a concise, accurate, structured contribution strictly grounded in the available evidence and upstream context. "
                "Do not invent citations or fabricate tool results."
            )
            full_prompt = "\n\n".join(prompt_parts)

            # Adjust token budget slightly for local vs cloud models
            is_cloud = not model_id.startswith("Qwen/") and not model_id.startswith("TinyLlama/")
            effective_max_tokens = 750 if is_cloud else max_tokens

            collected = []
            for token in multi_model_manager.stream_chat(
                messages=[LLMMessage(role="user", content=full_prompt)],
                model_id=model_id,
                response_mode="balanced",
                custom_instructions=self.spec.system_prompt,
                temperature=0.35,
                max_tokens=effective_max_tokens
            ):
                collected.append(token)

            output_text = "".join(collected).strip()
            duration_ms = round((time.perf_counter() - t0) * 1000, 2)

            return AgentStepResult(
                step_index=step_index,
                agent_id=self.spec.id,
                agent_name=self.spec.name,
                task=task,
                status="completed",
                tools_used=tools_used,
                output=output_text or "(No output returned by model)",
                latency_ms=duration_ms
            )

        except Exception as e:
            logger.error("Agent '%s' step failed: %s", self.spec.id, e)
            duration_ms = round((time.perf_counter() - t0) * 1000, 2)
            return AgentStepResult(
                step_index=step_index,
                agent_id=self.spec.id,
                agent_name=self.spec.name,
                task=task,
                status="failed",
                tools_used=tools_used,
                error=str(e),
                output=f"Agent encountered an error: {str(e)}",
                latency_ms=duration_ms
            )
