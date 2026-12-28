import json
import logging
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.services.search.provider import web_search_provider
from app.services.search.research_planner import deep_research_agent

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/search", tags=["Search & Deep Research"])

class ResearchRequest(BaseModel):
    topic: str = Field(..., min_length=2, max_length=500)
    project_id: Optional[str] = "proj_default"
    model_id: Optional[str] = "Qwen/Qwen2.5-0.5B-Instruct"
    depth: Optional[str] = "comprehensive"  # "fast" | "comprehensive"

@router.get("", response_model=List[Dict[str, Any]])
def live_web_search(
    q: str = Query(..., min_length=1, description="Search query"),
    count: int = Query(5, ge=1, le=15)
):
    """Executes a real-time web search and returns structured citations and snippets."""
    return web_search_provider.search(q, max_results=count)

@router.post("/research/stream")
def stream_deep_research(req: ResearchRequest):
    """Streams live multi-step Deep Research progression and synthesized report tokens via SSE."""
    def event_generator():
        try:
            for event in deep_research_agent.execute_research_stream(
                topic=req.topic,
                project_id=req.project_id or "proj_default",
                model_id=req.model_id or "Qwen/Qwen2.5-0.5B-Instruct",
                depth=req.depth or "comprehensive"
            ):
                stage = event.get("stage", "progress")
                payload = json.dumps(event)
                yield f"event: {stage}\ndata: {payload}\n\n"
        except Exception as e:
            logger.error("Deep research stream failure: %s", e)
            err_payload = json.dumps({"stage": "error", "message": str(e)})
            yield f"event: error\ndata: {err_payload}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )

@router.post("/research", response_model=Dict[str, Any])
def execute_deep_research(req: ResearchRequest):
    """Executes full autonomous research pipeline and returns the complete synthesized report."""
    completed_event = None
    for event in deep_research_agent.execute_research_stream(
        topic=req.topic,
        project_id=req.project_id or "proj_default",
        model_id=req.model_id or "Qwen/Qwen2.5-0.5B-Instruct",
        depth=req.depth or "comprehensive"
    ):
        if event.get("stage") == "completed":
            completed_event = event

    if not completed_event:
        raise HTTPException(status_code=500, detail="Deep research generation did not complete properly.")
    return completed_event

@router.get("/reports", response_model=List[Dict[str, Any]])
def list_research_reports(project_id: Optional[str] = Query(None)):
    """Lists saved research reports."""
    return deep_research_agent.list_reports(project_id=project_id)

@router.get("/reports/{report_id}", response_model=Dict[str, Any])
def get_research_report(report_id: str):
    """Gets details and Markdown content of a saved research report."""
    rep = deep_research_agent.get_report(report_id)
    if not rep:
        raise HTTPException(status_code=404, detail="Research report not found")
    return rep

@router.delete("/reports/{report_id}")
def delete_research_report(report_id: str):
    """Deletes a saved research report."""
    deep_research_agent.delete_report(report_id)
    return {"success": True, "deleted_id": report_id}

@router.get("/reports/{report_id}/export")
def export_research_report(report_id: str, format: str = Query("pdf")):
    """Exports a saved Deep Research report as downloadable PDF or DOCX."""
    from fastapi.responses import Response
    from app.services.doc_gen.generator import render_pdf_bytes, render_docx_bytes

    rep = deep_research_agent.get_report(report_id)
    if not rep:
        raise HTTPException(status_code=404, detail="Research report not found")

    fmt = format.lower().strip()
    title = rep.get("topic", "Deep Research Report")
    body = rep.get("report_markdown", "")
    sources = rep.get("sources", [])
    if sources:
        body += "\n\n## Verified Sources\n" + "\n".join(
            f"- {s.get('title', 'Source')} ({s.get('url', '')})" for s in sources
        )

    if fmt == "docx":
        data = render_docx_bytes(title, body)
        mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        ext = "docx"
    else:
        data = render_pdf_bytes(title, body)
        mime = "application/pdf"
        ext = "pdf"

    return Response(
        content=data,
        media_type=mime,
        headers={"Content-Disposition": f'attachment; filename="research_{report_id}.{ext}"'}
    )
