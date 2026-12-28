from typing import Any, Dict
from app.services.tools.base import BaseTool
from app.services.rag.engine import rag_engine

class DocReaderTool(BaseTool):
    """
    Retrieves relevant passages and citations from uploaded documents in the active project workspace.
    """

    def __init__(self):
        super().__init__(
            name="document_reader",
            description="Searches indexed project knowledge base documents (PDF, DOCX, Code, CSV, Markdown, etc.) using hybrid dense-vector and keyword semantic search.",
            category="documents",
            parameters_schema={
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "The search query or question to answer from project documents."
                    },
                    "project_id": {
                        "type": "string",
                        "description": "Optional project identifier to restrict search to. Defaults to 'proj_default'.",
                        "default": "proj_default"
                    },
                    "top_k": {
                        "type": "integer",
                        "description": "Number of top matching excerpts to retrieve (default 3, max 6).",
                        "default": 3
                    }
                },
                "required": ["query"]
            },
            requires_approval=False,
            source="builtin"
        )

    async def execute(self, params: Dict[str, Any]) -> Dict[str, Any]:
        query = str(params.get("query", "")).strip()
        project_id = str(params.get("project_id", "proj_default")).strip() or "proj_default"
        top_k = int(params.get("top_k", 3))
        top_k = max(1, min(6, top_k))

        if not query:
            return {"status": "error", "error": "Missing 'query' parameter."}

        try:
            chunks = rag_engine.search(
                query=query,
                project_id=project_id,
                top_k=top_k
            )

            if not chunks:
                return {
                    "status": "success",
                    "query": query,
                    "project_id": project_id,
                    "count": 0,
                    "message": "No relevant document passages found for the given query.",
                    "results": []
                }

            results = []
            for c in chunks:
                results.append({
                    "filename": c.get("filename"),
                    "page": c.get("page_number", 1),
                    "section": c.get("section_header", ""),
                    "score": c.get("score", 0.0),
                    "excerpt": c.get("content", "")
                })

            return {
                "status": "success",
                "query": query,
                "project_id": project_id,
                "count": len(results),
                "results": results
            }
        except Exception as e:
            return {
                "status": "error",
                "query": query,
                "error": f"Document search failed: {str(e)}"
            }
