#!/bin/bash

set -e

# Prefer ./example; otherwise use the first match (node_modules may also contain example dirs)
if [ -d ./example ]; then
  EXAMPLE_DIR=./example
else
  EXAMPLE_DIR=$(find . -type d -name example | head -n 1)
fi

if [ -z "$EXAMPLE_DIR" ]; then
  echo "Error: example directory not found." >&2
  exit 1
fi

SECRETS_FILE="$EXAMPLE_DIR/secrets.json"

# Source user profile if present so env vars can be loaded. CI passes them as env vars instead.
if [ -z "${CI:-}" ]; then
  for profile in ~/.bash_profile ~/.bashrc ~/.zshrc ~/.profile; do
    if [ -f "$profile" ]; then
      source "$profile"
      break
    fi
  done
fi

# Environment variables read: CLIENT_KEY, DEMO_SERVER_API_KEY, MERCHANT_ACCOUNT, PUBLIC_KEY,
# and optionally NETLIFY_CLIENT_KEY and APPLE_MERCHANT_ID.
# All of them may be empty; we'll still create the JSON file with whatever values are present.
# NETLIFY_CLIENT_KEY is written only when set; otherwise index.netlify.js uses its committed demo key.
: "${CLIENT_KEY:=}"
: "${DEMO_SERVER_API_KEY:=}"
: "${MERCHANT_ACCOUNT:=}"
: "${PUBLIC_KEY:=}"
: "${NETLIFY_CLIENT_KEY:=}"

# APPLE_MERCHANT_ID wins; otherwise try to find the Apple merchant ID in any .entitlements file.
APPLE_MERCHANT_ID="${APPLE_MERCHANT_ID:-}"
ENTITLEMENTS_PATH=""
if [ -z "$APPLE_MERCHANT_ID" ]; then
  ENTITLEMENTS_PATH=$(find . -type f -name "*.entitlements" | head -n 1)
fi
if [ -n "$ENTITLEMENTS_PATH" ]; then
  # extract first occurrence of merchant.com... (stop at XML tag or whitespace)
  APPLE_MERCHANT_ID=$(grep -oE 'merchant\.com[^<\s]+' "$ENTITLEMENTS_PATH" | head -n 1 || true)
fi

# If none of the variables are set, warn the user
if [ -z "$CLIENT_KEY" ] && [ -z "$DEMO_SERVER_API_KEY" ] && [ -z "$MERCHANT_ACCOUNT" ] && [ -z "$PUBLIC_KEY" ] && [ -z "$APPLE_MERCHANT_ID" ]; then
  echo "Warning: no secrets found in environment; creating secrets.json with empty values."
fi

NETLIFY_CLIENT_KEY_LINE=""
if [ -n "$NETLIFY_CLIENT_KEY" ]; then
  NETLIFY_CLIENT_KEY_LINE=$'\n  "netlifyClientKey": "'"$NETLIFY_CLIENT_KEY"'",'
fi

# Create the JSON file in the example directory. Values are inserted raw from the environment.
# NOTE: If your secrets contain quotes or special characters, consider storing/escaping them appropriately.
cat > "$SECRETS_FILE" <<EOF
{
  "clientKey": "${CLIENT_KEY}",
  "demoServerApiKey": "${DEMO_SERVER_API_KEY}",
  "merchantAccount": "${MERCHANT_ACCOUNT}",
  "publicKey": "${PUBLIC_KEY}",${NETLIFY_CLIENT_KEY_LINE}
  "appleMerchantId": "${APPLE_MERCHANT_ID}"
}
EOF

echo "Created $SECRETS_FILE"
