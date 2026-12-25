#!/bin/bash
# Sao lưu database rồi chạy các migration còn thiếu. Dừng lại, không đổi gì, khi
# không chắc database đang ở phiên bản nào. Cách xử lý: deploy/DATABASE.md
set -euo pipefail

cd "$(dirname "$0")/../backend"
CONTAINER="${DB_CONTAINER:-hr_postgres}"
BACKUP_DIR="${DB_BACKUP_DIR:-$HOME/hr-db-backups}"

# Chỉ lấy tên database, không in địa chỉ kết nối vì có mật khẩu.
DB_NAME="$(node --env-file=.env -e '
const u = new URL(process.env.DATABASE_URL);
if (!["localhost", "127.0.0.1"].includes(u.hostname)) {
  console.error("DATABASE_URL không trỏ tới máy này. Hãy sao lưu và migrate bằng tay.");
  process.exit(1);
}
process.stdout.write(decodeURIComponent(u.pathname.slice(1)));')"
in_db() { docker exec -e DB_NAME="$DB_NAME" "$CONTAINER" sh -c "$1"; }
ask() { in_db "psql -v ON_ERROR_STOP=1 -U \"\$POSTGRES_USER\" -d \"\$DB_NAME\" -tAc \"$1\""; }

# Sao lưu và migrate phải vào cùng một database. So mã của máy chủ PostgreSQL, mã
# database và giờ máy chủ khởi động nhìn từ hai phía: cổng và tên có thể trùng,
# còn bản sao của cả máy chủ thì giữ nguyên hai mã.
WHO="select (select system_identifier from pg_control_system()) || '/' || (select oid from pg_database where datname = current_database()) || '/' || extract(epoch from pg_postmaster_start_time())"
APP_DB="$(QUERY="select ($WHO) as id" node --env-file=.env -e '
const { PrismaClient } = require("@prisma/client");
const db = new PrismaClient();
db.$queryRawUnsafe(process.env.QUERY)
  .then(([row]) => process.stdout.write(row.id))
  .catch(() => {
    console.error("Không kết nối được database trong DATABASE_URL.");
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());')"
if [ "$APP_DB" != "$(ask "$WHO")" ]; then
    echo "Container $CONTAINER không chứa database trong DATABASE_URL. Chưa thay đổi gì." >&2
    echo "Hãy đặt DB_CONTAINER là container đúng rồi chạy lại." >&2
    exit 1
fi

TABLES="$(ask "select count(*) from information_schema.tables where table_schema = 'public'")"
HISTORY="$(ask "select count(*) from information_schema.tables where table_schema = 'public' and table_name = '_prisma_migrations'")"

if [ "$TABLES" -gt 0 ]; then
    umask 077
    mkdir -p "$BACKUP_DIR"
    FILE="$BACKUP_DIR/$DB_NAME-$(date +%Y%m%d-%H%M%S).dump"
    in_db 'pg_dump -Fc -U "$POSTGRES_USER" -d "$DB_NAME"' > "$FILE"
    # Một bản sao lưu không đọc lại được thì không phải bản sao lưu.
    docker exec -i "$CONTAINER" pg_restore --list < "$FILE" > /dev/null
    echo "-> Đã sao lưu database vào $FILE"
fi

if [ "$TABLES" -gt 0 ] && [ "$HISTORY" -eq 0 ]; then
    echo "Database này được tạo bằng 'prisma db push' nên chưa có lịch sử migration." >&2
    echo "Chưa thay đổi gì. Làm một lần theo deploy/DATABASE.md rồi chạy lại." >&2
    exit 1
fi

npx prisma migrate deploy
