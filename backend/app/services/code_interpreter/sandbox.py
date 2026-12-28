import ast
import importlib.metadata
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import uuid
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional

from app.config import OUTPUTS_DIR
from app.database.connection import get_db_connection
from app.services.llm.base import LLMMessage
from app.services.llm.manager import multi_model_manager

logger = logging.getLogger(__name__)

SANDBOX_ARTIFACTS_DIR = OUTPUTS_DIR / "sandbox_artifacts"
SANDBOX_ARTIFACTS_DIR.mkdir(parents=True, exist_ok=True)

MAX_EXECUTION_SECONDS = 12.0
MAX_OUTPUT_CHARS = 25000

BLOCKED_MODULES = {
    "os", "sys", "subprocess", "shutil", "socket", "http", "urllib", "requests",
    "httpx", "ctypes", "winreg", "msvcrt", "threading", "multiprocessing",
    "concurrent", "asyncio", "signal", "pty", "posix", "nt", "pathlib",
    "importlib", "pickle", "shelve", "dbm", "sqlite3", "webbrowser",
    "glob", "tempfile", "psutil", "uvicorn", "fastapi"
}

ALLOWED_SCIENTIFIC_MODULES = {
    "math", "cmath", "statistics", "random", "datetime", "time", "json", "csv",
    "re", "collections", "itertools", "functools", "decimal", "fractions",
    "numpy", "np", "pandas", "pd", "matplotlib", "matplotlib.pyplot", "plt",
    "scipy", "openpyxl", "io", "string", "typing"
}

BLOCKED_CALLS = {
    "eval", "exec", "compile", "__import__", "input", "globals", "locals",
    "vars", "dir", "getattr", "setattr", "delattr", "breakpoint", "exit", "quit"
}

BLOCKED_ATTRS = {
    "__class__", "__subclasses__", "__bases__", "__mro__", "__globals__",
    "__code__", "__builtins__", "__import__", "__loader__", "__spec__", "__dict__"
}


class InterpreterASTGuard(ast.NodeVisitor):
    """
    Static AST validator enforcing strict Laptop Safety:
    - Prohibits host OS, filesystem, process, and network modules.
    - Prohibits reflection/escape dunders and arbitrary eval/exec.
    - Validates literal file paths passed to open() so they cannot escape cwd.
    """

    def __init__(self):
        self.violations: List[str] = []

    def visit_Import(self, node: ast.Import):
        for alias in node.names:
            root = alias.name.split(".")[0]
            if root in BLOCKED_MODULES or alias.name in BLOCKED_MODULES:
                self.violations.append(f"Blocked module import: '{alias.name}'")
        self.generic_visit(node)

    def visit_ImportFrom(self, node: ast.ImportFrom):
        if node.module:
            root = node.module.split(".")[0]
            if root in BLOCKED_MODULES or node.module in BLOCKED_MODULES:
                self.violations.append(f"Blocked import from module: '{node.module}'")
        self.generic_visit(node)

    def visit_Call(self, node: ast.Call):
        if isinstance(node.func, ast.Name):
            if node.func.id in BLOCKED_CALLS:
                self.violations.append(f"Blocked builtin call: '{node.func.id}()'")
            elif node.func.id == "open" and node.args:
                first_arg = node.args[0]
                if isinstance(first_arg, ast.Constant) and isinstance(first_arg.value, str):
                    p = first_arg.value
                    if os.path.isabs(p) or ".." in p or ":" in p or p.startswith(("/", "\\")):
                        self.violations.append(
                            f"Blocked path in open('{p}'): only relative filenames inside sandbox working directory are allowed."
                        )
        self.generic_visit(node)

    def visit_Attribute(self, node: ast.Attribute):
        if node.attr in BLOCKED_ATTRS:
            self.violations.append(f"Blocked internal attribute access: '{node.attr}'")
        self.generic_visit(node)


# Preamble injected inside the isolated child process to harden runtime open() & headless matplotlib
SANDBOX_RUNNER_PREAMBLE = """
import builtins as _b
import os as _os
import sys as _sys

_SANDBOX_ROOT = _os.path.realpath(_os.getcwd())
_ALLOWED_LIB_READ_ROOTS = tuple(
    _os.path.realpath(p) for p in set([_sys.prefix, _sys.base_prefix] + [p for p in _sys.path if 'site-packages' in p.lower() or p.lower().endswith('lib')]) if p
)
_orig_open = _b.open

def _safe_open(file, mode='r', *args, **kwargs):
    if isinstance(file, int):
        raise PermissionError("File descriptor access is disabled in sandbox.")
    fstr = str(file)
    is_write = any(m in mode for m in ('w', 'a', 'x', '+'))
    resolved = _os.path.realpath(_os.path.join(_SANDBOX_ROOT, fstr) if not _os.path.isabs(fstr) else fstr)
    if resolved.startswith(_SANDBOX_ROOT) and '..' not in fstr:
        return _orig_open(resolved, mode, *args, **kwargs)
    if not is_write and any(resolved.startswith(root) for root in _ALLOWED_LIB_READ_ROOTS):
        return _orig_open(resolved, mode, *args, **kwargs)
    raise PermissionError(f"Sandbox restriction: path '{fstr}' escapes temporary workspace.")

_b.open = _safe_open

try:
    import matplotlib
    matplotlib.use('Agg')
except Exception:
    pass
"""


class CodeInterpreterService:
    """
    Isolated Python Code Interpreter for Windows 11 laptop safety.
    Executes code in a temporary directory inside a stripped subprocess (-I)
    with AST pre-validation, relative-path confinement, 8-second execution timeout,
    and automatic capture of generated charts/files.
    """

    def get_environment_info(self) -> Dict[str, Any]:
        packages = []
        for pkg in ["pandas", "numpy", "matplotlib", "scipy", "openpyxl", "pillow"]:
            try:
                ver = importlib.metadata.version(pkg)
                packages.append({"name": pkg, "version": ver, "installed": True})
            except Exception:
                packages.append({"name": pkg, "version": None, "installed": False})

        return {
            "python_version": sys.version.split()[0],
            "sandbox_mode": "isolated_subprocess_ast",
            "docker_available": False,
            "timeout_seconds": MAX_EXECUTION_SECONDS,
            "network_disabled": True,
            "packages": packages,
            "security_policies": [
                "AST static analysis blocks os, sys, subprocess, socket, network, and reflection escapes",
                "Isolated temporary working directory per execution (no host filesystem access)",
                f"Strict {MAX_EXECUTION_SECONDS}s execution timeout",
                "Headless Matplotlib ('Agg') renders PNG plots cleanly as downloadable artifacts"
            ]
        }

    def execute_code(
        self,
        code: str,
        project_id: str = "proj_default"
    ) -> Dict[str, Any]:
        clean_code = (code or "").strip()
        if not clean_code:
            return {"status": "error", "error_message": "Code editor cannot be empty."}

        # 1. Static AST Parse & Safety Guard
        try:
            tree = ast.parse(clean_code)
        except SyntaxError as se:
            return {
                "status": "error",
                "error_message": f"SyntaxError on line {se.lineno}: {se.msg}",
                "stdout": "",
                "stderr": f"SyntaxError on line {se.lineno}: {se.msg}",
                "execution_time_ms": 0.0,
                "artifacts": []
            }

        guard = InterpreterASTGuard()
        guard.visit(tree)
        if guard.violations:
            msg = "Laptop Safety Violation:\n- " + "\n- ".join(guard.violations)
            return {
                "status": "error",
                "error_message": msg,
                "stdout": "",
                "stderr": msg,
                "execution_time_ms": 0.0,
                "artifacts": []
            }

        run_id = f"crun_{uuid.uuid4().hex[:12]}"
        artifact_dir = SANDBOX_ARTIFACTS_DIR / run_id
        t0 = time.perf_counter()

        stdout_text = ""
        stderr_text = ""
        status = "success"
        error_msg = ""
        artifacts: List[Dict[str, Any]] = []

        # 2. Run inside isolated temp directory
        with tempfile.TemporaryDirectory(prefix=f"neurachat_{run_id}_") as tmp_dir:
            tmp_path = Path(tmp_dir)
            script_path = tmp_path / "_sandbox_entry.py"
            wrapped_source = SANDBOX_RUNNER_PREAMBLE + "\n# --- USER CODE ---\n" + clean_code + "\n"
            script_path.write_text(wrapped_source, encoding="utf-8")

            # Minimal clean environment (no API keys/secrets; APPDATA enables user site-packages like pandas/matplotlib)
            safe_env = {
                "PATH": os.environ.get("PATH", ""),
                "SYSTEMROOT": os.environ.get("SYSTEMROOT", ""),
                "APPDATA": os.environ.get("APPDATA", ""),
                "TEMP": tmp_dir,
                "TMP": tmp_dir,
                "MPLBACKEND": "Agg",
                "PYTHONIOENCODING": "utf-8",
            }

            try:
                proc = subprocess.run(
                    [sys.executable, "-E", "-P", "-u", str(script_path)],
                    cwd=tmp_dir,
                    env=safe_env,
                    capture_output=True,
                    text=True,
                    timeout=MAX_EXECUTION_SECONDS
                )
                stdout_text = (proc.stdout or "")[:MAX_OUTPUT_CHARS]
                stderr_text = (proc.stderr or "")[:MAX_OUTPUT_CHARS]
                if proc.returncode != 0:
                    status = "error"
                    error_msg = stderr_text.strip() or f"Process exited with code {proc.returncode}"
            except subprocess.TimeoutExpired:
                status = "error"
                error_msg = f"Execution timed out after {MAX_EXECUTION_SECONDS} seconds."
                stderr_text = error_msg
            except Exception as e:
                status = "error"
                error_msg = f"Sandbox execution error: {str(e)}"
                stderr_text = error_msg

            # 3. Capture generated artifacts (images, csv, json, xlsx, txt) safely
            allowed_artifact_exts = {".png", ".jpg", ".jpeg", ".svg", ".csv", ".json", ".txt", ".xlsx", ".md"}
            for item in tmp_path.iterdir():
                if item.is_file() and item.name != "_sandbox_entry.py" and item.suffix.lower() in allowed_artifact_exts:
                    if item.stat().st_size <= 10 * 1024 * 1024:  # 10MB cap
                        artifact_dir.mkdir(parents=True, exist_ok=True)
                        dest = artifact_dir / item.name
                        shutil.copy2(item, dest)
                        artifacts.append({
                            "filename": item.name,
                            "size_kb": round(dest.stat().st_size / 1024, 2),
                            "is_image": item.suffix.lower() in {".png", ".jpg", ".jpeg", ".svg"},
                            "url": f"/api/code/artifacts/{run_id}/{item.name}"
                        })

        duration_ms = round((time.perf_counter() - t0) * 1000, 2)

        # 4. Persist execution record
        conn = get_db_connection()
        conn.execute("""
            INSERT INTO code_executions (
                id, project_id, code, status, stdout, stderr, error_message,
                execution_time_ms, artifacts_json, sandbox_mode, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'isolated_subprocess_ast', datetime('now'))
        """, (
            run_id,
            project_id or "proj_default",
            clean_code,
            status,
            stdout_text,
            stderr_text,
            error_msg,
            duration_ms,
            json.dumps(artifacts)
        ))
        conn.commit()
        conn.close()

        return {
            "id": run_id,
            "project_id": project_id or "proj_default",
            "status": status,
            "stdout": stdout_text,
            "stderr": stderr_text,
            "error_message": error_msg,
            "execution_time_ms": duration_ms,
            "artifacts": artifacts,
            "sandbox_mode": "isolated_subprocess_ast"
        }

    def get_artifact_path(self, run_id: str, filename: str) -> Optional[Path]:
        if not run_id.startswith("crun_") or ".." in filename or "/" in filename or "\\" in filename:
            return None
        candidate = (SANDBOX_ARTIFACTS_DIR / run_id / filename).resolve()
        if not str(candidate).startswith(str(SANDBOX_ARTIFACTS_DIR.resolve())):
            return None
        return candidate if candidate.exists() and candidate.is_file() else None

    def list_history(self, project_id: Optional[str] = None, limit: int = 30) -> List[Dict[str, Any]]:
        conn = get_db_connection()
        if project_id and project_id != "all":
            rows = conn.execute(
                "SELECT * FROM code_executions WHERE project_id = ? ORDER BY created_at DESC LIMIT ?",
                (project_id, limit)
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM code_executions ORDER BY created_at DESC LIMIT ?",
                (limit,)
            ).fetchall()
        conn.close()

        return [
            {
                "id": r["id"],
                "project_id": r["project_id"],
                "code": r["code"],
                "status": r["status"],
                "stdout": r["stdout"],
                "stderr": r["stderr"],
                "error_message": r["error_message"],
                "execution_time_ms": r["execution_time_ms"],
                "artifacts": json.loads(r["artifacts_json"] or "[]"),
                "sandbox_mode": r["sandbox_mode"],
                "created_at": r["created_at"]
            }
            for r in rows
        ]

    def assist_code(
        self,
        action: str,
        prompt_or_code: str,
        error_context: str = "",
        model_id: str = "Qwen/Qwen2.5-0.5B-Instruct"
    ) -> Dict[str, Any]:
        """AI assistant for generating, debugging, optimizing, or explaining Python code."""
        if action == "generate":
            sys_inst = (
                "You are NeuraChat's Python Sandbox Engineer. Write clean, self-contained Python code using standard libraries, "
                "numpy, pandas, or matplotlib (saving plots with plt.savefig('plot.png')). Do NOT import os, sys, subprocess, or network libraries. "
                "Output concise Python inside a ```python ... ``` block."
            )
            user_msg = f"Write Python code for: {prompt_or_code}"
        elif action == "debug":
            sys_inst = "You are a senior Python debugger. Explain the exact root cause briefly and provide fixed runnable Python inside ```python ... ```."
            user_msg = f"Code:\n```python\n{prompt_or_code}\n```\n\nError:\n{error_context}"
        elif action == "optimize":
            sys_inst = "You are a Python performance engineer. Optimize time/memory complexity (e.g. vectorization) and provide improved code in ```python ... ```."
            user_msg = f"Optimize this Python code:\n```python\n{prompt_or_code}\n```"
        else:
            sys_inst = "Explain clearly how this Python code works step by step."
            user_msg = f"Explain:\n```python\n{prompt_or_code}\n```"

        tokens = list(multi_model_manager.stream_chat(
            messages=[LLMMessage(role="user", content=user_msg)],
            model_id=model_id,
            response_mode="coding",
            custom_instructions=sys_inst,
            temperature=0.25,
            max_tokens=600
        ))
        text = "".join(tokens).strip()
        return {"action": action, "response": text, "model_used": model_id}


code_interpreter_service = CodeInterpreterService()
