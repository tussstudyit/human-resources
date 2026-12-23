#!/usr/bin/env python3
"""Convert a local merged HF checkpoint to Q4_K_M GGUF without hub access."""

from __future__ import annotations

import argparse
import os
import subprocess
import sys
from pathlib import Path


ROOT = Path(__file__).resolve().parent
DEFAULT_MODEL = ROOT / "output" / "qwen25-1.5b-hr-lora" / "merged"
DEFAULT_OUTPUT = ROOT / "output" / "qwen25-1.5b-hr-lora" / "gguf"
DEFAULT_LLAMA_CPP = Path.home() / ".unsloth" / "llama.cpp"


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser()
    parser.add_argument("--model-dir", type=Path, default=DEFAULT_MODEL)
    parser.add_argument("--output-dir", type=Path, default=DEFAULT_OUTPUT)
    parser.add_argument("--llama-cpp-dir", type=Path, default=DEFAULT_LLAMA_CPP)
    parser.add_argument("--threads", type=int, default=8)
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    if not (args.model_dir / "config.json").is_file():
        raise FileNotFoundError(f"Local merged model not found: {args.model_dir}")

    converter = args.llama_cpp_dir / "convert_hf_to_gguf.py"
    quantizer = args.llama_cpp_dir / "llama-quantize"
    if not converter.is_file() or not quantizer.is_file():
        raise FileNotFoundError(
            "llama.cpp converter/quantizer not found; install the reviewed local "
            "llama.cpp tools first"
        )
    if args.threads < 1:
        raise ValueError("--threads must be at least 1")

    args.output_dir.mkdir(parents=True, exist_ok=True)
    bf16_file = args.output_dir / "model.bf16.gguf"
    q4_file = args.output_dir / "upcareer-hr-q4_k_m.gguf"
    env = os.environ.copy()
    for name in ("HF_TOKEN", "HUGGING_FACE_HUB_TOKEN", "HF_ENDPOINT", "MODEL_ENDPOINT"):
        env.pop(name, None)
    env["HF_HUB_OFFLINE"] = "1"
    env["TRANSFORMERS_OFFLINE"] = "1"

    subprocess.run(
        [
            sys.executable,
            str(converter),
            str(args.model_dir.resolve()),
            "--outfile",
            str(bf16_file.resolve()),
            "--outtype",
            "bf16",
        ],
        check=True,
        env=env,
    )
    subprocess.run(
        [
            str(quantizer),
            str(bf16_file.resolve()),
            str(q4_file.resolve()),
            "Q4_K_M",
            str(args.threads),
        ],
        check=True,
        env=env,
    )
    print(f"GGUF model: {q4_file} ({q4_file.stat().st_size / (1024**2):.1f} MiB)")


if __name__ == "__main__":
    main()
