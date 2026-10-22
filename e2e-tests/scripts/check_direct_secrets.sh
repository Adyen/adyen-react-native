#!/bin/bash
# Copyright (c) 2026 Adyen N.V.
#
# Fails when any credential needed by the direct-account example e2e mode is empty. Prints only
# the names of the missing repository secrets, never the values.

missing=()
for pair in CLIENT_KEY:ADYEN_CLIENT_KEY PUBLIC_KEY:ADYEN_PUBLIC_KEY \
  DEMO_SERVER_API_KEY:DEMO_SERVER_API_KEY MERCHANT_ACCOUNT:MERCHANT_ACCOUNT; do
  name="${pair%%:*}"
  if [ -z "${!name:-}" ]; then
    missing+=("${pair#*:}")
  fi
done

if [ "${#missing[@]}" -gt 0 ]; then
  echo "::error::The direct-account backend needs the repository secrets ADYEN_CLIENT_KEY, ADYEN_PUBLIC_KEY, DEMO_SERVER_API_KEY and MERCHANT_ACCOUNT. Missing or empty: ${missing[*]}. Add them under Settings > Secrets and variables > Actions, or run with the default netlify backend, which needs no secrets." >&2
  exit 1
fi

echo "All direct-account credentials are set."
