#!/bin/bash
# Sao lưu database rồi chạy các migration còn thiếu. Dừng lại, không đổi gì, khi
# không chắc database đang ở phiên bản nào. Cách xử lý: deploy/DATABASE.md
set -euo pipefail

cd "$(dirname "$0")/../backend"
CONTAINER="${DB_CONTAINER:-hr_postgres}"
BACKUP_DIR="${DB_BACKUP_DIR:-$HOME/hr-db-backups}"

# Chỉ lấy cổng và tên database, không in địa chỉ kết nối vì có mật khẩu.
TARGET="$(node --env-file=.env -e '
const u = new URL(process.env.DATABASE_URL);
if (!["localhost", "127.0.0.1"].includes(u.hostname)) {
  console.error("DATABASE_URL không trỏ tới máy này. Hãy sao lưu và migrate bằng tay.");
  process.exit(1);
}
process.stdout.write((u.port || "5432") + " " + decodeURIComponent(u.pathname.slice(1)));')"
DB_PORT="${TARGET%% *}"
DB_NAME="${TARGET#* }"

# Sao lưu và migrate phải vào cùng một PostgreSQL.
if ! docker port "$CONTAINER" 5432/tcp | grep ":$DB_PORT\$" > /dev/null; then
    echo "Container $CONTAINER không phục vụ cổng $DB_PORT trong DATABASE_URL. Chưa thay đổi gì." >&2
    echo "Hãy đặt DB_CONTAINER là container đúng rồi chạy lại." >&2
    exit 1
fi

in_db() { docker exec -e DB_NAME="$DB_NAME" "$CONTAINER" sh -c "$1"; }
ask() { in_db "psql -v ON_ERROR_STOP=1 -U \"\$POSTGRES_USER\" -d \"\$DB_NAME\" -tAc \"$1\""; }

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
