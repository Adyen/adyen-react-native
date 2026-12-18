This is a new [**React Native**](https://reactnative.dev) project, bootstrapped using [`@react-native-community/cli`](https://github.com/react-native-community/cli).

# Getting Started

> **Note**: Make sure you have completed the [React Native - Environment Setup](https://reactnative.dev/docs/environment-setup) instructions till "Creating a new application" step, before proceeding.

## Step 1: Build

Build the library from the repository root:

```bash
npm start
```

This will fetch dependencies and generate compressed binaries in _lib/_ folder.

## Step 2: Provide credentials

The example app reads its keys from `example/secrets.json`. `npm start` creates it from corresponding environment variables. You can also create it manually. Make sure not to commit it.

```json
{
  "CLIENT_KEY": "your_client_key",
  "DEMO_SERVER_API_KEY": "your_demo_server_api_key",
  "MERCHANT_ACCOUNT": "your_merchant_account",
  "PUBLIC_KEY": "your_public_key",
  "APPLE_MERCHANT_ID": "merchant.com.your_apple_merchant_id"
}
```

- CLIENT_KEY: Your Adyen [client key](https://docs.adyen.com/development-resources/client-side-authentication#get-your-client-key) for the client-side drop-in/components.
- DEMO_SERVER_API_KEY: [API key](https://docs.adyen.com/development-resources/how-to-get-the-api-key) for the Adyen API.
- MERCHANT_ACCOUNT: Your [Merchant Account](https://docs.adyen.com/account/account-structure/#merchant-accounts) name.
- PUBLIC_KEY: Your [public RSA key](https://docs.adyen.com/online-payments/classic-integrations/classic-api-integration/client-side-encryption/cse-library-public-key-location-and-token) (optional).
- APPLE_MERCHANT_ID: Your Apple Pay merchant identifier (optional).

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
yarn app spm
yarn app ios
```

The iOS project uses Swift Package Manager (no CocoaPods). On a fresh install, run `yarn app spm` to generate the SPM project, and run it again after dependency changes to keep it in sync.

`yarn app ios` builds, installs, and launches the app with `react-native run-ios`.

If everything is set up _correctly_, you should see the app running in your _Android Emulator_ or _iOS Simulator_ shortly provided you have set up your emulator/simulator correctly.

This is one way to run your app — you can also run it directly from within Android Studio and Xcode respectively.

## Try an external card button

Open **Sessions → Sessions Components** or **Advanced → Advanced Checkout**, then select **Card Component (Custom Button)**. Select **Card Component** to compare it with the native button.

Press **Pay** with an empty form. The card fields should show validation errors and Pay should remain enabled. With valid test details, the button changes to **Processing…** and stays disabled through additional actions. The [example form](src/components/CardForm.tsx) uses the same [submission callback](../docs/Configuration.md#external-cardview-submission) for both flows.
