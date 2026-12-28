import time
import logging
from typing import List, Dict, Any, Generator

from app.services.llm.base import BaseLLMAdapter, LLMMessage, LLMGenerationConfig
from app.inference.engine import inference_engine

logger = logging.getLogger(__name__)

class LocalHFAdapter(BaseLLMAdapter):
    """Adapter for locally downloaded HuggingFace models (CPU-quantized execution)."""

    def is_available(self) -> bool:
        return inference_engine.is_model_downloaded(self.model_id)

    def generate_stream(
        self,
        messages: List[LLMMessage],
        generation_config: LLMGenerationConfig
    ) -> Generator[str, None, None]:
        # Switch model if needed
        if inference_engine.current_model_id != self.model_id:
            try:
                inference_engine.load_model(self.model_id)
            except Exception as e:
                logger.error(f"Failed to load local model {self.model_id}: {e}")
                yield f"[Error: Failed to load local model {self.model_id}: {str(e)}]"
                return

        dict_messages = [{"role": m.role, "content": m.content} for m in messages]
        try:
            for token in inference_engine.generate_stream(
                messages=dict_messages,
                temperature=generation_config.temperature,
                top_p=generation_config.top_p,
                top_k=generation_config.top_k,
                max_new_tokens=generation_config.max_tokens,
                repetition_penalty=generation_config.repetition_penalty
            ):
                yield token
        except Exception as e:
            logger.error(f"Local inference stream error: {e}")
            yield f"\n\n[Inference Error: {str(e)}]"

    def generate_complete(
        self,
        messages: List[LLMMessage],
        generation_config: LLMGenerationConfig
    ) -> Dict[str, Any]:
        if inference_engine.current_model_id != self.model_id:
            inference_engine.load_model(self.model_id)

        dict_messages = [{"role": m.role, "content": m.content} for m in messages]
        text, latency, tokens_count = inference_engine.generate_complete(
            messages=dict_messages,
            temperature=generation_config.temperature,
            top_p=generation_config.top_p,
            top_k=generation_config.top_k,
            max_new_tokens=generation_config.max_tokens,
            repetition_penalty=generation_config.repetition_penalty
        )
        return {
            "response": text,
            "elapsed_time_sec": latency,
            "tokens_generated": tokens_count
        }
