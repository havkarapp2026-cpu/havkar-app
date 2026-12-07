# Phase-1 experimental keystore (local only)

This directory holds the **experimental** signing material for
`online.havkar.app.phase1` sideload APKs.

- **Never** commit `*.jks`, `*.keystore`, or `phase1-exp.properties`.
- **Never** reuse the Google Play upload / production keystore here.
- Play Protect may still warn about an unknown developer for sideloads;
  that is expected until a Play-distributed signing identity exists.

Generate locally (example — choose your own strong passwords; do not paste them into chat/git):

```bash
mkdir -p android/keystore
keytool -genkeypair -v \
  -keystore android/keystore/phase1-exp.jks \
  -alias havkar-phase1-exp \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass 'LOCAL_ONLY_PASSWORD' \
  -keypass 'LOCAL_ONLY_PASSWORD' \
  -dname 'CN=HAVKAR Phase1 Experimental, OU=Experimental, O=HAVKAR, C=IT'

cat > android/keystore/phase1-exp.properties <<'EOF'
storeFile=keystore/phase1-exp.jks
storePassword=LOCAL_ONLY_PASSWORD
keyAlias=havkar-phase1-exp
keyPassword=LOCAL_ONLY_PASSWORD
EOF
```

Then: `./gradlew :app:assemblePhase1`
