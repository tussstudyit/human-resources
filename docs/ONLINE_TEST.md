# Bài thi trắc nghiệm có giám sát

Ứng viên nộp CV, rồi làm bài thi trong khung ngày mà HR đặt cho từng vị trí (mặc định mở sau 1 ngày, đóng sau 3 ngày, tính theo giờ Việt Nam). HR xem điểm và báo cáo giám sát trong chi tiết hồ sơ. Điểm bài thi không cộng vào điểm CV.

## HR chuẩn bị đề

Mở **Tuyển dụng > Bài thi** (`/recruitment/bai-thi`). Trang có bốn thẻ, mỗi thẻ một địa chỉ:

- **Việc cần làm**: số hồ sơ qua từng bước trong 7 ngày và các việc đang chờ HR.
- **Đề thi theo tin** (`/de-thi`): bấm **AI phân tích tin** để lấy kỹ năng kèm câu trích trong tin, rồi chỉnh số câu, thời gian, ngày mở, điểm đạt. Đề chỉ bật được khi mỗi kỹ năng và độ khó đủ câu đã duyệt.
- **Thư viện câu hỏi** (`/thu-vien`): nhập tay, nhập Excel/CSV (tệp mẫu `frontend/public/mau-cau-hoi-trac-nghiem.xlsx`, có thể thêm cột "Giải thích") hoặc để AI soạn. Xem đáp án rồi duyệt; chỉ câu đã duyệt mới vào đề. AI có thể soạn sai, kể cả câu không bị đánh dấu nghi ngờ.
- **Kết quả ứng viên** (`/ket-qua`): xem điểm từng kỹ năng, cảnh báo và quyết định.

## Từ nộp CV tới phỏng vấn

1. Ứng viên nộp CV vào tin đang bật bài thi. Điểm CV chỉ để xếp hạng, không chặn ai thi.
2. Chấm CV xong, kể cả khi chấm lỗi hoặc quá 30 phút, hệ thống mới mời thi. Ngày mở và hạn tính từ lúc này.
3. Đủ điểm đạt (mặc định 60%, làm tròn lên) thì chờ HR hẹn phỏng vấn; có cảnh báo thì HR phải chấp nhận kết quả trước. Điểm đạt được giữ nguyên cho từng lượt thi, đổi cài đặt sau không ảnh hưởng.
4. **Gửi lịch phỏng vấn** dùng WF_05. **Xác nhận không đạt và gửi thư** dùng WF_06. Không thư kết quả hay thư mời phỏng vấn nào tự gửi. Lần gửi đầu cũng tính là HR duyệt đánh giá CV, nên cần tài khoản HR.
5. Mỗi quyết định được lưu kèm người và thời điểm trong lịch sử bài thi.

AI soạn đề dùng `ASSESSMENT_LLM_MODEL` trong `backend/.env`. Thiếu mô hình này thì dùng `OLLAMA_LLM_MODEL`.

## Ứng viên làm bài

- Mở từ trang theo dõi hồ sơ, bằng Chrome hoặc Edge trên máy tính.
- Camera chỉ chạy trên HTTPS hoặc `http://localhost`.
- Máy chủ giữ đồng hồ, chấm điểm và tự nộp khi hết giờ. Trình duyệt không nhận đáp án đúng.
- Ứng viên không có camera gửi yêu cầu hỗ trợ; HR có thể miễn camera, gia hạn hoặc cho thi lại, và phải ghi lý do.

## Dữ liệu giám sát

Ghi lại: rời trang, thoát toàn màn hình, sao chép, dán, chuột phải, in, màn hình thứ hai, vắng mặt, nhiều khuôn mặt, camera tắt hoặc bị che, mất tín hiệu và câu trả lời nhanh bất thường.

- Không quay video, không ghi âm. Việc nhận diện khuôn mặt chạy trên máy ứng viên; mô hình nằm trong `frontend/public/interview` và phải khớp phiên bản `@mediapipe/tasks-vision`.
- Ảnh JPEG nhỏ, tối đa 40 ảnh mỗi lượt, nằm ở `backend/uploads/tests/<lượt thi>/`. Không commit thư mục `uploads`.
- Ảnh không có liên kết công khai; chỉ HR và quản lý xem được. Ảnh tự xóa sau 30 ngày kể từ lúc nộp bài; xóa ứng viên cũng xóa ảnh.
- Mức "cần xem" chỉ là gợi ý, không phải bằng chứng gian lận. Hệ thống không tự loại ai. Người dùng thạo kỹ thuật có thể giả dữ liệu từ trình duyệt, và camera không thấy điện thoại đặt ngoài khung hình.

## Thư gửi ứng viên

Backend tự chọn thư cần gửi mỗi phút: xác nhận lịch thi, bài thi đã mở, nhắc trước khi đóng 24 giờ. HR có thể bấm **Gửi thư nhắc** khi bài đang mở, cách nhau ít nhất 12 giờ. Workflow `n8n/workflows/WF_13_test_invitation.json` gửi thư từ `upcareercvresources@gmail.com`, dùng lại tài khoản SMTP của WF_10. Workflow được lưu ở trạng thái tắt.

Để bật thư:

1. Nhập WF_13 vào n8n, kiểm tra hai credential `Backend API Key` và `SMTP account 2`, rồi bật workflow.
2. Đặt trong `backend/.env`:
   - `N8N_TEST_INVITATION_WEBHOOK`: địa chỉ n8n kèm `/webhook/test-invitation`, giống cách đặt `N8N_REJECTION_WEBHOOK`.
   - `FRONTEND_URL`: địa chỉ trang web mà ứng viên mở, ví dụ `https://cvresources.tech`.
3. Khởi động lại backend.

Khi chưa cấu hình, ứng viên vẫn nộp CV và thi bình thường, còn HR thấy dòng "chưa cấu hình gửi thư bài thi". Sau khi bật, backend gửi các thư còn phù hợp cho những lượt thi chưa làm. Thư không rõ đã tới hay chưa sẽ không tự gửi lại; HR bấm **Gửi lại** nếu cần.

Kiểm tra workflow mà không gửi thư: `node --test scripts/test_test_invitation_workflow.cjs`.

## Phần cũ đã gỡ

Video giới thiệu và phỏng vấn quay từng câu không còn. Backend không cần FFmpeg nữa. Migration `20261225080000_drop_video_interview` bỏ ba bảng `interview_*` và tự dừng nếu bảng còn dữ liệu. Bảng `candidate_vision_checks` được giữ lại.
