#!/usr/bin/env bash
# Import Apple Distribution certificate (+ optional provisioning profile)
# into a temporary keychain on macOS GitHub Actions runners.
#
# Uses Apple's built-in `security` CLI (always present on macos-* runners).
# Never echoes secret values. Never writes materials into the git worktree.
#
# Required env:
#   APPLE_DISTRIBUTION_CERTIFICATE_BASE64
#   APPLE_DISTRIBUTION_CERTIFICATE_PASSWORD
# Optional env:
#   APPLE_PROVISIONING_PROFILE_BASE64
#   HAVKAR_KEYCHAIN_PATH   (default: $RUNNER_TEMP/havkar-signing.keychain-db)
#   HAVKAR_KEYCHAIN_PASSWORD (default: random)
#   HAVKAR_EXPECTED_BUNDLE_ID (default: online.havkar.app)
#
# Usage:
#   scripts/ios-import-signing-materials.sh import
#   scripts/ios-import-signing-materials.sh validate
#   scripts/ios-import-signing-materials.sh cleanup
set -euo pipefail

cmd="${1:-import}"

KEYCHAIN_PATH="${HAVKAR_KEYCHAIN_PATH:-${RUNNER_TEMP:-/tmp}/havkar-signing.keychain-db}"
KEYCHAIN_PASSWORD="${HAVKAR_KEYCHAIN_PASSWORD:-}"
CERT_PATH="${RUNNER_TEMP:-/tmp}/havkar-distribution.p12"
PROFILE_DIR="${HOME}/Library/MobileDevice/Provisioning Profiles"
STATE_FILE="${RUNNER_TEMP:-/tmp}/havkar-signing-state.env"
EXPECTED_BUNDLE_ID="${HAVKAR_EXPECTED_BUNDLE_ID:-online.havkar.app}"
INSTALLED_PROFILE_PATH=""

log() { echo "$*"; }

require_mac() {
  if [[ "$(uname -s)" != "Darwin" ]]; then
    echo "This script requires macOS (security CLI)." >&2
    exit 1
  fi
}

write_state() {
  umask 077
  # Quote values: profile paths contain "Provisioning Profiles" (space).
  {
    printf 'HAVKAR_KEYCHAIN_PATH=%q\n' "${KEYCHAIN_PATH}"
    printf 'HAVKAR_KEYCHAIN_PASSWORD=%q\n' "${KEYCHAIN_PASSWORD}"
    printf 'HAVKAR_CERT_PATH=%q\n' "${CERT_PATH}"
    if [[ -n "${INSTALLED_PROFILE_PATH}" ]]; then
      printf 'HAVKAR_INSTALLED_PROFILE_PATH=%q\n' "${INSTALLED_PROFILE_PATH}"
    fi
  } > "$STATE_FILE"
  chmod 600 "$STATE_FILE"
}

load_state() {
  if [[ -f "$STATE_FILE" ]]; then
    # shellcheck disable=SC1090
    source "$STATE_FILE"
    KEYCHAIN_PATH="${HAVKAR_KEYCHAIN_PATH}"
    KEYCHAIN_PASSWORD="${HAVKAR_KEYCHAIN_PASSWORD}"
    CERT_PATH="${HAVKAR_CERT_PATH:-$CERT_PATH}"
    INSTALLED_PROFILE_PATH="${HAVKAR_INSTALLED_PROFILE_PATH:-}"
  fi
}

import_certificate() {
  require_mac

  if [[ -z "${APPLE_DISTRIBUTION_CERTIFICATE_BASE64:-}" ]]; then
    echo "Missing APPLE_DISTRIBUTION_CERTIFICATE_BASE64" >&2
    exit 1
  fi
  if [[ -z "${APPLE_DISTRIBUTION_CERTIFICATE_PASSWORD:-}" ]]; then
    echo "Missing APPLE_DISTRIBUTION_CERTIFICATE_PASSWORD" >&2
    exit 1
  fi

  if [[ -z "$KEYCHAIN_PASSWORD" ]]; then
    KEYCHAIN_PASSWORD="$(openssl rand -base64 32)"
  fi

  umask 077
  mkdir -p "$(dirname "$KEYCHAIN_PATH")" "${RUNNER_TEMP:-/tmp}"

  # Decode certificate to a temp file outside the repo.
  printf '%s' "$APPLE_DISTRIBUTION_CERTIFICATE_BASE64" | base64 --decode > "$CERT_PATH"
  chmod 600 "$CERT_PATH"
  cert_bytes="$(wc -c < "$CERT_PATH" | tr -d ' ')"
  if [[ "$cert_bytes" -lt 64 ]]; then
    echo "Decoded certificate looks empty/invalid (bytes=$cert_bytes)" >&2
    rm -f "$CERT_PATH"
    exit 1
  fi
  log "Decoded Distribution certificate bytes=$cert_bytes"

  # Recreate ephemeral keychain for this job.
  security delete-keychain "$KEYCHAIN_PATH" >/dev/null 2>&1 || true
  security create-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN_PATH"
  security set-keychain-settings -lut 21600 "$KEYCHAIN_PATH"
  security unlock-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN_PATH"

  # Import PKCS#12; -A allows codesign/security to use the identity non-interactively.
  security import "$CERT_PATH" \
    -P "$APPLE_DISTRIBUTION_CERTIFICATE_PASSWORD" \
    -A \
    -t cert \
    -f pkcs12 \
    -k "$KEYCHAIN_PATH"

  security set-key-partition-list \
    -S apple-tool:,apple:,codesign: \
    -s \
    -k "$KEYCHAIN_PASSWORD" \
    "$KEYCHAIN_PATH" >/dev/null

  # Put the temp keychain first without dropping login keychain.
  existing="$(security list-keychains -d user | sed 's/"//g' | tr '\n' ' ')"
  # shellcheck disable=SC2086
  security list-keychains -d user -s "$KEYCHAIN_PATH" $existing
  security default-keychain -s "$KEYCHAIN_PATH"
  security unlock-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN_PATH"

  # Presence check only — never print identity details that could include emails in CI noise.
  if ! security find-identity -v -p codesigning "$KEYCHAIN_PATH" | grep -q "1 valid identities found\|valid identities found"; then
    # Still accept if at least one identity line exists (count wording varies).
    if ! security find-identity -v -p codesigning "$KEYCHAIN_PATH" | grep -Eq '^[ ]*[0-9]+\)'; then
      echo "No codesigning identity found after certificate import" >&2
      security find-identity -v -p codesigning "$KEYCHAIN_PATH" || true
      exit 1
    fi
  fi
  identity_count="$(security find-identity -v -p codesigning "$KEYCHAIN_PATH" | grep -Ec '^[ ]*[0-9]+\)' || true)"
  log "Codesigning identities available in temp keychain: ${identity_count}"

  write_state

  # Remove plaintext p12 ASAP; keychain retains the imported identity for the job.
  rm -f "$CERT_PATH"
  log "Imported Apple Distribution certificate into temporary keychain"
}

install_profile() {
  require_mac
  if [[ -z "${APPLE_PROVISIONING_PROFILE_BASE64:-}" ]]; then
    log "No APPLE_PROVISIONING_PROFILE_BASE64 set; automatic provisioning will be used"
    return 0
  fi

  mkdir -p "$PROFILE_DIR"
  tmp_profile="${RUNNER_TEMP:-/tmp}/havkar.mobileprovision"
  printf '%s' "$APPLE_PROVISIONING_PROFILE_BASE64" | base64 --decode > "$tmp_profile"
  chmod 600 "$tmp_profile"
  profile_bytes="$(wc -c < "$tmp_profile" | tr -d ' ')"
  if [[ "$profile_bytes" -lt 64 ]]; then
    echo "Decoded provisioning profile looks empty/invalid (bytes=$profile_bytes)" >&2
    rm -f "$tmp_profile"
    exit 1
  fi

  # Prefer UUID filename when readable from the profile plist payload.
  uuid="$(
    security cms -D -i "$tmp_profile" 2>/dev/null \
      | plutil -extract UUID raw - 2>/dev/null \
      || true
  )"
  if [[ -n "$uuid" ]]; then
    dest="$PROFILE_DIR/${uuid}.mobileprovision"
  else
    dest="$PROFILE_DIR/havkar.mobileprovision"
  fi
  mv -f "$tmp_profile" "$dest"
  chmod 600 "$dest"
  INSTALLED_PROFILE_PATH="$dest"
  write_state
  log "Installed provisioning profile bytes=$profile_bytes name=$(basename "$dest")"
}

# Validate installed profile against expected App ID + imported Distribution cert.
# Prints only boolean/presence fields — never dumps profile/cert PEM or secrets.
validate_installed_profile() {
  require_mac
  load_state

  if [[ -z "${APPLE_PROVISIONING_PROFILE_BASE64:-}" ]]; then
    log "profile_validation=skipped (APPLE_PROVISIONING_PROFILE_BASE64 absent)"
    return 0
  fi

  local profile_path=""
  if [[ -n "${INSTALLED_PROFILE_PATH:-}" && -f "${INSTALLED_PROFILE_PATH}" ]]; then
    profile_path="${INSTALLED_PROFILE_PATH}"
  else
    # Fall back to newest profile in the standard directory.
    profile_path="$(ls -t "$PROFILE_DIR"/*.mobileprovision 2>/dev/null | head -n 1 || true)"
  fi
  if [[ -z "$profile_path" || ! -f "$profile_path" ]]; then
    echo "Profile validation failed: no installed .mobileprovision found" >&2
    exit 1
  fi

  if [[ ! -f "$KEYCHAIN_PATH" ]]; then
    echo "Profile validation failed: temporary signing keychain missing" >&2
    exit 1
  fi

  # Decode CMS → plist once into a temp file (outside repo); never cat secrets.
  local decoded="${RUNNER_TEMP:-/tmp}/havkar-profile-decoded.plist"
  security cms -D -i "$profile_path" > "$decoded" 2>/dev/null
  chmod 600 "$decoded"

  HAVKAR_EXPECTED_BUNDLE_ID="$EXPECTED_BUNDLE_ID" \
  HAVKAR_KEYCHAIN_PATH="$KEYCHAIN_PATH" \
  HAVKAR_PROFILE_PLIST="$decoded" \
  python3 - <<'PY'
import hashlib, os, plistlib, subprocess, sys
from datetime import datetime, timezone

expected_bundle = os.environ["HAVKAR_EXPECTED_BUNDLE_ID"]
keychain = os.environ["HAVKAR_KEYCHAIN_PATH"]
plist_path = os.environ["HAVKAR_PROFILE_PLIST"]

with open(plist_path, "rb") as f:
    pl = plistlib.load(f)

uuid = str(pl.get("UUID") or "").strip()
ent = pl.get("Entitlements") or {}
app_id = str(ent.get("application-identifier") or "").strip()
aps = str(ent.get("aps-environment") or "").strip()
exp = pl.get("ExpirationDate")
certs = pl.get("DeveloperCertificates") or []

ok_uuid = bool(uuid)
ok_app = app_id.endswith("." + expected_bundle) or app_id == expected_bundle
ok_aps = aps in ("production", "development")
ok_exp = False
if isinstance(exp, datetime):
    now = datetime.now(timezone.utc)
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    ok_exp = exp > now

# SHA-1 of first DeveloperCertificates DER in the profile (Apple profile binding).
profile_shas = []
for der in certs:
    if isinstance(der, bytes) and der:
        profile_shas.append(hashlib.sha1(der).hexdigest().upper())

# SHA-1 of Apple Distribution cert(s) currently in the temp keychain.
pem = subprocess.check_output(
    ["security", "find-certificate", "-a", "-p", "-c", "Apple Distribution", keychain],
    stderr=subprocess.DEVNULL,
)
keychain_shas = []
blocks = []
cur = []
for line in pem.decode("utf-8", errors="replace").splitlines():
    if "BEGIN CERTIFICATE" in line:
        cur = [line]
    elif cur:
        cur.append(line)
        if "END CERTIFICATE" in line:
            blocks.append("\n".join(cur) + "\n")
            cur = []
for block in blocks:
    der = subprocess.check_output(
        ["openssl", "x509", "-inform", "PEM", "-outform", "DER"],
        input=block.encode(),
        stderr=subprocess.DEVNULL,
    )
    keychain_shas.append(hashlib.sha1(der).hexdigest().upper())

ok_cert = bool(profile_shas) and bool(keychain_shas) and bool(
    set(profile_shas) & set(keychain_shas)
)

print(f"profile_uuid_present={str(ok_uuid).lower()}")
print(f"profile_app_id_ok={str(ok_app).lower()}")
print(f"profile_aps_environment={aps or 'missing'}")
print(f"profile_aps_ok={str(ok_aps).lower()}")
print(f"profile_expiry_ok={str(ok_exp).lower()}")
print(f"profile_cert_sha_match={str(ok_cert).lower()}")
print(
    f"profile_validation_ok={str(ok_uuid and ok_app and ok_aps and ok_exp and ok_cert).lower()}"
)

if not (ok_uuid and ok_app and ok_aps and ok_exp and ok_cert):
    sys.exit(1)
PY

  rm -f "$decoded"
  log "Provisioning profile validated against Distribution certificate (details above; no secrets printed)"
}

cleanup() {
  require_mac
  load_state
  if [[ -n "${KEYCHAIN_PATH:-}" && -f "$KEYCHAIN_PATH" ]]; then
    security delete-keychain "$KEYCHAIN_PATH" >/dev/null 2>&1 || true
    log "Deleted temporary signing keychain"
  fi
  rm -f "${CERT_PATH:-}" "$STATE_FILE" "${RUNNER_TEMP:-/tmp}/havkar.mobileprovision" \
    "${RUNNER_TEMP:-/tmp}/havkar-profile-decoded.plist"
  # Do not delete installed .mobileprovision files from PROFILE_DIR globally;
  # runners are ephemeral. Best-effort remove our named copies if present.
  rm -f "$PROFILE_DIR/havkar.mobileprovision"
  if [[ -n "${INSTALLED_PROFILE_PATH:-}" ]]; then
    rm -f "${INSTALLED_PROFILE_PATH}"
  fi
}

case "$cmd" in
  import)
    import_certificate
    install_profile
    ;;
  validate)
    validate_installed_profile
    ;;
  cleanup)
    cleanup
    ;;
  *)
    echo "Usage: $0 import|validate|cleanup" >&2
    exit 1
    ;;
esac
