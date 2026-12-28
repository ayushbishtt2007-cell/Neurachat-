import time
import json
import logging
import httpx
from typing import List, Dict, Any, Generator

from app.services.llm.base import BaseLLMAdapter, LLMMessage, LLMGenerationConfig

logger = logging.getLogger(__name__)

class GroqAdapter(BaseLLMAdapter):
    """Groq ultra-fast LPU inference adapter (OpenAI-compatible)."""

    BASE_URL = "https://api.groq.com/openai/v1/chat/completions"

    def _get_api_key(self) -> str:
        return self.config.get("api_key") or ""

    def is_available(self) -> bool:
        return bool(self._get_api_key())

    def _build_messages(self, messages: List[LLMMessage], system_prompt: str = None) -> List[Dict[str, str]]:
        formatted = []
        if system_prompt:
            formatted.append({"role": "system", "content": system_prompt})
        for m in messages:
            formatted.append({"role": m.role, "content": m.content})
        return formatted

    def generate_stream(
        self,
        messages: List[LLMMessage],
        generation_config: LLMGenerationConfig
    ) -> Generator[str, None, None]:
        api_key = self._get_api_key()
        if not api_key:
            yield "[Groq Error: No Groq API Key configured. Please add your GROQ_API_KEY in Settings]"
            return

        headers = {
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json"
        }
        body = {
            "model": self.model_id,
            "messages": self._build_messages(messages, generation_config.system_prompt),
            "temperature": generation_config.temperature,
            "top_p": generation_config.top_p,
            "max_tokens": generation_config.max_tokens,
            "stream": True
        }

        try:
            with httpx.Client(timeout=45.0) as client:
                with client.stream("POST", self.BASE_URL, headers=headers, json=body) as response:
                    if response.status_code != 200:
                        err_text = response.read().decode("utf-8", errors="replace")
                        yield f"[Groq Error {response.status_code}: {err_text}]"
                        return

                    for line in response.iter_lines():
                        line = line.strip()
                        if not line or not line.startswith("data: "):
                            continue
                        data_str = line[6:]
                        if data_str == "[DONE]":
                            break
                        try:
                            chunk = json.loads(data_str)
                            delta = chunk.get("choices", [{}])[0].get("delta", {})
                            token = delta.get("content", "")
                            if token:
                                yield token
                        except Exception:
                            pass

        except Exception as e:
            logger.error(f"Groq stream error: {e}")
            yield f"\n\n[Groq Connection Error: {str(e)}]"

    def generate_complete(
        self,
        messages: List[LLMMessage],
        generation_config: LLMGenerationConfig
    ) -> Dict[str, Any]:
        api_key = self._get_api_key()
        if not api_key:
            return {
                "response": "[Groq Error: No API key configured.]",
                "elapsed_time_sec": 0.0,
                "tokens_generated": 0
            }

        headers = {"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"}
        body = {
            "model": self.model_id,
            "messages": self._build_messages(messages, generation_config.system_prompt),
            "temperature": generation_config.temperature,
            "top_p": generation_config.top_p,
            "max_tokens": generation_config.max_tokens,
            "stream": False
        }

        t0 = time.time()
        try:
            with httpx.Client(timeout=30.0) as client:
                resp = client.post(self.BASE_URL, headers=headers, json=body)
                latency = round(time.time() - t0, 3)
                if resp.status_code != 200:
                    return {"response": f"[Groq Error {resp.status_code}: {resp.text}]", "elapsed_time_sec": latency, "tokens_generated": 0}
                res = resp.json()
                text = res.get("choices", [{}])[0].get("message", {}).get("content", "")
                tokens = res.get("usage", {}).get("completion_tokens", len(text) // 4)
                return {"response": text, "elapsed_time_sec": latency, "tokens_generated": tokens}
        except Exception as e:
            return {"response": f"[Groq Error: {str(e)}]", "elapsed_time_sec": round(time.time() - t0, 3), "tokens_generated": 0}
