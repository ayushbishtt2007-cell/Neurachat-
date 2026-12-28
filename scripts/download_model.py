"""NeuraChat AI - Download Model Weights from Hugging Face Hub.

Usage:
    python scripts/download_model.py --model Qwen/Qwen2.5-0.5B-Instruct
    python scripts/download_model.py --model TinyLlama/TinyLlama-1.1B-Chat-v1.0
"""
import sys
import argparse
from pathlib import Path
from huggingface_hub import snapshot_download

# Add backend to sys.path
backend_path = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(backend_path))

from app.config import BASE_MODELS_DIR, SUPPORTED_MODELS

def main():
    parser = argparse.ArgumentParser(description="NeuraChat AI Model Downloader")
    parser.add_argument("--model", type=str, default="Qwen/Qwen2.5-0.5B-Instruct", choices=list(SUPPORTED_MODELS.keys()), help="Model to download")
    args = parser.parse_args()

    meta = SUPPORTED_MODELS[args.model]
    sanitized = args.model.replace("/", "--")
    target_dir = BASE_MODELS_DIR / sanitized

    print(f"\n========================================================")
    print(f"  Downloading Model: {meta['short_name']}")
    print(f"========================================================")
    print(f"Hugging Face Repo: {args.model}")
    print(f"Parameters:        {meta['params']}")
    print(f"Download Size:     ~{meta['size_mb']} MB")
    print(f"Destination:       {target_dir}")
    print(f"========================================================\n")

    target_dir.mkdir(parents=True, exist_ok=True)
    try:
        snapshot_download(
            repo_id=args.model,
            local_dir=str(target_dir),
            local_dir_use_symlinks=False,
            ignore_patterns=["*.msgpack", "*.h5", "*.ot"]
        )
        print(f"\nModel {args.model} successfully downloaded and ready for local inference/training!\n")
    except Exception as e:
        print(f"\nError downloading model: {e}\n")

if __name__ == "__main__":
    main()

