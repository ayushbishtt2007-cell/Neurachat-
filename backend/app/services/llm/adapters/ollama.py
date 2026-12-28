import time
import json
import logging
import httpx
from typing import List, Dict, Any, Generator

from app.services.llm.base import BaseLLMAdapter, LLMMessage, LLMGenerationConfig

logger = logging.getLogger(__name__)

class OllamaAdapter(BaseLLMAdapter):
    """Local Ollama daemon adapter (runs quantized GGUF models on laptop)."""

    def _get_base_url(self) -> str:
        return self.config.get("base_url") or "http://127.0.0.1:11434"

    _last_check_time = 0.0
    _is_available_cache = False

    def is_available(self) -> bool:
        now = time.time()
        if now - self._last_check_time < 30.0:
            return self._is_available_cache

        try:
            import socket
            sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
            sock.settimeout(0.15)
            # Fast raw TCP probe on 127.0.0.1:11434
            res = sock.connect_ex(('127.0.0.1', 11434))
            sock.close()
            self._is_available_cache = (res == 0)
        except Exception:
            self._is_available_cache = False

        self._last_check_time = now
        return self._is_available_cache

    def generate_stream(
        self,
        messages: List[LLMMessage],
        generation_config: LLMGenerationConfig
    ) -> Generator[str, None, None]:
        url = f"{self._get_base_url()}/api/chat"
        formatted_messages = []
        if generation_config.system_prompt:
            formatted_messages.append({"role": "system", "content": generation_config.system_prompt})
        for m in messages:
            formatted_messages.append({"role": m.role, "content": m.content})

        # Strip prefix "ollama/" if present
        model_name = self.model_id.replace("ollama/", "")
        body = {
            "model": model_name,
            "messages": formatted_messages,
            "stream": True,
            "options": {
                "temperature": generation_config.temperature,
                "top_p": generation_config.top_p,
                "num_predict": generation_config.max_tokens
            }
        }

        try:
            with httpx.Client(timeout=60.0) as client:
                with client.stream("POST", url, json=body) as response:
                    if response.status_code != 200:
                        yield f"[Ollama Error {response.status_code}: {response.read().decode('utf-8', errors='replace')}]"
                        return
                    for line in response.iter_lines():
                        if not line:
                            continue
                        try:
                            chunk = json.loads(line)
                            msg_delta = chunk.get("message", {}).get("content", "")
                            if msg_delta:
                                yield msg_delta
                            if chunk.get("done", False):
                                break
                        except Exception:
                            pass
        except Exception as e:
            logger.error(f"Ollama stream error: {e}")
            yield f"\n\n[Ollama Offline or Not Reachable at {self._get_base_url()}. Ensure Ollama is started on your laptop.]"

    def generate_complete(
        self,
        messages: List[LLMMessage],
        generation_config: LLMGenerationConfig
    ) -> Dict[str, Any]:
        url = f"{self._get_base_url()}/api/chat"
        formatted_messages = []
        if generation_config.system_prompt:
            formatted_messages.append({"role": "system", "content": generation_config.system_prompt})
        for m in messages:
            formatted_messages.append({"role": m.role, "content": m.content})

        model_name = self.model_id.replace("ollama/", "")
        body = {
            "model": model_name,
            "messages": formatted_messages,
            "stream": False,
            "options": {
                "temperature": generation_config.temperature,
                "top_p": generation_config.top_p,
                "num_predict": generation_config.max_tokens
            }
        }

        t0 = time.time()
        try:
            with httpx.Client(timeout=60.0) as client:
                resp = client.post(url, json=body)
                latency = round(time.time() - t0, 3)
                if resp.status_code != 200:
                    return {"response": f"[Ollama Error {resp.status_code}]", "elapsed_time_sec": latency, "tokens_generated": 0}
                res = resp.json()
                text = res.get("message", {}).get("content", "")
                return {"response": text, "elapsed_time_sec": latency, "tokens_generated": len(text) // 4}
        except Exception as e:
            return {"response": f"[Ollama Error: {str(e)}]", "elapsed_time_sec": round(time.time() - t0, 3), "tokens_generated": 0}
