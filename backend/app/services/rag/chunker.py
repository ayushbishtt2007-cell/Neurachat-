import re
from typing import List, Dict, Any, Optional
from app.services.rag.embeddings import embedding_service

class SemanticChunker:
    """Header-aware and page-aware chunker with overlap and vector embedding generation."""

    def __init__(self, target_chunk_size: int = 500, overlap_size: int = 100):
        self.chunk_size = target_chunk_size
        self.overlap = overlap_size

    def chunk_document(
        self,
        full_text: str,
        pages: Optional[List[Dict[str, Any]]] = None
    ) -> List[Dict[str, Any]]:
        """Chunks a document into semantically cohesive, header-tagged passages with embeddings."""
        chunks: List[Dict[str, Any]] = []

        # Case 1: Page-aware (e.g. PDF documents with page entries)
        if pages and len(pages) > 1:
            chunk_idx = 0
            for page_entry in pages:
                page_num = page_entry.get("page_number", 1)
                page_text = page_entry.get("text", "").strip()
                if not page_text:
                    continue

                page_chunks = self._chunk_text_block(page_text, page_number=page_num, start_index=chunk_idx)
                for c in page_chunks:
                    c["embedding"] = embedding_service.embed_text(c["content"])
                    chunks.append(c)
                chunk_idx += len(page_chunks)
            return chunks

        # Case 2: Unified document (Markdown, DOCX, Code, TXT)
        raw_chunks = self._chunk_text_block(full_text, page_number=1, start_index=0)
        for c in raw_chunks:
            c["embedding"] = embedding_service.embed_text(c["content"])
            chunks.append(c)

        return chunks

    def _chunk_text_block(
        self,
        text: str,
        page_number: int = 1,
        start_index: int = 0
    ) -> List[Dict[str, Any]]:
        """Splits a single block of text honoring paragraph breaks and headers."""
        if not text or len(text.strip()) == 0:
            return []

        # Detect headers across lines
        lines = text.splitlines()
        paragraphs: List[Dict[str, str]] = []
        current_header = "General"
        current_para: List[str] = []

        for line in lines:
            trimmed = line.strip()
            # Markdown header detection
            if trimmed.startswith('#'):
                if current_para:
                    paragraphs.append({"header": current_header, "text": " ".join(current_para)})
                    current_para = []
                current_header = trimmed.lstrip('#').strip()
            # Code def / class detection
            elif re.match(r'^(?:def|class|async def|export (?:default )?(?:function|class))\s+([a-zA-Z0-9_]+)', trimmed):
                match = re.match(r'^(?:def|class|async def|export (?:default )?(?:function|class))\s+([a-zA-Z0-9_]+)', trimmed)
                if current_para:
                    paragraphs.append({"header": current_header, "text": " ".join(current_para)})
                    current_para = []
                if match:
                    current_header = f"Code: {match.group(1)}"
            elif not trimmed:
                if current_para:
                    paragraphs.append({"header": current_header, "text": " ".join(current_para)})
                    current_para = []
            else:
                current_para.append(trimmed)

        if current_para:
            paragraphs.append({"header": current_header, "text": " ".join(current_para)})

        # Now group paragraphs into chunks of ~chunk_size with overlap
        chunks: List[Dict[str, Any]] = []
        current_chunk_words: List[str] = []
        current_chunk_header = "General"
        current_length = 0
        chunk_counter = start_index

        for para in paragraphs:
            para_text = para["text"]
            para_header = para["header"]
            words = para_text.split()

            if current_length + len(para_text) > self.chunk_size and current_chunk_words:
                chunk_str = " ".join(current_chunk_words).strip()
                if chunk_str:
                    chunks.append({
                        "chunk_index": chunk_counter,
                        "page_number": page_number,
                        "section_header": current_chunk_header,
                        "content": chunk_str,
                        "token_count_est": max(1, len(chunk_str) // 4)
                    })
                    chunk_counter += 1

                # Keep overlap from the end
                overlap_words = current_chunk_words[-max(1, self.overlap // 6):] if len(current_chunk_words) > 10 else []
                current_chunk_words = list(overlap_words)
                current_length = sum(len(w) + 1 for w in current_chunk_words)

            current_chunk_words.extend(words)
            current_length += len(para_text)
            current_chunk_header = para_header

        # Flush remainder
        if current_chunk_words:
            chunk_str = " ".join(current_chunk_words).strip()
            if chunk_str:
                chunks.append({
                    "chunk_index": chunk_counter,
                    "page_number": page_number,
                    "section_header": current_chunk_header,
                    "content": chunk_str,
                    "token_count_est": max(1, len(chunk_str) // 4)
                })

        return chunks

semantic_chunker = SemanticChunker(target_chunk_size=500, overlap_size=100)
