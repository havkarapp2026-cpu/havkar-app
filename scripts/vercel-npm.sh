#!/usr/bin/env bash
# Vercel injects npm_config_cache_dir for pnpm cache paths. On Node 24 / npm 11
# that key is unknown and spams "npm warn Unknown env config cache-dir" on every
# npm invocation. This project uses npm, not pnpm — unset before running npm.
set -euo pipefail
unset npm_config_cache_dir NPM_CONFIG_CACHE_DIR pnpm_config_cache_dir PNPM_CONFIG_CACHE_DIR || true
exec npm "$@"
