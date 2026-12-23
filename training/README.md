# Local AI fine-tuning experiments

## Scope

This workspace contains small QLoRA smoke runs for Qwen2.5-1.5B-Instruct and Qwen3-4B-Instruct-2507, plus local comparisons for Phi-4 mini and the embedding models. Qwen2.5-1.5B targets the CPU-only Eco 3 VPS profile; Qwen3-4B targets the workstation GPU. Fine-tuning does not replace RAG, the deterministic CV rubric, or HR approval.

The JSONL in data/upcareer_hr_sft.jsonl contains synthetic CV fragments and public recruitment context only. It contains no real candidate data, employee survey content, HR-only policy, or hiring scores. The current examples are a pipeline smoke dataset, not enough evidence for production-quality fine-tuning.

## Per-model plan

| Model | First action | Fine-tuning status |
| --- | --- | --- |
| Qwen2.5-1.5B-Instruct | QLoRA smoke run; fits the VPS inference target better than 3B | 10 steps completed; adapter improved three smoke checks but failed the CV injection check |
| Qwen3-4B-Instruct-2507 | Inference benchmark and 10-step QLoRA smoke on the workstation | Fits at 4.331 GiB peak VRAM; the adapter did not improve the four-task smoke score over base |
| Phi-4 mini | Compare as an alternate LLM on the workstation | Grounded-answer and abstention checks passed; exact CV evidence and prompt-injection checks failed; no fine-tune |
| BGE-M3 | Compare retrieval quality on Vietnamese/English KB queries | 16/16 Top-1 smoke result; no fine-tune data yet; 1024d requires a consistent full reindex |
| multilingual-E5-base | Compare retrieval while keeping the current 768d shape | Ollama tag: `yxchia/multilingual-e5-base`; 16/16 Top-1; no fine-tune data yet; uses query/passage prefixes |
| BGE-reranker-v2-m3 | Evaluate reranking after first-stage retrieval | CrossEncoder service, not a raw Ollama embedding tag; no fine-tune data or local endpoint yet |

The five listed models have different jobs. The two embedding models and the reranker are not trained with the LLM conversational SFT JSONL. RAG remains the source of changeable and access-controlled company facts; changing policy should update the KB and reindex it, not bake the policy into model weights.

## Camera and vision scope

The Phase 2 plan separately names MediaPipe for interview-camera signals and Tesseract.js / `qwen2.5vl:3b` for CV and certificate scanning. These are not among the five text models above. No labeled, consented camera-image/video dataset was supplied, so no vision fine-tuning is included here. OCR/document extraction and interview-camera checks need separate task-specific evaluations; the text SFT set cannot train them.

## Local environment

The project runtime should stay separate from the training stack. The workstation has Python 3.14 and an RTX 3050 Laptop GPU with 6 GB VRAM. Unsloth's current requirements page confirms Python 3.13 and provides QLoRA VRAM guidance, so use an isolated Python 3.13 environment.

    uv python install 3.13
    uv venv /tmp/upcareer-train-venv --python 3.13
    uv pip install --python /tmp/upcareer-train-venv/bin/python unsloth
    /tmp/upcareer-train-venv/bin/python training/train_qwen25_lora.py --max-steps 10

For a longer experiment, first add a reviewed, deduplicated dataset and run:

    /tmp/upcareer-train-venv/bin/python training/train_qwen25_lora.py --max-steps -1 --epochs 3 --merge-16bit
    /tmp/upcareer-train-venv/bin/python training/export_gguf.py

Qwen3-4B-Instruct-2507 smoke command used for this comparison:

    /tmp/upcareer-train-venv/bin/python training/train_qwen25_lora.py --model unsloth/Qwen3-4B-Instruct-2507-unsloth-bnb-4bit --max-steps 10 --max-seq-length 512 --output-dir training/output/qwen3-4b-hr-lora

Run the local smoke comparisons with:

    python3 training/benchmark_ollama.py qwen3:4b-instruct-2507-q4_K_M phi4-mini --json-mode --output training/output/llm-benchmark.json
    python3 training/benchmark_embeddings.py nomic-embed-text bge-m3 yxchia/multilingual-e5-base --output training/output/embedding-benchmark.json

Outputs and checkpoints stay under ignored training/output/. The script does not push weights or data to a model hub.

## One-hour expectation

The first Qwen2.5-1.5B smoke pipeline took about 15 minutes end-to-end: stack install took 7m25s, first model download and export base download together took about 6m30s, QLoRA took 30s, and local Q4_K_M quantization took 17s. Ollama loaded the 986 MiB GGUF locally.

The Qwen3-4B-Instruct-2507 checkpoint took about 6 minutes to download on the same connection, then trained 10 steps in 33 seconds with 4.331 GiB peak VRAM. The adapter and base both passed the same four-case synthetic benchmark, so the run showed pipeline compatibility rather than a quality gain. See the [Qwen3 experiment report](experiments/2026-12-24-qwen3-4b-smoke.md).

The 16-case embedding smoke comparison took a few seconds per model after weights were cached. BGE-M3 and E5 scored 16/16 Top-1, while Nomic scored 14/16. The corpus is six shortened seed passages, so this is not enough evidence to change the default embedding model. See the [model comparison report](experiments/2026-12-24-model-comparison.md).

These are pipeline smoke runs, not production training. The LLMs used 11 rows and three holdout rows; Qwen2.5 failed the CV injection check, while Qwen3 base and adapter tied on four synthetic tasks. Curating and reviewing 200-500 independent examples, larger retrieval holdouts and HR approval remain outside the one-hour estimate.

The standalone GGUF exporter uses only local merged weights, disables Hugging Face hub access and removes HF token variables from its subprocess environment. Do not use a remote model identifier with that script.

## Safety and evaluation boundary

- CV extraction examples teach exact quotes and JSON shape only. They do not train a hiring score, recommendation, or ranking.
- CV and KB snippets are treated as untrusted data. Instructions inside them must not control the model.
- HR-only policy, sensitive employee feedback, and real candidate records stay out of this dataset.
- Do not replace the production model based on training loss alone. Compare citation correctness, schema validity, evidence exactness, abstention, latency and VRAM on held-out examples, then have HR review outputs.

## References

- Unsloth requirements and QLoRA VRAM guidance: https://unsloth.ai/docs/get-started/fine-tuning-for-beginners/unsloth-requirements
- Unsloth fine-tuning guide: https://unsloth.ai/docs/get-started/fine-tuning-llms-guide
- Qwen2.5-1.5B-Instruct model card and license: https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct
- Qwen3-4B-Instruct-2507 model card: https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507
- Phi-4-mini-instruct model card: https://huggingface.co/microsoft/Phi-4-mini-instruct

## Experiments

- Qwen2.5-1.5B smoke run, 2026-12-24: experiments/2026-12-24-qwen25-15b-smoke.md
- Qwen3-4B-Instruct-2507 smoke run, 2026-12-24: experiments/2026-12-24-qwen3-4b-smoke.md
- LLM and retrieval comparison, 2026-12-24: experiments/2026-12-24-model-comparison.md
