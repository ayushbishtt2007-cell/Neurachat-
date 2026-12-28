import time
import json
import logging
import httpx
from typing import List, Dict, Any, Generator

from app.services.llm.base import BaseLLMAdapter, LLMMessage, LLMGenerationConfig

logger = logging.getLogger(__name__)

class OpenAICompatibleAdapter(BaseLLMAdapter):
    """Universal OpenAI-compatible endpoint adapter (vLLM, LMStudio, OpenRouter, OpenAI)."""

    def _get_base_url(self) -> str:
        return self.config.get("base_url") or "https://api.openai.com/v1"

    def _get_api_key(self) -> str:
        return self.config.get("api_key") or ""

    def is_available(self) -> bool:
        # Base url or key configured
        return bool(self._get_api_key() or "localhost" in self._get_base_url() or "127.0.0.1" in self._get_base_url())

    def _build_messages(self, messages: List[LLMMessage], system_prompt: str = None) -> List[Dict[str, Any]]:
        formatted: List[Dict[str, Any]] = []
        if system_prompt:
            formatted.append({"role": "system", "content": system_prompt})
        for m in messages:
            if m.image_data_url:
                formatted.append({
                    "role": m.role,
                    "content": [
                        {"type": "text", "text": m.content or "Analyze this image."},
                        {"type": "image_url", "image_url": {"url": m.image_data_url}}
                    ]
                })
            else:
                formatted.append({"role": m.role, "content": m.content})
        return formatted

    def generate_stream(
        self,
        messages: List[LLMMessage],
        generation_config: LLMGenerationConfig
    ) -> Generator[str, None, None]:
        url = f"{self._get_base_url().rstrip('/')}/chat/completions"
        headers = {"Content-Type": "application/json"}
        api_key = self._get_api_key()
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"

        body = {
            "model": self.model_id,
            "messages": self._build_messages(messages, generation_config.system_prompt),
            "temperature": generation_config.temperature,
            "top_p": generation_config.top_p,
            "max_tokens": generation_config.max_tokens,
            "stream": True
        }

        try:
            with httpx.Client(timeout=60.0) as client:
                with client.stream("POST", url, headers=headers, json=body) as response:
                    if response.status_code != 200:
                        yield f"[OpenAI Compatible Endpoint Error {response.status_code}: {response.read().decode('utf-8', errors='replace')}]"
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
            logger.error(f"OpenAI endpoint error: {e}")
            yield f"\n\n[OpenAI Endpoint Error: {str(e)}]"

    def generate_complete(
        self,
        messages: List[LLMMessage],
        generation_config: LLMGenerationConfig
    ) -> Dict[str, Any]:
        url = f"{self._get_base_url().rstrip('/')}/chat/completions"
        headers = {"Content-Type": "application/json"}
        api_key = self._get_api_key()
        if api_key:
            headers["Authorization"] = f"Bearer {api_key}"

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
            with httpx.Client(timeout=45.0) as client:
                resp = client.post(url, headers=headers, json=body)
                latency = round(time.time() - t0, 3)
                if resp.status_code != 200:
                    return {"response": f"[Endpoint Error {resp.status_code}]", "elapsed_time_sec": latency, "tokens_generated": 0}
                res = resp.json()
                text = res.get("choices", [{}])[0].get("message", {}).get("content", "")
                tokens = res.get("usage", {}).get("completion_tokens", len(text) // 4)
                return {"response": text, "elapsed_time_sec": latency, "tokens_generated": tokens}
        except Exception as e:
            return {"response": f"[Endpoint Error: {str(e)}]", "elapsed_time_sec": round(time.time() - t0, 3), "tokens_generated": 0}
