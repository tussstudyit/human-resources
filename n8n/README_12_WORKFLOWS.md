# 🚀 Đặc Tả Kỹ Thuật 12 Workflows Tự Động Hóa Nhân Sự (Local LLM, LangChain RAG & Bán Tự Động)

> **Tài liệu kiến trúc chi tiết cho 12 Workflows trên `hr_n8n` (`http://localhost:5679`).**  
> Toàn bộ hệ thống vận hành đồng bộ giữa **Next.js 16 (Port 3000)**, **NestJS + LangChain RAG (Port 3001)**, **PostgreSQL 16 (Port 5432)**, **Ollama Local LLM (`qwen2.5:3b` + `nomic-embed-text`, Port 11434)** và **n8n Automation Engine (Port 5679)** — **loại bỏ 100% API Key AI bên ngoài**.

---

## 🗺️ Bản Đồ Phân Bổ 5 Nhóm Nghiệp Vụ & 12 Workflows

| Cụm Nghiệp Vụ | Mã WF | Tên Workflow trên n8n (`5679`) | Chế Độ Duyệt | Kích Hoạt |
| :--- | :---: | :--- | :---: | :--- |
| **Gắn kết & Phúc lợi** | **WF 01** | `[HR] 01 - Smart Survey Intake, LangChain RAG & Local LLM Analysis (Semi-Auto)` | **Bán tự động** | Webhook (`survey-intake`) |
| **Gắn kết & Phúc lợi** | **WF 02** | `[HR] 02 - Approved Wellbeing Action Dispatcher & Local LLM Intervention` | **Sau khi HR duyệt** | Webhook (`wellbeing-action`) |
| **Gắn kết & Phúc lợi** | **WF 03** | `[HR] 03 - Weekly Pulse Survey Dispatcher & Local LLM eNPS Digest` | Tự động định kỳ | Cron (09:00 Thứ 2) |
| **Tuyển dụng ATS** | **WF 04** | `[HR] WF_04 - Hybrid CV Scoring & Local LLM Evidence Verification` | **Bán tự động** | Webhook (`process-cv`) |
| **Tuyển dụng ATS** | **WF 05** | `[HR] WF_05 - Approved INTERVIEW & Verified Delivery` | **Sau khi HR duyệt** | Webhook (`schedule-interview`) |
| **Tuyển dụng ATS** | **WF 06** | `[HR] WF_06 - Approved TALENT_POOL & Verified Delivery` | **Sau khi HR duyệt** | Webhook (`rejection-notification`) |
| **Tuyển dụng ATS** | **WF 13** | `[HR] WF_13 - Online Test Invitation & Verified Delivery` (đang tắt, xem `docs/ONLINE_TEST.md`) | Tự động theo lịch thi | Webhook (`test-invitation`) |
| **Hội nhập Onboarding** | **WF 07** | `WF_07_it_tool_provisioning` | Tự động theo sự kiện | Webhook (`it-provisioning`) |
| **Hội nhập Onboarding** | **WF 08** | `WF_08_first_week_checkin` | Tự động định kỳ | Cron (Thứ 6 hàng tuần) |
| **Hiệu suất 360°** | **WF 09** | `WF_09_360_feedback_reminder` | Tự động định kỳ | Cron (Ngày 25 hàng tháng) |
| **Đào tạo & Kỹ năng** | **WF 10** | `[HR] WF_10 - Certification Expiration Alert & Re-cert Pipeline` | **Sau khi HR duyệt / Cron** | Cron (00:00) & Webhook (`training-reminder`) |
| **Đào tạo & Kỹ năng** | **WF 11** | `[HR] WF_11 - LangChain Skill Gap Analysis & Local LLM Course Recommender (Semi-Auto)` | **Bán tự động** | Webhook (`recommend-courses`) |
| **Giám sát Hạ tầng** | **WF 12** | `WF_12_system_uptime_monitor` | Tự động định kỳ | Cron (Mỗi 15 phút) |

---

## 📋 Chi Tiết Từng Cụm Workflow

### 1. 📊 WF 01 — Tiếp Nhận Khảo Sát, Đối Chiếu Kho Tri Thức & Phân Tích Local LLM (Bán Tự Động)
- **Luồng xử lý:** Nhận phiếu khảo sát ẩn danh/định danh từ nhân viên $\rightarrow$ chuẩn hóa dữ liệu $\rightarrow$ gọi **Local LLM Ollama (`http://host.docker.internal:11434/api/chat`, model `qwen2.5:3b`)** phân tích điểm cảm xúc (`sentiment_score`), mức nguy cơ Burnout và đối chiếu chính sách phúc lợi **`[KB-BENEFITS-01]`**.
- **Cổng Bán tự động:** Khi phát hiện nguy cơ căng thẳng cao, thay vì tự động gửi email ngay cho nhân sự, workflow ghi nhận cảnh báo nội bộ cho HR Lead và giữ đề xuất ở trạng thái **`PENDING_APPROVAL`** tại trang `/engagement` để HR xem xét, điều chỉnh lời nhắn và phê duyệt.

### 2. 💖 WF 02 — Thực Thi Gói Hỗ Trợ Tinh Thần Sau Khi HR Phê Duyệt
- **Luồng xử lý:** Được kích hoạt từ `SemiAutoApprovalPanel` sau khi HR bấm **"Duyệt & Kích hoạt"** $\rightarrow$ Local LLM hoàn thiện thông điệp động viên cá nhân hóa $\rightarrow$ rẽ nhánh gửi E-Voucher nghỉ dưỡng, đặt lịch trò chuyện 1-on-1 hoặc gửi Cẩm nang cân bằng công việc qua SMTP xác thực, đồng thời cập nhật trạng thái `RESOLVED_BY_HR`.

### 3. 📈 WF 03 — Khảo Sát Nhịp Đập Hàng Tuần & Báo Cáo Điều Hành eNPS Bằng Local LLM
- **Luồng xử lý:** Phát động khảo sát định kỳ sáng Thứ 2 $\rightarrow$ tính toán chỉ số eNPS (% Promoters - % Detractors) $\rightarrow$ gọi **Local LLM Ollama (`qwen2.5:3b`)** tổng hợp bản tin điều hành 3 câu kèm khuyến nghị dựa trên Kho tri thức gửi Ban Giám Đốc.

### 4–6. 🎯 Cụm Tuyển Dụng Hybrid Có Bằng Chứng (`WF 04` $\rightarrow$ HR Duyệt $\rightarrow$ `WF 05` / `WF 06`)
- **`WF 04` (46 node xử lý):** Xác thực `x-api-key` & claim nguyên tử phiên đánh giá $\rightarrow$ đọc PDF CV $\rightarrow$ gọi 4 node **Local LLM Ollama (`Ollama Analyze JD`, `Ollama Extract CV`, `Ollama Repair Extraction`, `Ollama Draft Feedback`)** với JSON Schema nghiêm ngặt $\rightarrow$ kiểm chứng nguyên văn đoạn trích (Evidence Verification) $\rightarrow$ chấm điểm theo Rubric có phiên bản và trả về trạng thái chờ HR duyệt.
- **`WF 05` (19 node):** Chỉ thực thi khi kết quả đánh giá đã được HR duyệt $\rightarrow$ tạo lịch Google Calendar/Meet kèm tệp `.ics` chuẩn CRLF và gửi thư mời phỏng vấn.
- **`WF 06` (14 node):** Chỉ thực thi khi HR đã duyệt quyết định $\rightarrow$ gửi phản hồi văn minh kèm liên kết khảo sát trải nghiệm ứng viên (CX) có chữ ký HMAC hoặc lưu giữ hồ sơ Talent Pool.

### 7–8. 🤝 Cụm Hội Nhập Nhân Sự Mới (`WF 07` & `WF 08`)
- **`WF 07`:** Cấp phát tự động bộ tài khoản công việc (Email doanh nghiệp, Jira, GitHub/Slack theo phòng ban) khi HR tạo hồ sơ nhân sự mới.
- **`WF 08`:** Quét tiến độ hội nhập chiều Thứ 6 hàng tuần; nếu tiến độ hoàn thành dưới 50% sẽ tự động nhắc nhở và thông báo cho Buddy/Mentor hỗ trợ.

### 9. 🔄 WF 09 — Nhắc Đánh Giá Hiệu Suất 360° & Magic Link
- **Luồng xử lý:** Chạy định kỳ ngày 25 hàng tháng $\rightarrow$ lọc danh sách nhân sự chưa hoàn thành phiếu đánh giá chéo $\rightarrow$ sinh Magic Link bảo mật và gửi email nhắc hạn trước 48 giờ.

### 10. 🎓 WF 10 — Cảnh Báo Chứng Chỉ Sắp Hết Hạn & Nhắc Gia Hạn Đào Tạo
- **Luồng xử lý:** Hỗ trợ song song **Cron tự động lúc 00:00** (quét bảng `certifications` trên PostgreSQL, phân loại khẩn cấp $\le 7$ ngày và tiêu chuẩn $8–30$ ngày) và **Webhook `/webhook/training-reminder`** nhận lệnh thực thi sau khi HR duyệt bản nháp nhắc nhở do Local LLM soạn từ quy chế **`[KB-TRAINING-01]`** tại trang `/training`.

### 11. 🧠 WF 11 — Phân Tích Khoảng Cách Kỹ Năng (LangChain RAG + Local LLM) & Gợi Ý Khóa Học Bán Tự Động
- **Luồng xử lý:**
  1. Nhận yêu cầu phân tích hoặc lệnh thực thi đã duyệt qua `/webhook/recommend-courses`.
  2. Truy xuất ngữ cảnh quy chế đào tạo **`[KB-TRAINING-01]`** từ LangChain RAG & bảng `knowledge_documents` / `employee_skills` trên PostgreSQL.
  3. Gọi **Local LLM Ollama (`qwen2.5:3b`)** cá nhân hóa khóa học đề xuất, ước lượng số giờ học và sinh lời giải thích lý do (`aiRationale`) bám sát khoảng cách cấp độ kỹ năng.
  4. **Cổng Bán tự động (`IF: Đã Qua Cổng HR Duyệt Bán Tự Động?`):**
     - Nếu chưa có chữ ký duyệt của HR (`approvedBy` trống): giữ ở trạng thái `PENDING_HR_APPROVAL` và trả kết quả phân tích về giao diện mà không tự ý gửi email.
     - Nếu HR đã bấm **"Duyệt & Kích hoạt"** trên trang `/training`: tự động gửi email lộ trình học tập kèm quyền lợi tài trợ 100% lệ phí thi chứng chỉ cho nhân sự.

### 12. 🛡️ WF 12 — Giám Sát Sức Khỏe Hạ Tầng Toàn Hệ Thống
- **Luồng xử lý:** Kiểm tra định kỳ mỗi 15 phút trạng thái phản hồi của Frontend, Backend API, PostgreSQL và Ollama Local LLM; phát cảnh báo tức thì cho đội vận hành nếu phát hiện độ trễ cao hoặc gián đoạn dịch vụ.
