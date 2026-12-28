import uuid
import logging
from typing import List, Optional, Dict, Any
from datetime import datetime
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, Field

from app.database.connection import get_db_connection

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/projects", tags=["Projects"])

class ProjectCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    description: Optional[str] = ""
    custom_instructions: Optional[str] = ""
    default_model: Optional[str] = "Qwen/Qwen2.5-0.5B-Instruct"
    default_mode: Optional[str] = "balanced"

class ProjectUpdateRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    custom_instructions: Optional[str] = None
    default_model: Optional[str] = None
    default_mode: Optional[str] = None

@router.get("", response_model=List[Dict[str, Any]])
def list_projects():
    """Lists all project workspaces with conversation and memory counts."""
    conn = get_db_connection()
    projects = conn.execute("SELECT * FROM projects ORDER BY created_at ASC").fetchall()
    
    results = []
    for p in projects:
        p_id = p["id"]
        conv_cnt = conn.execute(
            "SELECT COUNT(*) FROM conversations WHERE project_id = ?", (p_id,)
        ).fetchone()[0]
        mem_cnt = conn.execute(
            "SELECT COUNT(*) FROM memories WHERE project_id = ?", (p_id,)
        ).fetchone()[0]

        results.append({
            "id": p["id"],
            "name": p["name"],
            "description": p["description"] or "",
            "custom_instructions": p["custom_instructions"] or "",
            "default_model": p["default_model"] or "Qwen/Qwen2.5-0.5B-Instruct",
            "default_mode": p["default_mode"] or "balanced",
            "created_at": p["created_at"],
            "updated_at": p["updated_at"],
            "conversations_count": conv_cnt,
            "memories_count": mem_cnt
        })
    conn.close()
    return results

@router.post("", response_model=Dict[str, Any])
def create_project(req: ProjectCreateRequest):
    """Creates a new dedicated project workspace."""
    proj_id = f"proj_{uuid.uuid4().hex[:10]}"
    now = datetime.now().isoformat()
    conn = get_db_connection()
    conn.execute("""
        INSERT INTO projects (id, name, description, custom_instructions, default_model, default_mode, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    """, (
        proj_id,
        req.name.strip(),
        req.description.strip() if req.description else "",
        req.custom_instructions.strip() if req.custom_instructions else "",
        req.default_model or "Qwen/Qwen2.5-0.5B-Instruct",
        req.default_mode or "balanced",
        now,
        now
    ))
    conn.commit()
    conn.close()

    return {
        "id": proj_id,
        "name": req.name.strip(),
        "description": req.description or "",
        "custom_instructions": req.custom_instructions or "",
        "default_model": req.default_model or "Qwen/Qwen2.5-0.5B-Instruct",
        "default_mode": req.default_mode or "balanced",
        "created_at": now,
        "updated_at": now,
        "conversations_count": 0,
        "memories_count": 0
    }

@router.get("/{project_id}", response_model=Dict[str, Any])
def get_project(project_id: str):
    """Gets details of a specific project workspace."""
    conn = get_db_connection()
    p = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not p:
        conn.close()
        raise HTTPException(status_code=404, detail="Project not found")

    conv_rows = conn.execute("""
        SELECT id, title, model_name, updated_at FROM conversations 
        WHERE project_id = ? 
        ORDER BY updated_at DESC
    """, (project_id,)).fetchall()

    mem_cnt = conn.execute("SELECT COUNT(*) FROM memories WHERE project_id = ?", (project_id,)).fetchone()[0]
    conn.close()

    return {
        "id": p["id"],
        "name": p["name"],
        "description": p["description"] or "",
        "custom_instructions": p["custom_instructions"] or "",
        "default_model": p["default_model"] or "Qwen/Qwen2.5-0.5B-Instruct",
        "default_mode": p["default_mode"] or "balanced",
        "created_at": p["created_at"],
        "updated_at": p["updated_at"],
        "conversations_count": len(conv_rows),
        "memories_count": mem_cnt,
        "conversations": [dict(c) for c in conv_rows]
    }

@router.patch("/{project_id}", response_model=Dict[str, Any])
def update_project(project_id: str, req: ProjectUpdateRequest):
    """Updates settings or instructions of a project workspace."""
    conn = get_db_connection()
    p = conn.execute("SELECT * FROM projects WHERE id = ?", (project_id,)).fetchone()
    if not p:
        conn.close()
        raise HTTPException(status_code=404, detail="Project not found")

    now = datetime.now().isoformat()
    new_name = req.name if req.name is not None else p["name"]
    new_desc = req.description if req.description is not None else p["description"]
    new_inst = req.custom_instructions if req.custom_instructions is not None else p["custom_instructions"]
    new_model = req.default_model if req.default_model is not None else p["default_model"]
    new_mode = req.default_mode if req.default_mode is not None else p["default_mode"]

    conn.execute("""
        UPDATE projects SET
            name = ?,
            description = ?,
            custom_instructions = ?,
            default_model = ?,
            default_mode = ?,
            updated_at = ?
        WHERE id = ?
    """, (new_name, new_desc, new_inst, new_model, new_mode, now, project_id))
    conn.commit()
    conn.close()

    return {
        "id": project_id,
        "name": new_name,
        "description": new_desc,
        "custom_instructions": new_inst,
        "default_model": new_model,
        "default_mode": new_mode,
        "updated_at": now
    }

@router.delete("/{project_id}")
def delete_project(project_id: str):
    """Deletes a custom project workspace (default workspace cannot be deleted)."""
    if project_id == "proj_default":
        raise HTTPException(status_code=400, detail="Cannot delete default workspace")

    conn = get_db_connection()
    # Reassign conversations in this project to proj_default
    conn.execute("UPDATE conversations SET project_id = 'proj_default' WHERE project_id = ?", (project_id,))
    # Delete memories belonging to this project
    conn.execute("DELETE FROM memories WHERE project_id = ?", (project_id,))
    # Delete the project
    conn.execute("DELETE FROM projects WHERE id = ?", (project_id,))
    conn.commit()
    conn.close()

    return {"success": True, "deleted_id": project_id}
