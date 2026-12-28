"""
Built-in NeuraTools Local MCP Server (JSON-RPC 2.0 over stdio).
Provides 100% sandboxed workspace & developer utility tools via standard Model Context Protocol.
"""
import sys
import json
import re
from pathlib import Path
from collections import Counter

PROJECT_ROOT = Path(__file__).resolve().parents[4]

TOOLS = [
    {
        "name": "text_stats",
        "description": "Analyzes text and returns exact word count, character count, sentence count, reading time, and top frequent keywords.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "text": {"type": "string", "description": "Text content to analyze."}
            },
            "required": ["text"]
        }
    },
    {
        "name": "json_formatter",
        "description": "Validates, pretty-prints, and summarizes keys/types of a JSON string.",
        "inputSchema": {
            "type": "object",
            "properties": {
                "raw_json": {"type": "string", "description": "Raw JSON string to validate and format."}
            },
            "required": ["raw_json"]
        }
    },
    {
        "name": "workspace_overview",
        "description": "Safely inspects top-level project structure and file counts inside the authorized NeuraChat workspace (read-only).",
        "inputSchema": {
            "type": "object",
            "properties": {
                "subpath": {"type": "string", "description": "Optional relative folder inside NeuraChat workspace (e.g. 'backend/app')."}
            },
            "required": []
        }
    }
]

RESOURCES = [
    {
        "uri": "neuratools://workspace/info",
        "name": "NeuraChat Workspace Manifest",
        "description": "Read-only summary of the active NeuraChat AI workspace environment.",
        "mimeType": "application/json"
    }
]

PROMPTS = [
    {
        "name": "code_review_checklist",
        "description": "Structured engineering checklist for reviewing Python and TypeScript modules.",
        "arguments": [
            {"name": "language", "description": "Target programming language", "required": True}
        ]
    }
]


def handle_tool_call(name: str, arguments: dict) -> dict:
    if name == "text_stats":
        text = str(arguments.get("text", ""))
        words = re.findall(r"\b\w+\b", text.lower())
        sentences = [s for s in re.split(r"[.!?]+", text) if s.strip()]
        top_words = Counter(w for w in words if len(w) > 3).most_common(5)
        res = {
            "characters": len(text),
            "words": len(words),
            "sentences": len(sentences),
            "estimated_reading_sec": max(1, round(len(words) / 3.5)),
            "top_keywords": [{"word": w, "count": c} for w, c in top_words]
        }
        return {"content": [{"type": "text", "text": json.dumps(res, indent=2)}], "isError": False}

    if name == "json_formatter":
        raw = str(arguments.get("raw_json", ""))
        try:
            parsed = json.loads(raw)
            pretty = json.dumps(parsed, indent=2, ensure_ascii=False)
            summary = {
                "valid": True,
                "root_type": type(parsed).__name__,
                "item_count": len(parsed) if isinstance(parsed, (dict, list)) else 1,
                "formatted": pretty
            }
            return {"content": [{"type": "text", "text": json.dumps(summary, indent=2)}], "isError": False}
        except json.JSONDecodeError as e:
            return {"content": [{"type": "text", "text": f"Invalid JSON: {e}"}], "isError": True}

    if name == "workspace_overview":
        sub = str(arguments.get("subpath", "")).strip().lstrip("/\\")
        target = (PROJECT_ROOT / sub).resolve()
        if not str(target).startswith(str(PROJECT_ROOT.resolve())):
            return {"content": [{"type": "text", "text": "Access denied: path escapes workspace root."}], "isError": True}
        if not target.exists() or not target.is_dir():
            return {"content": [{"type": "text", "text": f"Directory not found: {sub or '.'}"}], "isError": True}

        entries = []
        for item in sorted(target.iterdir(), key=lambda p: (not p.is_dir(), p.name))[:40]:
            if item.name in ("node_modules", ".git", "__pycache__", "dist"):
                continue
            entries.append({
                "name": item.name,
                "type": "dir" if item.is_dir() else "file",
                "size_bytes": item.stat().st_size if item.is_file() else None
            })
        return {
            "content": [{"type": "text", "text": json.dumps({"path": sub or ".", "entries": entries}, indent=2)}],
            "isError": False
        }

    return {"content": [{"type": "text", "text": f"Unknown tool: {name}"}], "isError": True}


def main():
    for raw_line in sys.stdin:
        line = raw_line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except json.JSONDecodeError:
            continue

        req_id = req.get("id")
        method = req.get("method", "")
        params = req.get("params") or {}

        # Notifications have no id and require no response
        if req_id is None:
            continue

        if method == "initialize":
            result = {
                "protocolVersion": "2024-11-05",
                "capabilities": {
                    "tools": {"listChanged": False},
                    "resources": {"subscribe": False, "listChanged": False},
                    "prompts": {"listChanged": False}
                },
                "serverInfo": {"name": "NeuraTools-Local-MCP", "version": "1.0.0"}
            }
        elif method == "tools/list":
            result = {"tools": TOOLS}
        elif method == "resources/list":
            result = {"resources": RESOURCES}
        elif method == "prompts/list":
            result = {"prompts": PROMPTS}
        elif method == "tools/call":
            result = handle_tool_call(params.get("name", ""), params.get("arguments") or {})
        elif method == "ping":
            result = {}
        else:
            resp = {"jsonrpc": "2.0", "id": req_id, "error": {"code": -32601, "message": f"Method not found: {method}"}}
            sys.stdout.write(json.dumps(resp) + "\n")
            sys.stdout.flush()
            continue

        resp = {"jsonrpc": "2.0", "id": req_id, "result": result}
        sys.stdout.write(json.dumps(resp) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
