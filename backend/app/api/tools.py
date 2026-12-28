import json
import logging
from typing import Any, Dict, List, Optional
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.database.connection import get_db_connection
from app.services.tools.registry import tool_registry
from app.services.tools.mcp_client import mcp_manager

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["Tools & MCP Engine"])

# --- Request / Response Models ---

class ToolExecuteRequest(BaseModel):
    name: str = Field(..., description="Unique tool identifier to execute.")
    parameters: Dict[str, Any] = Field(default_factory=dict, description="Parameters matching tool schema.")
    approved: bool = Field(default=True, description="Human-in-the-loop approval confirmation.")

class MCPServerCreateRequest(BaseModel):
    name: str = Field(..., description="Descriptive display name for MCP server.")
    transport_type: str = Field(..., description="'stdio' or 'sse'")
    command: Optional[str] = Field(default="", description="Executable command for stdio (e.g. 'npx', 'python')")
    args: Optional[List[str]] = Field(default_factory=list, description="Arguments array for command.")
    env: Optional[Dict[str, str]] = Field(default_factory=dict, description="Environment variables dictionary.")
    url: Optional[str] = Field(default="", description="Endpoint URL for sse transport.")
    enabled: bool = Field(default=True, description="Whether to activate immediately.")

class MCPServerToggleRequest(BaseModel):
    enabled: bool = Field(..., description="New enabled state.")

# --- Tool Endpoints ---

@router.get("/tools")
def list_available_tools():
    """Returns all active tools registered in the NeuraTools engine (built-in + MCP)."""
    tools = tool_registry.list_tools()
    return {
        "count": len(tools),
        "tools": tools
    }

@router.post("/tools/execute")
async def execute_tool_endpoint(req: ToolExecuteRequest):
    """Executes a tool with parameters and returns the structured result."""
    result = await tool_registry.execute_tool(
        name=req.name,
        params=req.parameters,
        user_approved=req.approved
    )
    return result

@router.get("/tools/logs")
def get_tool_audit_logs(limit: int = Query(50, ge=1, le=200)):
    """Retrieves recent tool execution audit records."""
    conn = get_db_connection()
    rows = conn.execute("""
        SELECT * FROM tool_audit_logs
        ORDER BY created_at DESC
        LIMIT ?
    """, (limit,)).fetchall()
    conn.close()

    logs = []
    for r in rows:
        logs.append({
            "id": r["id"],
            "tool_name": r["tool_name"],
            "tool_source": r["tool_source"],
            "mcp_server_id": r["mcp_server_id"],
            "parameters": json.loads(r["parameters_json"] or "{}"),
            "result": json.loads(r["result_json"] or "{}"),
            "status": r["status"],
            "execution_time_ms": r["execution_time_ms"],
            "approved_by_user": bool(r["approved_by_user"]),
            "created_at": r["created_at"]
        })
    return {"count": len(logs), "logs": logs}

@router.delete("/tools/logs")
def clear_tool_audit_logs():
    """Clears all audit logs."""
    conn = get_db_connection()
    conn.execute("DELETE FROM tool_audit_logs")
    conn.commit()
    conn.close()
    return {"message": "Audit logs cleared successfully."}

# --- MCP Server Endpoints ---

@router.get("/mcp/servers")
def list_mcp_servers():
    """Returns all configured Model Context Protocol servers."""
    servers = mcp_manager.get_all_servers()
    return {
        "count": len(servers),
        "servers": servers
    }

@router.post("/mcp/servers")
async def create_mcp_server(req: MCPServerCreateRequest):
    """Registers a new MCP server configuration and initiates discovery sync."""
    if req.transport_type not in ("stdio", "sse"):
        raise HTTPException(status_code=400, detail="Invalid transport_type. Must be 'stdio' or 'sse'.")

    server = mcp_manager.register_server(
        name=req.name,
        transport_type=req.transport_type,
        command=req.command or "",
        args=req.args or [],
        env=req.env or {},
        url=req.url or "",
        enabled=req.enabled
    )

    # If enabled, automatically perform initial sync
    if req.enabled:
        await mcp_manager.sync_server(server["id"])
        server = mcp_manager.get_server(server["id"])

    return server

@router.delete("/mcp/servers/{server_id}")
def delete_mcp_server(server_id: str):
    """Removes an MCP server and unregisters its associated tools."""
    deleted = mcp_manager.delete_server(server_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="MCP server not found.")
    return {"message": f"MCP server '{server_id}' removed successfully."}

@router.post("/mcp/servers/{server_id}/toggle")
async def toggle_mcp_server(server_id: str, req: MCPServerToggleRequest):
    """Enables or disables an MCP server, automatically syncing tools when enabled."""
    updated = mcp_manager.toggle_server(server_id, req.enabled)
    if not updated:
        raise HTTPException(status_code=404, detail="MCP server not found.")
    if req.enabled:
        await mcp_manager.sync_server(server_id)
        updated = mcp_manager.get_server(server_id)
    return updated

@router.post("/mcp/servers/{server_id}/sync")
async def sync_mcp_server(server_id: str):
    """Connects to server, runs handshake, and discovers exposed tools."""
    sync_result = await mcp_manager.sync_server(server_id)
    return sync_result

@router.post("/mcp/servers/{server_id}/test")
async def test_mcp_server(server_id: str):
    """Tests connection to an MCP server without permanent changes."""
    server = mcp_manager.get_server(server_id)
    if not server:
        raise HTTPException(status_code=404, detail="MCP server not found.")
    
    sync_result = await mcp_manager.sync_server(server_id)
    return {
        "status": sync_result["status"],
        "server_id": server_id,
        "tools_discovered": sync_result.get("tool_count", 0),
        "error": sync_result.get("error")
    }
