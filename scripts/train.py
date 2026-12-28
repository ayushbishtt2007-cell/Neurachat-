"""NeuraChat AI - Standalone CLI Training Script for LoRA Fine-Tuning.

Usage:
    python scripts/train.py --model Qwen/Qwen2.5-0.5B-Instruct --dataset sample_conversations.jsonl --epochs 3 --batch-size 1
"""
import sys
import argparse
import time
from pathlib import Path

# Add backend to sys.path
backend_path = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(backend_path))

from app.schemas.training import TrainingConfig
from app.training.trainer import training_pipeline

def main():
    parser = argparse.ArgumentParser(description="NeuraChat AI CLI Trainer")
    parser.add_argument("--model", type=str, default="Qwen/Qwen2.5-0.5B-Instruct", help="Base model identifier")
    parser.add_argument("--dataset", type=str, default="sample_conversations.jsonl", help="Dataset filename")
    parser.add_argument("--epochs", type=int, default=3, help="Number of training epochs")
    parser.add_argument("--lr", type=float, default=2e-4, help="Learning rate")
    parser.add_argument("--batch-size", type=int, default=1, help="Per-device batch size")
    parser.add_argument("--grad-accum", type=int, default=4, help="Gradient accumulation steps")
    parser.add_argument("--max-len", type=int, default=512, help="Max sequence length")
    parser.add_argument("--lora-r", type=int, default=8, help="LoRA rank (r)")
    parser.add_argument("--lora-alpha", type=int, default=16, help="LoRA alpha")
    parser.add_argument("--name", type=str, default="neurachat-cli-run", help="Job name")
    args = parser.parse_args()

    config = TrainingConfig(
        job_name=args.name,
        base_model=args.model,
        dataset_name=args.dataset,
        epochs=args.epochs,
        learning_rate=args.lr,
        batch_size=args.batch_size,
        grad_accum_steps=args.grad_accum,
        max_seq_length=args.max_len,
        lora_r=args.lora_r,
        lora_alpha=args.lora_alpha
    )

    print(f"\n========================================================")
    print(f"  NeuraChat AI - LoRA Fine-Tuning Runner")
    print(f"========================================================")
    print(f"Job Name:        {config.job_name}")
    print(f"Base Model:      {config.base_model}")
    print(f"Dataset:         {config.dataset_name}")
    print(f"Epochs:          {config.epochs}")
    print(f"Batch Size:      {config.batch_size} (Grad Accum: {config.grad_accum_steps})")
    print(f"LoRA Rank (r):   {config.lora_r} (Alpha: {config.lora_alpha})")
    print(f"========================================================\n")

    # Add terminal listener to print logs in real-time
    def print_log(event):
        if event.get("type") == "log":
            print(event["data"]["log"])

    training_pipeline.add_listener(print_log)

    job_id = training_pipeline.start_training(config)
    print(f"Training launched with Job ID: {job_id}\n")

    try:
        while True:
            status = training_pipeline.get_status()
            if status.status in ["completed", "stopped", "failed"]:
                print(f"\nFinished with status: [{status.status.upper()}]")
                if status.error_message:
                    print(f"Error: {status.error_message}")
                break
            time.sleep(1.0)
    except KeyboardInterrupt:
        print("\nInterrupt signal received! Requesting safe stop...")
        training_pipeline.stop_training()
        while training_pipeline.get_status().status not in ["stopped", "failed", "completed"]:
            time.sleep(0.5)
        print("Training stopped safely.")

if __name__ == "__main__":
    main()

