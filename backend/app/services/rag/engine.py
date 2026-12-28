import re
import json
import uuid
import logging
from datetime import datetime
from typing import List, Dict, Any, Optional

from app.database.connection import get_db_connection
from app.services.rag.parser import DocumentParser
from app.services.rag.chunker import semantic_chunker
from app.services.rag.embeddings import embedding_service

logger = logging.getLogger(__name__)

class RAGEngine:
    """Production-grade Document Intelligence and Vector RAG Engine."""

    def ingest_document(
        self,
        file_bytes: bytes,
        filename: str,
        project_id: str = "proj_default"
    ) -> Dict[str, Any]:
        """Parses, chunks, embeds, and indexes a multiformat document into SQLite."""
        parsed = DocumentParser.parse(file_bytes, filename)
        chunks = semantic_chunker.chunk_document(parsed["full_text"], parsed.get("pages"))

        doc_id = f"doc_{uuid.uuid4().hex[:12]}"
        now = datetime.now().isoformat()
        resolved_proj = project_id or "proj_default"

        conn = get_db_connection()
        try:
            # 1. Insert document record
            conn.execute("""
                INSERT INTO documents (
                    id, project_id, filename, file_type, file_size_kb, char_count, 
                    total_chunks, preview, content, metadata, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                doc_id,
                resolved_proj,
                filename,
                parsed["file_type"],
                parsed["metadata"]["file_size_kb"],
                parsed["char_count"],
                len(chunks),
                parsed["preview"],
                parsed["full_text"],
                json.dumps(parsed["metadata"]),
                now,
                now
            ))

            # 2. Insert chunks with embeddings
            for c in chunks:
                chk_id = f"chk_{uuid.uuid4().hex[:12]}"
                embed_json = json.dumps(c.get("embedding", []))
                conn.execute("""
                    INSERT INTO document_chunks (
                        id, document_id, project_id, chunk_index, content, 
                        section_header, page_number, token_count_est, embedding_json, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    chk_id,
                    doc_id,
                    resolved_proj,
                    c["chunk_index"],
                    c["content"],
                    c.get("section_header", "General"),
                    c.get("page_number", 1),
                    c.get("token_count_est", 50),
                    embed_json,
                    now
                ))

            conn.commit()
            logger.info("Successfully ingested document %s (%s chunks) into %s", filename, len(chunks), resolved_proj)

            return {
                "id": doc_id,
                "project_id": resolved_proj,
                "filename": filename,
                "file_type": parsed["file_type"],
                "file_size_kb": parsed["metadata"]["file_size_kb"],
                "char_count": parsed["char_count"],
                "total_chunks": len(chunks),
                "preview": parsed["preview"],
                "created_at": now
            }
        finally:
            conn.close()

    def search(
        self,
        query: str,
        project_id: Optional[str] = None,
        document_id: Optional[str] = None,
        top_k: int = 5
    ) -> List[Dict[str, Any]]:
        """Hybrid vector and keyword semantic search across document chunks."""
        if not query or not query.strip():
            return []

        query_vec = embedding_service.embed_text(query)
        query_words = set(re.findall(r'\b[a-zA-Z0-9_\-]{3,}\b', query.lower()))

        conn = get_db_connection()
        sql = """
            SELECT c.*, d.filename, d.file_type 
            FROM document_chunks c 
            JOIN documents d ON c.document_id = d.id 
            WHERE 1=1
        """
        params: List[Any] = []

        if document_id:
            sql += " AND c.document_id = ?"
            params.append(document_id)
        elif project_id and project_id != 'all':
            sql += " AND c.project_id = ?"
            params.append(project_id)

        rows = conn.execute(sql, params).fetchall()
        conn.close()

        if not rows:
            return []

        scored_results: List[Dict[str, Any]] = []

        for r in rows:
            chunk_content = r["content"]
            chunk_header = r["section_header"] or ""
            embed_raw = r["embedding_json"]

            # Dense Vector Similarity
            vector_score = 0.0
            if embed_raw:
                try:
                    c_vec = json.loads(embed_raw)
                    vector_score = max(0.0, embedding_service.cosine_similarity(query_vec, c_vec))
                except Exception:
                    vector_score = 0.0

            # Keyword / BM25-style overlap
            combined_text = f"{chunk_header} {chunk_content}".lower()
            matching_terms = sum(1 for w in query_words if w in combined_text)
            keyword_score = min(1.0, matching_terms / max(1, len(query_words)))

            # Hybrid Score (50% vector, 50% keyword)
            hybrid_score = round(0.5 * vector_score + 0.5 * keyword_score, 4)

            if hybrid_score > 0.08:  # Filter noise threshold
                scored_results.append({
                    "chunk_id": r["id"],
                    "document_id": r["document_id"],
                    "filename": r["filename"],
                    "file_type": r["file_type"],
                    "page_number": r["page_number"],
                    "section_header": chunk_header,
                    "content": chunk_content,
                    "score": hybrid_score
                })

        scored_results.sort(key=lambda x: x["score"], reverse=True)
        return scored_results[:top_k]

    def build_rag_context(
        self,
        query: str,
        project_id: Optional[str] = None,
        document_id: Optional[str] = None,
        top_k: int = 4
    ) -> Dict[str, Any]:
        """Retrieves relevant chunks and formats them into a verified reference citation block."""
        results = self.search(query=query, project_id=project_id, document_id=document_id, top_k=top_k)
        if not results:
            return {"context_text": "", "citations": []}

        citation_lines = []
        citations_payload = []

        for idx, res in enumerate(results, 1):
            doc_name = res["filename"]
            page_num = res["page_number"]
            header = res["section_header"]
            snippet = res["content"]

            ref_title = f"{doc_name} (Page {page_num}, Section: {header})" if page_num > 1 else f"{doc_name} (Section: {header})"
            citation_lines.append(f"[{idx}] Source: {ref_title}\n\"{snippet}\"")

            citations_payload.append({
                "citation_index": idx,
                "document_id": res["document_id"],
                "filename": doc_name,
                "page_number": page_num,
                "section_header": header,
                "snippet": snippet[:180] + ("..." if len(snippet) > 180 else ""),
                "score": res["score"]
            })

        formatted_block = (
            "[VERIFIED DOCUMENT CITATIONS & REFERENCE MATERIAL]\n"
            "The following verified passages have been retrieved from the document library:\n\n"
            + "\n\n".join(citation_lines)
            + "\n\nStrict Citation Requirement:\n"
            "Ground your answer directly in these references. Cite sources with [1], [2], etc., matching the numbers above. Mention the document name and page number where relevant."
        )

        return {
            "context_text": formatted_block,
            "citations": citations_payload
        }

    def compare_documents(self, doc_id_1: str, doc_id_2: str) -> Dict[str, Any]:
        """Performs structural, lexical, and thematic comparison between two documents."""
        conn = get_db_connection()
        d1 = conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id_1,)).fetchone()
        d2 = conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id_2,)).fetchone()
        conn.close()

        if not d1 or not d2:
            return {"error": "One or both documents not found"}

        text1 = d1["content"]
        text2 = d2["content"]

        words1 = set(re.findall(r'\b[a-zA-Z0-9_\-]{4,}\b', text1.lower()))
        words2 = set(re.findall(r'\b[a-zA-Z0-9_\-]{4,}\b', text2.lower()))

        common_words = list(words1.intersection(words2))[:20]
        unique_to_1 = list(words1 - words2)[:15]
        unique_to_2 = list(words2 - words1)[:15]

        # Jaccard similarity
        union_len = len(words1.union(words2))
        similarity_pct = round((len(common_words) / max(1, union_len)) * 100, 1)

        return {
            "doc1": {
                "id": d1["id"],
                "filename": d1["filename"],
                "file_type": d1["file_type"],
                "char_count": d1["char_count"],
                "total_chunks": d1["total_chunks"],
                "unique_terms_sample": unique_to_1
            },
            "doc2": {
                "id": d2["id"],
                "filename": d2["filename"],
                "file_type": d2["file_type"],
                "char_count": d2["char_count"],
                "total_chunks": d2["total_chunks"],
                "unique_terms_sample": unique_to_2
            },
            "similarity_score_pct": similarity_pct,
            "common_key_topics": common_words,
            "summary": f"Document '{d1['filename']}' ({d1['char_count']} chars) and '{d2['filename']}' ({d2['char_count']} chars) share {len(common_words)} common lexical anchors with a vocabulary overlap of {similarity_pct}%."
        }

    def list_documents(
        self,
        project_id: Optional[str] = None,
        search: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """Lists documents with chunk count and preview metadata."""
        conn = get_db_connection()
        sql = "SELECT id, project_id, filename, file_type, file_size_kb, char_count, total_chunks, preview, created_at, updated_at FROM documents WHERE 1=1"
        params: List[Any] = []

        if project_id and project_id != 'all':
            sql += " AND project_id = ?"
            params.append(project_id)

        if search and search.strip():
            sql += " AND filename LIKE ?"
            params.append(f"%{search.strip()}%")

        sql += " ORDER BY created_at DESC"
        rows = conn.execute(sql, params).fetchall()
        conn.close()
        return [dict(r) for r in rows]

    def get_document(self, doc_id: str) -> Optional[Dict[str, Any]]:
        """Fetches complete document details including its indexed chunks."""
        conn = get_db_connection()
        d = conn.execute("SELECT * FROM documents WHERE id = ?", (doc_id,)).fetchone()
        if not d:
            conn.close()
            return None

        chunks = conn.execute(
            "SELECT id, chunk_index, content, section_header, page_number, token_count_est FROM document_chunks WHERE document_id = ? ORDER BY chunk_index ASC",
            (doc_id,)
        ).fetchall()
        conn.close()

        doc_dict = dict(d)
        doc_dict["chunks"] = [dict(c) for c in chunks]
        return doc_dict

    def delete_document(self, doc_id: str) -> bool:
        """Deletes document and cascades all related chunk records."""
        conn = get_db_connection()
        conn.execute("DELETE FROM document_chunks WHERE document_id = ?", (doc_id,))
        conn.execute("DELETE FROM documents WHERE id = ?", (doc_id,))
        conn.commit()
        conn.close()
        return True

rag_engine = RAGEngine()
