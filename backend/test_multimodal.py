import base64
import io
import json
from PIL import Image

from app.database.connection import init_db
from app.services.multimodal.vision import vision_service
from app.services.multimodal.image_gen import image_generation_service
from app.services.multimodal.voice import voice_service

init_db()


def make_test_png_data_url(color=(40, 120, 220), size=(64, 48)) -> str:
    img = Image.new("RGB", size, color=color)
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("utf-8")
    return f"data:image/png;base64,{b64}"


def test_phase8():
    print("--- 1. Testing Vision Model Capability Auto-Detection ---")
    assert vision_service.is_model_vision_capable("gemini-2.0-flash") is True
    assert vision_service.is_model_vision_capable("Qwen/Qwen2.5-0.5B-Instruct") is False

    print("\n--- 2. Testing Vision Analysis & Image Comparison ---")
    img1 = make_test_png_data_url((40, 120, 220), (120, 80))
    img2 = make_test_png_data_url((220, 60, 40), (120, 80))
    vis_res = vision_service.analyze(
        image_data_url=img1,
        second_image_data_url=img2,
        prompt="Compare these two test images.",
        task_type="compare",
        model_id="Qwen/Qwen2.5-0.5B-Instruct"
    )
    print("Vision Status:", vis_res["status"], "| Dim:", vis_res["metadata"]["dimensions"], "| Hex:", vis_res["metadata"]["average_color_hex"])
    assert vis_res["metadata"]["dimensions"] == "120x80"
    assert vis_res["secondary_metadata"]["dimensions"] == "120x80"
    assert vis_res["status"] in ("vision_model_required", "success", "vision_key_missing")

    print("\n--- 3. Testing Image Generation Provider Readiness & No-Fake Policy ---")
    providers = image_generation_service.get_provider_readiness()
    print("Providers:", [(p["id"], p["configured"]) for p in providers])
    assert len(providers) == 3

    if not any(p["configured"] for p in providers):
        gen_res = image_generation_service.generate_image(prompt="Futuristic glass lab", provider="auto")
        print("Unconfigured Gen Status:", gen_res["status"])
        assert gen_res["status"] == "provider_not_configured"
        assert gen_res["needs_api_key"] is True

    # Verify path traversal guard
    assert image_generation_service.get_image_file_path("../../etc/passwd") is None

    print("\n--- 4. Testing Voice AI Config Persistence (Hindi + Speed) ---")
    updated = voice_service.update_settings(
        user_id="usr_default_aarav",
        language="hi-IN",
        speech_rate=1.2,
        auto_speak=True,
        vad_enabled=True
    )
    print("Updated Voice Config:", updated["language"], updated["speech_rate"])
    assert updated["language"] == "hi-IN"
    assert updated["speech_rate"] == 1.2
    assert any(l["code"] == "hi-IN" for l in updated["supported_languages"])

    # Restore default en-US cleanly
    voice_service.update_settings(user_id="usr_default_aarav", language="en-US", speech_rate=1.0)

    print("\n=== ALL PHASE 8 MULTIMODAL TESTS PASSED! ===")


if __name__ == "__main__":
    test_phase8()
