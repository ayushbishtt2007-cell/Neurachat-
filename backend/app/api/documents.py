import io
import uuid
import base64
import logging
from typing import Optional, List, Dict, Any
from fastapi import APIRouter, UploadFile, File, Form, HTTPException, Query
from pydantic import BaseModel, Field

from app.services.rag.engine import rag_engine

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/documents", tags=["Documents"])

# In-memory document storage cache for quick retrieval during ephemeral session attachments
uploaded_documents: Dict[str, Any] = {}

class DocumentResponse(BaseModel):
    doc_id: str
    filename: str
    file_type: str = "text"
    file_size_kb: float
    char_count: int
    total_chunks: int = 1
    preview: str
    content: str
    project_id: str = "proj_default"
    is_image: bool = False
    image_data_url: Optional[str] = None

class DocumentSearchRequest(BaseModel):
    query: str
    project_id: Optional[str] = None
    document_id: Optional[str] = None
    top_k: int = 5

class DocumentCompareRequest(BaseModel):
    doc_id_1: str
    doc_id_2: str

@router.get("", response_model=List[Dict[str, Any]])
def list_documents(
    project_id: Optional[str] = Query(None),
    search: Optional[str] = Query(None)
):
    """Lists indexed documents in the library filtered by project or keyword search."""
    return rag_engine.list_documents(project_id=project_id, search=search)

@router.post("/upload", response_model=DocumentResponse)
async def upload_document(
    file: UploadFile = File(...),
    project_id: Optional[str] = Form("proj_default")
):
    """Uploads, parses, semantically chunks, and indexes documents (PDF, DOCX, TXT, CSV, Code, ZIP, Images)."""
    filename = file.filename or "uploaded_file"
    ext = filename.split(".")[-1].lower() if "." in filename else ""

    image_exts = ["png", "jpg", "jpeg", "webp", "gif", "bmp", "svg"]
    file_bytes = await file.read()
    file_size_kb = round(len(file_bytes) / 1024, 2)
    is_image = ext in image_exts
    image_data_url = None

    if is_image:
        mime = "image/svg+xml" if ext == "svg" else ("image/jpeg" if ext in ["jpg", "jpeg"] else f"image/{ext}")
        b64_str = base64.b64encode(file_bytes).decode("utf-8")
        image_data_url = f"data:{mime};base64,{b64_str}"

    try:
        # Ingest into persistent vector RAG engine
        resolved_proj = project_id or "proj_default"
        res = rag_engine.ingest_document(
            file_bytes=file_bytes,
            filename=filename,
            project_id=resolved_proj
        )

        doc_id = res["id"]
        safe_preview = res["preview"]
        total_chunks = res["total_chunks"]

        # Cache in memory for legacy quick attachments
        uploaded_documents[doc_id] = {
            "filename": filename,
            "content": safe_preview,
            "char_count": res["char_count"],
            "is_image": is_image,
            "image_data_url": image_data_url,
            "total_chunks": total_chunks,
            "project_id": resolved_proj
        }

        return DocumentResponse(
            doc_id=doc_id,
            filename=filename,
            file_type=res["file_type"],
            file_size_kb=file_size_kb,
            char_count=res["char_count"],
            total_chunks=total_chunks,
            preview=safe_preview,
            content=safe_preview,
            project_id=resolved_proj,
            is_image=is_image,
            image_data_url=image_data_url
        )
    except Exception as e:
        logger.error("Failed to parse and index document %s: %s", filename, e)
        raise HTTPException(status_code=500, detail=f"Failed to parse and index document: {str(e)}")

@router.get("/{doc_id}")
def get_document(doc_id: str):
    """Retrieves document details and its indexed passages."""
    doc = rag_engine.get_document(doc_id)
    if doc:
        return doc
    if doc_id in uploaded_documents:
        return uploaded_documents[doc_id]
    raise HTTPException(status_code=404, detail="Document not found")

@router.delete("/{doc_id}")
def delete_document(doc_id: str):
    """Deletes document and cascades all vector chunks."""
    rag_engine.delete_document(doc_id)
    if doc_id in uploaded_documents:
        del uploaded_documents[doc_id]
    return {"success": True, "deleted_id": doc_id}

@router.post("/search")
def search_documents(req: DocumentSearchRequest):
    """Performs hybrid semantic vector and keyword search across document chunks."""
    results = rag_engine.search(
        query=req.query,
        project_id=req.project_id,
        document_id=req.document_id,
        top_k=req.top_k
    )
    return {"query": req.query, "results": results, "count": len(results)}

@router.post("/compare")
def compare_documents(req: DocumentCompareRequest):
    """Performs comparative lexical, structural, and thematic analysis between two documents."""
    res = rag_engine.compare_documents(req.doc_id_1, req.doc_id_2)
    if "error" in res:
        raise HTTPException(status_code=404, detail=res["error"])
    return res
