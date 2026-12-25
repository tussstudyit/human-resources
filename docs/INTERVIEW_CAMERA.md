# Phòng phỏng vấn bằng camera

Ứng viên mở `/theo-doi-ho-so`, kiểm tra camera, chớp mắt để xác thực, rồi quay video 30–60 giây. HR xem video và báo cáo trong chi tiết hồ sơ ứng viên.

## Cần cài FFmpeg trên máy chạy backend

Backend dùng `ffmpeg` và `ffprobe` để chuyển video sang MP4 và cắt ảnh chân dung. Thiếu một trong hai, bước gửi video báo lỗi 503.

- Ubuntu/Debian: `sudo apt-get install -y ffmpeg`
- Windows: `winget install Gyan.FFmpeg`, sau đó mở lại terminal

Kiểm tra bằng `ffmpeg -version` và `ffprobe -version`. Các script trong `deploy/` chưa cài FFmpeg.

## Chạy camera

Trình duyệt chỉ cho dùng camera trên `http://localhost` hoặc HTTPS. Mô hình nhận diện nằm sẵn trong `frontend/public/interview` và chạy trên máy ứng viên. Phiên bản các tệp này phải khớp `@mediapipe/tasks-vision` trong `package.json`.

MediaPipe mặc định gửi số liệu sử dụng về Google. `blockTelemetry()` trong `vision.ts` chặn việc này.

## Dữ liệu

- Video và ảnh nằm ở `backend/uploads/interviews/<id>/`. Không commit thư mục `uploads`.
- Báo cáo nằm ở bảng `candidate_vision_checks`. Xóa ứng viên sẽ xóa cả video.
- Chỉ HR và quản lý xem được video. Chỉ số camera không cộng vào điểm CV và không tự loại ứng viên.
- Chỉ số do trình duyệt ứng viên tính, nên chỉ để tham khảo. Chớp mắt chặn được ảnh tĩnh, nhưng không chặn được video phát lại và không xác nhận danh tính.
