import asyncio
import json
import re
import logging
from typing import Any, Dict, List, Optional, Tuple

from app.services.tools.registry import tool_registry

logger = logging.getLogger(__name__)


class ChatToolOrchestrator:
    """
    Coordinates tool discovery, safe intent-based tool execution,
    <tool_call> parsing from LLM output, schema validation, and permission gating.
    """

    @staticmethod
    async def pre_execute_safe_tools(
        user_message: str,
        project_id: str = "proj_default"
    ) -> List[Dict[str, Any]]:
        """
        Detects explicit slash commands (/tool ...) or deterministic safe utility queries
        (exact arithmetic calculations, current system time/date) and executes them safely.
        Returns a list of tool execution activity records.
        """
        activities: List[Dict[str, Any]] = []
        msg_stripped = user_message.strip()
        msg_lower = msg_stripped.lower()

        # 1. Explicit slash invocation: /tool <name> <json_params>
        slash_match = re.match(r'^/tool\s+([a-zA-Z0-9_\-]+)(?:\s+(\{.*\}))?$', msg_stripped, re.DOTALL)
        if slash_match:
            tool_name = slash_match.group(1)
            raw_json = slash_match.group(2) or "{}"
            try:
                params = json.loads(raw_json)
            except json.JSONDecodeError as e:
                activities.append({
                    "tool_name": tool_name,
                    "parameters": {},
                    "status": "error",
                    "result": {"error": f"Invalid JSON arguments: {e}"}
                })
                return activities

            tool = tool_registry.get_tool(tool_name)
            if tool and tool.requires_approval:
                # Never auto-execute approval-gated tools without explicit UI approval
                activities.append({
                    "tool_name": tool_name,
                    "parameters": params,
                    "status": "approval_required",
                    "result": {"message": f"Tool '{tool_name}' requires user confirmation in Tool Studio or approval prompt."}
                })
                return activities

            res = await tool_registry.execute_tool(tool_name, params, user_approved=True)
            activities.append(res)
            return activities

        # 2. Deterministic Calculator pre-execution for explicit calculation requests
        calc_match = re.search(
            r'(?:calculate|compute|evaluate|solve)\s+(?:the\s+(?:value\s+of|result\s+of)\s+)?([0-9\s\+\-\*\/\^\(\)\.a-zA-Z_,]+)$',
            msg_stripped,
            re.IGNORECASE
        )
        if calc_match:
            expr_candidate = calc_match.group(1).strip().rstrip('?.!')
            # Verify it contains digits and math symbols/functions
            if any(ch.isdigit() for ch in expr_candidate) and re.search(r'[\+\-\*\/\^]|sqrt|sin|cos|tan|log|pow|factorial', expr_candidate):
                res = await tool_registry.execute_tool("calculator", {"expression": expr_candidate}, user_approved=True)
                if res.get("status") == "success":
                    activities.append(res)

        # 3. Deterministic System Clock pre-execution
        if any(phrase in msg_lower for phrase in [
            "what time is it", "current time", "current date", "today's date", "what is the date today", "utc time"
        ]):
            res = await tool_registry.execute_tool("system_clock", {"action": "current_time"}, user_approved=True)
            if res.get("status") == "success":
                activities.append(res)

        return activities

    @staticmethod
    def extract_tool_calls(llm_text: str) -> List[Tuple[str, Dict[str, Any]]]:
        """
        Parses <tool_call>{"name": "...", "arguments": {...}}</tool_call> blocks from model output.
        """
        calls: List[Tuple[str, Dict[str, Any]]] = []
        pattern = re.compile(r'<tool_call>\s*(\{.*?\})\s*</tool_call>', re.DOTALL)
        for match in pattern.finditer(llm_text):
            try:
                payload = json.loads(match.group(1))
                name = payload.get("name")
                args = payload.get("arguments") or payload.get("parameters") or {}
                if isinstance(name, str) and isinstance(args, dict):
                    calls.append((name.strip(), args))
            except Exception as e:
                logger.warning("Failed to parse LLM <tool_call> JSON: %s", e)
        return calls

    @staticmethod
    async def execute_model_tool_calls(
        calls: List[Tuple[str, Dict[str, Any]]],
        max_calls: int = 2
    ) -> List[Dict[str, Any]]:
        """
        Executes parsed LLM tool calls up to max_calls, enforcing schema validation
        and blocking tools that require explicit user approval.
        """
        results: List[Dict[str, Any]] = []
        for tool_name, args in calls[:max_calls]:
            tool = tool_registry.get_tool(tool_name)
            if not tool:
                results.append({
                    "tool_name": tool_name,
                    "parameters": args,
                    "status": "error",
                    "result": {"error": f"Unknown tool '{tool_name}'."}
                })
                continue

            if tool.requires_approval:
                # Enforce permission gate: never run external MCP tool autonomously without user approval
                results.append({
                    "tool_name": tool_name,
                    "parameters": args,
                    "status": "approval_required",
                    "result": {
                        "message": f"Approval required to execute external tool '{tool_name}'. You can review and execute it in MCP Connections."
                    }
                })
                continue

            res = await tool_registry.execute_tool(tool_name, args, user_approved=True)
            results.append({
                "tool_name": tool_name,
                "parameters": args,
                **res
            })
        return results

    @staticmethod
    def format_tool_context_block(activities: List[Dict[str, Any]]) -> str:
        """Formats executed tool results into grounded system context for the LLM."""
        if not activities:
            return ""
        lines = [
            "[VERIFIED TOOL EXECUTION RESULTS]",
            "The following tools were executed and returned verified results:"
        ]
        for act in activities:
            name = act.get("tool_name", "unknown")
            status = act.get("status", "unknown")
            res = act.get("result", {})
            lines.append(f"- Tool `{name}` (status={status}): {json.dumps(res, ensure_ascii=False)}")
        lines.append("Use these exact verified tool outputs in your response.")
        return "\n".join(lines)


chat_tool_orchestrator = ChatToolOrchestrator()
