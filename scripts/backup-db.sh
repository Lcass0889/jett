#!/bin/sh
# Cópia do banco PostgreSQL (Supabase ou outro), segura com o sistema no ar.
# Uso: DIRECT_URL="postgresql://..." scripts/backup-db.sh ./backups [dias]
# Use a conexão direta/sessão do Supabase (porta 5432), não o pooler de transações (6543).
# Mantém as cópias dos últimos N dias (padrão 14). Guarde a pasta de backups FORA do servidor.
# Restaurar: pg_restore --clean --no-owner -d "$DIRECT_URL" ./backups/jett-AAAAMMDD-HHMMSS.dump
set -eu
URL="${DIRECT_URL:-${DATABASE_URL:?defina DIRECT_URL}}"
DEST="${1:?pasta de backups}"
KEEP="${2:-14}"
mkdir -p "$DEST"
STAMP=$(date +%Y%m%d-%H%M%S)
FILE="$DEST/jett-$STAMP.dump"
pg_dump --format=custom --no-owner --schema=public "$URL" > "$FILE"
pg_restore --list "$FILE" > /dev/null || { echo "Backup ilegível: $FILE" >&2; exit 1; }
find "$DEST" -name 'jett-*.dump' -mtime +"$KEEP" -exec rm -f {} \;
echo "Backup ok: $FILE"
