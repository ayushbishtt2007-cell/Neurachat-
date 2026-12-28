"""NeuraChat AI - CLI Evaluation Runner.

Usage:
    python scripts/evaluate.py --base Qwen/Qwen2.5-0.5B-Instruct --fine-tuned neurachat-lora-run-1
"""
import sys
import argparse
from pathlib import Path

# Add backend to sys.path
backend_path = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(backend_path))

from app.schemas.evaluation import EvaluationRequest
from app.services.evaluation_service import evaluation_service

def main():
    parser = argparse.ArgumentParser(description="NeuraChat AI Model Evaluator")
    parser.add_argument("--base", type=str, default="Qwen/Qwen2.5-0.5B-Instruct", help="Base model identifier")
    parser.add_argument("--fine-tuned", type=str, required=True, help="Fine-tuned model / adapter name")
    parser.add_argument("--dataset", type=str, default="eval_prompts.jsonl", help="Evaluation prompts file")
    args = parser.parse_args()

    print(f"\n========================================================")
    print(f"  NeuraChat AI - Model Evaluation & Comparison")
    print(f"========================================================")
    print(f"Base Model:       {args.base}")
    print(f"Fine-Tuned Model: {args.fine_tuned}")
    print(f"Test Prompts:     {args.dataset}")
    print(f"========================================================\n")

    req = EvaluationRequest(
        eval_name=f"cli_eval_{args.fine_tuned}",
        base_model=args.base,
        fine_tuned_model=args.fine_tuned,
        dataset_name=args.dataset
    )

    result = evaluation_service.run_side_by_side_evaluation(req)

    print(f"\n--- EVALUATION SUMMARY ---")
    print(f"Total Prompts Tested:   {result.total_prompts}")
    print(f"Avg Base Latency:       {result.avg_base_latency}s")
    print(f"Avg Fine-Tuned Latency: {result.avg_fine_tuned_latency}s\n")

    for i, sample in enumerate(result.samples, 1):
        print(f"========================================================")
        print(f"Prompt {i} [{sample.category}]: {sample.prompt}")
        print(f"--------------------------------------------------------")
        print(f"[BASE MODEL ({sample.base_latency_sec}s)]:\n{sample.base_response}\n")
        print(f"--------------------------------------------------------")
        print(f"[FINE-TUNED MODEL ({sample.fine_tuned_latency_sec}s)]:\n{sample.fine_tuned_response}")
        print(f"========================================================\n")

if __name__ == "__main__":
    main()

