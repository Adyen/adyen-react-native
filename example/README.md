This is a new [**React Native**](https://reactnative.dev) project, bootstrapped using [`@react-native-community/cli`](https://github.com/react-native-community/cli).

# Getting Started

>**Note**: Make sure you have completed the [React Native - Environment Setup](https://reactnative.dev/docs/environment-setup) instructions till "Creating a new application" step, before proceeding.

## Step 1: Build librarty

Before begining with the app, make sure you have build binaries in the root folder.

```bash
npm start
```

This will fetch dependencies and generate compressed binaries in *lib/* folder.

## Step 2: Provide credentials

This project uses `example/src/secrets.json` to store local, non-committed keys and configuration for the example app.

Create a `secrets.json` file in the `example/` directory with the following structure (DO NOT commit this file to the repository):

```json
{
  "clientKey": "your_client_key",
  "demoServerApiKey": "your_demo_server_api_key",
  "merchantAccount": "your_merchant_account",
  "publicKey": "your_public_key",
  "appleMerchantId": "merchant.com.your_apple_merchant_id"
}
```

* CLIENT_KEY: Your Adyen [client Key](https://docs.adyen.com/development-resources/client-side-authentication#get-your-client-key) for the client-side drop-in/components.
* DEMO_SERVER_API_KEY: [API key](https://docs.adyen.com/development-resources/how-to-get-the-api-key) key for the Adyen API.
* MERCHANT_ACCOUNT: Your [Merchant Account](https://docs.adyen.com/account/account-structure/#merchant-accounts) name.
* PUBLIC_KEY: Your [public RSA key](https://docs.adyen.com/online-payments/classic-integrations/classic-api-integration/client-side-encryption/cse-library-public-key-location-and-token) (optional).
* APPLE_MERCHANT_ID: Your Apple Pay merchant identifier (optional).

> [!NOTE]
> For debugging purposes, this app is set up to directly contact the Adyen API. 
> Do not reach out to the Adyen API directly from your client and never store the `API key` in your source code.

## Step 3: Start your Application

Let Metro Bundler run in its _own_ terminal. Run the following command to start your _Android_ or _iOS_ app.
First, it will start a **Metro**, the JavaScript _bundler_ that ships _with_ React Native.

### For Android

```bash
# using Yarn
yarn app android
```

### For iOS

```bash
# using Yarn
yarn app pod
yarn app ios
```

`yarn app pod` prepares the vendored xcframeworks and runs CocoaPods from the root
Gemfile with the repository Ruby 3.2/Bundler toolchain. It scopes CocoaPods to Xcode
27.2 and does not change your global `xcode-select`.

If everything is set up _correctly_, you should see the app running in your _Android Emulator_ or _iOS Simulator_ shortly provided you have set up your emulator/simulator correctly.

This is one way to run your app — you can also run it directly from within Android Studio and Xcode respectively.

## End-to-end tests

The example app has a live end-to-end suite that runs against the Adyen TEST environment through Appium.

### Run locally

Before you start:

* Boot an iOS Simulator or Android Emulator and install the example app on it (see Step 3).
* Run Metro on port `8081` and Appium on port `4723`.
* Write your credentials into `example/secrets.json` with `bash scripts/credentials.sh` from the repository root. The script reads `CLIENT_KEY`, `DEMO_SERVER_API_KEY`, `MERCHANT_ACCOUNT`, and `PUBLIC_KEY` from your environment. `secrets.json` is gitignored: never commit it and never print its contents.
* After you generate the credentials, set a non-empty `appleMerchantId` in `example/secrets.json`. The script reads this value from the app entitlements, which ship without a merchant ID, so the field ends up empty, and iOS checkout setup fails with `invalidConfiguration` when it is empty. Any `merchant.com.*` placeholder works. Run this from the repository root; it fills in the field only when it is empty and prints nothing:

  ```bash
  node -e "const f='example/secrets.json';const s=require('./'+f);if(!s.appleMerchantId){s.appleMerchantId='merchant.com.adyen.poc.placeholder';require('fs').writeFileSync(f,JSON.stringify(s,null,2));}"
  ```

Then run the suite from the repository root:

```bash
# iOS
PLATFORM_NAME=ios IOS_UDID=<simulator-udid> IOS_BUNDLE_ID=org.reactjs.native.example.AdyenExample node e2e-tests/run-example-appium.js

# Android
PLATFORM_NAME=android APP_PACKAGE=com.adyenexample node e2e-tests/run-example-appium.js
```

These commands run the full suite, including the payment journeys, against your own Adyen TEST account.

### Run the netlify stress mode

CI runs a quicker stress suite against the public MyStore demo backend instead of your own account. It covers example navigation and the validation-harness lifecycle scenarios; payment and other business-logic journeys are skipped in this mode, not removed.

This mode uses the netlify flavor of the app (`index.netlify.js`), which only exists in Release builds because Debug builds load `index.js` from Metro. The Release app embeds its JavaScript bundle, so Metro is not needed. The flavor reads `netlifyClientKey` from `example/secrets.json` when it is set, and otherwise uses the committed public demo client key, so it needs no credentials of your own. `scripts/credentials.sh` writes `netlifyClientKey` only when `NETLIFY_CLIENT_KEY` is set, and it accepts an empty environment. The placeholder `appleMerchantId` step above still applies. You can also pass the placeholder as `APPLE_MERCHANT_ID` to `scripts/credentials.sh`.

Build and install the Release app (`yarn android:netlify` and `yarn ios:netlify` from `example/` build the same flavor), then run the suite with the stress and netlify settings. On iOS, the Release bundle ID is `com.adyen.example.AdyenExample`.

```bash
# iOS
E2E_EXAMPLE_MODE=stress E2E_EXAMPLE_BACKEND=netlify PLATFORM_NAME=ios IOS_UDID=<simulator-udid> IOS_BUNDLE_ID=com.adyen.example.AdyenExample node e2e-tests/run-example-appium.js

# Android
E2E_EXAMPLE_MODE=stress E2E_EXAMPLE_BACKEND=netlify PLATFORM_NAME=android APP_PACKAGE=com.adyenexample node e2e-tests/run-example-appium.js
```

The runner also reads `APPIUM_PORT` (default `4723`), `METRO_PORT` (default `8081`), and `E2E_ARTIFACT_DIR` (default: the working directory).

### Run on CI

The `.github/workflows/e2e_example.yml` workflow runs on both platforms when a pull request has the `run-example-e2e` label, or when you trigger it manually with `workflow_dispatch`.

* By default, it runs the netlify stress mode. It needs no repository secrets.
* If you trigger it manually with the `backend` input set to `direct`, it builds the Debug app with Metro and runs the full suite against your own TEST account. This mode needs the repository secrets `ADYEN_CLIENT_KEY`, `ADYEN_PUBLIC_KEY`, `DEMO_SERVER_API_KEY`, and `MERCHANT_ACCOUNT`, and it fails at the start with a message naming any that are missing.

Failure artifacts are uploaded with secret values redacted.
