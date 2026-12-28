"""NeuraChat AI - Interactive Terminal Chat Client.

Usage:
    python scripts/chat.py --model Qwen/Qwen2.5-0.5B-Instruct
    python scripts/chat.py --model Qwen/Qwen2.5-0.5B-Instruct --fine-tuned neurachat-lora-run-1
"""
import sys
import argparse
from pathlib import Path

# Add backend to sys.path
backend_path = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(backend_path))

from app.inference.engine import inference_engine

def main():
    parser = argparse.ArgumentParser(description="NeuraChat AI Terminal Chat")
    parser.add_argument("--model", type=str, default="Qwen/Qwen2.5-0.5B-Instruct", help="Base model identifier")
    parser.add_argument("--fine-tuned", type=str, default=None, help="Fine-tuned LoRA adapter name (optional)")
    args = parser.parse_args()

    print(f"\n========================================================")
    print(f"  NeuraChat AI - Local Terminal Chat")
    print(f"========================================================")
    print(f"Base Model:       {args.model}")
    print(f"Fine-Tuned Adapter: {args.fine_tuned or 'None (Base Model)'}")
    print(f"Commands: Type 'exit' or 'quit' to close, 'clear' for new topic.")
    print(f"========================================================\n")

    print("Loading model weights into memory...")
    if args.fine_tuned:
        success, msg = inference_engine.load_model(args.model, is_fine_tuned=True, adapter_name=args.fine_tuned)
    else:
        success, msg = inference_engine.load_model(args.model, is_fine_tuned=False)

    print(f"Status: {msg}\n")
    history = []

    while True:
        try:
            user_input = input("\nYou > ").strip()
            if not user_input:
                continue
            if user_input.lower() in ["exit", "quit"]:
                print("Exiting NeuraChat AI. Goodbye!")
                break
            if user_input.lower() == "clear":
                history = []
                print("[Conversation cleared]")
                continue

            history.append({"role": "user", "content": user_input})
            print("\nNeuraChat > ", end="", flush=True)

            tokens = []
            for token in inference_engine.generate_stream(history):
                tokens.append(token)
                print(token, end="", flush=True)
            print()

            history.append({"role": "assistant", "content": "".join(tokens)})

        except KeyboardInterrupt:
            print("\nExiting NeuraChat AI. Goodbye!")
            break

if __name__ == "__main__":
    main()

