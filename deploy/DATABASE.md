# Cập nhật database trên VPS

`update_vps.sh` và `deploy_vps.sh` gọi `migrate_db.sh`. Script này:

1. Sao lưu database vào `~/hr-db-backups/` và thử đọc lại bản sao lưu.
2. Chạy `prisma migrate deploy`, chỉ thêm các migration còn thiếu.

Không dùng `prisma db push` trên VPS: lệnh đó bỏ qua migration và có thể xóa cột hoặc bảng.

## Lần cập nhật đầu tiên sau khi có bài thi

Chạy `git pull origin main` riêng trước, rồi mới chạy `deploy/update_vps.sh`. Nếu chạy thẳng script, bản cũ của nó vẫn chạy tiếp sau khi kéo code và gọi `db push`.

## Lần đầu: database được tạo bằng `db push`

Khi đó script sao lưu rồi dừng với thông báo "chưa có lịch sử migration". Làm các bước sau **một lần**. Lệnh chạy trong thư mục `backend`.

**1. Kiểm tra database có đúng cấu trúc của bản cũ không** (`da48082` là bản `main` trước khi có bài thi):

```bash
git show da48082:backend/prisma/schema.prisma > /tmp/schema-cu.prisma
npx prisma migrate diff --exit-code \
  --from-schema-datasource prisma/schema.prisma \
  --to-schema-datamodel /tmp/schema-cu.prisma
```

- `No difference detected`: làm tiếp bước 2.
- Có khác biệt: **dừng lại**. VPS đang ở phiên bản khác. Đánh dấu sai sẽ làm thiếu bảng hoặc cột. Hãy tìm đúng commit đang chạy trên VPS và so lại với schema của commit đó; chỉ đánh dấu các migration có trong commit đó.

**2. Đánh dấu 7 migration của bản cũ là đã chạy.** Lệnh này chỉ ghi lịch sử, không đổi bảng nào:

```bash
for m in \
  20260929173551_init_users_and_departments \
  20260930140259_add_recruitment \
  20261008134747_add_onboarding_performance \
  20261009185333_add_training_tables \
  20261030140000_hybrid_evaluation_history \
  20261205020000_langchain_kb_and_semi_auto_approvals \
  20261223090000_phase2_vision_schema
do npx prisma migrate resolve --applied "$m"; done
```

**3. Chạy lại script cập nhật.**

## Khôi phục bản sao lưu

Khôi phục vào một database mới rồi đổi tên. Không dùng `pg_restore --clean` trên database đang chạy: các bảng mới có khóa ngoại tới bảng cũ nên lệnh đó sẽ báo lỗi. Database hiện tại được giữ lại dưới tên khác.

Điền hai dòng đầu: tên container và **tên database trong `DATABASE_URL`** của `backend/.env` (cũng là phần đầu tên file sao lưu).

```bash
C=hr_postgres
DB=ten_database
pm2 stop hr-backend
docker exec "$C" sh -c 'createdb -U "$POSTGRES_USER" hr_restore'
docker exec -i "$C" sh -c 'pg_restore --exit-on-error -U "$POSTGRES_USER" -d hr_restore' < ~/hr-db-backups/TEN_FILE.dump
docker exec -e DB="$DB" "$C" sh -c 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres \
  -c "ALTER DATABASE \"$DB\" RENAME TO hr_truoc_khoi_phuc" \
  -c "ALTER DATABASE hr_restore RENAME TO \"$DB\""'
```

Nếu lệnh đổi tên báo database đang được dùng, hãy đóng pgAdmin hoặc chương trình khác đang nối vào rồi chạy lại. Quay code về bản cũ, build lại, rồi mới bật backend.
