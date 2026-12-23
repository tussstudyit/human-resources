#!/usr/bin/env python3
"""QLoRA smoke/full training for the local UpCareer HR dataset."""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import unsloth
from datasets import load_dataset
from trl import SFTConfig, SFTTrainer
from unsloth import FastLanguageModel


ROOT = Path(__file__).resolve().parent
DATASET = ROOT / "data" / "upcareer_hr_sft.jsonl"
DEFAULT_OUTPUT = ROOT / "output" / "qwen25-1.5b-hr-lora"
BASE_MODEL = "unsloth/Qwen2.5-1.5B-Instruct-bnb-4bit"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--dataset", type=Path, default=DATASET)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--model", default=BASE_MODEL)
    parser.add_argument("--max-steps", type=int, default=10)
    parser.add_argument("--epochs", type=float, default=1.0)
    parser.add_argument("--max-seq-length", type=int, default=1024)
    parser.add_argument("--merge-16bit", action="store_true")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if not args.dataset.is_file():
        raise FileNotFoundError(f"Dataset not found: {args.dataset}")
    if args.max_steps == 0 or args.max_steps < -1:
        raise ValueError("--max-steps must be -1 or a positive integer")

    import torch

    if not torch.cuda.is_available():
        raise RuntimeError("CUDA GPU is required for this QLoRA configuration")

    print(f"GPU: {torch.cuda.get_device_name(0)}")
    print(f"Dataset: {args.dataset}")
    print(f"Base model: {args.model}")
    torch.cuda.reset_peak_memory_stats()

    model, tokenizer = FastLanguageModel.from_pretrained(
        model_name=args.model,
        max_seq_length=args.max_seq_length,
        dtype=None,
        load_in_4bit=True,
    )
    model_dtype = getattr(model.config, "torch_dtype", None)
    if isinstance(model_dtype, str):
        model_dtype = getattr(torch, model_dtype.removeprefix("torch."), None)
    use_bf16 = model_dtype == torch.bfloat16 and torch.cuda.is_bf16_supported()
    mixed_precision = "bf16" if use_bf16 else "fp16"
    print(f"Training precision: {mixed_precision} (checkpoint dtype: {model_dtype})")

    model = FastLanguageModel.get_peft_model(
        model,
        r=8,
        target_modules=[
            "q_proj",
            "k_proj",
            "v_proj",
            "o_proj",
            "gate_proj",
            "up_proj",
            "down_proj",
        ],
        lora_alpha=16,
        lora_dropout=0,
        bias="none",
        use_gradient_checkpointing="unsloth",
        random_state=3407,
    )

    raw_dataset = load_dataset("json", data_files=str(args.dataset), split="train")
    if "messages" not in raw_dataset.column_names or len(raw_dataset) < 5:
        raise ValueError("Dataset must contain at least 5 chat rows with messages")

    def apply_chat_template(example: dict) -> dict[str, str]:
        return {
            "text": tokenizer.apply_chat_template(
                example["messages"],
                tokenize=False,
                add_generation_prompt=False,
            )
        }

    dataset = raw_dataset.map(apply_chat_template)
    split = dataset.train_test_split(test_size=0.2, seed=3407)
    args.output_dir.mkdir(parents=True, exist_ok=True)

    trainer = SFTTrainer(
        model=model,
        processing_class=tokenizer,
        train_dataset=split["train"],
        eval_dataset=split["test"],
        args=SFTConfig(
            output_dir=str(args.output_dir / "checkpoints"),
            dataset_text_field="text",
            max_length=args.max_seq_length,
            per_device_train_batch_size=1,
            per_device_eval_batch_size=1,
            gradient_accumulation_steps=1,
            num_train_epochs=args.epochs,
            max_steps=args.max_steps,
            learning_rate=1e-4,
            warmup_steps=1,
            logging_steps=1,
            eval_strategy="steps",
            eval_steps=5,
            save_strategy="no",
            optim="adamw_8bit",
            fp16=not use_bf16,
            bf16=use_bf16,
            report_to="none",
            seed=3407,
            data_seed=3407,
            packing=False,
        ),
    )

    started_at = time.perf_counter()
    train_result = trainer.train()
    eval_metrics = trainer.evaluate()
    duration_seconds = time.perf_counter() - started_at
    trainer.save_model(str(args.output_dir / "adapter"))
    tokenizer.save_pretrained(str(args.output_dir / "adapter"))

    report = {
        "base_model": args.model,
        "dataset": str(args.dataset),
        "dataset_rows": len(raw_dataset),
        "train_rows": len(split["train"]),
        "eval_rows": len(split["test"]),
        "max_steps": args.max_steps,
        "epochs": args.epochs,
        "mixed_precision": mixed_precision,
        "train_seconds": round(duration_seconds, 2),
        "train_metrics": train_result.metrics,
        "eval_metrics": eval_metrics,
        "peak_gpu_memory_gib": round(torch.cuda.max_memory_allocated() / (1024**3), 3),
        "production_ready": False,
    }
    (args.output_dir / "run-metadata.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))

    if args.merge_16bit:
        merged_dir = args.output_dir / "merged"
        model.save_pretrained_merged(
            str(merged_dir),
            tokenizer,
            save_method="merged_16bit",
        )
        print(f"Merged model: {merged_dir}")


if __name__ == "__main__":
    main()
