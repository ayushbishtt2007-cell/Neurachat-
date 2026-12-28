import asyncio
import json
import logging
import os
import uuid
import urllib.request
import urllib.parse
from typing import Any, Dict, List, Optional, Tuple

from app.database.connection import get_db_connection
from app.services.tools.base import BaseTool

logger = logging.getLogger(__name__)


class MCPDynamicTool(BaseTool):
    """
    Dynamic BaseTool wrapper around an MCP server tool.
    Forwards execution calls over MCP transport.
    """

    def __init__(
        self,
        server_id: str,
        name: str,
        description: str,
        input_schema: Dict[str, Any],
        mcp_manager: "MCPManager"
    ):
        super().__init__(
            name=f"mcp_{name}",
            description=description or f"MCP tool '{name}' provided by server {server_id}",
            category="mcp",
            parameters_schema=input_schema if isinstance(input_schema, dict) and "properties" in input_schema else {
                "type": "object",
                "properties": input_schema.get("properties", {}) if isinstance(input_schema, dict) else {},
                "required": input_schema.get("required", []) if isinstance(input_schema, dict) else []
            },
            requires_approval=True,  # MCP external tools default to requiring user approval for laptop safety
            source="mcp",
            mcp_server_id=server_id
        )
        self.raw_tool_name = name
        self.mcp_manager = mcp_manager

    async def execute(self, params: Dict[str, Any]) -> Dict[str, Any]:
        """Dispatches call to MCPManager."""
        return await self.mcp_manager.call_tool(self.mcp_server_id, self.raw_tool_name, params)


class MCPManager:
    """
    Manages Model Context Protocol (MCP) servers, stdio subprocesses, HTTP/SSE connections,
    and automatic tool/resource/prompt registration into the NeuraChat ToolRegistry.
    """

    def __init__(self):
        self._active_processes: Dict[str, asyncio.subprocess.Process] = {}

    def _row_to_dict(self, r: Any) -> Dict[str, Any]:
        keys = r.keys()
        return {
            "id": r["id"],
            "name": r["name"],
            "transport_type": r["transport_type"],
            "command": r["command"],
            "args": json.loads(r["args_json"] or "[]"),
            "env": json.loads(r["env_json"] or "{}"),
            "url": r["url"],
            "status": r["status"],
            "enabled": bool(r["enabled"]),
            "discovered_tools": json.loads(r["discovered_tools_json"] or "[]"),
            "discovered_resources": json.loads(r["discovered_resources_json"] or "[]") if "discovered_resources_json" in keys else [],
            "discovered_prompts": json.loads(r["discovered_prompts_json"] or "[]") if "discovered_prompts_json" in keys else [],
            "last_error": r["last_error"],
            "created_at": r["created_at"],
            "updated_at": r["updated_at"]
        }

    def get_all_servers(self) -> List[Dict[str, Any]]:
        """Retrieves all registered MCP servers from SQLite."""
        conn = get_db_connection()
        rows = conn.execute("SELECT * FROM mcp_servers ORDER BY created_at DESC").fetchall()
        conn.close()
        return [self._row_to_dict(r) for r in rows]

    def get_server(self, server_id: str) -> Optional[Dict[str, Any]]:
        """Retrieves a single MCP server record."""
        conn = get_db_connection()
        row = conn.execute("SELECT * FROM mcp_servers WHERE id = ?", (server_id,)).fetchone()
        conn.close()
        if not row:
            return None
        return self._row_to_dict(row)

    def register_server(
        self,
        name: str,
        transport_type: str,
        command: str = "",
        args: Optional[List[str]] = None,
        env: Optional[Dict[str, str]] = None,
        url: str = "",
        enabled: bool = True
    ) -> Dict[str, Any]:
        """Inserts a new MCP server configuration into database."""
        server_id = f"mcp_{uuid.uuid4().hex[:10]}"
        conn = get_db_connection()
        conn.execute("""
            INSERT INTO mcp_servers (
                id, name, transport_type, command, args_json, env_json, url,
                status, enabled, discovered_tools_json, discovered_resources_json, discovered_prompts_json,
                last_error, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'disconnected', ?, '[]', '[]', '[]', '', datetime('now'), datetime('now'))
        """, (
            server_id,
            name.strip(),
            transport_type.lower(),
            command.strip(),
            json.dumps(args or []),
            json.dumps(env or {}),
            url.strip(),
            1 if enabled else 0
        ))
        conn.commit()
        conn.close()
        return self.get_server(server_id)

    def delete_server(self, server_id: str) -> bool:
        """Deletes an MCP server and unregisters its tools."""
        from app.services.tools.registry import tool_registry
        tool_registry.unregister_mcp_tools(server_id)

        conn = get_db_connection()
        res = conn.execute("DELETE FROM mcp_servers WHERE id = ?", (server_id,))
        conn.commit()
        conn.close()
        return res.rowcount > 0

    def toggle_server(self, server_id: str, enabled: bool) -> Optional[Dict[str, Any]]:
        """Enables or disables an MCP server."""
        from app.services.tools.registry import tool_registry
        conn = get_db_connection()
        conn.execute("""
            UPDATE mcp_servers
            SET enabled = ?, updated_at = datetime('now')
            WHERE id = ?
        """, (1 if enabled else 0, server_id))
        conn.commit()
        conn.close()

        if not enabled:
            tool_registry.unregister_mcp_tools(server_id)

        return self.get_server(server_id)

    async def sync_enabled_servers(self) -> None:
        """Automatically syncs all enabled MCP servers on backend startup."""
        for srv in self.get_all_servers():
            if srv.get("enabled"):
                try:
                    await self.sync_server(srv["id"])
                except Exception as e:
                    logger.warning("Startup MCP sync skipped for %s: %s", srv["id"], e)

    async def sync_server(self, server_id: str) -> Dict[str, Any]:
        """
        Connects to the MCP server, performs JSON-RPC 2.0 handshake,
        fetches tools/list, resources/list, and prompts/list,
        registers discovered tools in tool_registry, and updates SQLite.
        """
        from app.services.tools.registry import tool_registry

        server = self.get_server(server_id)
        if not server:
            return {"status": "error", "error": f"MCP server '{server_id}' not found."}

        tool_registry.unregister_mcp_tools(server_id)

        transport_type = server["transport_type"]
        discovered_tools: List[Dict[str, Any]] = []
        discovered_resources: List[Dict[str, Any]] = []
        discovered_prompts: List[Dict[str, Any]] = []
        error_msg = ""
        server_status = "connected"

        try:
            if transport_type == "stdio":
                discovered_tools, discovered_resources, discovered_prompts = await self._sync_stdio_server(server)
            elif transport_type == "sse":
                discovered_tools, discovered_resources, discovered_prompts = await self._sync_sse_server(server)
            else:
                raise ValueError(f"Unsupported transport type: {transport_type}")

            if server["enabled"]:
                for t in discovered_tools:
                    dyn_tool = MCPDynamicTool(
                        server_id=server_id,
                        name=t.get("name", "unknown_tool"),
                        description=t.get("description", ""),
                        input_schema=t.get("inputSchema", {}),
                        mcp_manager=self
                    )
                    tool_registry.register_tool(dyn_tool)

        except Exception as e:
            logger.error("Failed to sync MCP server %s: %s", server_id, e)
            error_msg = str(e)
            server_status = "error"

        conn = get_db_connection()
        conn.execute("""
            UPDATE mcp_servers
            SET status = ?, discovered_tools_json = ?, discovered_resources_json = ?,
                discovered_prompts_json = ?, last_error = ?, updated_at = datetime('now')
            WHERE id = ?
        """, (
            server_status,
            json.dumps(discovered_tools),
            json.dumps(discovered_resources),
            json.dumps(discovered_prompts),
            error_msg,
            server_id
        ))
        conn.commit()
        conn.close()

        return {
            "status": server_status,
            "server_id": server_id,
            "tool_count": len(discovered_tools),
            "resource_count": len(discovered_resources),
            "prompt_count": len(discovered_prompts),
            "tools": discovered_tools,
            "resources": discovered_resources,
            "prompts": discovered_prompts,
            "error": error_msg if error_msg else None
        }

    async def _read_jsonrpc_response(
        self,
        stdout: asyncio.StreamReader,
        expected_id: int,
        timeout: float = 5.0
    ) -> Dict[str, Any]:
        """Reads lines from stdio until a JSON-RPC response matching expected_id is found."""
        deadline = asyncio.get_event_loop().time() + timeout
        while True:
            remaining = deadline - asyncio.get_event_loop().time()
            if remaining <= 0:
                raise asyncio.TimeoutError(f"Timed out waiting for JSON-RPC response id={expected_id}")

            raw_line = await asyncio.wait_for(stdout.readline(), timeout=remaining)
            if not raw_line:
                raise RuntimeError("Subprocess closed output stream before responding.")

            line_str = raw_line.decode("utf-8", errors="replace").strip()
            if not line_str:
                continue

            try:
                msg = json.loads(line_str)
            except json.JSONDecodeError:
                # Ignore stray non-JSON startup logs
                continue

            if msg.get("id") == expected_id:
                if "error" in msg and msg["error"]:
                    err_info = msg["error"]
                    raise RuntimeError(err_info.get("message", str(err_info)))
                return msg

    def _build_subprocess_env(self, server: Dict[str, Any]) -> Dict[str, str]:
        merged = os.environ.copy()
        for k, v in (server.get("env") or {}).items():
            merged[str(k)] = str(v)
        return merged

    async def _sync_stdio_server(
        self, server: Dict[str, Any]
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
        """Performs JSON-RPC handshake with a local stdio process and discovers tools/resources/prompts."""
        cmd = server["command"]
        args = server["args"]

        if not cmd:
            raise ValueError("No command specified for stdio transport.")

        proc = await asyncio.create_subprocess_exec(
            cmd,
            *args,
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
            env=self._build_subprocess_env(server)
        )

        try:
            # 1. initialize
            init_req = {
                "jsonrpc": "2.0",
                "id": 1,
                "method": "initialize",
                "params": {
                    "protocolVersion": "2024-11-05",
                    "capabilities": {},
                    "clientInfo": {"name": "NeuraChat-AI", "version": "1.0.0"}
                }
            }
            proc.stdin.write((json.dumps(init_req) + "\n").encode("utf-8"))
            await proc.stdin.drain()
            await self._read_jsonrpc_response(proc.stdout, expected_id=1, timeout=5.0)

            # 2. notifications/initialized
            notif = {"jsonrpc": "2.0", "method": "notifications/initialized", "params": {}}
            proc.stdin.write((json.dumps(notif) + "\n").encode("utf-8"))
            await proc.stdin.drain()

            # 3. tools/list
            proc.stdin.write((json.dumps({"jsonrpc": "2.0", "id": 2, "method": "tools/list", "params": {}}) + "\n").encode("utf-8"))
            await proc.stdin.drain()
            tools_resp = await self._read_jsonrpc_response(proc.stdout, expected_id=2, timeout=5.0)
            tools = tools_resp.get("result", {}).get("tools", [])

            # 4. resources/list (optional in MCP servers)
            resources = []
            try:
                proc.stdin.write((json.dumps({"jsonrpc": "2.0", "id": 3, "method": "resources/list", "params": {}}) + "\n").encode("utf-8"))
                await proc.stdin.drain()
                res_resp = await self._read_jsonrpc_response(proc.stdout, expected_id=3, timeout=2.0)
                resources = res_resp.get("result", {}).get("resources", [])
            except Exception:
                pass

            # 5. prompts/list (optional in MCP servers)
            prompts = []
            try:
                proc.stdin.write((json.dumps({"jsonrpc": "2.0", "id": 4, "method": "prompts/list", "params": {}}) + "\n").encode("utf-8"))
                await proc.stdin.drain()
                pmt_resp = await self._read_jsonrpc_response(proc.stdout, expected_id=4, timeout=2.0)
                prompts = pmt_resp.get("result", {}).get("prompts", [])
            except Exception:
                pass

            return tools, resources, prompts

        finally:
            try:
                proc.terminate()
                await asyncio.wait_for(proc.wait(), timeout=1.0)
            except Exception:
                try:
                    proc.kill()
                except Exception:
                    pass

    def _parse_http_jsonrpc(self, raw_body: str, content_type: str) -> Dict[str, Any]:
        """Parses either standard application/json or text/event-stream MCP HTTP payloads."""
        if "text/event-stream" in (content_type or "").lower():
            for line in raw_body.splitlines():
                line = line.strip()
                if line.startswith("data:"):
                    payload_str = line[5:].strip()
                    if payload_str:
                        return json.loads(payload_str)
            return {}
        return json.loads(raw_body)

    async def _post_http_jsonrpc(self, url: str, payload: Dict[str, Any], timeout: float = 6.0) -> Dict[str, Any]:
        req_data = json.dumps(payload).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=req_data,
            headers={
                "Content-Type": "application/json",
                "Accept": "application/json, text/event-stream",
                "User-Agent": "NeuraChat-AI/1.0"
            }
        )
        loop = asyncio.get_event_loop()

        def _fetch():
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                ct = resp.headers.get("Content-Type", "application/json")
                raw = resp.read().decode("utf-8", errors="replace")
                return self._parse_http_jsonrpc(raw, ct)

        return await loop.run_in_executor(None, _fetch)

    async def _sync_sse_server(
        self, server: Dict[str, Any]
    ) -> Tuple[List[Dict[str, Any]], List[Dict[str, Any]], List[Dict[str, Any]]]:
        """Connects to an HTTP / Streamable-HTTP / SSE MCP endpoint."""
        url = server["url"]
        if not url:
            raise ValueError("No URL specified for HTTP/SSE transport.")

        data = await self._post_http_jsonrpc(url, {"jsonrpc": "2.0", "id": 1, "method": "tools/list", "params": {}})
        tools = data.get("result", {}).get("tools", [])

        resources = []
        try:
            res_data = await self._post_http_jsonrpc(url, {"jsonrpc": "2.0", "id": 2, "method": "resources/list", "params": {}}, timeout=3.0)
            resources = res_data.get("result", {}).get("resources", [])
        except Exception:
            pass

        prompts = []
        try:
            pmt_data = await self._post_http_jsonrpc(url, {"jsonrpc": "2.0", "id": 3, "method": "prompts/list", "params": {}}, timeout=3.0)
            prompts = pmt_data.get("result", {}).get("prompts", [])
        except Exception:
            pass

        return tools, resources, prompts

    async def call_tool(self, server_id: str, tool_name: str, arguments: Dict[str, Any]) -> Dict[str, Any]:
        """Calls a specific tool on an active MCP server."""
        server = self.get_server(server_id)
        if not server:
            return {"status": "error", "error": f"MCP server '{server_id}' not found."}

        if not server["enabled"]:
            return {"status": "error", "error": f"MCP server '{server['name']}' is currently disabled."}

        transport_type = server["transport_type"]

        try:
            if transport_type == "stdio":
                cmd = server["command"]
                args = server["args"]

                proc = await asyncio.create_subprocess_exec(
                    cmd,
                    *args,
                    stdin=asyncio.subprocess.PIPE,
                    stdout=asyncio.subprocess.PIPE,
                    stderr=asyncio.subprocess.PIPE,
                    env=self._build_subprocess_env(server)
                )

                try:
                    init_req = {
                        "jsonrpc": "2.0",
                        "id": 1,
                        "method": "initialize",
                        "params": {"protocolVersion": "2024-11-05", "capabilities": {}, "clientInfo": {"name": "NeuraChat", "version": "1.0"}}
                    }
                    proc.stdin.write((json.dumps(init_req) + "\n").encode("utf-8"))
                    await proc.stdin.drain()
                    await self._read_jsonrpc_response(proc.stdout, expected_id=1, timeout=4.0)

                    notif = {"jsonrpc": "2.0", "method": "notifications/initialized", "params": {}}
                    proc.stdin.write((json.dumps(notif) + "\n").encode("utf-8"))
                    await proc.stdin.drain()

                    call_req = {
                        "jsonrpc": "2.0",
                        "id": 2,
                        "method": "tools/call",
                        "params": {
                            "name": tool_name,
                            "arguments": arguments
                        }
                    }
                    proc.stdin.write((json.dumps(call_req) + "\n").encode("utf-8"))
                    await proc.stdin.drain()

                    resp_data = await self._read_jsonrpc_response(proc.stdout, expected_id=2, timeout=8.0)
                    result = resp_data.get("result", {})
                    return {
                        "status": "error" if result.get("isError") else "success",
                        "tool": tool_name,
                        "result": result
                    }
                finally:
                    try:
                        proc.terminate()
                        await asyncio.wait_for(proc.wait(), timeout=1.0)
                    except Exception:
                        try:
                            proc.kill()
                        except Exception:
                            pass

            elif transport_type == "sse":
                url = server["url"]
                resp_data = await self._post_http_jsonrpc(
                    url,
                    {"jsonrpc": "2.0", "id": 1, "method": "tools/call", "params": {"name": tool_name, "arguments": arguments}},
                    timeout=8.0
                )
                result = resp_data.get("result", {})
                return {
                    "status": "error" if result.get("isError") else "success",
                    "tool": tool_name,
                    "result": result
                }

        except Exception as e:
            return {
                "status": "error",
                "error": f"MCP execution failed: {str(e)}"
            }


# Global Singleton instance
mcp_manager = MCPManager()
