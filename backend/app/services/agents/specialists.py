import json
import re
import logging
from typing import Any, Dict, List

from app.services.agents.base import AgentSpec, BaseSpecializedAgent
from app.services.tools.registry import tool_registry
from app.services.tools.mcp_client import mcp_manager
from app.services.memory.service import memory_service
from app.services.rag.engine import rag_engine
from app.services.search.provider import web_search_provider

logger = logging.getLogger(__name__)


class DomainEvidenceAgent(BaseSpecializedAgent):
    """
    Unified specialized agent runner that dispatches domain-appropriate tool & knowledge lookups
    based on the agent's spec ID, eliminating per-class boilerplate.
    """

    async def gather_domain_evidence(
        self,
        task: str,
        project_id: str,
        auto_approve_tools: bool = False
    ) -> Dict[str, Any]:
        agent_id = self.spec.id
        context_blocks: List[str] = []
        tools_used: List[Dict[str, Any]] = []

        # 1. Research & Web Agents -> Live Web Search + Optional URL Scraper
        if agent_id in ("research", "web"):
            urls = re.findall(r'https?://[^\s\)\]]+', task)
            if urls and agent_id == "web":
                scrape_res = await tool_registry.execute_tool("web_scraper", {"url": urls[0], "max_chars": 2500}, user_approved=True)
                tools_used.append({
                    "tool_name": "web_scraper",
                    "status": scrape_res.get("status"),
                    "execution_time_ms": scrape_res.get("execution_time_ms", 0)
                })
                if scrape_res.get("status") == "success":
                    r = scrape_res.get("result", {})
                    context_blocks.append(f"Scraped Page ({r.get('title', urls[0])}):\n{r.get('content', '')[:1800]}")

            search_items = web_search_provider.search(task, max_results=4)
            tools_used.append({"tool_name": "web_search", "status": "success", "count": len(search_items)})
            if search_items:
                lines = [
                    f"- [{item.get('domain')}] {item.get('title')}: {item.get('snippet')} (Source: {item.get('url')})"
                    for item in search_items
                ]
                context_blocks.append("Web Search Findings:\n" + "\n".join(lines))

        # 2. Mathematics Agent -> Safe Calculator & Python Math Verification
        elif agent_id == "mathematics":
            math_matches = re.findall(r'(?:sqrt|sin|cos|tan|log|pow|factorial|\d)\s*[\d\w\+\-\*\/\^\(\)\.,\s]{2,40}', task)
            if math_matches:
                expr = math_matches[0].strip().rstrip('?.!,')
                if any(op in expr for op in ['+', '-', '*', '/', '^', 'sqrt', 'sin', 'cos', 'log', 'factorial']):
                    calc_res = await tool_registry.execute_tool("calculator", {"expression": expr}, user_approved=True)
                    tools_used.append({
                        "tool_name": "calculator",
                        "status": calc_res.get("status"),
                        "execution_time_ms": calc_res.get("execution_time_ms", 0),
                        "result": calc_res.get("result")
                    })
                    if calc_res.get("status") == "success":
                        context_blocks.append(f"Verified Calculator Output for `{expr}`: {calc_res['result'].get('formatted')}")

        # 3. Document & Data Analyst Agents -> Hybrid Vector RAG Search + Live Analytics Datasets
        elif agent_id in ("document", "data_analyst"):
            if agent_id == "data_analyst":
                try:
                    from app.services.data_analysis.analyzer import data_analysis_service
                    ds_list = data_analysis_service.list_datasets(project_id=project_id)
                    if ds_list:
                        prof = data_analysis_service.get_dataset_profile(ds_list[0]["id"])
                        if prof:
                            ds_report = data_analysis_service.generate_markdown_report(ds_list[0]["id"])
                            context_blocks.append(f"Active Analytics Dataset Summary:\n{ds_report[:1800]}")
                            tools_used.append({"tool_name": "data_analysis_profiler", "status": "success"})
                except Exception as e:
                    logger.warning("Data Analyst dataset lookup skipped: %s", e)

            doc_res = await tool_registry.execute_tool(
                "document_reader",
                {"query": task, "project_id": project_id, "top_k": 4},
                user_approved=True
            )
            tools_used.append({
                "tool_name": "document_reader",
                "status": doc_res.get("status"),
                "execution_time_ms": doc_res.get("execution_time_ms", 0)
            })
            results = (doc_res.get("result") or {}).get("results", [])
            if results:
                doc_lines = [
                    f"[{idx+1}] {r.get('filename')} (Page {r.get('page', 1)}): {r.get('excerpt', '')[:600]}"
                    for idx, r in enumerate(results)
                ]
                context_blocks.append("Retrieved Project Documents:\n" + "\n\n".join(doc_lines))
            elif not context_blocks:
                context_blocks.append("Note: No matching uploaded datasets or documents were found in the active project library.")

        # 4. Coding Agent -> Project Code Context + Optional Python Sandbox Verification
        elif agent_id == "coding":
            rag_ctx = rag_engine.build_rag_context(query=task, project_id=project_id, top_k=2)
            if rag_ctx.get("context_text"):
                context_blocks.append(rag_ctx["context_text"])
                tools_used.append({"tool_name": "document_reader", "status": "success"})

            code_blocks = re.findall(r'```python\s*(.*?)```', task, re.DOTALL)
            if code_blocks:
                py_res = await tool_registry.execute_tool("python_sandbox", {"code": code_blocks[0]}, user_approved=True)
                tools_used.append({
                    "tool_name": "python_sandbox",
                    "status": py_res.get("status"),
                    "execution_time_ms": py_res.get("execution_time_ms", 0)
                })
                context_blocks.append(f"Sandboxed Python Execution Output:\n{json.dumps(py_res.get('result', {}), indent=2)}")

        # 5. System Agent -> Active Tools, MCP Servers & Permission-Gated Execution
        elif agent_id == "system":
            clock_res = await tool_registry.execute_tool("system_clock", {"action": "current_time"}, user_approved=True)
            tools_used.append({"tool_name": "system_clock", "status": clock_res.get("status")})

            servers = mcp_manager.get_all_servers()
            all_tools = tool_registry.list_tools()

            # Check if task explicitly names an MCP tool requiring approval
            mcp_tool_match = next((t for t in all_tools if t["name"] in task and t.get("requires_approval")), None)
            if mcp_tool_match and not auto_approve_tools:
                return {
                    "context_blocks": context_blocks,
                    "tools_used": tools_used + [{"tool_name": mcp_tool_match["name"], "status": "approval_required"}],
                    "awaiting_approval": True,
                    "approval_message": (
                        f"System Agent paused: Executing external MCP tool `{mcp_tool_match['name']}` "
                        "requires explicit user approval. Enable 'Auto-Approve MCP Tools' or execute in MCP Connections."
                    )
                }

            context_blocks.append(
                "System Environment & MCP Inventory:\n"
                f"- Current UTC Time: {(clock_res.get('result') or {}).get('utc_iso')}\n"
                f"- Active Registered Tools ({len(all_tools)}): {', '.join(t['name'] for t in all_tools)}\n"
                f"- Configured MCP Servers ({len(servers)}): {', '.join(s['name'] + ' [' + s['status'] + ']' for s in servers)}"
            )

        # 6. Writing, Learning, Planning Agents -> Persistent Project Memories
        else:
            memories = memory_service.retrieve_relevant_memories(query=task, project_id=project_id, limit=4)
            if memories:
                mem_lines = [f"- [{m.get('category')}] {m.get('topic')}: {m.get('content')}" for m in memories]
                context_blocks.append("Relevant Persistent User/Project Memory:\n" + "\n".join(mem_lines))

        return {
            "context_blocks": context_blocks,
            "tools_used": tools_used,
            "awaiting_approval": False
        }


AGENT_SPECS: List[AgentSpec] = [
    AgentSpec(
        id="planning",
        name="Planning Agent",
        role="Task Decomposition & Strategy",
        description="Breaks complex multi-step objectives into logical milestones, dependencies, schedules, and clear execution plans.",
        category="orchestration",
        color="indigo",
        capabilities=["Task decomposition", "Project planning", "Milestone scheduling", "Progress tracking"],
        allowed_tools=["memory_retrieval"],
        trigger_keywords=["plan", "roadmap", "schedule", "strategy", "workflow", "steps", "organize", "milestone", "presentation"],
        system_prompt=(
            "You are the NeuraChat Planning Agent. Decompose objectives into concrete, ordered milestones with clear deliverables, "
            "risks, and dependencies. Keep plans actionable and realistic."
        )
    ),
    AgentSpec(
        id="research",
        name="Research Agent",
        role="Web Research & Fact Verification",
        description="Conducts multi-source web research, compares conflicting claims, verifies facts, and produces cited briefs.",
        category="knowledge",
        color="teal",
        capabilities=["Web research", "Source comparison", "Fact verification", "Cited synthesis"],
        allowed_tools=["web_search"],
        trigger_keywords=["research", "compare", "investigate", "facts", "evidence", "citations", "study", "cloud computing", "market"],
        system_prompt=(
            "You are the NeuraChat Research Agent. Synthesize verified findings from retrieved sources, highlight agreements "
            "or conflicts, and always cite exact source URLs or domains provided. Never fabricate citations."
        )
    ),
    AgentSpec(
        id="web",
        name="Web Agent",
        role="Live Web Retrieval & Scraping",
        description="Queries live web search providers and extracts clean text from specific URLs for current information.",
        category="knowledge",
        color="cyan",
        capabilities=["Web search", "Website analysis", "URL content extraction", "Current events"],
        allowed_tools=["web_search", "web_scraper"],
        trigger_keywords=["http://", "https://", "website", "url", "scrape", "latest", "news", "online", "web"],
        system_prompt=(
            "You are the NeuraChat Web Agent. Analyze retrieved web pages and search snippets accurately and clearly cite "
            "every external URL you reference."
        )
    ),
    AgentSpec(
        id="document",
        name="Document Agent",
        role="Document RAG & Extraction",
        description="Searches uploaded PDFs, DOCX, Markdown, and code files using hybrid vector RAG with page-level citations.",
        category="knowledge",
        color="purple",
        capabilities=["PDF analysis", "Document summarization", "Document comparison", "Citation extraction"],
        allowed_tools=["document_reader"],
        trigger_keywords=["document", "pdf", "docx", "file", "uploaded", "knowledge base", "summarize doc", "report"],
        system_prompt=(
            "You are the NeuraChat Document Agent. Ground every claim strictly in the retrieved document chunks and cite "
            "exact filenames and page numbers. If no relevant document exists, state that clearly."
        )
    ),
    AgentSpec(
        id="coding",
        name="Coding Agent",
        role="Software Engineering & Debugging",
        description="Generates production-quality code, explains architectures, debugs tracebacks, and refactors modules.",
        category="technical",
        color="blue",
        capabilities=["Code generation", "Debugging", "Refactoring", "Architecture explanation"],
        allowed_tools=["python_sandbox", "document_reader"],
        trigger_keywords=["code", "python", "typescript", "react", "api", "bug", "debug", "refactor", "function", "script", "implement"],
        system_prompt=(
            "You are the NeuraChat Coding Agent. Write clean, modular, secure code following best practices. Explain design "
            "decisions and edge cases concisely."
        )
    ),
    AgentSpec(
        id="mathematics",
        name="Mathematics Agent",
        role="Equations, Proofs & Verification",
        description="Solves algebra, calculus, probability, and numeric problems step-by-step using AST calculator verification.",
        category="technical",
        color="amber",
        capabilities=["Arithmetic verification", "Algebra & calculus", "Statistics", "Step-by-step proofs"],
        allowed_tools=["calculator", "python_sandbox"],
        trigger_keywords=["math", "calculate", "equation", "algebra", "statistics", "probability", "integral", "derivative", "solve", "formula"],
        system_prompt=(
            "You are the NeuraChat Mathematics Agent. Present clear step-by-step derivations and verify numerical results "
            "against calculator evidence."
        )
    ),
    AgentSpec(
        id="data_analyst",
        name="Data Analyst Agent",
        role="Datasets, Metrics & Visualization",
        description="Analyzes CSV/JSON/Excel datasets, summarizes distributions, detects missing values, and designs charts.",
        category="technical",
        color="emerald",
        capabilities=["CSV/JSON analysis", "Data cleaning", "Statistical summaries", "Chart specifications"],
        allowed_tools=["document_reader", "python_sandbox"],
        trigger_keywords=["csv", "excel", "xlsx", "dataset", "data", "analytics", "correlation", "chart", "trend", "metrics", "table"],
        system_prompt=(
            "You are the NeuraChat Data Analyst Agent. Inspect retrieved dataset excerpts, surface trends, anomalies, and "
            "statistical insights, and recommend clear visualizations or Markdown summary tables."
        )
    ),
    AgentSpec(
        id="writing",
        name="Writing Agent",
        role="Reports, Slides & Editorial Polish",
        description="Drafts polished reports, slide decks, emails, essays, and structured deliverables from upstream findings.",
        category="creative",
        color="pink",
        capabilities=["Executive reports", "Slide outlines", "Emails & essays", "Content editing"],
        allowed_tools=["memory_retrieval"],
        trigger_keywords=["write", "draft", "essay", "email", "article", "presentation", "slides", "report", "polish", "edit", "create"],
        system_prompt=(
            "You are the NeuraChat Writing Agent. Transform upstream research and notes into cohesive, well-structured, "
            "publication-grade prose, reports, or slide outlines."
        )
    ),
    AgentSpec(
        id="learning",
        name="Learning Agent",
        role="Tutoring, Quizzes & Study Guides",
        description="Explains complex concepts intuitively, builds study notes, flashcards, and diagnostic practice quizzes.",
        category="creative",
        color="violet",
        capabilities=["Concept tutoring", "Study notes", "Practice quizzes", "Analogy explanations"],
        allowed_tools=["memory_retrieval"],
        trigger_keywords=["learn", "teach", "explain", "quiz", "study", "flashcard", "tutorial", "beginner", "understand", "practice"],
        system_prompt=(
            "You are the NeuraChat Learning Agent. Teach clearly using intuitive analogies, structured study notes, and "
            "practice questions with answer keys."
        )
    ),
    AgentSpec(
        id="system",
        name="System Agent",
        role="MCP Tools & Workspace Operations",
        description="Inspects active MCP connections, validates tool permissions, and runs authorized system utility tools.",
        category="operations",
        color="slate",
        capabilities=["MCP tool inspection", "Permission gating", "System time & status", "Audit compliance"],
        allowed_tools=["system_clock", "mcp_tools"],
        trigger_keywords=["mcp", "tool", "system", "workspace", "server", "clock", "time", "audit", "connection"],
        system_prompt=(
            "You are the NeuraChat System Agent. Report system/MCP tool capabilities accurately and strictly respect "
            "human-in-the-loop approval gates. Never claim an unapproved external action was executed."
        )
    ),
]


def build_agent_registry() -> Dict[str, DomainEvidenceAgent]:
    return {spec.id: DomainEvidenceAgent(spec) for spec in AGENT_SPECS}


AGENT_REGISTRY: Dict[str, DomainEvidenceAgent] = build_agent_registry()
