import ast
import asyncio
import io
import time
import math
import json
import re
import datetime
import random
import collections
import itertools
from contextlib import redirect_stdout, redirect_stderr
from typing import Any, Dict
from app.services.tools.base import BaseTool

DANGEROUS_MODULES = {
    "os", "sys", "subprocess", "shutil", "socket", "http", "urllib", "requests",
    "ctypes", "threading", "multiprocessing", "asyncio", "signal", "pty", "posix",
    "nt", "winreg", "msvcrt", "pathlib", "builtins", "importlib", "pickle", "shelve",
    "dbm", "sqlite3", "webbrowser", "antigravity"
}

DANGEROUS_FUNCTIONS = {
    "eval", "exec", "compile", "__import__", "open", "input", "globals", "locals",
    "getattr", "setattr", "delattr", "hasattr", "breakpoint", "exit", "quit"
}

DANGEROUS_ATTRIBUTES = {
    "__class__", "__subclasses__", "__bases__", "__globals__", "__code__",
    "__builtins__", "__import__", "__loader__", "__spec__", "__dict__"
}


class CodeSafetyChecker(ast.NodeVisitor):
    """
    Validates Python AST before execution to prevent malicious operations, host filesystem access,
    or OS process manipulation.
    """

    def __init__(self):
        self.errors = []

    def visit_Import(self, node: ast.Import):
        for alias in node.names:
            base_mod = alias.name.split(".")[0]
            if base_mod in DANGEROUS_MODULES:
                self.errors.append(f"Importing '{alias.name}' is strictly disallowed in sandbox mode.")
        self.generic_visit(node)

    def visit_ImportFrom(self, node: ast.ImportFrom):
        if node.module:
            base_mod = node.module.split(".")[0]
            if base_mod in DANGEROUS_MODULES:
                self.errors.append(f"Importing from '{node.module}' is strictly disallowed in sandbox mode.")
        self.generic_visit(node)

    def visit_Call(self, node: ast.Call):
        if isinstance(node.func, ast.Name):
            if node.func.id in DANGEROUS_FUNCTIONS:
                self.errors.append(f"Call to prohibited built-in function '{node.func.id}' is blocked.")
        self.generic_visit(node)

    def visit_Attribute(self, node: ast.Attribute):
        if node.attr in DANGEROUS_ATTRIBUTES:
            self.errors.append(f"Access to internal attribute '{node.attr}' is blocked for sandbox security.")
        self.generic_visit(node)


class PythonSandboxTool(BaseTool):
    """
    Constrained in-memory Python runner designed with laptop safety and memory boundaries.
    Executes algorithmic, data processing, and computation scripts with a strict timeout.
    """

    def __init__(self):
        super().__init__(
            name="python_sandbox",
            description="Executes algorithmic Python code in an isolated sandbox. Ideal for data processing, calculations, string manipulation, formatting, and mathematical models.",
            category="computation",
            parameters_schema={
                "type": "object",
                "properties": {
                    "code": {
                        "type": "string",
                        "description": "Valid Python code to execute. Use print() to display results."
                    }
                },
                "required": ["code"]
            },
            requires_approval=False,
            source="builtin"
        )

    def _execute_sync(self, code_str: str) -> Dict[str, Any]:
        """Synchronously executes code within a restricted global scope and captures stdout."""
        stdout_buf = io.StringIO()
        stderr_buf = io.StringIO()

        safe_builtins = {
            "print": print,
            "range": range,
            "len": len,
            "int": int,
            "float": float,
            "str": str,
            "bool": bool,
            "list": list,
            "dict": dict,
            "set": set,
            "tuple": tuple,
            "enumerate": enumerate,
            "zip": zip,
            "map": map,
            "filter": filter,
            "sorted": sorted,
            "min": min,
            "max": max,
            "sum": sum,
            "abs": abs,
            "round": round,
            "all": all,
            "any": any,
            "chr": chr,
            "ord": ord,
            "hex": hex,
            "bin": bin,
            "isinstance": isinstance,
            "issubclass": issubclass,
            "Exception": Exception,
            "ValueError": ValueError,
            "TypeError": TypeError,
            "KeyError": KeyError,
            "IndexError": IndexError,
        }

        safe_globals = {
            "__builtins__": safe_builtins,
            "math": math,
            "json": json,
            "re": re,
            "datetime": datetime,
            "random": random,
            "collections": collections,
            "itertools": itertools,
        }

        start_time = time.perf_counter()
        try:
            with redirect_stdout(stdout_buf), redirect_stderr(stderr_buf):
                exec(code_str, safe_globals, safe_globals)
            duration_ms = round((time.perf_counter() - start_time) * 1000, 2)
            
            output = stdout_buf.getvalue()
            errors = stderr_buf.getvalue()

            # Cap maximum output length to 10,000 characters
            if len(output) > 10000:
                output = output[:10000] + "\n... [Truncated: output exceeded 10,000 characters]"

            return {
                "status": "success",
                "output": output if output else "(Execution completed with no standard output)",
                "errors": errors if errors else None,
                "execution_time_ms": duration_ms
            }
        except Exception as e:
            duration_ms = round((time.perf_counter() - start_time) * 1000, 2)
            return {
                "status": "error",
                "error": f"{type(e).__name__}: {str(e)}",
                "output": stdout_buf.getvalue(),
                "execution_time_ms": duration_ms
            }

    async def execute(self, params: Dict[str, Any]) -> Dict[str, Any]:
        code = str(params.get("code", "")).strip()
        if not code:
            return {"status": "error", "error": "Missing 'code' parameter."}

        # 1. Parse AST and check safety rules
        try:
            tree = ast.parse(code)
        except SyntaxError as se:
            return {
                "status": "error",
                "error": f"SyntaxError on line {se.lineno}: {se.msg}"
            }

        checker = CodeSafetyChecker()
        checker.visit(tree)
        if checker.errors:
            return {
                "status": "error",
                "error": "Laptop Safety Violation: Prohibited operations detected.",
                "details": checker.errors
            }

        # 2. Execute with strict 3.0 second timeout
        try:
            loop = asyncio.get_event_loop()
            result = await asyncio.wait_for(
                loop.run_in_executor(None, self._execute_sync, code),
                timeout=3.0
            )
            return result
        except asyncio.TimeoutError:
            return {
                "status": "error",
                "error": "Execution timed out: Exceeded strict 3.0-second safety limit.",
                "execution_time_ms": 3000.0
            }
