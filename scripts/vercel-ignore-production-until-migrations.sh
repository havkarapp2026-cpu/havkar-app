#!/usr/bin/env bash
# Vercel ignoreCommand:
#   exit 1 = continue the build
#   exit 0 = skip the build
#
# Preview and non-production builds continue.
# A Production build is skipped unless the owner has applied the matching
# Production migrations and then set HAVKAR_ALLOW_PRODUCTION_DEPLOY to
# after-required-migrations. This script does not apply migrations and does
# not deploy.

set -eu

if [ "${VERCEL_ENV:-}" != "production" ]; then
  exit 1
fi

if [ "${HAVKAR_ALLOW_PRODUCTION_DEPLOY:-}" = "after-required-migrations" ]; then
  exit 1
fi

echo "Skipping Production build until required migrations are applied and HAVKAR_ALLOW_PRODUCTION_DEPLOY is set."
exit 0
