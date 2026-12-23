# Cấu hình AI cho Cloud VPS Eco 3

## Tài nguyên máy chủ

| Hạng mục | Cấu hình |
| --- | --- |
| Gói dịch vụ | Cloud VPS Eco 3 |
| CPU | 2 vCPU |
| RAM | 4 GB |
| Lưu trữ | 50 GB SSD |
| GPU | Không có; Ollama chạy CPU-only |
| Địa chỉ IP | Được truyền qua SSH/config của người vận hành; không lưu IP public trong repository |

Máy chủ này phù hợp để chạy bản inference nhỏ và các dịch vụ web. Không dùng VPS này để QLoRA/fine-tune vì không có GPU và RAM 4 GB cần chia cho hệ điều hành, Ollama, Backend, PostgreSQL và n8n.

Script triển khai tạo swapfile 4 GB nếu chưa có để giảm nguy cơ OOM khi build Node/Next.js. Swap chỉ giúp qua đỉnh RAM; không làm inference Ollama trên CPU nhanh hơn.

## Profile Ollama

`deploy/deploy_vps_local_llm.sh` cấu hình:

```ini
OLLAMA_HOST=<DOCKER_BRIDGE_GATEWAY>:11434
OLLAMA_NUM_PARALLEL=1
OLLAMA_MAX_LOADED_MODELS=1
OLLAMA_KEEP_ALIVE=5m
```

Model mặc định trên VPS:

```env
OLLAMA_BASE_URL="http://<DOCKER_BRIDGE_GATEWAY>:11434"
OLLAMA_LLM_MODEL="qwen2.5:1.5b"
OLLAMA_EMBED_MODEL="nomic-embed-text"
```

Backend chạy trên host, còn n8n gọi Ollama qua host.docker.internal. Vì vậy script bind Ollama vào Docker bridge gateway cụ thể, không bind loopback và không bind IP public. Nếu đổi Docker network hoặc chuyển Backend vào container, cần cập nhật địa chỉ cùng network; không publish port 11434 ra Internet. Embedding model giữ 768 chiều để khớp cấu hình Knowledge Base hiện tại.

## Phân chia công việc model

| Model/nhóm | VPS Eco 3 | Workstation RTX 3050 6 GB |
| --- | --- | --- |
| Qwen2.5 1.5B | Inference nhẹ cho chat/RAG và JSON | Có thể dùng làm model thử QLoRA |
| Qwen2.5 3B, Qwen3 4B, Phi-4 mini | Không bật đồng thời trên VPS 4 GB | Chạy benchmark lần lượt; chỉ thử fine-tune model nhỏ sau khi kiểm tra VRAM |
| Nomic, BGE-M3, `yxchia/multilingual-e5-base` | Chọn một embedding model; reindex toàn bộ KB khi đổi model | BGE-M3 và E5 đạt 16/16 trên smoke retrieval local; cần holdout lớn hơn trước khi chuyển |
| BGE reranker | Chưa bật service riêng để tránh tốn thêm RAM | Chỉ fine-tune sau khi có tập query/document relevance được gán nhãn |

RAG là cách cập nhật chính sách và tri thức công ty; thay tài liệu rồi reindex không cần huấn luyện lại trọng số LLM. QLoRA chỉ nên dạy cách diễn đạt, trích dẫn và cấu trúc JSON. Không đưa dữ liệu CV thật, thông tin sức khỏe nhân viên hoặc nhãn tuyển dụng nhạy cảm vào bộ fine-tune thử nghiệm.

## Kết nối SSH

Chạy script bằng SSH alias hoặc IP do người vận hành cung cấp ở máy local:

```bash
./deploy/deploy_vps_local_llm.sh root@<VPS_HOST>
```

Trước khi chạy, cấu hình `backend/.env` trực tiếp trên VPS. Script bỏ qua các file `.env` khi rsync để giữ secrets tại server và dừng nếu `backend/.env` chưa có. Nó cũng bỏ qua checkpoint/model output trong `training/output/` để không đẩy nhiều GB dữ liệu lên VPS.

Không thêm private key, mật khẩu hoặc IP public vào `.env.example`, README hay Git history.

## Ước lượng triển khai model

- Pull model và khởi động Ollama trên VPS: phụ thuộc băng thông, thường tính bằng vài phút đến vài chục phút.
- Inference CPU trên 2 vCPU sẽ chậm hơn workstation GPU; giữ một request song song để tránh cạnh tranh RAM/CPU.
- Fine-tune QLoRA: chạy ở workstation/GPU cloud. Python 3.14 hiện có trên workstation nhưng chưa được Unsloth docs xác nhận; dùng Python 3.13 trong môi trường riêng trước khi cài stack training.
- Một giờ đủ để dựng môi trường, tạo smoke run và kiểm tra pipeline nếu dependency tải thuận lợi; chưa đủ để xem chất lượng model là production-ready. Cần giữ holdout/evaluation và rà soát thủ công trước khi thay model production.

## Tài liệu tham khảo

- [Ollama FAQ: quản lý model đã load và concurrency](https://docs.ollama.com/faq)
- [Ollama Linux: cấu hình biến môi trường qua systemd](https://docs.ollama.com/linux)
- [Unsloth requirements: Python/GPU và VRAM QLoRA](https://unsloth.ai/docs/get-started/fine-tuning-for-beginners/unsloth-requirements)
