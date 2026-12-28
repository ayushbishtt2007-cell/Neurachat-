import logging
from typing import Optional
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from app.services.doc_gen.generator import document_generator_service
from app.services.scheduler.service import scheduler_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["File Generator & Task Scheduler"])


# --- Document Generator Schemas ---

class GenerateFileRequest(BaseModel):
    title: str = Field(..., min_length=1)
    file_format: str = Field(..., description="pdf | docx | xlsx | pptx | csv | txt | md")
    prompt: Optional[str] = Field(default="")
    content: Optional[str] = Field(default=None)
    project_id: Optional[str] = Field(default="proj_default")
    model_id: Optional[str] = Field(default="Qwen/Qwen2.5-0.5B-Instruct")
    slide_count: int = Field(default=8, ge=1, le=20)


# --- Scheduler Schemas ---

class CreateTaskRequest(BaseModel):
    name: str = Field(..., min_length=1)
    task_type: str = Field(..., description="reminder | research_summary | website_check | custom_report")
    prompt_or_target: str = Field(..., min_length=1)
    interval_minutes: int = Field(default=60, ge=1, le=10080)
    project_id: Optional[str] = Field(default="proj_default")
    model_id: Optional[str] = Field(default="Qwen/Qwen2.5-0.5B-Instruct")
    permission_granted: bool = Field(default=False)
    start_active: bool = Field(default=True)


class UpdateTaskRequest(BaseModel):
    name: Optional[str] = None
    prompt_or_target: Optional[str] = None
    interval_minutes: Optional[int] = None
    status: Optional[str] = None
    permission_granted: Optional[bool] = None


# ==========================================
# REAL DOCUMENT GENERATOR ENDPOINTS
# ==========================================

@router.post("/files/generate")
def generate_document_file(req: GenerateFileRequest):
    """Generates a real downloadable PDF, DOCX, XLSX, PPTX, CSV, TXT, or Markdown file."""
    try:
        return document_generator_service.generate_file(
            title=req.title,
            file_format=req.file_format,
            prompt=req.prompt or "",
            content=req.content,
            project_id=req.project_id or "proj_default",
            model_id=req.model_id or "Qwen/Qwen2.5-0.5B-Instruct",
            slide_count=req.slide_count
        )
    except Exception as e:
        logger.error("Document generation failed: %s", e)
        raise HTTPException(status_code=400, detail=str(e))


@router.get("/files/generated")
def list_generated_files(
    project_id: Optional[str] = Query(None),
    limit: int = Query(40, ge=1, le=100)
):
    """Lists generated downloadable files."""
    files = document_generator_service.list_files(project_id=project_id, limit=limit)
    return {"count": len(files), "files": files}


@router.get("/files/generated/{file_id}/download")
def download_generated_file(file_id: str):
    """Downloads a generated file cleanly."""
    info = document_generator_service.get_file_path(file_id)
    if not info:
        raise HTTPException(status_code=404, detail="Generated file not found.")
    path, download_name = info
    return FileResponse(path=str(path), filename=download_name)


@router.delete("/files/generated/{file_id}")
def delete_generated_file(file_id: str):
    """Deletes a generated file and its database record."""
    ok = document_generator_service.delete_file(file_id)
    if not ok:
        raise HTTPException(status_code=404, detail="File not found.")
    return {"success": True, "deleted_id": file_id}


# ==========================================
# SCHEDULED TASKS ENDPOINTS
# ==========================================

@router.get("/scheduler/status")
def get_scheduler_status():
    """Returns scheduler daemon status and active/paused counts."""
    return scheduler_service.get_status()


@router.post("/scheduler/toggle-engine")
async def toggle_scheduler_engine(running: bool = Query(...)):
    """Starts or stops the in-process task scheduler loop safely."""
    if running:
        scheduler_service.start()
    else:
        await scheduler_service.stop()
    return scheduler_service.get_status()


@router.get("/scheduler/tasks")
def list_scheduled_tasks(project_id: Optional[str] = Query(None)):
    """Lists scheduled tasks."""
    tasks = scheduler_service.list_tasks(project_id=project_id)
    return {"count": len(tasks), "tasks": tasks}


@router.post("/scheduler/tasks")
def create_scheduled_task(req: CreateTaskRequest):
    """Creates a new scheduled task."""
    return scheduler_service.create_task(
        name=req.name,
        task_type=req.task_type,
        prompt_or_target=req.prompt_or_target,
        interval_minutes=req.interval_minutes,
        project_id=req.project_id or "proj_default",
        model_id=req.model_id or "Qwen/Qwen2.5-0.5B-Instruct",
        permission_granted=req.permission_granted,
        start_active=req.start_active
    )


@router.patch("/scheduler/tasks/{task_id}")
def update_scheduled_task(task_id: str, req: UpdateTaskRequest):
    """Updates, pauses, or resumes a scheduled task."""
    updated = scheduler_service.update_task(
        task_id=task_id,
        name=req.name,
        prompt_or_target=req.prompt_or_target,
        interval_minutes=req.interval_minutes,
        status=req.status,
        permission_granted=req.permission_granted
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Scheduled task not found.")
    return updated


@router.post("/scheduler/tasks/{task_id}/run")
async def run_scheduled_task_now(task_id: str):
    """Executes a scheduled task immediately."""
    try:
        return await scheduler_service.run_task_now(task_id)
    except ValueError as ve:
        raise HTTPException(status_code=404, detail=str(ve))


@router.get("/scheduler/tasks/{task_id}/logs")
def get_scheduled_task_logs(task_id: str, limit: int = Query(25, ge=1, le=100)):
    """Returns execution history and failure logs for a task."""
    logs = scheduler_service.get_task_logs(task_id, limit=limit)
    return {"count": len(logs), "logs": logs}


@router.delete("/scheduler/tasks/{task_id}")
def delete_scheduled_task(task_id: str):
    """Deletes a scheduled task and its logs."""
    ok = scheduler_service.delete_task(task_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Scheduled task not found.")
    return {"success": True, "deleted_id": task_id}
