import logging
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from app.services.memory.service import memory_service
from app.database.connection import get_db_connection

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/memory", tags=["Memory"])

class MemoryCreateRequest(BaseModel):
    category: str = Field(..., description="user_preference, learning_preference, instruction, project_info, important_fact, coding_style, ongoing_task, knowledge")
    topic: str
    content: str
    importance_score: float = 0.5
    project_id: Optional[str] = None
    source_conversation_id: Optional[str] = None
    is_pinned: bool = False

class MemoryUpdateRequest(BaseModel):
    topic: Optional[str] = None
    content: Optional[str] = None
    importance_score: Optional[float] = None
    is_pinned: Optional[bool] = None

@router.get("", response_model=List[Dict[str, Any]])
def list_memories(
    category: Optional[str] = Query(None, description="Category filter or 'all'"),
    project_id: Optional[str] = Query(None, description="Project ID filter or 'all'"),
    search: Optional[str] = Query(None, description="Search query")
):
    """Lists persistent long-term memories with optional filters."""
    cat_val = category if isinstance(category, str) else None
    proj_val = project_id if isinstance(project_id, str) else None
    search_val = search if isinstance(search, str) else None
    return memory_service.list_memories(
        category=cat_val,
        project_id=proj_val,
        search=search_val
    )

@router.get("/stats")
def get_memory_stats(project_id: Optional[str] = Query(None)):
    """Provides memory statistics (total, pinned, category counts)."""
    proj_val = project_id if isinstance(project_id, str) else None
    conn = get_db_connection()
    base_query = "FROM memories WHERE 1=1"
    params = []
    if proj_val and proj_val != 'all':
        base_query += " AND project_id = ?"
        params.append(proj_val)

    total = conn.execute(f"SELECT COUNT(*) {base_query}", params).fetchone()[0]
    pinned = conn.execute(f"SELECT COUNT(*) {base_query} AND is_pinned = 1", params).fetchone()[0]

    category_counts_rows = conn.execute(
        f"SELECT category, COUNT(*) as cnt {base_query} GROUP BY category", params
    ).fetchall()
    conn.close()

    category_counts = {r["category"]: r["cnt"] for r in category_counts_rows}

    return {
        "total_memories": total,
        "pinned_memories": pinned,
        "category_counts": category_counts
    }

@router.post("")
def create_memory(req: MemoryCreateRequest):
    """Manually creates or updates a persistent memory item."""
    res = memory_service.save_or_update_memory(
        category=req.category,
        topic=req.topic,
        content=req.content,
        importance_score=req.importance_score,
        project_id=req.project_id,
        source_conversation_id=req.source_conversation_id,
        is_pinned=req.is_pinned
    )
    if res.get("rejected"):
        raise HTTPException(status_code=400, detail=res.get("reason", "Memory rejected"))
    return res

@router.patch("/{memory_id}")
def update_memory(memory_id: str, req: MemoryUpdateRequest):
    """Updates an existing persistent memory entry."""
    res = memory_service.update_memory(
        memory_id=memory_id,
        content=req.content,
        topic=req.topic,
        importance_score=req.importance_score,
        is_pinned=req.is_pinned
    )
    if "error" in res:
        raise HTTPException(status_code=404, detail=res["error"])
    return res

@router.delete("/{memory_id}")
def delete_memory(memory_id: str):
    """Permanently deletes a specific memory."""
    memory_service.delete_memory(memory_id)
    return {"success": True, "deleted_id": memory_id}

@router.delete("")
def clear_memories(
    category: Optional[str] = Query(None),
    project_id: Optional[str] = Query(None)
):
    """Clears unpinned memories matching the filter."""
    deleted = memory_service.clear_memories(category=category, project_id=project_id)
    return {"success": True, "deleted_count": deleted}
