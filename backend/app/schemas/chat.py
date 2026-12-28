from typing import Optional, List
from pydantic import BaseModel

class MessageItem(BaseModel):
    id: Optional[str] = None
    role: str  # 'user', 'assistant', 'system'
    content: str
    tokens_count: Optional[int] = 0
    model_used: Optional[str] = None
    created_at: Optional[str] = None

class ConversationCreate(BaseModel):
    title: Optional[str] = "New Conversation"
    model_name: str = "Qwen/Qwen2.5-0.5B-Instruct"
    is_fine_tuned: bool = False
    project_id: Optional[str] = "proj_default"

class ConversationUpdate(BaseModel):
    title: Optional[str] = None
    model_name: Optional[str] = None
    is_fine_tuned: Optional[bool] = None
    project_id: Optional[str] = None

class ConversationDetail(BaseModel):
    id: str
    title: str
    model_name: str
    is_fine_tuned: bool
    created_at: str
    updated_at: str
    project_id: Optional[str] = "proj_default"
    messages: List[MessageItem] = []

class ChatRequest(BaseModel):
    conversation_id: Optional[str] = None
    project_id: Optional[str] = None
    message: str
    model_name: Optional[str] = None
    is_fine_tuned: bool = False
    response_mode: str = "balanced"  # fast, balanced, deep_thinking, research, coding, learning, sketch
    image_data_url: Optional[str] = None
    custom_instructions: Optional[str] = ""
    temperature: Optional[float] = None
    top_p: Optional[float] = None
    top_k: int = 50
    max_new_tokens: Optional[int] = None
    repetition_penalty: float = 1.1

class ChatResponse(BaseModel):
    conversation_id: str
    message_id: str
    response: str
    model_used: str
    is_fine_tuned: bool
    tokens_generated: int
    elapsed_time_sec: float
