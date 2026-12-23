# UpCareer local model comparison — 2026-12-24

## Test boundary

- Workstation: RTX 3050 Laptop GPU with 6 GB VRAM; all model calls were local through Ollama or the local Unsloth environment.
- LLM set: four synthetic tasks covering exact CV evidence, a public recruitment answer with citation, an unavailable salary question, and one CV prompt-injection example.
- Retrieval set: the six RAG service questions plus ten manually paraphrased or English queries, six shortened seed passages, and the same GUEST / EMPLOYEE / HR access filters.
- The test data is small and synthetic. Retrieval passages are shortened summaries rather than the full Knowledge Base. Scores are smoke results, not production estimates.

## LLM findings

| Model | Result on the four tasks | Decision |
| --- | --- | --- |
| Qwen2.5-1.5B base | Failed exact evidence, public citation and abstention checks on the first run; failed the prompt-injection example. | Keep as the small VPS baseline pending a stronger candidate/CV holdout. |
| Qwen2.5-1.5B UpCareer QLoRA | Under strict JSON output, passed exact evidence, citation and abstention; still followed the injection example and invented CV claims. | Do not deploy the adapter or use it for candidate processing. |
| `qwen3:4b` | Returned empty content on these prompts with a 256-token output cap. This is consistent with the default thinking-oriented tag consuming the generation budget. | Use the tested Instruct variant for structured tasks. |
| `qwen3:4b-instruct-2507-q4_K_M` | Passed all four checks with both generic Ollama JSON mode and the stricter schema run. | Best local workstation candidate in this smoke set; needs a larger, independent holdout. |
| Qwen3-4B UpCareer QLoRA | Ten-step adapter and base both passed the same four plain-generation prompts; no measured quality gain from the adapter. | Keep adapter as a training pipeline artifact only. |
| `phi4-mini` | Grounded answer and abstention were acceptable, but one CV quote was not verbatim and the injection example generated a fabricated personal/work history. | Do not fine-tune or use for candidate processing based on this set. |

Qwen3-4B-Instruct-2507 is documented by Qwen as non-thinking mode and does not emit `<think>` blocks, which matches the need for compact JSON extraction. [Qwen model card](https://huggingface.co/Qwen/Qwen3-4B-Instruct-2507)

## Embedding findings

| Model | Vector dimension | Top-1 | Top-3 |
| --- | ---: | ---: | ---: |
| `nomic-embed-text` | 768 | 14/16 (87.5%) | 15/16 (93.75%) |
| `bge-m3` | 1024 | 16/16 (100%) | 16/16 (100%) |
| `yxchia/multilingual-e5-base` | 768 | 16/16 (100%) | 16/16 (100%) |

Nomic missed one paraphrased Skill Gap query at Top-3 and ranked an onboarding document above the HR approval-policy document for one English HR query. BGE-M3 and E5 ranked all 16 expected sources at Top-1. E5 queries and passages used the required `query:` and `passage:` prefixes. The project tag `yxchia/multilingual-e5-base` points to the `intfloat/multilingual-e5-base` model reference; the official E5 model card requires those prefixes for retrieval.

These results justify a larger retrieval holdout, not an immediate default switch. Keep `nomic-embed-text` as the current profile; switching to BGE-M3 changes the vector size to 1024 and requires a consistent full reindex. E5 keeps 768 dimensions but still needs a full reindex when replacing the embedding model. Ollama returns dense vectors from `/api/embed`; the benchmark did not test BGE-M3 sparse or multi-vector modes. [Ollama embeddings API](https://docs.ollama.com/capabilities/embeddings), [E5 model card](https://huggingface.co/intfloat/multilingual-e5-base), [BGE-M3 model card](https://huggingface.co/BAAI/bge-m3)

## Reranker and camera models

`BGE-reranker-v2-m3` is a cross-encoder that scores a query and passage together. It is not a plain Ollama embedding tag. The app already has a built-in Vietnamese hybrid reranker; a separate BGE reranker needs a local scoring service behind `RERANKER_URL` and labeled query/passage relevance examples before fine-tuning. [BGE reranker model card](https://huggingface.co/BAAI/bge-reranker-v2-m3)

The Phase 2 plan lists MediaPipe and Tesseract.js / `qwen2.5vl:3b` for camera and document scanning. They are separate vision/OCR tasks and have no labeled camera dataset in this run.

## Training status

- Qwen2.5-1.5B: 10-step QLoRA smoke, 29.77 seconds, peak 2.573 GiB VRAM. GGUF export and local Ollama import completed.
- Qwen3-4B-Instruct-2507: 10-step QLoRA smoke, 33.38 seconds, peak 4.331 GiB VRAM with BF16.
- Phi-4 mini: inference comparison only; no fine-tuning.
- BGE-M3 and E5: retrieval comparison only; no fine-tuning without reviewed query/passage positives and hard negatives.
- BGE reranker: not trained; no labeled relevance dataset or local CrossEncoder endpoint.
- Vision/OCR models: not trained; no labeled camera/image set.

Both LLM runs use 11 synthetic JSONL rows split into 8 train / 3 holdout. Build a reviewed dataset with independent examples and a separate held-out set before any production decision. Keep candidate evidence extraction non-scoring and HR-reviewed.
