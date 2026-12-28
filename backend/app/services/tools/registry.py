import json
import time
import uuid
import logging
from typing import Any, Dict, List, Optional

from app.database.connection import get_db_connection
from app.services.tools.base import BaseTool
from app.services.tools.builtin.calculator import CalculatorTool
from app.services.tools.builtin.python_sandbox import PythonSandboxTool
from app.services.tools.builtin.system_clock import SystemClockTool
from app.services.tools.builtin.web_scraper import WebScraperTool
from app.services.tools.builtin.doc_reader import DocReaderTool

logger = logging.getLogger(__name__)

class ToolRegistry:
    """
    Central Registry for all NeuraChat AI tools (native built-in tools + dynamic MCP tools).
    Handles lifecycle, schemas, approval checking, and audit logging.
    """

    def __init__(self):
        self._tools: Dict[str, BaseTool] = {}
        self._init_builtin_tools()

    def _init_builtin_tools(self):
        """Initializes and registers standard core tools."""
        builtins: List[BaseTool] = [
            CalculatorTool(),
            PythonSandboxTool(),
            SystemClockTool(),
            WebScraperTool(),
            DocReaderTool(),
        ]
        for tool in builtins:
            self._tools[tool.name] = tool
        logger.info("Initialized %d built-in tools in ToolRegistry.", len(self._tools))

    def register_tool(self, tool: BaseTool) -> None:
        """Registers a new or updated tool (e.g. from an MCP server)."""
        self._tools[tool.name] = tool
        logger.info("Registered tool '%s' (source: %s)", tool.name, tool.source)

    def unregister_tool(self, name: str) -> bool:
        """Removes a tool from registry."""
        if name in self._tools:
            del self._tools[name]
            return True
        return False

    def unregister_mcp_tools(self, mcp_server_id: str) -> int:
        """Removes all tools associated with a specific MCP server ID."""
        to_remove = [k for k, v in self._tools.items() if v.mcp_server_id == mcp_server_id]
        for name in to_remove:
            del self._tools[name]
        return len(to_remove)

    def get_tool(self, name: str) -> Optional[BaseTool]:
        """Fetches a tool by name."""
        return self._tools.get(name)

    def list_tools(self) -> List[Dict[str, Any]]:
        """Returns list of all available tools as dictionaries."""
        return [tool.to_dict() for tool in self._tools.values()]

    def get_openai_tools(self) -> List[Dict[str, Any]]:
        """Returns tool declarations formatted for model function calling."""
        return [tool.to_openai_tool() for tool in self._tools.values()]

    def validate_parameters(self, tool: BaseTool, params: Dict[str, Any]) -> Optional[str]:
        """Validates parameters against the tool's JSON schema before execution."""
        if not isinstance(params, dict):
            return "Tool parameters must be a JSON object."

        schema = tool.parameters_schema or {}
        required = schema.get("required", [])
        properties = schema.get("properties", {})

        for req_key in required:
            if req_key not in params or params[req_key] is None or (isinstance(params[req_key], str) and not params[req_key].strip()):
                return f"Missing required parameter: '{req_key}'."

        for key, val in params.items():
            if key in properties and val is not None:
                expected_type = properties[key].get("type")
                if expected_type == "string" and not isinstance(val, str):
                    return f"Parameter '{key}' must be a string."
                if expected_type == "integer" and (not isinstance(val, int) or isinstance(val, bool)):
                    return f"Parameter '{key}' must be an integer."
                if expected_type == "number" and (not isinstance(val, (int, float)) or isinstance(val, bool)):
                    return f"Parameter '{key}' must be a number."
                if expected_type == "boolean" and not isinstance(val, bool):
                    return f"Parameter '{key}' must be a boolean."
        return None

    async def execute_tool(
        self,
        name: str,
        params: Dict[str, Any],
        user_approved: bool = True
    ) -> Dict[str, Any]:
        """
        Executes a registered tool, enforces schema validation & approval policies,
        and logs the transaction to the database audit table.
        """
        tool = self.get_tool(name)
        if not tool:
            return {
                "status": "error",
                "error": f"Tool '{name}' not found in registry."
            }

        validation_error = self.validate_parameters(tool, params)
        if validation_error:
            return {
                "status": "error",
                "tool_name": name,
                "error": validation_error,
                "result": {"status": "error", "error": validation_error}
            }

        # Check approval requirement
        if tool.requires_approval and not user_approved:
            return {
                "status": "approval_required",
                "message": f"Execution of tool '{name}' requires explicit user confirmation.",
                "tool_name": name,
                "parameters": params
            }

        start_time = time.perf_counter()
        status = "success"
        result_payload = {}

        try:
            result_payload = await tool.execute(params)
            if isinstance(result_payload, dict) and result_payload.get("status") == "error":
                status = "error"
        except Exception as e:
            status = "error"
            result_payload = {
                "status": "error",
                "error": f"Exception during execution of '{name}': {str(e)}"
            }

        duration_ms = round((time.perf_counter() - start_time) * 1000, 2)

        # Audit log into SQLite database
        self._record_audit_log(
            tool_name=tool.name,
            tool_source=tool.source,
            mcp_server_id=tool.mcp_server_id,
            params=params,
            result=result_payload,
            status=status,
            execution_time_ms=duration_ms,
            approved=1 if user_approved else 0
        )

        return {
            "status": status,
            "tool_name": name,
            "execution_time_ms": duration_ms,
            "result": result_payload
        }

    def _record_audit_log(
        self,
        tool_name: str,
        tool_source: str,
        mcp_server_id: Optional[str],
        params: Dict[str, Any],
        result: Dict[str, Any],
        status: str,
        execution_time_ms: float,
        approved: int
    ):
        """Persists audit record to tool_audit_logs table."""
        try:
            conn = get_db_connection()
            log_id = f"tlog_{uuid.uuid4().hex[:12]}"
            conn.execute("""
                INSERT INTO tool_audit_logs (
                    id, tool_name, tool_source, mcp_server_id, parameters_json,
                    result_json, status, execution_time_ms, approved_by_user, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
            """, (
                log_id,
                tool_name,
                tool_source,
                mcp_server_id,
                json.dumps(params, ensure_ascii=False),
                json.dumps(result, ensure_ascii=False),
                status,
                execution_time_ms,
                approved
            ))
            conn.commit()
            conn.close()
        except Exception as e:
            logger.warning("Failed to record tool audit log: %s", e)


# Global Singleton instance
tool_registry = ToolRegistry()
