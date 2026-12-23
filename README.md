# 🚀 UpCareer — Hệ Thống Quản Trị Nhân Sự Thông Minh (Local LLM, LangChain RAG & AI Automation Bán Tự Động)

> **Kiến trúc AI Nội Bộ (Zero External API Key):** Vận hành bằng Ollama (`qwen2.5:3b` trên workstation GPU hoặc `qwen2.5:1.5b` trên VPS CPU) + `nomic-embed-text`, kết hợp **LangChain Knowledge Base & FAQ (RAG Vector 768 chiều trên PostgreSQL)**, **12 Workflows tự động hóa n8n** và cơ chế **Duyệt Bán Tự Động (Human-in-the-loop)** trước khi thực thi ra bên ngoài.

---

## 🌟 Điểm Nhấn Kiến Trúc Cốt Lõi

1. **Loại bỏ 100% API Key AI bên ngoài (Self-Hosted Local LLM):**
   - Toàn bộ suy luận ngôn ngữ, trích xuất bằng chứng CV theo JSON Schema và phân tích cảm xúc nhân sự chạy trực tiếp trên **Ollama Server nội bộ** (`http://localhost:11434`) với 2 mô hình:
     - **`qwen2.5:3b`**: Model mặc định cho workstation có RTX 3050 6GB. VPS Eco 3 (2 vCPU / 4 GB RAM) dùng `qwen2.5:1.5b` để dành RAM cho Backend, PostgreSQL và n8n.
     - **`qwen3:4b-instruct-2507-q4_K_M`**: Ứng viên local đã qua 4 smoke tasks; chưa thay mặc định vì bộ holdout còn nhỏ.
     - **`nomic-embed-text`**: Nhúng văn bản thành vector **768 chiều** phục vụ tìm kiếm ngữ nghĩa RAG.
2. **Kho Tri Thức & Hỏi Đáp AI — Knowledge Base & FAQ (`LangChain RAG`):**
   - Tích hợp `@langchain/ollama`, `@langchain/textsplitters`, `@langchain/core` ngay trong NestJS Backend (`backend/src/ai/`).
   - Khi HR thêm/cập nhật quy chế hoặc FAQ tại trang **`/knowledge-base`**, hệ thống tự động chia nhỏ đoạn văn bản (`RecursiveCharacterTextSplitter`), sinh vector 768 chiều và lưu vào PostgreSQL (`knowledge_documents`, `knowledge_chunks`, `faq_items`).
   - Cung cấp đồng thời **Trang chuyên biệt `/knowledge-base`** trên thanh menu và **Nút Trợ lý AI RAG nổi ở góc phải màn hình**, trả lời kèm **mã trích dẫn nguồn tài liệu** (chống suy diễn / bịa đặt).
3. **AI Automation Bán Tự Động — Human-in-the-loop (`PENDING_APPROVAL`):**
   - AI + LangChain tự động đối chiếu chính sách nội bộ và soạn sẵn **Đề xuất + Bản nháp Email/Hành động** lưu vào bảng `ai_action_proposals`.
   - Mọi tác vụ gửi ra bên ngoài (mời phỏng vấn, từ chối/Talent Pool, chăm sóc tinh thần Wellbeing, nhắc hạn chứng chỉ, lộ trình học Skill Gap) đều dừng tại **Cổng Duyệt Bán Tự Động** để HR kiểm tra dẫn chứng, chỉnh sửa nội dung và bấm **"Duyệt & Kích hoạt"** trước khi `n8n` gửi email thật.
4. **Phân Quyền Vai Trò Tách Bạch (`RBAC`):**
   - **`GUEST` (Ứng viên vãng lai):** Xem việc làm `/careers`, nộp CV ứng tuyển, hỏi đáp FAQ tuyển dụng công khai (`PUBLIC`).
   - **`EMPLOYEE` (Nhân viên):** Không gian cá nhân trên `/onboarding`, `/performance`, `/training`, `/engagement` (gửi khảo sát ẩn danh, xem lộ trình học của riêng mình) và tra cứu chính sách nội bộ tại `/knowledge-base`.
   - **`HR` / `MANAGER` (Quản trị Nhân sự):** Toàn quyền Dashboard điều hành `/dashboard`, ATS `/recruitment`, nạp/huấn luyện lại Vector tại `/knowledge-base` và phê duyệt tại Cổng Bán Tự Động (`SemiAutoApprovalPanel`).

---

## 🗺️ Sơ Đồ Kiến Trúc Tổng Thể

```mermaid
flowchart TD
    subgraph FE["Frontend Next.js 16 (Port 3000)"]
        KB_PAGE["Trang Kho Tri Thức & FAQ (/knowledge-base)"]
        CHAT_WIDGET["Floating RAG Chatbot (Góc màn hình)"]
        SEMI_AUTO["Cổng Duyệt Bán Tự Động (SemiAutoApprovalPanel)"]
        HR_PAGES["Tuyển dụng / Hội nhập / Hiệu suất / Đào tạo / Gắn kết"]
    end

    subgraph BE["Backend NestJS 11 + LangChain (Port 3001)"]
        AI_SVC["AiService (LangChain RAG + Cosine Vector Search)"]
        APPROVAL_GATE["Approval Gate (PENDING_APPROVAL -> APPROVED_EXECUTED)"]
        DB[("PostgreSQL 16 (Port 5432 - 19 Bảng & Vector 768d)")]
    end

    subgraph LLM["Self-Hosted AI Engine (Port 11434)"]
        OLLAMA["Ollama (qwen2.5:3b local / qwen2.5:1.5b VPS + nomic-embed-text)"]
    end

    subgraph N8N["HR n8n Automation Engine (Port 5679 - 12 Workflows)"]
        WF_AI["Luồng Phân Tích & Bán Tự Động (WF 01, 03, 04, 11)"]
        WF_EXEC["Luồng Thực Thi Sau Phê Duyệt (WF 02, 05, 06, 07, 08, 09, 10, 12)"]
    end

    KB_PAGE & CHAT_WIDGET -->|"Tra cứu / Nạp quy chế"| AI_SVC
    AI_SVC <-->|"Truy vấn Vector 768d"| DB
    AI_SVC <-->|"Embedding & Chat JSON"| OLLAMA
    HR_PAGES -->|"Sự kiện nghiệp vụ"| WF_AI
    WF_AI <-->|"Gọi Local LLM & KB"| OLLAMA
    WF_AI -->|"Tạo đề xuất chờ duyệt"| APPROVAL_GATE
    APPROVAL_GATE -->|"HR xem dẫn chứng & bấm Duyệt"| SEMI_AUTO
    APPROVAL_GATE -->|"Kích hoạt Webhook đã duyệt"| WF_EXEC
```

---

## ⚡ Hướng Dẫn Khởi Chạy & Tắt Nhanh Trên Máy Local

### 1. Bật toàn bộ hệ thống (1 lệnh duy nhất)
```bash
./start.sh
```
Script sẽ tự động khởi động cụm Docker (`hr_postgres`, `hr_pgadmin`, `hr_n8n`), bật `ollama serve`, Backend, Frontend và kiểm tra `HTTP 200` trên cả 5 dịch vụ:

| Dịch vụ | Đường dẫn Local | Tài khoản / Ghi chú |
| :--- | :--- | :--- |
| **Frontend Web Portal** | `http://localhost:3000` | Giao diện HR, Nhân viên & Cổng Tuyển dụng |
| **Kho Tri Thức & Hỏi Đáp AI** | `http://localhost:3000/knowledge-base` | Quản trị tài liệu RAG, FAQ & Huấn luyện lại Vector |
| **Backend NestJS API** | `http://localhost:3001` | Health check AI: `http://localhost:3001/ai/status` |
| **Ollama Local LLM** | `http://localhost:11434` | Model: `qwen2.5:3b` + `nomic-embed-text` (0 API Key) |
| **HR n8n Workflows** | `http://localhost:5679/home/workflows` | `dang.2006.qt@gmail.com` / `dang.2006` (12 WF Published) |
| **pgAdmin 4 Database** | `http://localhost:5050` | `dang.2006.qt@gmail.com` / `dang.2006` (Tự động mở `hr_core_db` - 19 bảng) |

### 2. Tắt toàn bộ hệ thống an toàn
```bash
./stop.sh
```
*(Chỉ dừng đúng các tiến trình và container của dự án UpCareer, giữ nguyên các dự án Docker khác trên máy).*

---

## 🧪 Kiểm Thử Tự Động

```bash
# 1. Kiểm thử Backend (Jest — 20/20 tests)
cd backend && npm run build && npm test

# 2. Kiểm thử 12 Workflows n8n & xác thực không chứa API Key ngoài (12/12 tests)
cd .. && node scripts/test_hybrid_workflows.cjs

# 3. Kiểm thử Frontend UI & RBAC (Vitest — 119/119 tests)
cd frontend && npm test -- --run && npm run build
```

---

## ☁️ Triển Khai Lên VPS Khi Nhóm Gia Hạn Server Mới

VPS Cloud VPS Eco 3 hiện có **2 vCPU, 4 GB RAM và 50 GB SSD**, chạy AI trên CPU. Script triển khai dùng `qwen2.5:1.5b` + `nomic-embed-text`, giới hạn một model và một request song song, đồng thời tạo swap 4 GB nếu máy chưa có. Ollama chỉ bind vào Docker bridge gateway để Backend trên host và n8n trong Docker gọi được; không bind lên IP public của VPS.

Hệ thống đã tách sẵn `docker-compose.prod.yml` (chỉ bind cổng quản trị vào `127.0.0.1` qua Nginx Reverse Proxy) và script tự động hóa trọn gói:

```bash
./deploy/deploy_vps_local_llm.sh root@<IP_VPS_MOI>
```

Fine-tuning QLoRA nên chạy trên workstation RTX 3050 hoặc GPU cloud; VPS Eco 3 chỉ phục vụ inference. Chỉ chuyển model đã lượng tử hóa lên VPS sau khi kiểm tra kết quả và dung lượng đĩa.

Trước khi chạy script, tạo và cấu hình `backend/.env` trực tiếp trên VPS; script không rsync file secrets. Xem [cấu hình VPS Eco 3](docs/VPS_ECO3_AI_CONFIGURATION.md).

Xem đặc tả chi tiết từng node của 12 luồng tự động hóa tại **[n8n/README_12_WORKFLOWS.md](n8n/README_12_WORKFLOWS.md)** và cơ chế chấm điểm CV có bằng chứng tại **[docs/HYBRID_RECRUITMENT.md](docs/HYBRID_RECRUITMENT.md)**.
