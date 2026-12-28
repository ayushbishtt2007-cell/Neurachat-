import asyncio
import time
import uuid
import logging
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from app.database.connection import get_db_connection
from app.services.llm.base import LLMMessage
from app.services.llm.manager import multi_model_manager
from app.services.search.provider import web_search_provider
from app.services.tools.registry import tool_registry

logger = logging.getLogger(__name__)


class SchedulerService:
    """
    Lightweight, permission-gated background task scheduler scoped strictly to the
    active FastAPI session (no OS startup tasks or hidden processes).
    """

    def __init__(self):
        self._running = False
        self._task_handle: Optional[asyncio.Task] = None

    def start(self) -> None:
        if self._running:
            return
        self._running = True
        try:
            loop = asyncio.get_running_loop()
            self._task_handle = loop.create_task(self._loop())
            logger.info("NeuraChat Task Scheduler started.")
        except RuntimeError:
            pass

    async def stop(self) -> None:
        self._running = False
        if self._task_handle and not self._task_handle.done():
            self._task_handle.cancel()
            try:
                await self._task_handle
            except asyncio.CancelledError:
                pass
        self._task_handle = None
        logger.info("NeuraChat Task Scheduler stopped.")

    def get_status(self) -> Dict[str, Any]:
        conn = get_db_connection()
        active_count = conn.execute("SELECT COUNT(*) FROM scheduled_tasks WHERE status = 'active'").fetchone()[0]
        paused_count = conn.execute("SELECT COUNT(*) FROM scheduled_tasks WHERE status = 'paused'").fetchone()[0]
        conn.close()
        return {
            "scheduler_running": self._running,
            "active_tasks": active_count,
            "paused_tasks": paused_count
        }

    async def _loop(self) -> None:
        while self._running:
            try:
                now_iso = datetime.now().isoformat()
                conn = get_db_connection()
                due_rows = conn.execute("""
                    SELECT id FROM scheduled_tasks
                    WHERE status = 'active' AND (next_run_at = '' OR next_run_at <= ?)
                """, (now_iso,)).fetchall()
                conn.close()

                for r in due_rows:
                    if not self._running:
                        break
                    await self.run_task_now(r["id"])
            except Exception as e:
                logger.warning("Scheduler loop tick error: %s", e)

            await asyncio.sleep(20)

    def _row_to_dict(self, r: Any) -> Dict[str, Any]:
        return {
            "id": r["id"],
            "project_id": r["project_id"],
            "name": r["name"],
            "task_type": r["task_type"],
            "prompt_or_target": r["prompt_or_target"],
            "interval_minutes": r["interval_minutes"],
            "status": r["status"],
            "permission_granted": bool(r["permission_granted"]),
            "model_id": r["model_id"],
            "last_run_at": r["last_run_at"],
            "next_run_at": r["next_run_at"],
            "last_status": r["last_status"],
            "last_error": r["last_error"],
            "run_count": r["run_count"],
            "created_at": r["created_at"],
            "updated_at": r["updated_at"]
        }

    def list_tasks(self, project_id: Optional[str] = None) -> List[Dict[str, Any]]:
        conn = get_db_connection()
        if project_id and project_id != "all":
            rows = conn.execute(
                "SELECT * FROM scheduled_tasks WHERE project_id = ? ORDER BY created_at DESC",
                (project_id,)
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM scheduled_tasks ORDER BY created_at DESC").fetchall()
        conn.close()
        return [self._row_to_dict(r) for r in rows]

    def get_task(self, task_id: str) -> Optional[Dict[str, Any]]:
        conn = get_db_connection()
        r = conn.execute("SELECT * FROM scheduled_tasks WHERE id = ?", (task_id,)).fetchone()
        conn.close()
        return self._row_to_dict(r) if r else None

    def create_task(
        self,
        name: str,
        task_type: str,
        prompt_or_target: str,
        interval_minutes: int = 60,
        project_id: str = "proj_default",
        model_id: str = "Qwen/Qwen2.5-0.5B-Instruct",
        permission_granted: bool = False,
        start_active: bool = True
    ) -> Dict[str, Any]:
        task_id = f"stask_{uuid.uuid4().hex[:10]}"
        interval = max(1, min(10080, int(interval_minutes)))
        next_run = (datetime.now() + timedelta(minutes=interval)).isoformat()
        status = "active" if start_active else "paused"

        conn = get_db_connection()
        conn.execute("""
            INSERT INTO scheduled_tasks (
                id, project_id, name, task_type, prompt_or_target, interval_minutes,
                status, permission_granted, model_id, last_run_at, next_run_at,
                last_status, last_error, run_count, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, '', '', 0, datetime('now'), datetime('now'))
        """, (
            task_id,
            project_id or "proj_default",
            name.strip(),
            task_type,
            prompt_or_target.strip(),
            interval,
            status,
            1 if permission_granted else 0,
            model_id,
            next_run
        ))
        conn.commit()
        conn.close()
        return self.get_task(task_id)

    def update_task(
        self,
        task_id: str,
        name: Optional[str] = None,
        prompt_or_target: Optional[str] = None,
        interval_minutes: Optional[int] = None,
        status: Optional[str] = None,
        permission_granted: Optional[bool] = None
    ) -> Optional[Dict[str, Any]]:
        cur = self.get_task(task_id)
        if not cur:
            return None

        new_name = name.strip() if name is not None else cur["name"]
        new_target = prompt_or_target.strip() if prompt_or_target is not None else cur["prompt_or_target"]
        new_interval = max(1, min(10080, int(interval_minutes))) if interval_minutes is not None else cur["interval_minutes"]
        new_status = status if status in ("active", "paused") else cur["status"]
        new_perm = 1 if (permission_granted if permission_granted is not None else cur["permission_granted"]) else 0
        next_run = (datetime.now() + timedelta(minutes=new_interval)).isoformat()

        conn = get_db_connection()
        conn.execute("""
            UPDATE scheduled_tasks
            SET name = ?, prompt_or_target = ?, interval_minutes = ?, status = ?,
                permission_granted = ?, next_run_at = ?, updated_at = datetime('now')
            WHERE id = ?
        """, (new_name, new_target, new_interval, new_status, new_perm, next_run, task_id))
        conn.commit()
        conn.close()
        return self.get_task(task_id)

    def delete_task(self, task_id: str) -> bool:
        conn = get_db_connection()
        res = conn.execute("DELETE FROM scheduled_tasks WHERE id = ?", (task_id,))
        conn.commit()
        conn.close()
        return res.rowcount > 0

    def get_task_logs(self, task_id: str, limit: int = 25) -> List[Dict[str, Any]]:
        conn = get_db_connection()
        rows = conn.execute("""
            SELECT * FROM scheduled_task_logs
            WHERE task_id = ?
            ORDER BY created_at DESC
            LIMIT ?
        """, (task_id, limit)).fetchall()
        conn.close()
        return [
            {
                "id": r["id"],
                "task_id": r["task_id"],
                "status": r["status"],
                "output_summary": r["output_summary"],
                "error_message": r["error_message"],
                "duration_ms": r["duration_ms"],
                "created_at": r["created_at"]
            }
            for r in rows
        ]

    async def run_task_now(self, task_id: str) -> Dict[str, Any]:
        task = self.get_task(task_id)
        if not task:
            raise ValueError("Scheduled task not found.")

        t0 = time.perf_counter()
        log_id = f"tlog_{uuid.uuid4().hex[:12]}"
        task_type = task["task_type"]
        target = task["prompt_or_target"]
        needs_external = task_type in ("website_check", "research_summary")

        status = "success"
        summary = ""
        error_msg = ""

        # Enforce explicit permission for external web actions
        if needs_external and not task["permission_granted"]:
            status = "blocked"
            error_msg = "External action blocked: Enable explicit permission on this scheduled task first."
        else:
            try:
                if task_type == "reminder":
                    summary = f"Reminder triggered at {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}: {target}"

                elif task_type == "website_check":
                    res = await tool_registry.execute_tool(
                        "web_scraper",
                        {"url": target, "max_chars": 1200},
                        user_approved=True
                    )
                    if res.get("status") == "success":
                        r = res.get("result", {})
                        summary = f"URL reachable: {r.get('title', target)} ({r.get('char_count', 0)} chars extracted)."
                    else:
                        status = "error"
                        error_msg = (res.get("result") or {}).get("error") or res.get("error") or "Website check failed"

                elif task_type == "research_summary":
                    items = web_search_provider.search(target, max_results=3)
                    bullets = "\n".join(f"- {it['title']} ({it['domain']})" for it in items)
                    summary = f"Search Snapshot for '{target}':\n{bullets}"

                else:  # custom_report
                    tokens = list(multi_model_manager.stream_chat(
                        messages=[LLMMessage(role="user", content=target)],
                        model_id=task["model_id"],
                        response_mode="fast",
                        custom_instructions="Provide a concise periodic status/report summary.",
                        temperature=0.3,
                        max_tokens=220
                    ))
                    summary = "".join(tokens).strip() or "Completed."

            except Exception as e:
                status = "error"
                error_msg = str(e)

        duration_ms = round((time.perf_counter() - t0) * 1000, 2)
        now_iso = datetime.now().isoformat()
        next_run = (datetime.now() + timedelta(minutes=task["interval_minutes"])).isoformat()

        conn = get_db_connection()
        conn.execute("""
            INSERT INTO scheduled_task_logs (id, task_id, status, output_summary, error_message, duration_ms, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (log_id, task_id, status, summary, error_msg, duration_ms, now_iso))

        conn.execute("""
            UPDATE scheduled_tasks
            SET last_run_at = ?, next_run_at = ?, last_status = ?, last_error = ?,
                run_count = run_count + 1, updated_at = ?
            WHERE id = ?
        """, (now_iso, next_run, status, error_msg, now_iso, task_id))
        conn.commit()
        conn.close()

        return {
            "log_id": log_id,
            "task_id": task_id,
            "status": status,
            "output_summary": summary,
            "error_message": error_msg,
            "duration_ms": duration_ms
        }


scheduler_service = SchedulerService()
