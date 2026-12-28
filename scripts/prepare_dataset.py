"""NeuraChat AI - Dataset Preparation and Validation Utility.

Usage:
    python scripts/prepare_dataset.py --file sample_conversations.jsonl
    python scripts/prepare_dataset.py --file data/datasets/sample_conversations.jsonl --split 0.1
"""
import sys
import argparse
from pathlib import Path

# Add backend to sys.path
backend_path = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(backend_path))

from app.services.dataset_service import dataset_service
from app.config import DATASETS_DIR

def main():
    parser = argparse.ArgumentParser(description="NeuraChat AI Dataset Preparation")
    parser.add_argument("--file", type=str, required=True, help="Filename inside data/datasets/ or path to dataset file")
    parser.add_argument("--split", type=float, default=0.1, help="Validation split ratio (default: 0.1)")
    args = parser.parse_args()

    file_name = Path(args.file).name
    print(f"\n========================================================")
    print(f"  NeuraChat AI Dataset Inspector: {file_name}")
    print(f"========================================================\n")

    validation = dataset_service.validate_dataset(file_name)

    print(f"Validation Status: {'[VALID]' if validation.is_valid else '[INVALID]'}")
    print(f"Detected Format:   {validation.format_detected}")
    print(f"Total Records:     {validation.total_records}")
    print(f"Valid Records:     {validation.valid_records}")
    print(f"Invalid Records:   {validation.invalid_records}")
    print(f"Empty Records:     {validation.empty_records}")
    print(f"Duplicates Cleaned:{validation.duplicates_removed}")

    if validation.warnings:
        print("\nWarnings:")
        for w in validation.warnings:
            print(f"  - {w}")

    if validation.errors:
        print("\nErrors:")
        for e in validation.errors:
            print(f"  - {e}")

    print("\nSample Preview (First 2 standardized records):")
    for i, s in enumerate(validation.sample_preview[:2], 1):
        print(f"\n--- Example {i} ---")
        msgs = s.get("messages", [])
        for m in msgs:
            role = m.get("role", "unknown").upper()
            content = m.get("content", "")
            print(f"[{role}]: {content[:180]}{'...' if len(content) > 180 else ''}")

    print("\n========================================================\n")

if __name__ == "__main__":
    main()

