import time
import json
import logging
import httpx
from typing import List, Dict, Any, Generator

from app.services.llm.base import BaseLLMAdapter, LLMMessage, LLMGenerationConfig

logger = logging.getLogger(__name__)

class GeminiAdapter(BaseLLMAdapter):
    """Direct Google Gemini REST API adapter with streaming and multimodal support."""

    BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models"

    def _get_api_key(self) -> str:
        return self.config.get("api_key") or ""

    def is_available(self) -> bool:
        return bool(self._get_api_key())

    def _format_contents(self, messages: List[LLMMessage], system_instruction: str = None) -> Dict[str, Any]:
        contents = []
        for msg in messages:
            # Map role
            role = "user" if msg.role in ("user", "system") else "model"
            parts = []

            # Handle base64 image if present
            if msg.image_data_url and "base64," in msg.image_data_url:
                header, b64_data = msg.image_data_url.split("base64,", 1)
                mime = "image/jpeg"
                if "image/png" in header:
                    mime = "image/png"
                elif "image/webp" in header:
                    mime = "image/webp"
                parts.append({
                    "inline_data": {
                        "mime_type": mime,
                        "data": b64_data
                    }
                })

            if msg.content:
                parts.append({"text": msg.content})

            if parts:
                contents.append({"role": role, "parts": parts})

        payload: Dict[str, Any] = {"contents": contents}
        if system_instruction:
            payload["systemInstruction"] = {
                "parts": [{"text": system_instruction}]
            }
        return payload

    def generate_stream(
        self,
        messages: List[LLMMessage],
        generation_config: LLMGenerationConfig
    ) -> Generator[str, None, None]:
        api_key = self._get_api_key()
        if not api_key:
            yield "[Gemini Error: No Gemini API Key configured. Please add your GEMINI_API_KEY in Settings or .env]"
            return

        url = f"{self.BASE_URL}/{self.model_id}:streamGenerateContent?alt=sse&key={api_key}"
        body = self._format_contents(messages, generation_config.system_prompt)
        body["generationConfig"] = {
            "temperature": generation_config.temperature,
            "topP": generation_config.top_p,
            "topK": generation_config.top_k,
            "maxOutputTokens": generation_config.max_tokens,
        }

        try:
            with httpx.Client(timeout=60.0) as client:
                with client.stream("POST", url, json=body) as response:
                    if response.status_code != 200:
                        err_text = response.read().decode("utf-8", errors="replace")
                        logger.error(f"Gemini API returned status {response.status_code}: {err_text}")
                        yield f"[Gemini API Error {response.status_code}: {err_text}]"
                        return

                    for line in response.iter_lines():
                        line = line.strip()
                        if not line or not line.startswith("data: "):
                            continue
                        data_str = line[6:]
                        try:
                            chunk_data = json.loads(data_str)
                            candidates = chunk_data.get("candidates", [])
                            if candidates:
                                parts = candidates[0].get("content", {}).get("parts", [])
                                for p in parts:
                                    text = p.get("text", "")
                                    if text:
                                        yield text
                        except Exception as parse_err:
                            logger.debug(f"Could not parse Gemini chunk: {parse_err}")

        except Exception as e:
            logger.error(f"Gemini streaming exception: {e}")
            yield f"\n\n[Gemini Connection Error: {str(e)}]"

    def generate_complete(
        self,
        messages: List[LLMMessage],
        generation_config: LLMGenerationConfig
    ) -> Dict[str, Any]:
        api_key = self._get_api_key()
        if not api_key:
            return {
                "response": "[Gemini Error: No Gemini API Key configured.]",
                "elapsed_time_sec": 0.0,
                "tokens_generated": 0
            }

        url = f"{self.BASE_URL}/{self.model_id}:generateContent?key={api_key}"
        body = self._format_contents(messages, generation_config.system_prompt)
        body["generationConfig"] = {
            "temperature": generation_config.temperature,
            "topP": generation_config.top_p,
            "maxOutputTokens": generation_config.max_tokens,
        }

        t0 = time.time()
        try:
            with httpx.Client(timeout=45.0) as client:
                resp = client.post(url, json=body)
                latency = round(time.time() - t0, 3)
                if resp.status_code != 200:
                    return {
                        "response": f"[Gemini Error {resp.status_code}: {resp.text}]",
                        "elapsed_time_sec": latency,
                        "tokens_generated": 0
                    }
                res_data = resp.json()
                text = ""
                candidates = res_data.get("candidates", [])
                if candidates:
                    parts = candidates[0].get("content", {}).get("parts", [])
                    text = "".join(p.get("text", "") for p in parts)
                return {
                    "response": text,
                    "elapsed_time_sec": latency,
                    "tokens_generated": len(text) // 4
                }
        except Exception as e:
            return {
                "response": f"[Gemini Exception: {str(e)}]",
                "elapsed_time_sec": round(time.time() - t0, 3),
                "tokens_generated": 0
            }
