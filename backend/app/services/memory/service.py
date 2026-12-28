import re
import uuid
import logging
from typing import List, Dict, Any, Optional
from datetime import datetime

from app.database.connection import get_db_connection

logger = logging.getLogger(__name__)

# Disallowed patterns to ensure privacy safety (never store credentials, API keys, passwords, credit cards)
SENSITIVE_PATTERNS = [
    re.compile(r'\b(?:\d{4}[ -]?){3}\d{4}\b'), # Credit card
    re.compile(r'password\s*[:=]\s*\S+', re.IGNORECASE),
    re.compile(r'api[_-]?key\s*[:=]\s*\S+', re.IGNORECASE),
    re.compile(r'secret\s*[:=]\s*\S+', re.IGNORECASE),
    re.compile(r'bearer\s+[a-zA-Z0-9_\-\.]+', re.IGNORECASE)
]

MEMORY_EXTRACTION_RULES = [
    # Preferred coding languages / frameworks
    (
        re.compile(r'\b(?:i (?:use|code in|program in|develop with|prefer))\s+([a-zA-Z0-9#+.\s]{2,25})\b', re.IGNORECASE),
        "coding_style",
        "Preferred Language/Tech",
        0.8
    ),
    # Explicit "remember that" / "keep in mind"
    (
        re.compile(r'\b(?:remember that|please remember|don\'t forget that|keep in mind that)\s+(.+?)(?:\.|$)', re.IGNORECASE),
        "instruction",
        "User Custom Directive",
        0.9
    ),
    # User Preferences
    (
        re.compile(r'\b(?:i (?:prefer|like|want)\s+(?:responses? to be|answers? to be|you to be))\s+(.+?)(?:\.|$)', re.IGNORECASE),
        "user_preference",
        "Response Preference",
        0.85
    ),
    # Project info
    (
        re.compile(r'\b(?:my project is (?:called|named)|working on (?:a|an)?)\s+([a-zA-Z0-9\s\-_.]{3,35})\b', re.IGNORECASE),
        "project_info",
        "Active Project Info",
        0.75
    ),
    # Important fact / Personal role
    (
        re.compile(r'\b(?:i am (?:a|an))\s+([a-zA-Z0-9\s]{3,30})(?:developer|engineer|designer|researcher|student|analyst|founder|manager)\b', re.IGNORECASE),
        "important_fact",
        "User Professional Role",
        0.8
    )
]

class MemoryService:
    """Manages persistent cross-conversation AI memory, importance scoring, retrieval, and conflict resolution."""

    def save_or_update_memory(
        self,
        category: str,
        topic: str,
        content: str,
        importance_score: float = 0.5,
        project_id: Optional[str] = None,
        source_conversation_id: Optional[str] = None,
        is_pinned: bool = False
    ) -> Dict[str, Any]:
        """Saves a memory or updates an existing memory if matching the same topic/category."""
        # Privacy check: skip sensitive data
        for pat in SENSITIVE_PATTERNS:
            if pat.search(content):
                logger.warning("Memory rejected: matches sensitive privacy pattern.")
                return {"rejected": True, "reason": "Sensitive information detected"}

        clean_topic = topic.strip()[:60]
        clean_content = content.strip()
        if not clean_content:
            return {"rejected": True, "reason": "Empty content"}

        conn = get_db_connection()
        now = datetime.now().isoformat()

        # Conflict resolution: check if a memory on this exact topic already exists in the same scope
        if project_id:
            query = "SELECT id, content FROM memories WHERE category = ? AND topic = ? AND project_id = ?"
            params = (category, clean_topic, project_id)
        else:
            query = "SELECT id, content FROM memories WHERE category = ? AND topic = ? AND project_id IS NULL"
            params = (category, clean_topic)
        existing = conn.execute(query, params).fetchone()

        if existing:
            # Update existing memory with fresh content
            mem_id = existing["id"]
            conn.execute("""
                UPDATE memories SET 
                    content = ?, 
                    importance_score = MAX(importance_score, ?), 
                    updated_at = ?,
                    source_conversation_id = COALESCE(?, source_conversation_id)
                WHERE id = ?
            """, (clean_content, importance_score, now, source_conversation_id, mem_id))
            conn.commit()
            conn.close()
            logger.info("Updated existing persistent memory: %s -> %s", clean_topic, clean_content[:40])
            return {"id": mem_id, "action": "updated", "topic": clean_topic}
        else:
            # Insert new memory
            mem_id = f"mem_{uuid.uuid4().hex[:12]}"
            conn.execute("""
                INSERT INTO memories (id, project_id, category, topic, content, importance_score, source_conversation_id, is_pinned, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (mem_id, project_id, category, clean_topic, clean_content, importance_score, source_conversation_id, 1 if is_pinned else 0, now, now))
            conn.commit()
            conn.close()
            logger.info("Created new persistent memory: %s -> %s", clean_topic, clean_content[:40])
            return {"id": mem_id, "action": "created", "topic": clean_topic}

    def extract_and_store_from_conversation(
        self,
        user_message: str,
        project_id: Optional[str] = None,
        conversation_id: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """Scans user messages for declared preferences, constraints, facts, and instructions."""
        extracted: List[Dict[str, Any]] = []
        if not user_message or len(user_message.strip()) < 8:
            return extracted

        for pattern, category, default_topic, score in MEMORY_EXTRACTION_RULES:
            match = pattern.search(user_message)
            if match:
                captured = match.group(1).strip()
                if captured and len(captured) >= 3 and not any(p.search(captured) for p in SENSITIVE_PATTERNS):
                    topic = default_topic
                    res = self.save_or_update_memory(
                        category=category,
                        topic=topic,
                        content=captured,
                        importance_score=score,
                        project_id=project_id,
                        source_conversation_id=conversation_id
                    )
                    if not res.get("rejected"):
                        extracted.append(res)
        return extracted

    def retrieve_relevant_memories(
        self,
        query: str,
        project_id: Optional[str] = None,
        limit: int = 6
    ) -> List[Dict[str, Any]]:
        """Retrieves persistent memories relevant to the user query and active project scope."""
        conn = get_db_connection()
        # Fetch pinned memories + project and global memories
        db_rows = conn.execute("""
            SELECT * FROM memories
            WHERE (project_id IS NULL OR project_id = ?)
            ORDER BY is_pinned DESC, importance_score DESC, updated_at DESC
        """, (project_id,)).fetchall()
        conn.close()

        if not db_rows:
            return []

        all_memories = [dict(r) for r in db_rows]

        # Always include pinned memories (up to 3)
        pinned = [m for m in all_memories if m["is_pinned"]]
        unpinned = [m for m in all_memories if not m["is_pinned"]]

        # Simple semantic keyword scoring against user query
        query_words = set(re.findall(r'\b[a-zA-Z0-9]{3,}\b', query.lower()))
        scored_memories = []

        for m in unpinned:
            score = m["importance_score"]
            mem_text = f"{m['topic']} {m['content']} {m['category']}".lower()
            matching_words = sum(1 for w in query_words if w in mem_text)
            if matching_words > 0:
                score += matching_words * 0.4
            scored_memories.append((score, m))

        scored_memories.sort(key=lambda x: x[0], reverse=True)
        top_unpinned = [m for _, m in scored_memories[:max(1, limit - len(pinned))]]

        return pinned + top_unpinned

    def list_memories(
        self,
        category: Optional[str] = None,
        project_id: Optional[str] = None,
        search: Optional[str] = None
    ) -> List[Dict[str, Any]]:
        """Returns memories filtered by category, project, or keyword search."""
        conn = get_db_connection()
        query = "SELECT * FROM memories WHERE 1=1"
        params: List[Any] = []

        if category and isinstance(category, str) and category != 'all':
            query += " AND category = ?"
            params.append(category)

        if project_id and isinstance(project_id, str) and project_id != 'all':
            query += " AND project_id = ?"
            params.append(project_id)

        if search and isinstance(search, str) and search.strip():
            query += " AND (topic LIKE ? OR content LIKE ?)"
            term = f"%{search.strip()}%"
            params.extend([term, term])

        query += " ORDER BY is_pinned DESC, importance_score DESC, updated_at DESC"
        rows = conn.execute(query, params).fetchall()
        conn.close()
        return [dict(r) for r in rows]

    def update_memory(
        self,
        memory_id: str,
        content: str,
        topic: Optional[str] = None,
        importance_score: Optional[float] = None,
        is_pinned: Optional[bool] = None
    ) -> Dict[str, Any]:
        """Edits an existing memory."""
        conn = get_db_connection()
        mem = conn.execute("SELECT * FROM memories WHERE id = ?", (memory_id,)).fetchone()
        if not mem:
            conn.close()
            return {"error": "Memory not found"}

        now = datetime.now().isoformat()
        new_topic = topic if topic is not None else mem["topic"]
        new_score = importance_score if importance_score is not None else mem["importance_score"]
        new_pinned = (1 if is_pinned else 0) if is_pinned is not None else mem["is_pinned"]

        conn.execute("""
            UPDATE memories SET
                topic = ?,
                content = ?,
                importance_score = ?,
                is_pinned = ?,
                updated_at = ?
            WHERE id = ?
        """, (new_topic, content, new_score, new_pinned, now, memory_id))
        conn.commit()
        conn.close()
        return {"success": True, "id": memory_id}

    def delete_memory(self, memory_id: str) -> bool:
        """Deletes a memory record."""
        conn = get_db_connection()
        conn.execute("DELETE FROM memories WHERE id = ?", (memory_id,))
        conn.commit()
        conn.close()
        return True

    def clear_memories(self, category: Optional[str] = None, project_id: Optional[str] = None) -> int:
        """Clears memories matching the given filter."""
        conn = get_db_connection()
        query = "DELETE FROM memories WHERE is_pinned = 0"
        params: List[Any] = []
        if category and category != 'all':
            query += " AND category = ?"
            params.append(category)
        if project_id and project_id != 'all':
            query += " AND project_id = ?"
            params.append(project_id)

        cur = conn.cursor()
        cur.execute(query, params)
        deleted = cur.rowcount
        conn.commit()
        conn.close()
        return deleted

memory_service = MemoryService()
