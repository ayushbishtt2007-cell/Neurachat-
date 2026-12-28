import logging
from typing import Any, Dict, List, Optional
import httpx

from app.database.connection import get_db_connection
from app.services.llm.manager import multi_model_manager

logger = logging.getLogger(__name__)

SUPPORTED_VOICE_LANGUAGES = [
    {"code": "en-US", "label": "English (US)", "native": "English"},
    {"code": "en-IN", "label": "English (India)", "native": "English (IN)"},
    {"code": "hi-IN", "label": "Hindi (India)", "native": "हिन्दी"},
    {"code": "es-ES", "label": "Spanish", "native": "Español"},
    {"code": "fr-FR", "label": "French", "native": "Français"},
    {"code": "de-DE", "label": "German", "native": "Deutsch"},
    {"code": "ja-JP", "label": "Japanese", "native": "日本語"},
    {"code": "zh-CN", "label": "Chinese (Mandarin)", "native": "中文"},
]


class VoiceService:
    """
    Manages persistent voice preferences (Hindi, English, multilingual),
    VAD/speech speed settings, and optional cloud Whisper STT transcription.
    """

    def get_settings(self, user_id: str = "usr_default_aarav") -> Dict[str, Any]:
        conn = get_db_connection()
        row = conn.execute("SELECT * FROM voice_settings WHERE user_id = ?", (user_id,)).fetchone()
        conn.close()

        if not row:
            return {
                "user_id": user_id,
                "language": "en-US",
                "voice_name": "",
                "speech_rate": 1.0,
                "auto_speak": True,
                "vad_enabled": True,
                "supported_languages": SUPPORTED_VOICE_LANGUAGES,
                "whisper_cloud_available": self._has_whisper_key()
            }

        return {
            "user_id": row["user_id"],
            "language": row["language"],
            "voice_name": row["voice_name"],
            "speech_rate": row["speech_rate"],
            "auto_speak": bool(row["auto_speak"]),
            "vad_enabled": bool(row["vad_enabled"]),
            "updated_at": row["updated_at"],
            "supported_languages": SUPPORTED_VOICE_LANGUAGES,
            "whisper_cloud_available": self._has_whisper_key()
        }

    def update_settings(
        self,
        user_id: str = "usr_default_aarav",
        language: Optional[str] = None,
        voice_name: Optional[str] = None,
        speech_rate: Optional[float] = None,
        auto_speak: Optional[bool] = None,
        vad_enabled: Optional[bool] = None
    ) -> Dict[str, Any]:
        current = self.get_settings(user_id)
        new_lang = language if language is not None else current["language"]
        new_voice = voice_name if voice_name is not None else current["voice_name"]
        new_rate = max(0.5, min(2.0, float(speech_rate))) if speech_rate is not None else current["speech_rate"]
        new_auto = 1 if (auto_speak if auto_speak is not None else current["auto_speak"]) else 0
        new_vad = 1 if (vad_enabled if vad_enabled is not None else current["vad_enabled"]) else 0

        conn = get_db_connection()
        conn.execute("""
            INSERT INTO voice_settings (user_id, language, voice_name, speech_rate, auto_speak, vad_enabled, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
            ON CONFLICT(user_id) DO UPDATE SET
                language = excluded.language,
                voice_name = excluded.voice_name,
                speech_rate = excluded.speech_rate,
                auto_speak = excluded.auto_speak,
                vad_enabled = excluded.vad_enabled,
                updated_at = excluded.updated_at
        """, (user_id, new_lang, new_voice, new_rate, new_auto, new_vad))
        conn.commit()
        conn.close()
        return self.get_settings(user_id)

    def _has_whisper_key(self) -> bool:
        groq_key = multi_model_manager.get_provider_config("groq").get("api_key")
        openai_key = multi_model_manager.get_provider_config("openai").get("api_key")
        return bool(groq_key or openai_key)

    async def transcribe_audio(
        self,
        audio_bytes: bytes,
        filename: str = "audio.webm",
        language: str = "en"
    ) -> Dict[str, Any]:
        """
        Transcribes uploaded audio via Groq Whisper or OpenAI Whisper if configured.
        Otherwise signals frontend to use native low-latency browser Web Speech STT.
        """
        lang_short = language.split("-")[0] if language else "en"
        groq_key = multi_model_manager.get_provider_config("groq").get("api_key")
        openai_cfg = multi_model_manager.get_provider_config("openai")
        openai_key = openai_cfg.get("api_key")

        if groq_key:
            url = "https://api.groq.com/openai/v1/audio/transcriptions"
            key = groq_key
            model = "whisper-large-v3-turbo"
            provider = "groq"
        elif openai_key:
            base = (openai_cfg.get("base_url") or "https://api.openai.com/v1").rstrip("/")
            url = f"{base}/audio/transcriptions"
            key = openai_key
            model = "whisper-1"
            provider = "openai"
        else:
            return {
                "status": "browser_stt_recommended",
                "text": "",
                "message": "No Groq/OpenAI Whisper API key configured; browser native Web Speech API handles real-time STT locally."
            }

        try:
            async with httpx.AsyncClient(timeout=30.0) as client:
                files = {"file": (filename, audio_bytes, "audio/webm")}
                data = {"model": model, "language": lang_short}
                resp = await client.post(
                    url,
                    headers={"Authorization": f"Bearer {key}"},
                    files=files,
                    data=data
                )
                if resp.status_code != 200:
                    return {"status": "error", "error": f"Whisper API returned {resp.status_code}: {resp.text[:250]}"}
                payload = resp.json()
                return {
                    "status": "success",
                    "provider": provider,
                    "model": model,
                    "text": payload.get("text", "").strip()
                }
        except Exception as e:
            return {"status": "error", "error": f"Audio transcription failed: {str(e)}"}


voice_service = VoiceService()
