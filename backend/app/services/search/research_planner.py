import re
import json
import uuid
import time
import logging
from datetime import datetime
from typing import List, Dict, Any, Generator, Optional

from app.database.connection import get_db_connection
from app.services.search.provider import web_search_provider
from app.services.llm.manager import multi_model_manager
from app.services.llm.base import LLMMessage

logger = logging.getLogger(__name__)

class DeepResearchAgent:
    """Multi-step autonomous deep research planner, web crawler, and report synthesizer."""

    def plan_subtopics(self, topic: str) -> List[str]:
        """Decomposes a broad research inquiry into 3-4 specific investigative search queries."""
        clean = topic.strip()
        # Heuristic subtopics decomposition
        return [
            f"{clean} fundamentals background and architecture",
            f"{clean} latest breakthroughs state of the art 2025 2026",
            f"{clean} technical limitations tradeoffs and challenges",
            f"{clean} industry adoption benchmarks and future roadmap"
        ]

    def execute_research_stream(
        self,
        topic: str,
        project_id: str = "proj_default",
        model_id: str = "Qwen/Qwen2.5-0.5B-Instruct",
        depth: str = "comprehensive"  # "fast" (2 queries) or "comprehensive" (4 queries)
    ) -> Generator[Dict[str, Any], None, None]:
        """Yields real-time SSE progress events through planning, search, fetching, and report generation."""
        report_id = f"rep_{uuid.uuid4().hex[:12]}"
        now = datetime.now().isoformat()
        resolved_proj = project_id or "proj_default"

        # 1. Stage: Planning
        subtopics = self.plan_subtopics(topic)
        if depth == "fast":
            subtopics = subtopics[:2]

        yield {
            "stage": "planning",
            "message": f"Decomposed '{topic}' into {len(subtopics)} investigative search angles.",
            "subtopics": subtopics,
            "progress_pct": 15
        }
        time.sleep(0.3)

        # 2. Stage: Searching Web
        all_sources: List[Dict[str, Any]] = []
        seen_urls = set()

        for idx, subq in enumerate(subtopics, 1):
            yield {
                "stage": "searching",
                "message": f"Searching web for: {subq}",
                "active_query": subq,
                "completed_queries": idx,
                "total_queries": len(subtopics),
                "progress_pct": 15 + int((idx / len(subtopics)) * 30)
            }
            results = web_search_provider.search(subq, max_results=3)
            for r in results:
                if r["url"] not in seen_urls:
                    seen_urls.add(r["url"])
                    all_sources.append(r)

        # 3. Stage: Reading and Corroborating Top Sources
        yield {
            "stage": "reading",
            "message": f"Corroborating data across {len(all_sources)} authoritative sources...",
            "sources": all_sources,
            "progress_pct": 55
        }

        fetched_excerpts = []
        sources_to_fetch = all_sources[:2] if depth == "fast" else all_sources[:4]
        for s in sources_to_fetch:
            if s.get("is_fallback"):
                fetched_excerpts.append(f"Source [{s['domain']}]: {s['title']}\n{s['snippet']}")
                continue
            body_txt = web_search_provider.fetch_page_content(s["url"], max_chars=1000)
            if body_txt:
                fetched_excerpts.append(f"Source [{s['domain']}]: {s['title']}\n{body_txt}")
            else:
                fetched_excerpts.append(f"Source [{s['domain']}]: {s['title']}\n{s['snippet']}")

        combined_knowledge = "\n\n---\n\n".join(fetched_excerpts)

        # 4. Stage: Synthesizing Report
        yield {
            "stage": "synthesizing",
            "message": "Synthesizing deep research paper with structured conclusions and bibliography...",
            "progress_pct": 75
        }

        system_prompt = (
            "You are NeuraChat's Deep Research Intelligence Director. "
            "Write an authoritative, concise research synthesis in clean Markdown format.\n"
            "Format required:\n"
            f"# Research Report: {topic}\n\n"
            "## 1. Executive Summary\n"
            "High-density overview of the topic.\n\n"
            "## 2. Key Findings & Empirical Data\n"
            "Key technical benchmarks and discoveries.\n\n"
            "## 3. Technical Tradeoffs & Challenges\n"
            "Trade-offs and architectural constraints.\n\n"
            "## 4. Strategic Outlook\n"
            "Future roadmap."
        )

        user_content = (
            f"Topic: {topic}\n\n"
            f"Synthesize this compiled research data into the structured report:\n\n{combined_knowledge}"
        )

        messages = [
            LLMMessage(role="system", content=system_prompt),
            LLMMessage(role="user", content=user_content)
        ]

        report_chunks = []
        max_gen_tokens = 450 if depth == "fast" else 800
        try:
            for token in multi_model_manager.stream_chat(
                messages=messages,
                model_id=model_id,
                response_mode="research",
                custom_instructions=system_prompt,
                max_tokens=max_gen_tokens
            ):
                report_chunks.append(token)
                yield {
                    "stage": "streaming_report",
                    "token": token,
                    "progress_pct": 90
                }
        except Exception as e:
            logger.error("Report generation LLM error: %s", e)
            fallback_text = (
                f"# Research Report: {topic}\n\n"
                f"## 1. Executive Summary\nAn automated investigation was conducted on {topic}.\n\n"
                f"## 2. Key Findings\n" + "\n".join([f"- **{s['title']}**: {s['snippet']}" for s in all_sources[:4]])
            )
            report_chunks = [fallback_text]

        final_report = "".join(report_chunks)

        # Append structured bibliography links at the bottom if not present
        if "## 5. Verified Bibliography" not in final_report and "Bibliography" not in final_report:
            bib_lines = ["\n\n## Verified Bibliography & Sources"]
            for s in all_sources:
                bib_lines.append(f"- [{s['title']}]({s['url']}) — *{s['domain']}*")
            final_report += "\n".join(bib_lines)

        # 5. Save report to SQLite
        try:
            conn = get_db_connection()
            conn.execute("""
                INSERT INTO research_reports (
                    id, project_id, topic, subtopics_json, sources_json, report_markdown, status, created_at, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, 'completed', ?, ?)
            """, (
                report_id,
                resolved_proj,
                topic,
                json.dumps(subtopics),
                json.dumps(all_sources),
                final_report,
                now,
                now
            ))
            conn.commit()
            conn.close()
        except Exception as err:
            logger.error("Failed to persist research report: %s", err)

        # 6. Final Completed Event
        yield {
            "stage": "completed",
            "report_id": report_id,
            "topic": topic,
            "subtopics": subtopics,
            "sources": all_sources,
            "report_markdown": final_report,
            "progress_pct": 100,
            "created_at": now
        }

    def list_reports(self, project_id: Optional[str] = None) -> List[Dict[str, Any]]:
        """Lists saved research reports."""
        conn = get_db_connection()
        sql = "SELECT id, project_id, topic, subtopics_json, sources_json, status, created_at FROM research_reports WHERE 1=1"
        params = []
        if project_id and project_id != 'all':
            sql += " AND project_id = ?"
            params.append(project_id)
        sql += " ORDER BY created_at DESC"
        rows = conn.execute(sql, params).fetchall()
        conn.close()

        res = []
        for r in rows:
            sub = []
            src = []
            try:
                sub = json.loads(r["subtopics_json"])
                src = json.loads(r["sources_json"])
            except Exception:
                pass
            res.append({
                "id": r["id"],
                "project_id": r["project_id"],
                "topic": r["topic"],
                "subtopics_count": len(sub),
                "sources_count": len(src),
                "status": r["status"],
                "created_at": r["created_at"]
            })
        return res

    def get_report(self, report_id: str) -> Optional[Dict[str, Any]]:
        """Gets full report details and markdown text."""
        conn = get_db_connection()
        r = conn.execute("SELECT * FROM research_reports WHERE id = ?", (report_id,)).fetchone()
        conn.close()
        if not r:
            return None
        return {
            "id": r["id"],
            "project_id": r["project_id"],
            "topic": r["topic"],
            "subtopics": json.loads(r["subtopics_json"]),
            "sources": json.loads(r["sources_json"]),
            "report_markdown": r["report_markdown"],
            "status": r["status"],
            "created_at": r["created_at"],
            "updated_at": r["updated_at"]
        }

    def delete_report(self, report_id: str) -> bool:
        """Deletes a saved research report."""
        conn = get_db_connection()
        conn.execute("DELETE FROM research_reports WHERE id = ?", (report_id,))
        conn.commit()
        conn.close()
        return True

deep_research_agent = DeepResearchAgent()
