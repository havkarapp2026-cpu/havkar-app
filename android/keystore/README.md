# Phase-2 experimental keystore (local only)

This directory holds the **experimental** signing material for
`online.havkar.app.phase2` sideload APKs.

- **Never** commit `*.jks`, `*.keystore`, or `phase2-exp.properties`.
- **Never** reuse the Google Play upload / production keystore here.
- Play Protect may still warn about an unknown developer for sideloads.

Generate locally (example — choose your own strong passwords; do not paste them into chat/git):

```bash
mkdir -p android/keystore
keytool -genkeypair -v \
  -keystore android/keystore/phase2-exp.jks \
  -alias havkar-phase2-exp \
  -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass 'LOCAL_ONLY_PASSWORD' \
  -keypass 'LOCAL_ONLY_PASSWORD' \
  -dname 'CN=HAVKAR Phase2 Experimental, OU=Experimental, O=HAVKAR, C=IT'

cat > android/keystore/phase2-exp.properties <<'EOF'
storeFile=keystore/phase2-exp.jks
storePassword=LOCAL_ONLY_PASSWORD
keyAlias=havkar-phase2-exp
keyPassword=LOCAL_ONLY_PASSWORD
EOF
```

Then: `./gradlew :app:assemblePhase2`
