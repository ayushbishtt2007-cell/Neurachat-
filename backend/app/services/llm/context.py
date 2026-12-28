import logging
from typing import List
from app.services.llm.base import LLMMessage

logger = logging.getLogger(__name__)

def estimate_tokens(text: str) -> int:
    """Fast, safe token estimation (~4 characters per token average)."""
    if not text:
        return 0
    return max(1, len(text) // 4)

def prune_context(
    messages: List[LLMMessage],
    max_context_tokens: int = 3000,
    max_new_tokens: int = 1000
) -> List[LLMMessage]:
    """
    Intelligently prunes conversation history to fit within the model's context window.
    Guarantees that:
    1. System messages are always retained.
    2. The most recent user query and context are always preserved.
    3. Intermediate messages are dropped chronologically from oldest to newest if budget is exceeded.
    """
    token_budget = max(500, max_context_tokens - max_new_tokens)
    
    system_msgs = [m for m in messages if m.role == "system"]
    conversation_msgs = [m for m in messages if m.role != "system"]

    # Calculate system token count
    system_tokens = sum(estimate_tokens(m.content) for m in system_msgs)
    remaining_budget = token_budget - system_tokens

    if remaining_budget <= 0:
        logger.warning("System message exceeds context budget; keeping only system message and last query.")
        return system_msgs + conversation_msgs[-1:]

    # Work backwards from the newest message
    selected_msgs: List[LLMMessage] = []
    used_tokens = 0

    for msg in reversed(conversation_msgs):
        msg_tokens = estimate_tokens(msg.content)
        if used_tokens + msg_tokens <= remaining_budget:
            selected_msgs.insert(0, msg)
            used_tokens += msg_tokens
        else:
            # If the single most recent message exceeds budget, truncate it safely
            if not selected_msgs:
                truncated_content = msg.content[-(remaining_budget * 4):]
                selected_msgs.insert(0, LLMMessage(role=msg.role, content=truncated_content, image_data_url=msg.image_data_url))
            break

    return system_msgs + selected_msgs
