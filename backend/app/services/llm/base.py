from abc import ABC, abstractmethod
from typing import List, Dict, Any, Optional, AsyncGenerator, Generator
from pydantic import BaseModel, Field

class LLMMessage(BaseModel):
    role: str = Field(..., description="Role: 'system', 'user', or 'assistant'")
    content: str = Field(..., description="Message text content")
    image_data_url: Optional[str] = Field(default=None, description="Optional base64 image data URL")

class LLMGenerationConfig(BaseModel):
    temperature: float = 0.7
    top_p: float = 0.9
    top_k: int = 40
    max_tokens: int = 1024
    repetition_penalty: float = 1.1
    stop_sequences: List[str] = Field(default_factory=list)
    system_prompt: Optional[str] = None
    response_mode: str = "balanced"  # fast, balanced, deep_thinking, research, coding, learning, sketch

class LLMChunk(BaseModel):
    token: str
    is_thinking: bool = False
    is_done: bool = False
    tokens_generated: int = 0
    elapsed_time_sec: float = 0.0
    error: Optional[str] = None

class BaseLLMAdapter(ABC):
    """Abstract interface for all LLM providers (Local HF, Ollama, Gemini, Groq, OpenAI)."""

    def __init__(self, model_id: str, provider_name: str, config: Optional[Dict[str, Any]] = None):
        self.model_id = model_id
        self.provider_name = provider_name
        self.config = config or {}

    @abstractmethod
    def generate_stream(
        self,
        messages: List[LLMMessage],
        generation_config: LLMGenerationConfig
    ) -> Generator[str, None, None]:
        """Streams generated text tokens synchronously."""
        pass

    @abstractmethod
    def generate_complete(
        self,
        messages: List[LLMMessage],
        generation_config: LLMGenerationConfig
    ) -> Dict[str, Any]:
        """Generates a complete response (non-streaming)."""
        pass

    @abstractmethod
    def is_available(self) -> bool:
        """Verifies if the model or provider is ready and reachable."""
        pass
