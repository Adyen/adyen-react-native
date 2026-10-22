#!/bin/bash

set -euo pipefail

platform=${1:-}
device_name=${2:-}
# Optional runtime filter for resolve_ios_simulator.sh (e.g. "iOS 26"); IOS_UDID skips resolution.
ios_runtime=${3:-}

if [ "$platform" = "expo" ]; then
  echo "::group::Prebuild Expo iOS [$(date '+%H:%M:%S')]"
  npx expo prebuild -p ios --clean
  echo "::endgroup::"
else
  echo "::group::Update Pods [$(date '+%H:%M:%S')]"
  cd ios || exit
  pod install --repo-update
  cd ..
  echo "::endgroup::"
fi

echo "::group::Patch fmt for Xcode 26 [$(date '+%H:%M:%S')]"
# Xcode 26's Apple Clang breaks consteval in affected fmt headers. base.h ignores a
# pre-defined FMT_USE_CONSTEVAL, so patch the header.
FMT_BASE="ios/Pods/fmt/include/fmt/base.h"
if [ -f "$FMT_BASE" ] && ! grep -q "Xcode 26 workaround" "$FMT_BASE"; then
  chmod 0644 "$FMT_BASE"
  perl -0pi -e 's/(#elif defined\(__cpp_consteval\)\n#  define FMT_USE_CONSTEVAL) 1/\/\/ Xcode 26 workaround: disable consteval\n$1 0/' "$FMT_BASE"
  echo "Patched $FMT_BASE"
fi
echo "::endgroup::"

# Find the workspace file dynamically (after ios directory is created)
WORKSPACE=$(find ios -maxdepth 1 -name "*.xcworkspace" | head -n 1)
if [ -z "$WORKSPACE" ]; then
  echo "Error: No .xcworkspace found in ios directory"
  exit 1
fi

# Extract scheme name from workspace (remove path and extension)
SCHEME=$(basename "$WORKSPACE" .xcworkspace)
echo "Using workspace: $WORKSPACE with scheme: $SCHEME"

# Resolve simulator UDID
if [ -n "${IOS_UDID:-}" ]; then
  UDID="$IOS_UDID"
else
  UDID=$(bash ./resolve_ios_simulator.sh "$device_name" "$ios_runtime")
fi
echo "Using simulator: $UDID"

echo "::group::Build iOS [$(date '+%H:%M:%S')]"
if ! command -v xcbeautify &> /dev/null; then
  echo "Installing xcbeautify..."
  HOMEBREW_NO_AUTO_UPDATE=1 brew install xcbeautify
fi

XCODEBUILD_LOG="xcodebuild.log"
XCODEBUILD_ARGS=(
  -workspace "ios/$SCHEME.xcworkspace"
  -scheme "$SCHEME"
  -configuration Debug
  -sdk iphonesimulator
  -destination "platform=iOS Simulator,id=$UDID"
  -derivedDataPath build
)
xcodebuild "${XCODEBUILD_ARGS[@]}" \
  2>&1 | tee "$XCODEBUILD_LOG" | xcbeautify --renderer github-actions
# A custom Xcode build location preference can move the products out of -derivedDataPath.
APP_DIR=$(xcodebuild "${XCODEBUILD_ARGS[@]}" -showBuildSettings 2>/dev/null |
  awk -F ' = ' '/^ *TARGET_BUILD_DIR = / { print $2; exit }')
APP_PATH="$APP_DIR/$SCHEME.app"
if [ ! -d "$APP_PATH" ]; then
  echo "Error: built app not found at $APP_PATH"
  exit 1
fi
echo "Built app: $APP_PATH"
echo "::endgroup::"

echo "::group::Start Metro [$(date '+%H:%M:%S')]"
bash ./start_metro.sh
echo "::endgroup::"

echo "::group::Install App on Simulator [$(date '+%H:%M:%S')]"
xcrun simctl boot "$UDID" || true
xcrun simctl bootstatus "$UDID" -b
xcrun simctl install "$UDID" "$APP_PATH"
echo "::endgroup::"

echo "::group::Run Appium Tests [$(date '+%H:%M:%S')]"
export PLATFORM_NAME=ios
export IOS_UDID="$UDID"
if [ "$platform" = "expo" ]; then
  export IOS_BUNDLE_ID="com.testproject"
else
  export IOS_BUNDLE_ID="org.reactjs.native.example.$SCHEME"
fi
node ./run-appium.js
echo "::endgroup::"
