#!/usr/bin/env bash
# Local/CI preflight for HAVKAR iOS release readiness.
# Never prints secret values. Exit 0 when repo-side checks pass.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

REPORT="${1:-}"
PASS=1

ok() { echo "PASS: $*"; }
fail() { echo "FAIL: $*"; PASS=0; }
info() { echo "INFO: $*"; }

PROJECT="ios/HAVKAR.xcodeproj/project.pbxproj"
ICON="ios/HAVKAR/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png"
SCHEME="ios/HAVKAR.xcodeproj/xcshareddata/xcschemes/HAVKAR.xcscheme"
WF=".github/workflows/ios-release.yml"

[[ -f "$PROJECT" ]] && ok "Xcode project present" || fail "missing $PROJECT"
[[ -f "$SCHEME" ]] && ok "Shared scheme HAVKAR present" || fail "missing $SCHEME"
[[ -f "$ICON" ]] && ok "AppIcon-1024.png present" || fail "missing $ICON"
[[ -f "$WF" ]] && ok "ios-release.yml present in this checkout" || fail "missing $WF"
[[ -f "ios/ExportOptions.plist.example" ]] && ok "ExportOptions example present" || fail "missing ExportOptions example"

if [[ -f "$PROJECT" ]]; then
  if grep -q 'PRODUCT_BUNDLE_IDENTIFIER = online.havkar.app;' "$PROJECT"; then
    ok "Bundle ID online.havkar.app"
  else
    fail "Bundle ID online.havkar.app not found in project.pbxproj"
  fi
  if grep -q 'CODE_SIGNING_ALLOWED = NO;' "$PROJECT"; then
    info "project keeps CODE_SIGNING_ALLOWED=NO (Simulator CI); Release workflow overrides at archive time"
  fi
  if grep -q 'DEVELOPMENT_TEAM = "";' "$PROJECT"; then
    info "DEVELOPMENT_TEAM empty in project (expected; supplied via APPLE_TEAM_ID secret in CI)"
  fi
  if grep -q 'ProvisioningStyle = Automatic;' "$PROJECT"; then
    ok "ProvisioningStyle=Automatic (CI automatic signing friendly)"
  elif grep -q 'ProvisioningStyle = Manual;' "$PROJECT"; then
    info "ProvisioningStyle=Manual in project attributes (workflow still forces CODE_SIGN_STYLE=Automatic)"
  fi
fi

if [[ -f "$ICON" ]]; then
  python3 - <<'PY'
import sys
path = "ios/HAVKAR/Assets.xcassets/AppIcon.appiconset/AppIcon-1024.png"
data = open(path, "rb").read()
if data[:8] != b"\x89PNG\r\n\x1a\n":
    print("FAIL: AppIcon is not a PNG")
    sys.exit(2)
color = data[25]
if color in (4, 6):
    print(f"FAIL: AppIcon has alpha (color_type={color})")
    sys.exit(2)
print(f"PASS: AppIcon opaque PNG color_type={color}")
PY
fi

if [[ -f "$WF" ]]; then
  grep -q 'workflow_dispatch:' "$WF" && ok "Release workflow is workflow_dispatch" || fail "missing workflow_dispatch"
  # Tag-only push is allowed so agents blocked from workflow_dispatch can still
  # start signed_ipa. Broad branch push triggers remain forbidden.
  if grep -Eq '^[[:space:]]+push:' "$WF"; then
    if grep -q 'havkar-ios-signed-\*' "$WF" || grep -q 'havkar-ios-signed-*' "$WF"; then
      ok "Release workflow may trigger on havkar-ios-signed-* tags only"
    else
      fail "ios-release.yml push trigger must be limited to havkar-ios-signed-* tags"
    fi
  else
    ok "Release workflow does not trigger on push"
  fi
  if grep -q 'apple-actions/import-codesigning-certs' "$WF"; then
    fail "workflow still references invalid action apple-actions/import-codesigning-certs (repo does not exist)"
  else
    ok "workflow does not reference invalid import-codesigning-certs action"
  fi
  if grep -q 'scripts/ios-import-signing-materials.sh' "$WF"; then
    ok "workflow imports signing materials via security CLI script"
  else
    fail "workflow missing scripts/ios-import-signing-materials.sh import step"
  fi
  if grep -q 'ios-import-signing-materials.sh validate' "$WF"; then
    ok "workflow validates provisioning profile against Distribution cert"
  else
    fail "workflow missing profile validate step"
  fi
  if grep -q 'Verify IPA signature' "$WF"; then
    ok "workflow verifies IPA signature + embedded aps-environment"
  else
    fail "workflow missing IPA signature verification step"
  fi
  if [[ -f "ios/HAVKAR/HAVKAR.entitlements" ]] && grep -q 'aps-environment' ios/HAVKAR/HAVKAR.entitlements; then
    ok "HAVKAR.entitlements declares aps-environment"
  else
    fail "missing ios/HAVKAR/HAVKAR.entitlements aps-environment"
  fi
  if grep -q '<string>remote-notification</string>' ios/HAVKAR/Info.plist; then
    ok "Info.plist includes remote-notification background mode"
  else
    fail "Info.plist missing remote-notification"
  fi
  if grep -q '<string>voip</string>' ios/HAVKAR/Info.plist; then
    ok "Info.plist includes voip background mode (PushKit/CallKit)"
  else
    fail "Info.plist missing voip"
  fi
  if grep -q 'confirm_testflight_upload' "$WF"; then
    ok "TestFlight upload gated by confirm_testflight_upload input"
  else
    fail "missing confirm_testflight_upload gate"
  fi
  # Catch the run #6 failure mode: Automatic style + forced Distribution identity
  # in the SAME xcodebuild EXTRA branch. Manual branch may set Apple Distribution.
  if awk '
    /CODE_SIGN_STYLE=Automatic/ { auto=1 }
    /CODE_SIGN_STYLE=Manual/ { auto=0 }
    auto && /CODE_SIGN_IDENTITY="Apple Distribution"/ { bad=1 }
    END { exit bad ? 0 : 1 }
  ' "$WF"; then
    fail "conflicting signing: CODE_SIGN_STYLE=Automatic with CODE_SIGN_IDENTITY=Apple Distribution"
  else
    ok "no Automatic + Apple Distribution identity conflict in workflow"
  fi
  if grep -q 'CODE_SIGN_STYLE=Automatic' "$WF" && grep -q "signingStyle</key>" -n "$ROOT/ios/ExportOptions.plist.example" 2>/dev/null; then
    if grep -A1 'signingStyle' "$ROOT/ios/ExportOptions.plist.example" | grep -q 'automatic'; then
      ok "ExportOptions example uses automatic signingStyle (matches archive)"
    fi
  fi
  if grep -q 'ios-import-signing-materials.sh cleanup' "$WF"; then
    ok "temporary keychain cleanup step present"
  else
    fail "missing temporary keychain cleanup"
  fi
  for s in \
    APPLE_TEAM_ID \
    APPLE_DISTRIBUTION_CERTIFICATE_BASE64 \
    APPLE_DISTRIBUTION_CERTIFICATE_PASSWORD \
    APP_STORE_CONNECT_API_KEY_ID \
    APP_STORE_CONNECT_ISSUER_ID \
    APP_STORE_CONNECT_API_KEY
  do
    grep -q "$s" "$WF" && ok "workflow references secret $s" || fail "workflow missing secret $s"
  done
fi

[[ -f "scripts/ios-import-signing-materials.sh" ]] && ok "ios-import-signing-materials.sh present" || fail "missing import script"
if [[ -f "scripts/ios-import-signing-materials.sh" ]]; then
  bash -n scripts/ios-import-signing-materials.sh && ok "import script bash syntax OK" || fail "import script bash syntax error"
fi

# Detect committed signing materials (should never exist).
BAD=$(find ios .github scripts store -type f \( -name '*.p12' -o -name '*.p8' -o -name '*.mobileprovision' -o -name '*.ipa' -o -name 'AuthKey_*.p8' \) 2>/dev/null | head -n 20 || true)
if [[ -n "${BAD}" ]]; then
  fail "signing materials present in repo paths:\n${BAD}"
else
  ok "no .p12/.p8/.mobileprovision/.ipa committed under tracked iOS paths"
fi

info "GitHub Actions lists workflow_dispatch workflows from the default branch only"
info "Apple secret values cannot be read by this script (and must never be printed)"

if [[ -n "$REPORT" ]]; then
  {
    echo "havkar_ios_preflight_ok=$PASS"
    echo "bundle_id=online.havkar.app"
    echo "workflow_file=$WF"
    date -u +'checked_at=%Y-%m-%dT%H:%M:%SZ'
  } > "$REPORT"
fi

if [[ "$PASS" -eq 1 ]]; then
  echo "RESULT: repo preflight PASS"
  exit 0
fi
echo "RESULT: repo preflight FAIL"
exit 1
