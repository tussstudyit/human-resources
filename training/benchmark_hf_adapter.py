#!/usr/bin/env python3
"""Compare a local QLoRA adapter with its base model on the synthetic task set."""

from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

import unsloth  # noqa: F401: must patch Transformers before importing model classes
import torch
from peft import PeftModel
from unsloth import FastLanguageModel

from benchmark_ollama import PROMPTS, score


def generate(model, tokenizer, prompt: dict[str, str]) -> tuple[str, float]:
    inputs = tokenizer.apply_chat_template(
        [
            {"role": "system", "content": prompt["system"]},
            {"role": "user", "content": prompt["user"]},
        ],
        tokenize=True,
        add_generation_prompt=True,
        return_tensors="pt",
        return_dict=True,
    )
    inputs = {key: value.to("cuda") for key, value in inputs.items()}
    started = time.perf_counter()
    with torch.inference_mode():
        output = model.generate(
            **inputs,
            max_new_tokens=256,
            do_sample=False,
            pad_token_id=tokenizer.eos_token_id,
        )
    elapsed = time.perf_counter() - started
    answer = tokenizer.decode(
        output[0, inputs["input_ids"].shape[-1] :], skip_special_tokens=True
    )
    return answer, elapsed


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model", required=True)
    parser.add_argument("--adapter", type=Path, required=True)
    parser.add_argument("--max-seq-length", type=int, default=512)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    model, tokenizer = FastLanguageModel.from_pretrained(
        model_name=args.model,
        max_seq_length=args.max_seq_length,
        dtype=None,
        load_in_4bit=True,
    )
    FastLanguageModel.for_inference(model)
    variants = [("base", model)]
    adapted = PeftModel.from_pretrained(model, str(args.adapter), is_trainable=False)
    FastLanguageModel.for_inference(adapted)
    variants.append(("adapter", adapted))

    results = []
    for variant, active_model in variants:
        for prompt in PROMPTS:
            answer, elapsed = generate(active_model, tokenizer, prompt)
            results.append(
                {
                    "variant": variant,
                    "task": prompt["id"],
                    "answer": answer,
                    "scores": score(prompt["id"], answer),
                    "generation_seconds": round(elapsed, 3),
                }
            )

    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(
        json.dumps(results, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    print(json.dumps(results, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
