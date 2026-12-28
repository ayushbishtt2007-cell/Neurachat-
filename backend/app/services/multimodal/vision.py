import base64
import io
import logging
from typing import Any, Dict, List, Optional
from PIL import Image, ImageStat

from app.services.llm.base import LLMMessage, LLMGenerationConfig
from app.services.llm.manager import multi_model_manager
from app.services.llm.registry import STANDARD_MODEL_CATALOG

logger = logging.getLogger(__name__)

TASK_PROMPTS = {
    "describe": "Provide a clear, detailed description of what appears in this image, including objects, layout, text, colors, and context.",
    "ocr": "Extract all visible text from this image accurately, preserving headings, tables, and structure.",
    "diagram": "Explain this diagram or flowchart step by step: identify components, relationships, inputs/outputs, and control flow.",
    "chart": "Interpret this chart or graph: identify axes, metrics, key trends, outliers, and data takeaways.",
    "screenshot": "Analyze this UI or programming screenshot: summarize what is displayed, spot any errors/warnings, and explain actionable next steps.",
    "compare": "Compare the two provided images carefully: highlight visual differences, structural changes, and common elements.",
    "vqa": "Answer the user's question directly and accurately based only on what is visible in the image."
}


class VisionService:
    """
    Multimodal Vision & Image Inspection service.
    Combines deterministic Pillow structural/color/EXIF inspection, optional pytesseract OCR,
    and automatic routing to vision-capable LLMs (Gemini, OpenAI Vision, Ollama LLaVA).
    """

    @staticmethod
    def is_model_vision_capable(model_id: str) -> bool:
        meta = STANDARD_MODEL_CATALOG.get(model_id)
        if meta:
            return bool(meta.get("supports_vision", False))
        lower = model_id.lower()
        return any(tag in lower for tag in ["vision", "llava", "vl", "gpt-4o", "gemini", "claude-3"])

    @staticmethod
    def _decode_data_url(data_url: str) -> bytes:
        if "base64," in data_url:
            _, b64 = data_url.split("base64,", 1)
        else:
            b64 = data_url
        return base64.b64decode(b64)

    @staticmethod
    def inspect_image(data_url: str, filename: str = "image.png") -> Dict[str, Any]:
        """Performs local deterministic image metadata, color, and optional OCR inspection."""
        raw_bytes = VisionService._decode_data_url(data_url)
        size_kb = round(len(raw_bytes) / 1024, 2)

        with Image.open(io.BytesIO(raw_bytes)) as img:
            width, height = img.size
            fmt = img.format or "PNG"
            mode = img.mode
            aspect = round(width / max(1, height), 2)

            rgb_img = img.convert("RGB")
            stat = ImageStat.Stat(rgb_img)
            mean_rgb = [int(round(c)) for c in stat.mean[:3]]
            avg_hex = "#{:02x}{:02x}{:02x}".format(*mean_rgb)
            brightness = round((0.299 * mean_rgb[0] + 0.587 * mean_rgb[1] + 0.114 * mean_rgb[2]) / 255.0, 2)

            # Optional local OCR via pytesseract if user has Tesseract installed
            ocr_text = ""
            try:
                import pytesseract  # type: ignore
                ocr_text = pytesseract.image_to_string(rgb_img).strip()
            except Exception:
                ocr_text = ""

        return {
            "filename": filename,
            "format": fmt,
            "dimensions": f"{width}x{height}",
            "width": width,
            "height": height,
            "aspect_ratio": aspect,
            "color_mode": mode,
            "size_kb": size_kb,
            "average_color_hex": avg_hex,
            "brightness_score": brightness,
            "local_ocr_text": ocr_text
        }

    def analyze(
        self,
        image_data_url: str,
        prompt: str = "",
        task_type: str = "describe",
        model_id: str = "Qwen/Qwen2.5-0.5B-Instruct",
        second_image_data_url: Optional[str] = None
    ) -> Dict[str, Any]:
        """
        Inspects image(s) locally and runs multimodal vision inference if a vision-capable
        model is active or configured. Never fabricates visual descriptions for text-only models.
        """
        meta_primary = self.inspect_image(image_data_url, "primary_image")
        meta_secondary = (
            self.inspect_image(second_image_data_url, "comparison_image")
            if second_image_data_url
            else None
        )

        # Determine target vision model
        chosen_model = model_id
        vision_supported = self.is_model_vision_capable(chosen_model)
        used_fallback_vision = False

        if not vision_supported:
            # Check if Gemini API key is configured as an automatic cloud vision fallback
            gemini_cfg = multi_model_manager.get_provider_config("gemini")
            if gemini_cfg.get("api_key"):
                chosen_model = "gemini-2.0-flash"
                vision_supported = True
                used_fallback_vision = True

        if not vision_supported:
            ocr_note = (
                f"\n\n**Local OCR Extracted Text:**\n```\n{meta_primary['local_ocr_text']}\n```"
                if meta_primary.get("local_ocr_text")
                else ""
            )
            return {
                "status": "vision_model_required",
                "model_used": model_id,
                "supports_vision": False,
                "metadata": meta_primary,
                "secondary_metadata": meta_secondary,
                "analysis": (
                    f"The currently selected model (`{model_id}`) is text-only and does not support visual image inputs.\n\n"
                    f"**Deterministic Image Inspection:**\n"
                    f"- Resolution: `{meta_primary['dimensions']}` ({meta_primary['format']}, {meta_primary['size_kb']} KB)\n"
                    f"- Color Mode: `{meta_primary['color_mode']}` · Dominant Tone: `{meta_primary['average_color_hex']}` · Brightness: `{meta_primary['brightness_score']}`\n"
                    + (f"- Comparison Image: `{meta_secondary['dimensions']}` ({meta_secondary['size_kb']} KB)\n" if meta_secondary else "")
                    + ocr_note
                    + "\n\n**How to enable full AI Vision:** Select a vision-capable model (such as `Gemini 2.0 Flash` or an OpenAI-compatible vision endpoint) and configure its API key in the Model Selector."
                )
            }

        # Build prompt for vision-capable adapter
        base_directive = TASK_PROMPTS.get(task_type, TASK_PROMPTS["describe"])
        full_prompt = f"{base_directive}\n\nUser Question: {prompt.strip()}" if prompt.strip() else base_directive

        adapter = multi_model_manager.get_adapter(chosen_model)
        if not adapter.is_available():
            return {
                "status": "vision_key_missing",
                "model_used": chosen_model,
                "supports_vision": True,
                "metadata": meta_primary,
                "secondary_metadata": meta_secondary,
                "analysis": (
                    f"`{chosen_model}` supports vision inputs, but its provider API key is not configured yet. "
                    f"Add your API key in the Model Selector to run visual Q&A, OCR, and diagram/chart analysis."
                )
            }

        messages = [LLMMessage(role="user", content=full_prompt, image_data_url=image_data_url)]
        if second_image_data_url:
            messages.append(LLMMessage(
                role="user",
                content="Second comparison image attached for side-by-side analysis.",
                image_data_url=second_image_data_url
            ))

        res = adapter.generate_complete(
            messages=messages,
            generation_config=LLMGenerationConfig(
                temperature=0.3,
                max_tokens=900,
                system_prompt="You are NeuraChat's Multimodal Vision Analyst. Describe only what is actually present in the image(s)."
            )
        )

        return {
            "status": "success",
            "model_used": chosen_model,
            "used_fallback_vision": used_fallback_vision,
            "supports_vision": True,
            "metadata": meta_primary,
            "secondary_metadata": meta_secondary,
            "analysis": res.get("response", ""),
            "elapsed_time_sec": res.get("elapsed_time_sec", 0.0)
        }


vision_service = VisionService()
