import base64
import json
import os
import uuid
import logging
from pathlib import Path
from typing import Any, Dict, List, Optional
import httpx

from app.config import OUTPUTS_DIR
from app.database.connection import get_db_connection
from app.services.llm.base import LLMMessage
from app.services.llm.manager import multi_model_manager

logger = logging.getLogger(__name__)

GENERATED_IMAGES_DIR = OUTPUTS_DIR / "generated_images"
GENERATED_IMAGES_DIR.mkdir(parents=True, exist_ok=True)

ASPECT_TO_RESOLUTION = {
    "1:1": "1024x1024",
    "16:9": "1344x768",
    "9:16": "768x1344",
    "4:3": "1152x896",
    "3:4": "896x1152",
}


class ImageGenerationService:
    """
    Configurable AI Image Generation service supporting cloud providers
    (Google Gemini Imagen / OpenAI Images / Hugging Face Inference API) with
    persistent gallery storage and zero fake placeholder generation.
    """

    def enhance_prompt(
        self,
        raw_prompt: str,
        style: str = "cinematic",
        model_id: str = "Qwen/Qwen2.5-0.5B-Instruct"
    ) -> str:
        """Expands a concise user prompt into a rich visual generation prompt using the active LLM."""
        clean = (raw_prompt or "").strip()
        if not clean:
            return ""

        instruction = (
            "You are a visual prompt engineer. Rewrite the user's idea into one concise, vivid image generation prompt "
            f"(under 60 words) emphasizing lighting, composition, texture, and '{style}' style. Output only the prompt text."
        )
        try:
            tokens = list(multi_model_manager.stream_chat(
                messages=[LLMMessage(role="user", content=clean)],
                model_id=model_id,
                response_mode="fast",
                custom_instructions=instruction,
                temperature=0.6,
                max_tokens=90
            ))
            enhanced = "".join(tokens).strip().strip('"')
            return enhanced if len(enhanced) > len(clean) else clean
        except Exception as e:
            logger.warning("Prompt enhancement fallback to raw prompt: %s", e)
            return clean

    def _get_hf_token(self) -> str:
        cfg = multi_model_manager.get_provider_config("huggingface")
        return cfg.get("api_key") or os.getenv("HF_API_TOKEN", "") or os.getenv("HUGGINGFACEHUB_API_TOKEN", "")

    def get_provider_readiness(self) -> List[Dict[str, Any]]:
        """Reports configured image generation providers cleanly without exposing raw keys."""
        gemini_ok = bool(multi_model_manager.get_provider_config("gemini").get("api_key"))
        openai_ok = bool(multi_model_manager.get_provider_config("openai").get("api_key"))
        hf_ok = bool(self._get_hf_token())

        return [
            {
                "id": "gemini",
                "name": "Google Gemini / Imagen 3",
                "configured": gemini_ok,
                "required_env": "GEMINI_API_KEY",
                "supports_variations": True
            },
            {
                "id": "openai",
                "name": "OpenAI DALL-E 3 / Compatible",
                "configured": openai_ok,
                "required_env": "OPENAI_API_KEY",
                "supports_variations": False
            },
            {
                "id": "huggingface",
                "name": "Hugging Face FLUX / SDXL Inference",
                "configured": hf_ok,
                "required_env": "HF_API_TOKEN",
                "supports_variations": False
            }
        ]

    def generate_image(
        self,
        prompt: str,
        provider: str = "auto",
        aspect_ratio: str = "1:1",
        resolution: Optional[str] = None,
        project_id: str = "proj_default",
        enhance: bool = False,
        style: str = "photorealistic",
        reference_image_data_url: Optional[str] = None
    ) -> Dict[str, Any]:
        clean_prompt = (prompt or "").strip()
        if not clean_prompt:
            return {"status": "error", "error": "Prompt cannot be empty."}

        resolved_aspect = aspect_ratio if aspect_ratio in ASPECT_TO_RESOLUTION else "1:1"
        resolved_res = resolution or ASPECT_TO_RESOLUTION[resolved_aspect]
        final_prompt = self.enhance_prompt(clean_prompt, style=style) if enhance else clean_prompt

        # Resolve provider automatically if 'auto'
        chosen_provider = provider
        if chosen_provider == "auto":
            for p in self.get_provider_readiness():
                if p["configured"]:
                    chosen_provider = p["id"]
                    break

        if chosen_provider == "auto":
            return {
                "status": "provider_not_configured",
                "needs_api_key": True,
                "error": (
                    "No image-generation cloud API key is configured. Running SDXL/FLUX locally on a CPU-only Acer Aspire 15 laptop "
                    "would exceed available memory and take minutes per image. Configure a Google Gemini (`gemini`), OpenAI (`openai`), "
                    "or Hugging Face (`huggingface`) API key in Model Settings to generate real images."
                ),
                "providers": self.get_provider_readiness()
            }

        try:
            img_bytes: Optional[bytes] = None
            model_used = ""

            if chosen_provider == "gemini":
                img_bytes, model_used = self._generate_with_gemini(
                    final_prompt, resolved_aspect, reference_image_data_url
                )
            elif chosen_provider == "openai":
                img_bytes, model_used = self._generate_with_openai(final_prompt, resolved_res)
            elif chosen_provider == "huggingface":
                img_bytes, model_used = self._generate_with_huggingface(final_prompt)
            else:
                return {"status": "error", "error": f"Unsupported image provider '{chosen_provider}'."}

            if not img_bytes:
                return {"status": "error", "error": f"Provider '{chosen_provider}' returned no image bytes."}

            img_id = f"img_{uuid.uuid4().hex[:12]}"
            file_path = GENERATED_IMAGES_DIR / f"{img_id}.png"
            file_path.write_bytes(img_bytes)

            conn = get_db_connection()
            conn.execute("""
                INSERT INTO generated_images (
                    id, project_id, prompt, enhanced_prompt, provider, model_used,
                    aspect_ratio, resolution, file_path, status, error_message, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'completed', '', datetime('now'))
            """, (
                img_id,
                project_id or "proj_default",
                clean_prompt,
                final_prompt if enhance else "",
                chosen_provider,
                model_used,
                resolved_aspect,
                resolved_res,
                str(file_path.name)
            ))
            conn.commit()
            conn.close()

            return {
                "status": "completed",
                "id": img_id,
                "project_id": project_id or "proj_default",
                "prompt": clean_prompt,
                "enhanced_prompt": final_prompt if enhance else "",
                "provider": chosen_provider,
                "model_used": model_used,
                "aspect_ratio": resolved_aspect,
                "resolution": resolved_res,
                "image_url": f"/api/multimodal/images/{img_id}/file"
            }

        except Exception as e:
            logger.error("Image generation failed (%s): %s", chosen_provider, e)
            return {
                "status": "error",
                "provider": chosen_provider,
                "error": str(e)
            }

    def _generate_with_gemini(
        self, prompt: str, aspect_ratio: str, reference_image_data_url: Optional[str] = None
    ) -> tuple[bytes, str]:
        api_key = multi_model_manager.get_provider_config("gemini").get("api_key", "")
        if not api_key:
            raise RuntimeError("Gemini API key is not configured.")

        # Use Gemini 2.0 Flash Image Generation / Imagen 3 endpoint
        model_id = "gemini-2.0-flash-exp-image-generation"
        url = f"https://generativelanguage.googleapis.com/v1beta/models/{model_id}:generateContent?key={api_key}"
        parts: List[Dict[str, Any]] = []
        if reference_image_data_url and "base64," in reference_image_data_url:
            hdr, b64 = reference_image_data_url.split("base64,", 1)
            mime = "image/jpeg" if "jpeg" in hdr or "jpg" in hdr else "image/png"
            parts.append({"inline_data": {"mime_type": mime, "data": b64}})
        parts.append({"text": f"{prompt} (Aspect ratio: {aspect_ratio})"})

        body = {
            "contents": [{"parts": parts}],
            "generationConfig": {"responseModalities": ["TEXT", "IMAGE"]}
        }

        with httpx.Client(timeout=60.0) as client:
            resp = client.post(url, json=body)
            if resp.status_code != 200:
                raise RuntimeError(f"Gemini Image API returned {resp.status_code}: {resp.text[:300]}")
            data = resp.json()
            for cand in data.get("candidates", []):
                for part in cand.get("content", {}).get("parts", []):
                    inline = part.get("inlineData") or part.get("inline_data")
                    if inline and inline.get("data"):
                        return base64.b64decode(inline["data"]), model_id
            raise RuntimeError("Gemini returned no image attachment in response.")

    def _generate_with_openai(self, prompt: str, resolution: str) -> tuple[bytes, str]:
        cfg = multi_model_manager.get_provider_config("openai")
        api_key = cfg.get("api_key", "")
        if not api_key:
            raise RuntimeError("OpenAI API key is not configured.")
        base_url = (cfg.get("base_url") or "https://api.openai.com/v1").rstrip("/")
        model_id = "dall-e-3"
        size = resolution if resolution in ("1024x1024", "1792x1024", "1024x1792") else "1024x1024"

        with httpx.Client(timeout=60.0) as client:
            resp = client.post(
                f"{base_url}/images/generations",
                headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
                json={"model": model_id, "prompt": prompt, "n": 1, "size": size, "response_format": "b64_json"}
            )
            if resp.status_code != 200:
                raise RuntimeError(f"OpenAI Images API returned {resp.status_code}: {resp.text[:300]}")
            data = resp.json()
            b64 = data["data"][0].get("b64_json")
            if b64:
                return base64.b64decode(b64), model_id
            img_url = data["data"][0].get("url")
            if img_url:
                img_resp = client.get(img_url)
                return img_resp.content, model_id
            raise RuntimeError("OpenAI Images API returned neither b64_json nor URL.")

    def _generate_with_huggingface(self, prompt: str) -> tuple[bytes, str]:
        token = self._get_hf_token()
        if not token:
            raise RuntimeError("Hugging Face API token (HF_API_TOKEN) is not configured.")
        model_id = "black-forest-labs/FLUX.1-schnell"
        url = f"https://router.huggingface.co/hf-inference/models/{model_id}"
        with httpx.Client(timeout=60.0) as client:
            resp = client.post(
                url,
                headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"},
                json={"inputs": prompt}
            )
            if resp.status_code != 200:
                raise RuntimeError(f"Hugging Face Inference API returned {resp.status_code}: {resp.text[:300]}")
            return resp.content, model_id

    def list_images(self, project_id: Optional[str] = None, limit: int = 40) -> List[Dict[str, Any]]:
        conn = get_db_connection()
        if project_id and project_id != "all":
            rows = conn.execute(
                "SELECT * FROM generated_images WHERE project_id = ? ORDER BY created_at DESC LIMIT ?",
                (project_id, limit)
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM generated_images ORDER BY created_at DESC LIMIT ?",
                (limit,)
            ).fetchall()
        conn.close()

        return [
            {
                "id": r["id"],
                "project_id": r["project_id"],
                "prompt": r["prompt"],
                "enhanced_prompt": r["enhanced_prompt"],
                "provider": r["provider"],
                "model_used": r["model_used"],
                "aspect_ratio": r["aspect_ratio"],
                "resolution": r["resolution"],
                "status": r["status"],
                "image_url": f"/api/multimodal/images/{r['id']}/file",
                "created_at": r["created_at"]
            }
            for r in rows
        ]

    def get_image_file_path(self, image_id: str) -> Optional[Path]:
        conn = get_db_connection()
        row = conn.execute("SELECT file_path FROM generated_images WHERE id = ?", (image_id,)).fetchone()
        conn.close()
        if not row or not row["file_path"]:
            return None
        candidate = (GENERATED_IMAGES_DIR / row["file_path"]).resolve()
        if not str(candidate).startswith(str(GENERATED_IMAGES_DIR.resolve())):
            return None
        return candidate if candidate.exists() else None

    def delete_image(self, image_id: str) -> bool:
        path = self.get_image_file_path(image_id)
        if path and path.exists():
            try:
                path.unlink()
            except Exception:
                pass
        conn = get_db_connection()
        res = conn.execute("DELETE FROM generated_images WHERE id = ?", (image_id,))
        conn.commit()
        conn.close()
        return res.rowcount > 0


image_generation_service = ImageGenerationService()
