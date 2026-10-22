#!/bin/bash

set -euo pipefail

path=${1:-'tested_app'}
platform=${2:-}
version=${3:-}

if [ -z "$platform" ] || [ -z "$version" ]; then
  echo "Error: platform and version are required"
  exit 1
fi

PROJECT_NAME='TestProject'
IOS_DEPLOYMENT_TARGET='16.0'

if [ "$platform" = "expo" ]; then
    echo "== Building Expo $version"
    npx create-expo-app "$path" --template blank-typescript@"$version" --no-install
    
    cd $path || exit 1
    
    # Configure app.json with proper package name and plugin
    node ../e2e-tests/scripts/configure-expo-app.js "$PROJECT_NAME" "com.testproject"
    
    # Add Expo-specific app files
    echo "== Add default App.tsx"
    cp ../e2e-tests/template/App.tsx.template App.tsx
    cp ../e2e-tests/template/secrets.js.template secrets.js
else
    cli_version=$(bash ./e2e-tests/scripts/resolve_rn_cli_version.sh "$version")
    echo "== Building React-Native $version (CLI $cli_version)"
    npx @react-native-community/cli@"$cli_version" init --directory $path --version "$version" --install-pods false --skip-install "$PROJECT_NAME"

    project_file="$path/ios/$PROJECT_NAME.xcodeproj/project.pbxproj"
    if grep -q '\$(TOOLCHAIN_DIR)/usr/lib/swift/\$(PLATFORM_NAME)' "$project_file"; then
        perl -0pi -e 's/\$\(TOOLCHAIN_DIR\)(\/usr\/lib\/swift\/\$\(PLATFORM_NAME\))/\$(DT_TOOLCHAIN_DIR)$1/g' "$project_file"
    fi

    # The SDK podspec requires iOS 16.0; RN templates default to an older deployment target.
    echo "== Raise iOS deployment target to $IOS_DEPLOYMENT_TARGET"
    perl -pi -e "s/^platform :ios, min_ios_version_supported\$/platform :ios, ['$IOS_DEPLOYMENT_TARGET', min_ios_version_supported].max/" "$path/ios/Podfile"
    perl -pi -e "s/IPHONEOS_DEPLOYMENT_TARGET = (\d+(?:\.\d+)?);/'IPHONEOS_DEPLOYMENT_TARGET = ' . (\$1 < $IOS_DEPLOYMENT_TARGET ? '$IOS_DEPLOYMENT_TARGET' : \$1) . ';'/ge" "$project_file"
    grep -q "'$IOS_DEPLOYMENT_TARGET', min_ios_version_supported" "$path/ios/Podfile" || {
        echo "Error: could not raise the Podfile iOS platform"
        exit 1
    }

    cd $path || exit 1
    
    # Add React Native-specific files
    echo "== Add default MainActivity.kt"
    mkdir -p android/app/src/main/java/com/testproject
    cp ../e2e-tests/template/MainActivity.kt.template android/app/src/main/java/com/testproject/MainActivity.kt
    
    echo "== Add default App.tsx"
    cp ../e2e-tests/template/App.tsx.template App.tsx
    cp ../e2e-tests/template/secrets.js.template secrets.js
fi

echo "== Copy e2e test files"
cp ../e2e-tests/run-appium.js ./
cp -r ../e2e-tests/helpers ./
cp -r ../e2e-tests/tests ./
cp ../e2e-tests/scripts/*.sh ./

echo "== Bundle CI dependencies"
mkdir -p .github/actions/setup-android-emulator
cp ../.github/actions/setup-android-emulator/action.yml .github/actions/setup-android-emulator/
