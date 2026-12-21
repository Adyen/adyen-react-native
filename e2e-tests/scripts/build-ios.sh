#!/bin/bash

set -euo pipefail

platform=${1:-}
device_name=${2:-}
ios_integration=${3:-cocoapods}
# e2e: prepare the fixture, build Debug for the simulator and run the Appium
# tests. archive: archive the already prepared fixture in Release, unsigned.
mode=${4:-e2e}

case "$mode" in
  e2e | archive) ;;
  *)
    echo "Error: unknown mode '$mode' (expected e2e or archive)" >&2
    exit 1
    ;;
esac

# React Native's Podfile treats any set USE_FRAMEWORKS, even an empty one, as a
# linkage name.
if [ -z "${USE_FRAMEWORKS:-}" ]; then
  unset USE_FRAMEWORKS
fi

case "$ios_integration" in
  cocoapods) ;;
  spm)
    # React Native ships its SPM tooling from 0.87 (Expo SDK 58) on.
    if [ ! -f node_modules/react-native/scripts/setup-apple-spm.js ]; then
      echo "Error: the spm iOS integration needs React Native 0.87 or newer (node_modules/react-native/scripts/setup-apple-spm.js not found)" >&2
      exit 1
    fi
    ;;
  *)
    echo "Error: unknown iOS integration '$ios_integration' (expected cocoapods or spm)" >&2
    exit 1
    ;;
esac

# Xcode 26's Apple Clang breaks consteval in fmt 11.0.2 (RN 0.76 - 0.80 and
# Expo SDK 52 pods fixtures). base.h ignores a pre-defined FMT_USE_CONSTEVAL,
# so patch the header. No-op when fmt is absent (newer pods, SPM fixtures).
patch_fmt_for_xcode26() {
  local fmt_base="ios/Pods/fmt/include/fmt/base.h"
  if [ -f "$fmt_base" ] && ! grep -q "Xcode 26 workaround" "$fmt_base"; then
    chmod 0644 "$fmt_base"
    perl -0pi -e 's/(#elif defined\(__cpp_consteval\)\n#  define FMT_USE_CONSTEVAL) 1/\/\/ Xcode 26 workaround: disable consteval\n$1 0/' "$fmt_base"
    echo "Patched $fmt_base"
  fi
}

# Xcode 26 rejects a Swift package whose iOS floor is below that of a product
# it depends on. Two packages of Expo SDK 58's preview SwiftPM plugin declare
# no iOS floor, so they default to iOS 12:
# - the generated headers stand-ins (ExpoModulesCoreHeaders) depend on React
#   Native products that need iOS 15. Fixed upstream in expo/expo#54961, which
#   SDK 58 does not ship; the generator is patched the same way.
# - expo-modules-macros depends on swift-syntax, which needs iOS 13.
# The generator is patched, not its output, because the Xcode build
# regenerates the packages. No-op once Expo declares the floors itself.
patch_expo_spm_for_xcode26() {
  local generator="node_modules/expo/scripts/spm/direct.js"
  if [ -f "$generator" ] && ! grep -q 'platforms: \[\.iOS(' "$generator"; then
    perl -0pi -e 's/(let package = Package\(\n    name: "\$\{name\}",\n)(    products: \[\n        \.library\(name: "\$\{name\}", targets: \["\$\{name\}", "\$\{dependenciesTarget\}"\]\),)/$1    platforms: [.iOS("15.1")],\n$2/' "$generator"
    if grep -q 'platforms: \[\.iOS("15\.1")\],' "$generator"; then
      echo "Patched $generator"
    else
      echo "Warning: could not add an iOS floor to the headers stand-ins in $generator" >&2
    fi
  fi

  local macros_manifest
  macros_manifest=$(node -p "require('path').join(require('path').dirname(require.resolve('expo-modules-macros/package.json', { paths: [require.resolve('expo-modules-core/package.json')] })), 'Package.swift')" 2> /dev/null || true)
  if [ -f "$macros_manifest" ] && grep -q 'platforms: \[\.macOS(\.v13)\],' "$macros_manifest"; then
    chmod u+w "$macros_manifest"
    perl -pi -e 's/platforms: \[\.macOS\(\.v13\)\],/platforms: [.macOS(.v13), .iOS(.v13)],/' "$macros_manifest"
    echo "Patched $macros_manifest"
  fi
}

# Echo the app's Xcode container under ios/ or fail; its base name doubles
# as the xcodebuild scheme.
detect_xcworkspace() {
  local found
  found=$(find ios -maxdepth 1 -name "*.xcworkspace" | head -n 1)
  if [ -z "$found" ]; then
    echo "Error: No .xcworkspace found in ios directory" >&2
    exit 1
  fi
  echo "$found"
}

detect_xcodeproj() {
  local found
  found=$(find ios -maxdepth 1 -name "*.xcodeproj" | head -n 1)
  if [ -z "$found" ]; then
    echo "Error: No .xcodeproj found in ios directory" >&2
    exit 1
  fi
  echo "$found"
}

# Runs after an e2e run in the same checkout, which already prepared the
# Xcode project (prebuild, pods or SPM), so it only archives and inspects.
archive_release() {
  if [ "$ios_integration" = "spm" ]; then
    PROJECT=$(detect_xcodeproj)
    SCHEME=$(basename "$PROJECT" .xcodeproj)
    XCODE_CONTAINER=(-project "$PROJECT")
  else
    WORKSPACE=$(detect_xcworkspace)
    SCHEME=$(basename "$WORKSPACE" .xcworkspace)
    XCODE_CONTAINER=(-workspace "$WORKSPACE")
  fi

  local archive_path="build/$SCHEME.xcarchive"

  echo "::group::Archive iOS Release [$(date '+%H:%M:%S')]"
  echo "Using ${XCODE_CONTAINER[*]} with scheme: $SCHEME"
  xcodebuild "${XCODE_CONTAINER[@]}" \
    -scheme "$SCHEME" \
    -configuration Release \
    -destination generic/platform=iOS \
    -derivedDataPath build \
    -archivePath "$archive_path" \
    CODE_SIGNING_ALLOWED=NO \
    archive \
    2>&1 | tee xcodebuild-archive.log | xcbeautify --renderer github-actions
  echo "::endgroup::"

  echo "::group::Check archived app [$(date '+%H:%M:%S')]"
  local app
  app=$(find "$archive_path/Products/Applications" -maxdepth 1 -name "*.app" | head -n 1)
  if [ -z "$app" ]; then
    echo "Error: No .app found in $archive_path/Products/Applications" >&2
    exit 1
  fi
  if [ ! -d "$app/Frameworks/Adyen3DS2.framework" ]; then
    echo "Error: $app does not embed Frameworks/Adyen3DS2.framework" >&2
    exit 1
  fi
  echo "$app embeds Frameworks/Adyen3DS2.framework"
  echo "::endgroup::"
}

if [ "$mode" = "archive" ]; then
  if ! command -v xcbeautify &> /dev/null; then
    echo "Installing xcbeautify..."
    HOMEBREW_NO_AUTO_UPDATE=1 brew install xcbeautify
  fi
  archive_release
  exit 0
fi

if [ "$platform" = "expo" ] && [ "$ios_integration" = "spm" ]; then
  # Expo SDK 58+ links its modules through Expo's preview SwiftPM autolinking
  # plugin, and the library through its own ios/Package.swift.
  echo "Swift Package Manager requested: building the Expo fixture through SPM"
  echo "::group::Prebuild Expo iOS [$(date '+%H:%M:%S')]"
  npx expo prebuild -p ios --clean --no-install
  echo "::endgroup::"

  echo "::group::Patch Expo SwiftPM packages for Xcode 26 [$(date '+%H:%M:%S')]"
  patch_expo_spm_for_xcode26
  echo "::endgroup::"

  echo "::group::Set up Swift Package Manager [$(date '+%H:%M:%S')]"
  # Expo apps have no @react-native-community/cli, so `npx react-native spm`
  # is unavailable: run React Native's script directly with the autolinking
  # config command that Expo's Podfile uses. `add` pins it in
  # .spm-injected.json for later syncs and Xcode builds.
  node node_modules/react-native/scripts/setup-apple-spm.js add --deintegrate --yes \
    --config-command '["node","--no-warnings","--eval","require('"'"'expo/bin/autolinking'"'"')","expo-modules-autolinking","react-native-config","--json","--platform","ios"]'
  # --deintegrate leaves Expo's Podfile as invalid Ruby.
  rm -f ios/Podfile ios/Podfile.lock
  echo "::endgroup::"

  PROJECT=$(detect_xcodeproj)
  SCHEME=$(basename "$PROJECT" .xcodeproj)
  XCODE_CONTAINER=(-project "$PROJECT")
elif [ "$platform" = "expo" ]; then
  # Expo apps on CocoaPods resolve the deprecated adyen-react-native
  # podspec. Pods are installed separately because prebuild hides the
  # `pod install` output, including the podspec deprecation warning.
  echo "::group::Prebuild Expo iOS [$(date '+%H:%M:%S')]"
  npx expo prebuild -p ios --clean --no-install
  echo "::endgroup::"

  echo "::group::Install Pods [$(date '+%H:%M:%S')]"
  (cd ios && pod install --repo-update)
  echo "::endgroup::"

  echo "::group::Patch fmt for Xcode 26 [$(date '+%H:%M:%S')]"
  patch_fmt_for_xcode26
  echo "::endgroup::"

  WORKSPACE=$(detect_xcworkspace)
  SCHEME=$(basename "$WORKSPACE" .xcworkspace)
  XCODE_CONTAINER=(-workspace "$WORKSPACE")
elif [ "$ios_integration" = "spm" ]; then
  # The library is linked through its own ios/Package.swift. `pod deintegrate`
  # strips the template's CocoaPods wiring from the Xcode project;
  # `pod install` never runs.
  echo "Swift Package Manager requested: building the React Native fixture through SPM"
  echo "::group::Set up Swift Package Manager [$(date '+%H:%M:%S')]"
  # @react-native-community/cli only detects ios/ through a Podfile, which the
  # SPM app no longer has; spm-cli-config.js fills in project.ios instead.
  # `spm add` pins it in .spm-injected.json for later syncs and Xcode builds.
  RCT_SPM_AUTOLINKING_CONFIG_COMMAND='["node","spm-cli-config.js"]' \
    npx react-native spm add --deintegrate --yes
  rm -f ios/Podfile ios/Podfile.lock
  echo "::endgroup::"

  PROJECT=$(detect_xcodeproj)
  SCHEME=$(basename "$PROJECT" .xcodeproj)
  XCODE_CONTAINER=(-project "$PROJECT")
else
  # React Native CLI apps on CocoaPods resolve the deprecated
  # adyen-react-native podspec.
  echo "CocoaPods requested: building the React Native fixture through CocoaPods"
  echo "::group::Patch toolchain search paths for pods [$(date '+%H:%M:%S')]"
  # On Xcode 26, pods builds need the template's swift library search paths
  # spelled with $(DT_TOOLCHAIN_DIR) instead of $(TOOLCHAIN_DIR). The SPM
  # branch above must NOT get this patch - it breaks SPM fixture builds.
  PROJECT=$(detect_xcodeproj)
  project_file="$PROJECT/project.pbxproj"
  if grep -q '\$(TOOLCHAIN_DIR)/usr/lib/swift/\$(PLATFORM_NAME)' "$project_file"; then
    perl -0pi -e 's/\$\(TOOLCHAIN_DIR\)(\/usr\/lib\/swift\/\$\(PLATFORM_NAME\))/\$(DT_TOOLCHAIN_DIR)$1/g' "$project_file"
    echo "Patched $project_file"
  fi
  echo "::endgroup::"

  echo "::group::Install Pods [$(date '+%H:%M:%S')]"
  (cd ios && pod install --repo-update)
  echo "::endgroup::"

  echo "::group::Patch fmt for Xcode 26 [$(date '+%H:%M:%S')]"
  patch_fmt_for_xcode26
  echo "::endgroup::"

  WORKSPACE=$(detect_xcworkspace)
  SCHEME=$(basename "$WORKSPACE" .xcworkspace)
  XCODE_CONTAINER=(-workspace "$WORKSPACE")
fi

echo "Using ${XCODE_CONTAINER[*]} with scheme: $SCHEME"

# Resolve simulator UDID
UDID=$(bash ./resolve_ios_simulator.sh "$device_name")

echo "::group::Build iOS [$(date '+%H:%M:%S')]"
if ! command -v xcbeautify &> /dev/null; then
  echo "Installing xcbeautify..."
  HOMEBREW_NO_AUTO_UPDATE=1 brew install xcbeautify
fi

XCODEBUILD_LOG="xcodebuild.log"
xcodebuild "${XCODE_CONTAINER[@]}" \
  -scheme "$SCHEME" \
  -configuration Debug \
  -sdk iphonesimulator \
  -destination "platform=iOS Simulator,id=$UDID" \
  -derivedDataPath build \
  2>&1 | tee "$XCODEBUILD_LOG" | xcbeautify --renderer github-actions
echo "::endgroup::"

echo "::group::Start Metro [$(date '+%H:%M:%S')]"
bash ./start_metro.sh
echo "::endgroup::"

echo "::group::Install App on Simulator [$(date '+%H:%M:%S')]"
xcrun simctl boot "$UDID" || true
xcrun simctl bootstatus "$UDID" -b
xcrun simctl install "$UDID" "build/Build/Products/Debug-iphonesimulator/$SCHEME.app"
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
