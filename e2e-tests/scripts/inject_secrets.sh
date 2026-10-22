#!/bin/bash

set -euo pipefail

# Overrides the committed template defaults with fixture-only secrets. Either key may be set alone.
# The repository's ADYEN_CLIENT_KEY / ADYEN_PUBLIC_KEY belong to the example app and are not read.
FIXTURE_ADYEN_CLIENT_KEY=${FIXTURE_ADYEN_CLIENT_KEY:-}
FIXTURE_ADYEN_PUBLIC_KEY=${FIXTURE_ADYEN_PUBLIC_KEY:-}

if [ -z "$FIXTURE_ADYEN_CLIENT_KEY" ] && [ -z "$FIXTURE_ADYEN_PUBLIC_KEY" ]; then
  echo "Error: set FIXTURE_ADYEN_CLIENT_KEY and/or FIXTURE_ADYEN_PUBLIC_KEY to override the template defaults."
  exit 1
fi

echo "== Injecting Secrets"

# Determine the secrets file location based on project type
if [ -f "secrets.js" ]; then
  SECRETS_FILE="secrets.js"
elif [ -f "app/(tabs)/secrets.js" ]; then
  SECRETS_FILE="app/(tabs)/secrets.js"
else
  echo "Error: Could not find secrets.js"
  exit 1
fi

echo "Injecting secrets into $SECRETS_FILE"

# We use '#' as delimiter, so secrets can safely contain '|'.
# Keys are expected to only contain [a-zA-Z0-9_|], so no extra escaping is needed.
sed_args=()
if [ -n "$FIXTURE_ADYEN_CLIENT_KEY" ]; then
  sed_args+=(-e "s#^export const ADYEN_CLIENT_KEY = '[^']*';#export const ADYEN_CLIENT_KEY = '${FIXTURE_ADYEN_CLIENT_KEY}';#")
fi
if [ -n "$FIXTURE_ADYEN_PUBLIC_KEY" ]; then
  sed_args+=(-e "s#^export const ADYEN_PUBLIC_KEY = '[^']*';#export const ADYEN_PUBLIC_KEY = '${FIXTURE_ADYEN_PUBLIC_KEY}';#")
fi
sed "${sed_args[@]}" "$SECRETS_FILE" > "$SECRETS_FILE.tmp" && mv "$SECRETS_FILE.tmp" "$SECRETS_FILE"
