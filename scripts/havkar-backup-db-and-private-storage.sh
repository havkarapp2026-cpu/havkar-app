#!/usr/bin/env bash
# HAVKAR database + private Storage backup and restore test.
# Never prints key bytes, passwords, service-role values, database URLs, or private file contents.
# Database password is read from a mode-600 file or an already-set environment variable.
# It is never accepted on the command line.
# Does not replace a missing older key. Does not delete prior archives.
# Key and password files must live on a filesystem that keeps mode 600. fuse.agent-store does not.

set -euo pipefail

PG_DUMP_BIN="${PG_DUMP_BIN:-/usr/lib/postgresql/17/bin/pg_dump}"
PG_RESTORE_BIN="${PG_RESTORE_BIN:-/usr/lib/postgresql/17/bin/pg_restore}"
PSQL_BIN="${PSQL_BIN:-/usr/lib/postgresql/17/bin/psql}"
OPENSSL_ITER="${OPENSSL_ITER:-200000}"

die() {
  echo "error: $*" >&2
  exit 1
}

need_cmd() {
  command -v "$1" >/dev/null 2>&1 || die "missing command: $1"
}

file_mode() {
  stat -c '%a' "$1"
}

file_fstype() {
  df -T "$1" | awk 'NR==2 {print $2}'
}

assert_protected_file() {
  local path="$1" label="$2"
  [[ -f "$path" ]] || die "$label missing"
  local mode fstype
  mode="$(file_mode "$path")"
  fstype="$(file_fstype "$path")"
  [[ "$fstype" != "fuse.agent-store" ]] || die "$label is on fuse.agent-store, which does not keep mode 600"
  [[ "$mode" == "600" ]] || die "$label mode must be 600"
}

assert_protected_key() {
  local key_file="$1"
  assert_protected_file "$key_file" "key file"
  local bytes
  bytes="$(wc -c < "$key_file" | tr -d ' ')"
  [[ "$bytes" -ge 32 ]] || die "key file is shorter than 32 bytes"
}

reject_secret_argument() {
  local arg="$1"
  case "$arg" in
    --db-url|--db-url=*|--password|--password=*|--service-role|--service-role=*)
      die "secret arguments are refused; use environment or a mode-600 file"
      ;;
  esac
  case "$arg" in
    postgres://*|postgresql://*)
      die "database URL arguments are refused"
      ;;
  esac
}

sha256_file() {
  sha256sum "$1" | awk '{print $1}'
}

encrypt_file() {
  local plain="$1" enc="$2" key_file="$3"
  openssl enc -aes-256-cbc -pbkdf2 -iter "$OPENSSL_ITER" -salt \
    -in "$plain" -out "$enc" -pass "file:${key_file}"
  chmod 600 "$enc" || true
}

decrypt_file() {
  local enc="$1" plain="$2" key_file="$3"
  openssl enc -d -aes-256-cbc -pbkdf2 -iter "$OPENSSL_ITER" \
    -in "$enc" -out "$plain" -pass "file:${key_file}"
  chmod 600 "$plain" || true
}

usage() {
  cat <<'EOF'
Usage:
  havkar-backup-db-and-private-storage.sh protect-key --source PATH --dest PATH
  havkar-backup-db-and-private-storage.sh backup --key-file PATH --out-dir DIR [--storage-url URL --service-role-env NAME]
  havkar-backup-db-and-private-storage.sh restore-test --key-file PATH --archive PATH --restore-db NAME [--inventory PATH] [--port PORT] [--expect-public-tables N] [--expect-auth-users N] [--expect-storage-objects N] [--expect-policies N] [--expect-vault-secrets N]

Database connection for backup comes only from the environment:
  HAVKAR_BACKUP_PGHOST HAVKAR_BACKUP_PGPORT HAVKAR_BACKUP_PGUSER HAVKAR_BACKUP_PGDATABASE
  HAVKAR_BACKUP_PGSSLMODE (optional, default require for remote hosts)
  HAVKAR_BACKUP_PGPASSWORD_FILE  mode-600 file, or an already-exported PGPASSWORD
Do not pass a database URL, password, or service-role value as an argument.

protect-key copies a key onto a mode-600 path without printing it.
backup dumps the database, optionally downloads private objects, writes hashes, encrypts, and keeps plaintext only in a mode-700 work dir that is shredded after encryption.
restore-test decrypts, restores the database into an isolated local database, requires pg_restore exit 0, requires Vault and the other dumped extensions, checks data counts, checks object hashes, then shreds plaintext.
A pg_restore exit code of 1 is a failure.
EOF
}

load_backup_db_env() {
  local host port user db sslmode password_file
  host="${HAVKAR_BACKUP_PGHOST-}"
  port="${HAVKAR_BACKUP_PGPORT:-5432}"
  user="${HAVKAR_BACKUP_PGUSER-}"
  db="${HAVKAR_BACKUP_PGDATABASE:-postgres}"
  sslmode="${HAVKAR_BACKUP_PGSSLMODE-}"
  password_file="${HAVKAR_BACKUP_PGPASSWORD_FILE-}"

  [[ -n "$host" && -n "$user" && -n "$db" ]] || die "backup needs HAVKAR_BACKUP_PGHOST, HAVKAR_BACKUP_PGUSER, and HAVKAR_BACKUP_PGDATABASE"
  [[ "$host" != *"://"* ]] || die "database host must not be a URL"
  [[ "$user" != *"://"* ]] || die "database user must not be a URL"

  if [[ -n "$password_file" ]]; then
    assert_protected_file "$password_file" "password file"
    PGPASSWORD="$(tr -d '\r\n' < "$password_file")"
    [[ -n "$PGPASSWORD" ]] || die "password file is empty"
  elif [[ -n "${PGPASSWORD-}" ]]; then
    :
  else
    die "backup needs HAVKAR_BACKUP_PGPASSWORD_FILE or an already-exported PGPASSWORD"
  fi

  if [[ -z "$sslmode" ]]; then
    if [[ "$host" == "127.0.0.1" || "$host" == "localhost" ]]; then
      sslmode="disable"
    else
      sslmode="require"
    fi
  fi

  export PGHOST="$host"
  export PGPORT="$port"
  export PGUSER="$user"
  export PGDATABASE="$db"
  export PGSSLMODE="$sslmode"
  export PGPASSWORD
}

clear_backup_db_env() {
  unset PGPASSWORD || true
}

CLEAN_WORK=""
CLEAN_DB_ENV=0

cleanup_work() {
  if [[ "${CLEAN_DB_ENV}" == "1" ]]; then
    clear_backup_db_env
    CLEAN_DB_ENV=0
  fi
  if [[ -n "${CLEAN_WORK}" && -d "${CLEAN_WORK}" ]]; then
    find "${CLEAN_WORK}" -type f -exec shred -u {} + 2>/dev/null || true
    rm -rf "${CLEAN_WORK}"
    CLEAN_WORK=""
  fi
}

arm_cleanup() {
  CLEAN_WORK="$1"
  trap cleanup_work EXIT
}

cmd_protect_key() {
  local source="" dest=""
  while [[ $# -gt 0 ]]; do
    reject_secret_argument "$1"
    case "$1" in
      --source) source="$2"; shift 2 ;;
      --dest) dest="$2"; shift 2 ;;
      *) die "unknown protect-key argument" ;;
    esac
  done
  [[ -n "$source" && -n "$dest" ]] || die "protect-key needs --source and --dest"
  [[ -f "$source" ]] || die "source key missing"
  local dest_dir
  dest_dir="$(dirname "$dest")"
  mkdir -p "$dest_dir"
  chmod 700 "$dest_dir"
  local dest_fs
  dest_fs="$(file_fstype "$dest_dir")"
  [[ "$dest_fs" != "fuse.agent-store" ]] || die "destination is on fuse.agent-store"
  umask 077
  install -m 600 "$source" "$dest"
  assert_protected_key "$dest"
  echo "protect-key ok mode=$(file_mode "$dest") bytes=$(wc -c < "$dest" | tr -d ' ')"
}

download_private_objects() {
  local storage_url="$1" objects_dir="$2" inventory="$3"
  python3 - "$storage_url" "$objects_dir" "$inventory" <<'PY'
import hashlib, json, os, sys, urllib.error, urllib.parse, urllib.request

storage_url, objects_dir, inventory_path = sys.argv[1:4]
service_role = os.environ.get("HAVKAR_BACKUP_SERVICE_ROLE", "")
if not service_role:
    raise SystemExit("service role env is empty")
os.makedirs(objects_dir, mode=0o700, exist_ok=True)

private_buckets = [
    "ai-attachments",
    "ai-generated",
    "business-evidence",
    "job-resumes",
    "marketplace-media",
    "delivery-docs",
    "accommodation-evidence",
    "health-evidence",
    "messenger-social",
]

def req(method, url, body=None, timeout=60):
    data = None if body is None else json.dumps(body).encode()
    headers = {
        "Authorization": "Bearer " + service_role,
        "apikey": service_role,
        "Content-Type": "application/json",
    }
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as resp:
            return resp.status, resp.read()
    except urllib.error.HTTPError as err:
        raise SystemExit(f"storage request failed status={err.code}") from err

def list_prefix(bucket, prefix):
    items = []
    offset = 0
    while True:
        _, raw = req(
            "POST",
            storage_url.rstrip("/") + "/storage/v1/object/list/" + bucket,
            {"prefix": prefix, "limit": 100, "offset": offset},
        )
        page = json.loads(raw.decode() or "[]")
        if not page:
            break
        items.extend(page)
        if len(page) < 100:
            break
        offset += 100
    return items

def walk(bucket, prefix, found):
    for item in list_prefix(bucket, prefix):
        name = item.get("name") or ""
        if not name or name in (".", ".."):
            continue
        child_prefix = prefix + name
        is_folder = item.get("id") is None
        if is_folder:
            nested = child_prefix if child_prefix.endswith("/") else child_prefix + "/"
            walk(bucket, nested, found)
            continue
        found.append(child_prefix)

inventory = []
for bucket in private_buckets:
    keys = []
    walk(bucket, "", keys)
    for object_key in keys:
        encoded = "/".join(urllib.parse.quote(part, safe="") for part in object_key.split("/"))
        url = storage_url.rstrip("/") + "/storage/v1/object/" + bucket + "/" + encoded
        _, blob = req("GET", url, timeout=120)
        rel = bucket + "/" + object_key
        dest = os.path.join(objects_dir, rel)
        os.makedirs(os.path.dirname(dest), mode=0o700, exist_ok=True)
        with open(dest, "wb") as fh:
            fh.write(blob)
        os.chmod(dest, 0o600)
        inventory.append({
            "bucket": bucket,
            "object_key": object_key,
            "size_bytes": len(blob),
            "sha256": hashlib.sha256(blob).hexdigest(),
            "relative_path": rel,
        })

with open(inventory_path, "w", encoding="utf-8") as fh:
    json.dump(inventory, fh, indent=2)
    fh.write("\n")
os.chmod(inventory_path, 0o600)
print("private_objects", len(inventory))
PY
}

write_source_manifest() {
  local dest="$1"
  "$PSQL_BIN" -v ON_ERROR_STOP=1 -At <<'SQL' > "$dest"
select 'public_tables=' || count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE';
select 'auth_users=' || count(*) from auth.users;
select 'storage_objects=' || count(*) from storage.objects;
select 'policies=' || count(*) from pg_policies;
select 'vault_secrets=' || count(*) from vault.secrets;
select 'vault_view=' || count(*) from information_schema.views where table_schema='vault' and table_name='decrypted_secrets';
select 'constraints=' || count(*) from pg_constraint;
select 'extensions=' || string_agg(extname, ',' order by extname) from pg_extension;
SQL
  chmod 600 "$dest"
}

manifest_value() {
  local file="$1" key="$2"
  awk -F= -v key="$key" '$1==key {print substr($0, index($0, "=")+1); exit}' "$file"
}

cmd_backup() {
  local key_file="" out_dir="" storage_url="" service_role_env=""
  while [[ $# -gt 0 ]]; do
    reject_secret_argument "$1"
    case "$1" in
      --key-file) key_file="$2"; shift 2 ;;
      --out-dir) out_dir="$2"; shift 2 ;;
      --storage-url) storage_url="$2"; shift 2 ;;
      --service-role-env) service_role_env="$2"; shift 2 ;;
      *) die "unknown backup argument" ;;
    esac
  done
  [[ -n "$key_file" && -n "$out_dir" ]] || die "backup needs --key-file and --out-dir"
  assert_protected_key "$key_file"
  [[ -x "$PG_DUMP_BIN" ]] || die "pg_dump 17 is required"
  [[ -x "$PSQL_BIN" ]] || die "psql 17 is required"
  load_backup_db_env
  mkdir -p "$out_dir"
  chmod 700 "$out_dir"
  local work
  work="$(mktemp -d /tmp/havkar-backup-work.XXXXXX)"
  chmod 700 "$work"
  CLEAN_DB_ENV=1
  arm_cleanup "$work"

  write_source_manifest "$work/source-counts.txt"
  "$PG_DUMP_BIN" --format=custom --no-owner --file="$work/database.dump"
  chmod 600 "$work/database.dump"

  local objects_downloaded=0
  if [[ -n "$storage_url" || -n "$service_role_env" ]]; then
    [[ -n "$storage_url" && -n "$service_role_env" ]] || die "storage download needs both --storage-url and --service-role-env"
    [[ "$service_role_env" =~ ^[A-Z_][A-Z0-9_]*$ ]] || die "service role env name is invalid"
    local service_role="${!service_role_env-}"
    [[ -n "$service_role" ]] || die "service role env is empty"
    export HAVKAR_BACKUP_SERVICE_ROLE="$service_role"
    download_private_objects "$storage_url" "$work/objects" "$work/inventory.json"
    unset HAVKAR_BACKUP_SERVICE_ROLE
    objects_downloaded=1
  else
    echo "[]" > "$work/inventory.json"
    chmod 600 "$work/inventory.json"
  fi

  (
    cd "$work"
    sha256sum database.dump source-counts.txt > SHA256SUMS
    if [[ -f inventory.json ]]; then
      sha256sum inventory.json >> SHA256SUMS
    fi
    if [[ -d objects ]]; then
      find objects -type f -print0 | sort -z | xargs -0 -r sha256sum >> SHA256SUMS
    fi
    tar -cf payload.tar database.dump source-counts.txt inventory.json SHA256SUMS $( [[ -d objects ]] && echo objects )
  )
  chmod 600 "$work/payload.tar"
  encrypt_file "$work/payload.tar" "$out_dir/havkar-backup.tar.enc" "$key_file"
  rm -f "$out_dir/inventory.json"
  sha256_file "$out_dir/havkar-backup.tar.enc" > "$out_dir/archive.sha256"
  chmod 600 "$out_dir/archive.sha256" || true
  echo "backup ok archive_bytes=$(wc -c < "$out_dir/havkar-backup.tar.enc" | tr -d ' ') objects_downloaded=${objects_downloaded}"
}

verify_inventory() {
  local objects_dir="$1" inventory="$2"
  python3 - "$objects_dir" "$inventory" <<'PY'
import hashlib, json, os, sys
objects_dir, inventory_path = sys.argv[1:3]
inventory = json.load(open(inventory_path, encoding="utf-8"))
missing = 0
mismatch = 0
for row in inventory:
    rel = row.get("relative_path") or ((row.get("bucket") or "") + "/" + (row.get("object_key") or ""))
    path = os.path.join(objects_dir, rel)
    if not os.path.isfile(path):
        missing += 1
        continue
    digest = hashlib.sha256(open(path, "rb").read()).hexdigest()
    size = os.path.getsize(path)
    if digest != row.get("sha256") or (row.get("size_bytes") is not None and size != row.get("size_bytes")):
        mismatch += 1
print(f"inventory_rows {len(inventory)} missing {missing} mismatch {mismatch}")
if missing or mismatch:
    sys.exit(1)
PY
}

require_equal() {
  local label="$1" actual="$2" expected="$3"
  [[ -n "$expected" ]] || return 0
  [[ "$actual" == "$expected" ]] || die "$label mismatch"
  echo "$label match $actual"
}

cmd_restore_test() {
  local key_file="" archive="" inventory="" restore_db="" port="5433"
  local expect_public_tables="" expect_auth_users="" expect_storage_objects="" expect_policies="" expect_vault_secrets="" expect_constraints=""
  while [[ $# -gt 0 ]]; do
    reject_secret_argument "$1"
    case "$1" in
      --key-file) key_file="$2"; shift 2 ;;
      --archive) archive="$2"; shift 2 ;;
      --inventory) inventory="$2"; shift 2 ;;
      --restore-db) restore_db="$2"; shift 2 ;;
      --port) port="$2"; shift 2 ;;
      --expect-public-tables) expect_public_tables="$2"; shift 2 ;;
      --expect-auth-users) expect_auth_users="$2"; shift 2 ;;
      --expect-storage-objects) expect_storage_objects="$2"; shift 2 ;;
      --expect-policies) expect_policies="$2"; shift 2 ;;
      --expect-vault-secrets) expect_vault_secrets="$2"; shift 2 ;;
      --expect-constraints) expect_constraints="$2"; shift 2 ;;
      *) die "unknown restore-test argument" ;;
    esac
  done
  [[ -n "$key_file" && -n "$archive" ]] || die "restore-test needs --key-file and --archive"
  assert_protected_key "$key_file"
  [[ -f "$archive" ]] || die "archive missing"
  local archive_dir archive_hash_file
  archive_dir="$(dirname "$archive")"
  archive_hash_file="$archive_dir/archive.sha256"
  if [[ -f "$archive_hash_file" ]]; then
    local expected actual
    expected="$(awk '{print $1}' "$archive_hash_file")"
    actual="$(sha256_file "$archive")"
    [[ "$expected" == "$actual" ]] || die "archive hash mismatch"
    echo "archive_hash_match true"
  fi
  local work
  work="$(mktemp -d /tmp/havkar-restore-work.XXXXXX)"
  chmod 700 "$work"
  arm_cleanup "$work"

  decrypt_file "$archive" "$work/payload.tar" "$key_file"
  mkdir -p "$work/payload"
  tar -xf "$work/payload.tar" -C "$work/payload"

  if [[ -f "$work/payload/SHA256SUMS" ]]; then
    ( cd "$work/payload" && sha256sum -c --quiet SHA256SUMS ) || die "payload hash mismatch"
    echo "payload_hashes ok"
  fi

  if [[ -f "$work/payload/database.dump" ]]; then
    [[ -n "$restore_db" ]] || die "database dump present; --restore-db is required"
    [[ "$restore_db" =~ ^[a-zA-Z_][a-zA-Z0-9_]*$ ]] || die "restore database name is invalid"
    if [[ -f "$work/payload/source-counts.txt" ]]; then
      [[ -n "$expect_public_tables" ]] || expect_public_tables="$(manifest_value "$work/payload/source-counts.txt" public_tables)"
      [[ -n "$expect_auth_users" ]] || expect_auth_users="$(manifest_value "$work/payload/source-counts.txt" auth_users)"
      [[ -n "$expect_storage_objects" ]] || expect_storage_objects="$(manifest_value "$work/payload/source-counts.txt" storage_objects)"
      [[ -n "$expect_policies" ]] || expect_policies="$(manifest_value "$work/payload/source-counts.txt" policies)"
      [[ -n "$expect_vault_secrets" ]] || expect_vault_secrets="$(manifest_value "$work/payload/source-counts.txt" vault_secrets)"
      [[ -n "$expect_constraints" ]] || expect_constraints="$(manifest_value "$work/payload/source-counts.txt" constraints)"
    fi
    [[ -n "$expect_public_tables" && -n "$expect_auth_users" && -n "$expect_storage_objects" && -n "$expect_policies" && -n "$expect_vault_secrets" && -n "$expect_constraints" ]] \
      || die "database restore needs source counts or explicit expected counts"

    sudo -u postgres "$PSQL_BIN" -p "$port" -d postgres -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS ${restore_db};"
    sudo -u postgres "$PSQL_BIN" -p "$port" -d postgres -v ON_ERROR_STOP=1 <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN CREATE ROLE service_role NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticator') THEN CREATE ROLE authenticator NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_admin') THEN CREATE ROLE supabase_admin NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin') THEN CREATE ROLE supabase_auth_admin NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_storage_admin') THEN CREATE ROLE supabase_storage_admin NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dashboard_user') THEN CREATE ROLE dashboard_user NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_realtime_admin') THEN CREATE ROLE supabase_realtime_admin NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'pgbouncer') THEN CREATE ROLE pgbouncer NOLOGIN; END IF;
END $$;
SQL
    sudo -u postgres "$PSQL_BIN" -p "$port" -d postgres -v ON_ERROR_STOP=1 -c "CREATE DATABASE ${restore_db};"
    local restore_dump="/var/tmp/${restore_db}.dump"
    sudo install -m 600 -o postgres -g postgres "$work/payload/database.dump" "$restore_dump"
    set +e
    # Superuser restore with triggers disabled so Auth foreign keys load in dump order.
    # Exit 1 is still a failure even if some tables appear populated.
    sudo -u postgres "$PG_RESTORE_BIN" -p "$port" -d "$restore_db" --no-owner --disable-triggers "$restore_dump"
    local restore_status=$?
    set -e
    sudo rm -f "$restore_dump"
    echo "pg_restore_exit ${restore_status}"

    local public_tables auth_users storage_objects policies vault_secrets vault_ext vault_view constraints restored_extensions source_extensions
    public_tables="$(sudo -u postgres "$PSQL_BIN" -p "$port" -d "$restore_db" -Atc "select count(*) from information_schema.tables where table_schema='public' and table_type='BASE TABLE';")"
    auth_users="$(sudo -u postgres "$PSQL_BIN" -p "$port" -d "$restore_db" -Atc "select count(*) from auth.users;")"
    storage_objects="$(sudo -u postgres "$PSQL_BIN" -p "$port" -d "$restore_db" -Atc "select count(*) from storage.objects;")"
    policies="$(sudo -u postgres "$PSQL_BIN" -p "$port" -d "$restore_db" -Atc "select count(*) from pg_policies;")"
    vault_ext="$(sudo -u postgres "$PSQL_BIN" -p "$port" -d "$restore_db" -Atc "select count(*) from pg_extension where extname='supabase_vault';")"
    vault_secrets="$(sudo -u postgres "$PSQL_BIN" -p "$port" -d "$restore_db" -Atc "select count(*) from vault.secrets;")"
    vault_view="$(sudo -u postgres "$PSQL_BIN" -p "$port" -d "$restore_db" -Atc "select count(*) from information_schema.views where table_schema='vault' and table_name='decrypted_secrets';")"
    constraints="$(sudo -u postgres "$PSQL_BIN" -p "$port" -d "$restore_db" -Atc "select count(*) from pg_constraint;")"
    restored_extensions="$(sudo -u postgres "$PSQL_BIN" -p "$port" -d "$restore_db" -Atc "select string_agg(extname, ',' order by extname) from pg_extension;")"
    echo "public_tables ${public_tables}"
    echo "auth_users ${auth_users}"
    echo "storage_objects ${storage_objects}"
    echo "policies ${policies}"
    echo "vault_extension ${vault_ext}"
    echo "vault_secrets ${vault_secrets}"
    echo "vault_view ${vault_view}"
    echo "constraints ${constraints}"
    echo "extensions ${restored_extensions}"
    [[ "$restore_status" -eq 0 ]] || die "pg_restore did not exit 0"
    [[ "$public_tables" -gt 0 ]] || die "restore produced no public tables"
    [[ "$vault_ext" == "1" ]] || die "supabase_vault extension missing after restore"
    [[ "$vault_view" == "1" ]] || die "vault.decrypted_secrets view missing after restore"
    require_equal "public_tables" "$public_tables" "$expect_public_tables"
    require_equal "auth_users" "$auth_users" "$expect_auth_users"
    require_equal "storage_objects" "$storage_objects" "$expect_storage_objects"
    require_equal "policies" "$policies" "$expect_policies"
    require_equal "vault_secrets" "$vault_secrets" "$expect_vault_secrets"
    require_equal "constraints" "$constraints" "$expect_constraints"
    if [[ -f "$work/payload/source-counts.txt" ]]; then
      source_extensions="$(manifest_value "$work/payload/source-counts.txt" extensions)"
      [[ "$restored_extensions" == "$source_extensions" ]] || die "restored extension list mismatch"
      echo "extensions match"
    fi
  fi

  if [[ -d "$work/payload/objects" ]]; then
    local inv="$inventory"
    [[ -n "$inv" ]] || inv="$work/payload/inventory.json"
    verify_inventory "$work/payload/objects" "$inv"
  elif [[ ! -f "$work/payload/database.dump" ]]; then
    # Older private-storage archives extract bucket folders at the tar root.
    [[ -n "$inventory" ]] || die "object archive needs --inventory"
    verify_inventory "$work/payload" "$inventory"
  fi
  echo "restore-test finished"
}

main() {
  need_cmd openssl
  need_cmd tar
  need_cmd sha256sum
  need_cmd python3
  local cmd="${1-}"
  shift || true
  case "$cmd" in
    protect-key) cmd_protect_key "$@" ;;
    backup) cmd_backup "$@" ;;
    restore-test) cmd_restore_test "$@" ;;
    *) usage; exit 1 ;;
  esac
}

main "$@"
