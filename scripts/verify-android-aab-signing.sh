#!/usr/bin/env bash
# Verify a Play-upload-signed AAB (jarsigner) or APK (apksigner) against the
# HAVKAR upload keystore. Does not print passwords or private keys.
# Does not publish to Play. Does not enable payments.
#
# Usage:
#   HAVKAR_UPLOAD_STORE_FILE=... \
#   HAVKAR_UPLOAD_STORE_PASSWORD=... \
#   HAVKAR_UPLOAD_KEY_ALIAS=... \
#   ./scripts/verify-android-aab-signing.sh path/to/app-release.aab|apk
#
# Why AAB still uses jarsigner -keystore + -strict:
# Play upload certificates are self-signed; plain -strict fails with PKIX.
# Why APK uses apksigner:
# Modern AGP signs APKs with v2/v3; jarsigner often reports them unsigned.
set -euo pipefail

ART="${1:-}"
if [[ -z "$ART" || ! -f "$ART" ]]; then
  echo "Usage: $0 <path-to-signed.aab|apk>"
  exit 1
fi

missing=0
for var in HAVKAR_UPLOAD_STORE_FILE HAVKAR_UPLOAD_STORE_PASSWORD HAVKAR_UPLOAD_KEY_ALIAS; do
  if [[ -z "${!var:-}" ]]; then
    echo "Missing required env: $var"
    missing=1
  fi
done
if [[ "$missing" -ne 0 ]]; then
  exit 1
fi
if [[ ! -s "$HAVKAR_UPLOAD_STORE_FILE" ]]; then
  echo "Upload keystore file is missing or empty."
  exit 1
fi

sha256_fingerprint() {
  # Normalize "SHA256: AA:BB:..." lines from keytool/apksigner to uppercase colon hex.
  awk -F': ' 'BEGIN{IGNORECASE=1} $1 ~ /^[[:space:]]*SHA256$/ {
    gsub(/[[:space:]]/, "", $2)
    print toupper($2)
    exit
  }'
}

STORE_FP_OUT="$(mktemp)"
cleanup() {
  rm -f "$STORE_FP_OUT" "${VERIFY_OUT:-}" "${FP_ART_OUT:-}"
}
trap cleanup EXIT

keytool -list -v \
  -keystore "$HAVKAR_UPLOAD_STORE_FILE" \
  -storepass:env HAVKAR_UPLOAD_STORE_PASSWORD \
  -alias "$HAVKAR_UPLOAD_KEY_ALIAS" >"$STORE_FP_OUT" 2>&1 || {
  echo "Could not read upload keystore alias for fingerprint check."
  exit 1
}
STORE_FP="$(sha256_fingerprint <"$STORE_FP_OUT")"
if [[ -z "$STORE_FP" ]]; then
  echo "Could not extract upload keystore SHA-256 certificate fingerprint."
  exit 1
fi

case "$ART" in
  *.apk)
    APKSIGNER=""
    for candidate in \
      "$(command -v apksigner || true)" \
      "$ANDROID_HOME/build-tools/"*/apksigner
    do
      if [[ -n "$candidate" && -x "$candidate" ]]; then
        APKSIGNER="$candidate"
        break
      fi
    done
    # Prefer newest build-tools apksigner if glob expanded multiple
    if [[ -z "$APKSIGNER" ]]; then
      APKSIGNER="$(ls -1 "$ANDROID_HOME"/build-tools/*/apksigner 2>/dev/null | sort -V | tail -1 || true)"
    fi
    if [[ -z "$APKSIGNER" || ! -x "$APKSIGNER" ]]; then
      echo "apksigner not found; cannot verify APK."
      exit 1
    fi
    VERIFY_OUT="$(mktemp)"
    FP_ART_OUT="$(mktemp)"
    set +e
    "$APKSIGNER" verify --print-certs "$ART" >"$VERIFY_OUT" 2>&1
    VERIFY_EC=$?
    set -e
    if [[ "$VERIFY_EC" -ne 0 ]]; then
      echo "apksigner verify failed (exit $VERIFY_EC)."
      # Do not dump full cert material; only confirm failure.
      exit 1
    fi
    # apksigner prints "Signer #1 certificate SHA-256 digest: aabb..."
    ART_FP="$(
      awk 'BEGIN{IGNORECASE=1}
        /SHA-256 digest:/ {
          gsub(/.*SHA-256 digest:[[:space:]]*/, "")
          gsub(/[[:space:]]/, "")
          # insert colons every 2 hex chars
          out=""
          for (i=1; i<=length($0); i+=2) {
            if (i>1) out=out ":"
            out=out toupper(substr($0,i,2))
          }
          print out
          exit
        }' "$VERIFY_OUT"
    )"
    if [[ -z "$ART_FP" ]]; then
      echo "Could not extract APK signer SHA-256 fingerprint from apksigner."
      exit 1
    fi
    if [[ "$STORE_FP" != "$ART_FP" ]]; then
      echo "APK signer certificate does not match the upload keystore alias."
      exit 1
    fi
    echo "apksigner verification passed."
    echo "Upload key SHA-256 certificate fingerprint matches the APK signer."
    ;;
  *)
    command -v jarsigner >/dev/null || { echo "Missing required command: jarsigner"; exit 1; }
    command -v keytool >/dev/null || { echo "Missing required command: keytool"; exit 1; }
    VERIFY_OUT="$(mktemp)"
    FP_ART_OUT="$(mktemp)"
    set +e
    jarsigner -verify -strict \
      -keystore "$HAVKAR_UPLOAD_STORE_FILE" \
      -storepass:env HAVKAR_UPLOAD_STORE_PASSWORD \
      "$ART" >"$VERIFY_OUT" 2>&1
    VERIFY_EC=$?
    set -e
    if grep -qiE '(^|[[:space:]])jar is unsigned\.?($|[[:space:]])|no manifest' "$VERIFY_OUT"; then
      echo "Artifact is not signed with the upload key."
      exit 1
    fi
    if [[ "$VERIFY_EC" -ne 0 ]]; then
      echo "Signed artifact jarsigner -strict verification failed (exit $VERIFY_EC)."
      echo "The upload keystore did not validate this signature under -strict."
      exit 1
    fi
    if ! grep -qi 'jar verified' "$VERIFY_OUT"; then
      echo "jarsigner output did not confirm jar verified."
      exit 1
    fi
    keytool -printcert -jarfile "$ART" >"$FP_ART_OUT" 2>&1 || {
      echo "Could not read artifact signing certificate for fingerprint check."
      exit 1
    }
    ART_FP="$(sha256_fingerprint <"$FP_ART_OUT")"
    if [[ -z "$ART_FP" ]]; then
      echo "Could not extract artifact SHA-256 certificate fingerprint."
      exit 1
    fi
    if [[ "$STORE_FP" != "$ART_FP" ]]; then
      echo "Artifact signer certificate does not match the upload keystore alias."
      exit 1
    fi
    echo "jarsigner -strict verification passed against the upload keystore."
    echo "Upload key SHA-256 certificate fingerprint matches the artifact signer."
    ;;
esac
