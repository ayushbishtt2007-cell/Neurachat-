import json
import time
import uuid
import logging
from typing import List, Optional
from datetime import datetime
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import StreamingResponse

from app.schemas.chat import (
    ChatRequest,
    ChatResponse,
    ConversationCreate,
    ConversationUpdate,
    ConversationDetail,
    MessageItem
)
from app.inference.engine import inference_engine
from app.database.connection import get_db_connection
from app.services.llm.manager import multi_model_manager
from app.services.llm.base import LLMMessage
from app.services.memory.service import memory_service

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["Chat"])

def _build_context_instructions(
    project_id: Optional[str],
    user_query: str,
    base_instructions: Optional[str] = "",
    response_mode: Optional[str] = "balanced"
) -> str:
    """Combines project workspace custom instructions, memories, document RAG, and real-time web search."""
    instructions_parts = []

    # 1. Project workspace instructions
    if project_id and project_id != "proj_default":
        conn = get_db_connection()
        p = conn.execute("SELECT name, custom_instructions FROM projects WHERE id = ?", (project_id,)).fetchone()
        conn.close()
        if p and p["custom_instructions"] and p["custom_instructions"].strip():
            instructions_parts.append(f"[PROJECT WORKSPACE: {p['name']}]\n{p['custom_instructions'].strip()}")

    # 2. Retrieved relevant memories
    memories = memory_service.retrieve_relevant_memories(
        query=user_query,
        project_id=project_id,
        limit=5
    )
    if memories:
        mem_lines = []
        for m in memories:
            pinned_tag = " [PINNED]" if m.get("is_pinned") else ""
            mem_lines.append(f"- [{m.get('category')}]{pinned_tag} {m.get('topic')}: {m.get('content')}")
        mem_block = (
            "[NEURACHAT PERSISTENT MEMORY CONTEXT]\n"
            "The following verified user preferences, facts, and persistent context have been retrieved from memory:\n"
            + "\n".join(mem_lines)
            + "\nIncorporate these preferences and facts naturally into your response without explicitly saying you checked memory unless relevant."
        )
        instructions_parts.append(mem_block)

    # 3. Retrieved Document Library RAG Context
    try:
        from app.services.rag.engine import rag_engine
        rag_res = rag_engine.build_rag_context(
            query=user_query,
            project_id=project_id,
            top_k=3
        )
        if rag_res.get("context_text"):
            instructions_parts.append(rag_res["context_text"])
    except Exception as e:
        logger.warning("RAG context retrieval skipped: %s", e)

    # 4. Live Web Search Context (for Research Mode or explicit web search queries)
    if response_mode == "research" or any(kw in user_query.lower() for kw in ["search the web", "latest news", "current price", "search online"]):
        try:
            from app.services.search.provider import web_search_provider
            search_items = web_search_provider.search(user_query, max_results=3)
            if search_items:
                search_lines = []
                for s in search_items:
                    search_lines.append(f"- [{s['domain']}] {s['title']}: {s['snippet']} (URL: {s['url']})")
                search_block = (
                    "[REAL-TIME WEB SEARCH KNOWLEDGE]\n"
                    "The following real-time web results have been retrieved:\n"
                    + "\n".join(search_lines)
                    + "\nUse this real-time web context to deliver fresh, up-to-date facts with clickable link citations."
                )
                instructions_parts.append(search_block)
        except Exception as e:
            logger.warning("Web search injection skipped: %s", e)

    # 5. NeuraTools & MCP Engine Context (for Coding, Reasoning, Research or computation)
    try:
        from app.services.tools.registry import tool_registry
        tools = tool_registry.list_tools()
        if tools and (response_mode in ("coding", "deep_thinking", "research") or any(kw in user_query.lower() for kw in ["calculate", "time", "clock", "date", "tool", "run code", "python", "scrape"])):
            tool_summaries = [f"- `{t['name']}`: {t['description']}" for t in tools[:8]]
            tools_block = (
                "[NEURATOOLS ENGINE CAPABILITIES]\n"
                "The system is equipped with the following active computational tools and MCP servers:\n"
                + "\n".join(tool_summaries)
                + "\nProvide precise, step-by-step reasoning, mathematical calculations, and code implementations leveraging these capabilities."
            )
            instructions_parts.append(tools_block)
    except Exception as e:
        logger.warning("Tool manifest injection skipped: %s", e)

    # 6. User Personalization Preferences
    try:
        from app.api.settings import get_user_preferences_dict
        prefs = get_user_preferences_dict()
        if (
            prefs.get("response_style", "balanced") != "balanced"
            or prefs.get("response_length", "medium") != "medium"
            or prefs.get("preferred_language", "English") != "English"
        ):
            instructions_parts.append(
                f"[USER PERSONALIZATION PREFERENCES]\n"
                f"Respond in {prefs['preferred_language']} using a {prefs['response_style']} tone "
                f"and {prefs['response_length']} length."
            )
    except Exception:
        pass

    # 7. Base user custom instructions
    if base_instructions and base_instructions.strip():
        instructions_parts.append(base_instructions.strip())

    return "\n\n".join(instructions_parts)

@router.get("/conversations", response_model=List[ConversationDetail])
def list_conversations(project_id: Optional[str] = Query(None)):
    """Lists all user conversations with their latest metadata, optionally filtered by project."""
    conn = get_db_connection()
    if project_id and project_id != 'all':
        rows = conn.execute(
            "SELECT * FROM conversations WHERE project_id = ? ORDER BY updated_at DESC", (project_id,)
        ).fetchall()
    else:
        rows = conn.execute("SELECT * FROM conversations ORDER BY updated_at DESC").fetchall()

    results = []
    for r in rows:
        results.append(ConversationDetail(
            id=r["id"],
            title=r["title"],
            model_name=r["model_name"],
            is_fine_tuned=bool(r["is_fine_tuned"]),
            project_id=r["project_id"] if "project_id" in r.keys() and r["project_id"] else "proj_default",
            created_at=r["created_at"],
            updated_at=r["updated_at"],
            messages=[]
        ))
    conn.close()
    return results

@router.post("/conversations", response_model=ConversationDetail)
def create_conversation(req: ConversationCreate):
    """Creates a new conversation thread within a project workspace."""
    conv_id = f"conv_{uuid.uuid4().hex[:12]}"
    now = datetime.now().isoformat()
    project_id = req.project_id or "proj_default"
    conn = get_db_connection()
    conn.execute("""
        INSERT INTO conversations (id, title, model_name, is_fine_tuned, project_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    """, (conv_id, req.title or "New Conversation", req.model_name, 1 if req.is_fine_tuned else 0, project_id, now, now))
    conn.commit()
    conn.close()

    return ConversationDetail(
        id=conv_id,
        title=req.title or "New Conversation",
        model_name=req.model_name,
        is_fine_tuned=req.is_fine_tuned,
        project_id=project_id,
        created_at=now,
        updated_at=now,
        messages=[]
    )

@router.get("/conversations/{conv_id}", response_model=ConversationDetail)
def get_conversation(conv_id: str):
    """Retrieves full conversation history including all user and assistant messages."""
    conn = get_db_connection()
    conv = conn.execute("SELECT * FROM conversations WHERE id = ?", (conv_id,)).fetchone()
    if not conv:
        conn.close()
        raise HTTPException(status_code=404, detail="Conversation not found")

    msg_rows = conn.execute(
        "SELECT * FROM messages WHERE conversation_id = ? ORDER BY created_at ASC", (conv_id,)
    ).fetchall()

    messages = [
        MessageItem(
            id=m["id"],
            role=m["role"],
            content=m["content"],
            tokens_count=m["tokens_count"],
            model_used=m["model_used"],
            created_at=m["created_at"]
        ) for m in msg_rows
    ]
    conn.close()

    p_id = conv["project_id"] if "project_id" in conv.keys() and conv["project_id"] else "proj_default"
    return ConversationDetail(
        id=conv["id"],
        title=conv["title"],
        model_name=conv["model_name"],
        is_fine_tuned=bool(conv["is_fine_tuned"]),
        project_id=p_id,
        created_at=conv["created_at"],
        updated_at=conv["updated_at"],
        messages=messages
    )

@router.patch("/conversations/{conv_id}", response_model=ConversationDetail)
def update_conversation(conv_id: str, req: ConversationUpdate):
    """Updates conversation title, assigned model, or project."""
    conn = get_db_connection()
    conv = conn.execute("SELECT * FROM conversations WHERE id = ?", (conv_id,)).fetchone()
    if not conv:
        conn.close()
        raise HTTPException(status_code=404, detail="Conversation not found")

    new_title = req.title if req.title is not None else conv["title"]
    new_model = req.model_name if req.model_name is not None else conv["model_name"]
    new_ft = 1 if req.is_fine_tuned else (0 if req.is_fine_tuned is not None else conv["is_fine_tuned"])
    new_proj = req.project_id if req.project_id is not None else (conv["project_id"] if "project_id" in conv.keys() else "proj_default")
    now = datetime.now().isoformat()

    conn.execute("""
        UPDATE conversations SET title = ?, model_name = ?, is_fine_tuned = ?, project_id = ?, updated_at = ? WHERE id = ?
    """, (new_title, new_model, new_ft, new_proj, now, conv_id))
    conn.commit()
    conn.close()

    return get_conversation(conv_id)

@router.delete("/conversations/{conv_id}")
def delete_conversation(conv_id: str):
    """Deletes conversation and all its messages."""
    conn = get_db_connection()
    conn.execute("DELETE FROM messages WHERE conversation_id = ?", (conv_id,))
    conn.execute("DELETE FROM conversations WHERE id = ?", (conv_id,))
    conn.commit()
    conn.close()
    return {"success": True, "message": "Conversation deleted."}

def _prepare_history(conv_id: str) -> List[LLMMessage]:
    """Loads conversation messages from database in chronological order."""
    conn = get_db_connection()
    rows = conn.execute(
        "SELECT role, content FROM messages WHERE conversation_id = ? ORDER BY created_at ASC", (conv_id,)
    ).fetchall()
    conn.close()
    return [LLMMessage(role=r["role"], content=r["content"]) for r in rows]

@router.post("/chat", response_model=ChatResponse)
async def chat_complete(req: ChatRequest):
    """Generates complete chat response (non-streaming) across local and cloud providers with memory & tool injection."""
    conv_id = req.conversation_id
    conn = get_db_connection()
    selected_model = req.model_name or "Qwen/Qwen2.5-0.5B-Instruct"
    project_id = req.project_id or "proj_default"

    if not conv_id:
        conv_id = f"conv_{uuid.uuid4().hex[:12]}"
        now = datetime.now().isoformat()
        first_title = req.message[:35] + ("..." if len(req.message) > 35 else "")
        conn.execute("""
            INSERT INTO conversations (id, title, model_name, is_fine_tuned, project_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (conv_id, first_title, selected_model, 1 if req.is_fine_tuned else 0, project_id, now, now))
    else:
        existing = conn.execute("SELECT project_id FROM conversations WHERE id = ?", (conv_id,)).fetchone()
        if existing and existing["project_id"]:
            project_id = existing["project_id"]

    # Save user message
    user_msg_id = f"msg_{uuid.uuid4().hex[:12]}"
    now_iso = datetime.now().isoformat()
    conn.execute("""
        INSERT INTO messages (id, conversation_id, role, content, created_at)
        VALUES (?, ?, 'user', ?, ?)
    """, (user_msg_id, conv_id, req.message, now_iso))
    conn.commit()
    conn.close()

    history = _prepare_history(conv_id)
    if req.image_data_url and history:
        history[-1].image_data_url = req.image_data_url

    # Pre-execute deterministic/explicit safe tools before model generation
    from app.services.tools.chat_orchestrator import chat_tool_orchestrator
    tool_activities = await chat_tool_orchestrator.pre_execute_safe_tools(req.message, project_id)

    # Build context with project instructions, memories, RAG, search, and tool outputs
    full_instructions = _build_context_instructions(
        project_id=project_id,
        user_query=req.message,
        base_instructions=req.custom_instructions or "",
        response_mode=req.response_mode
    )
    tool_ctx = chat_tool_orchestrator.format_tool_context_block(tool_activities)
    if tool_ctx:
        full_instructions = f"{full_instructions}\n\n{tool_ctx}" if full_instructions else tool_ctx

    # Generate response
    t0 = time.time()
    collected_tokens = []
    for token in multi_model_manager.stream_chat(
        messages=history,
        model_id=selected_model,
        response_mode=req.response_mode,
        custom_instructions=full_instructions,
        temperature=req.temperature,
        top_p=req.top_p,
        max_tokens=req.max_new_tokens
    ):
        collected_tokens.append(token)

    response_text = "".join(collected_tokens)

    # Handle structured <tool_call>...</tool_call> if emitted by capable models (max 1 post-round)
    parsed_calls = chat_tool_orchestrator.extract_tool_calls(response_text)
    if parsed_calls:
        post_activities = await chat_tool_orchestrator.execute_model_tool_calls(parsed_calls, max_calls=2)
        if post_activities:
            post_ctx = chat_tool_orchestrator.format_tool_context_block(post_activities)
            follow_history = history + [LLMMessage(role="assistant", content=response_text)]
            follow_tokens = []
            for token in multi_model_manager.stream_chat(
                messages=follow_history,
                model_id=selected_model,
                response_mode=req.response_mode,
                custom_instructions=f"{full_instructions}\n\n{post_ctx}",
                temperature=req.temperature,
                top_p=req.top_p,
                max_tokens=req.max_new_tokens
            ):
                follow_tokens.append(token)
            response_text = "".join(follow_tokens)

    latency = round(time.time() - t0, 3)
    tokens_count = len(collected_tokens)

    # Save assistant message
    asst_msg_id = f"msg_{uuid.uuid4().hex[:12]}"
    now_asst = datetime.now().isoformat()
    conn = get_db_connection()
    conn.execute("""
        INSERT INTO messages (id, conversation_id, role, content, tokens_count, model_used, created_at)
        VALUES (?, ?, 'assistant', ?, ?, ?, ?)
    """, (asst_msg_id, conv_id, response_text, tokens_count, selected_model, now_asst))
    conn.execute("UPDATE conversations SET updated_at = ? WHERE id = ?", (now_asst, conv_id))
    conn.commit()
    conn.close()

    # Automatic memory extraction
    try:
        memory_service.extract_and_store_from_conversation(
            user_message=req.message,
            project_id=project_id,
            conversation_id=conv_id
        )
    except Exception as e:
        logger.warning("Automatic memory extraction failed: %s", e)

    return ChatResponse(
        conversation_id=conv_id,
        message_id=asst_msg_id,
        response=response_text,
        model_used=selected_model,
        is_fine_tuned=req.is_fine_tuned,
        tokens_generated=tokens_count,
        elapsed_time_sec=latency
    )

@router.post("/chat/stream")
async def chat_stream(req: ChatRequest):
    """Streams tokens in real-time as Server-Sent Events (SSE) across providers and modes with memory & tool injection."""
    conv_id = req.conversation_id
    conn = get_db_connection()
    selected_model = req.model_name or "Qwen/Qwen2.5-0.5B-Instruct"
    project_id = req.project_id or "proj_default"

    if not conv_id:
        conv_id = f"conv_{uuid.uuid4().hex[:12]}"
        now = datetime.now().isoformat()
        first_title = req.message[:35] + ("..." if len(req.message) > 35 else "")
        conn.execute("""
            INSERT INTO conversations (id, title, model_name, is_fine_tuned, project_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, (conv_id, first_title, selected_model, 1 if req.is_fine_tuned else 0, project_id, now, now))
    else:
        existing = conn.execute("SELECT project_id FROM conversations WHERE id = ?", (conv_id,)).fetchone()
        if existing and existing["project_id"]:
            project_id = existing["project_id"]

    user_msg_id = f"msg_{uuid.uuid4().hex[:12]}"
    now_iso = datetime.now().isoformat()
    conn.execute("""
        INSERT INTO messages (id, conversation_id, role, content, created_at)
        VALUES (?, ?, 'user', ?, ?)
    """, (user_msg_id, conv_id, req.message, now_iso))
    conn.commit()
    conn.close()

    history = _prepare_history(conv_id)
    if req.image_data_url and history:
        history[-1].image_data_url = req.image_data_url

    # Pre-execute deterministic/explicit safe tools before streaming
    from app.services.tools.chat_orchestrator import chat_tool_orchestrator
    tool_activities = await chat_tool_orchestrator.pre_execute_safe_tools(req.message, project_id)

    # Build context with project instructions, memories, RAG, web search, and tool outputs
    full_instructions = _build_context_instructions(
        project_id=project_id,
        user_query=req.message,
        base_instructions=req.custom_instructions or "",
        response_mode=req.response_mode
    )
    tool_ctx = chat_tool_orchestrator.format_tool_context_block(tool_activities)
    if tool_ctx:
        full_instructions = f"{full_instructions}\n\n{tool_ctx}" if full_instructions else tool_ctx

    def event_stream():
        start_time = time.time()
        collected_tokens = []
        asst_msg_id = f"msg_{uuid.uuid4().hex[:12]}"

        # Send initial metadata event
        yield f"event: start\ndata: {json.dumps({'conversation_id': conv_id, 'message_id': asst_msg_id, 'model_used': selected_model, 'response_mode': req.response_mode, 'project_id': project_id})}\n\n"

        # Send tool activity indicator event if any tools executed
        if tool_activities:
            yield f"event: tool_activity\ndata: {json.dumps({'tools': tool_activities})}\n\n"

        try:
            for token in multi_model_manager.stream_chat(
                messages=history,
                model_id=selected_model,
                response_mode=req.response_mode,
                custom_instructions=full_instructions,
                temperature=req.temperature,
                top_p=req.top_p,
                max_tokens=req.max_new_tokens
            ):
                collected_tokens.append(token)
                payload = json.dumps({"token": token})
                yield f"event: token\ndata: {payload}\n\n"
        except Exception as err:
            logger.error(f"Stream generation error: {err}")
            err_payload = json.dumps({"token": f"\n\n[Inference Error: {str(err)}]"})
            yield f"event: token\ndata: {err_payload}\n\n"

        full_text = "".join(collected_tokens)
        elapsed = round(time.time() - start_time, 3)

        # Save assistant message to SQLite
        try:
            db_conn = get_db_connection()
            now_asst = datetime.now().isoformat()
            db_conn.execute("""
                INSERT INTO messages (id, conversation_id, role, content, tokens_count, model_used, created_at)
                VALUES (?, ?, 'assistant', ?, ?, ?, ?)
            """, (asst_msg_id, conv_id, full_text, len(collected_tokens), selected_model, now_asst))
            db_conn.execute("UPDATE conversations SET updated_at = ? WHERE id = ?", (now_asst, conv_id))
            db_conn.commit()
            db_conn.close()
        except Exception as e:
            logger.error("Failed to save assistant streamed message: %s", e)

        # Automatic memory extraction (respects user privacy toggle)
        try:
            from app.api.settings import get_user_preferences_dict
            if get_user_preferences_dict().get("auto_extract_memory", True):
                memory_service.extract_and_store_from_conversation(
                    user_message=req.message,
                    project_id=project_id,
                    conversation_id=conv_id
                )
        except Exception as e:
            logger.warning("Automatic memory extraction failed: %s", e)

        # Send completion event
        end_payload = json.dumps({
            "done": True,
            "conversation_id": conv_id,
            "message_id": asst_msg_id,
            "tokens_generated": len(collected_tokens),
            "elapsed_time_sec": elapsed,
            "model_used": selected_model
        })
        yield f"event: end\ndata: {end_payload}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no"
        }
    )
