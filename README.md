[![npm version](https://img.shields.io/npm/v/@adyen/react-native.svg?style=flat-square)](https://www.npmjs.com/package/@adyen/react-native)
[![Adyen iOS](https://img.shields.io/badge/ios-v5.27.0-brightgreen.svg)](https://github.com/Adyen/adyen-ios/releases/tag/5.27.0)
[![Adyen Android](https://img.shields.io/badge/android-v5.22.0-brightgreen.svg)](https://github.com/Adyen/adyen-android/releases/tag/5.22.0)
[![Maintainability Rating](https://sonarcloud.io/api/project_badges/measure?project=Adyen_adyen-react-native&metric=sqale_rating)](https://sonarcloud.io/summary/new_code?id=Adyen_adyen-react-native)

> [!IMPORTANT]
>
> **Android release builds: use Android Gradle plugin (AGP) 9.4.1 or later, with Gradle 9.6.0 or later.** Older AGP versions bundle an R8 version that breaks native 3D Secure 2 payments in release builds. The app can crash without an error, and debug builds are not affected, so test 3D Secure 2 payments on a release build. If you stay on AGP 8, pin R8 9.4.18 or later in your `android/settings.gradle`. See [Compatibility](docs/Compatibility.md#android-r8-and-3d-secure-2-in-release-builds).

![React Native Logo](https://user-images.githubusercontent.com/2648655/198584674-f0c46e71-1c21-409f-857e-77acaa4daae0.png)

# Adyen React Native

Adyen React Native provides you with the building blocks to create a checkout experience for your shoppers, allowing them to pay using the payment method of their choice.

You can integrate with Adyen React Native in two ways:

- [Drop-in][adyen-docs-dropin]: React Native wrapper for native iOS and Android Adyen Drop-in - an all-in-one solution, the quickest way to accept payments on your React Native app.
- [Components][adyen-docs-components]: React Native wrapper for native iOS and Android Adyen Components - one Component per payment method that can be combined with your own payments flow.

## Table of Contents

- [Requirements](#requirements)
- [Installation](#installation)
  - [Expo](#expo-integration)
  - [Manual Integration](#manual-integration)
- [Usage](#usage)
  - [Configuration](#configuration)
  - [Sessions Flow](#sessions-flow)
  - [Advanced Flow](#advanced-flow)
  - [Handling Actions](#handling-actions)
- [Documentation](#documentation)
- [Contributing](#contributing)
- [Support](#support)
- [License](#license)

## Requirements

- React Native 0.79 or newer, or Expo SDK 54 or newer.
- On Android: Kotlin 2.3 (2.2.20 on Expo SDK 54), Android API 36 and Android Gradle plugin 8.9.1, required by Adyen Android SDK 5.22.0. See [Compatibility](docs/Compatibility.md#adyen-android-sdk-5220-kotlin-and-android-sdk-requirements) for the values per React Native and Expo version.
- An [Adyen test account](https://www.adyen.com/signup), an [API key](https://docs.adyen.com/development-resources/how-to-get-the-api-key) and a [client key](https://docs.adyen.com/development-resources/client-side-authentication#get-your-client-key).

# Installation

Add `@adyen/react-native` to your project:

```bash
yarn add @adyen/react-native
```

## Expo Integration

> [!IMPORTANT]
>
> This library is not compatible with Expo Go. It is designed exclusively for use with the [Continuous Native Generation](https://docs.expo.dev/workflow/overview/#continuous-native-generation-cng).

Add the `@adyen/react-native` plugin to your `app.json`:

```json
{
  "expo": {
    "plugins": ["@adyen/react-native"]
  }
}
```

For Android, install `expo-build-properties` and set the Kotlin and Android API values for your Expo SDK from [Compatibility](docs/Compatibility.md#expo).

<details>
<summary><strong>Optional Plugin Configurations</strong></summary>

| Option               | Description                                                                                                                                                         |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `merchantIdentifier` | Adds your Apple Pay merchant ID to your iOS app's entitlements file. Empty by default.                                                                              |
| `r8Version`          | Android: R8 version that the plugin pins in `android/settings.gradle`. `9.4.18` by default. Set `false` to turn the pin off. See [Compatibility][r8-compatibility]. |
| `skipR8Check`        | Android: set `true` to turn off the release build check for R8 versions that break 3D Secure 2. Use it only if you fixed the problem another way.                   |

**Example with all options:**

```json
{
  "expo": {
    "plugins": [
      [
        "@adyen/react-native",
        {
          "merchantIdentifier": "merchant.com.my-merchant-id",
          "r8Version": "9.4.18",
          "skipR8Check": false
        }
      ]
    ]
  }
}
```

</details>

> [!TIP]
>
> If you are facing issues with the plugin, pre-build your app and investigate the generated files:
>
> ```bash
> npx expo prebuild --clean
> ```

## Manual Integration

<details>
<summary><strong>iOS Setup</strong></summary>

1. Link the native module.

   On **React Native 0.87.1 or newer**, you can link it with Swift Package Manager (SPM). See [Compatibility](docs/Compatibility.md#ios-swift-package-manager).

   On **older React Native versions**, or to keep CocoaPods, run `pod install` in your app's `ios` directory. Expo apps use CocoaPods.

   With CocoaPods, `pod install` and the build need network access to `github.com`. See [Compatibility](docs/Compatibility.md#ios-cocoapods) for all CocoaPods steps.

2. Add `returnUrl` handler to your `AppDelegate.swift`:

```swift
import adyen_react_native

// ...

func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
    return RedirectComponent.applicationDidOpen(from: url)
}
```

`import adyen_react_native` re-exports the Adyen iOS modules, so `RedirectComponent` is available without a module prefix.

If using `RCTLinkingManager` or other deep-linking techniques, place `RedirectComponent.applicationDidOpen` before them:

```swift
func application(_ app: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
    return RedirectComponent.applicationDidOpen(from: url) || RCTLinkingManager.application(app, open: url, options: options)
}
```

For Universal Link support:

```swift
func application(_ application: UIApplication, continue userActivity: NSUserActivity, restorationHandler: @escaping ([UIUserActivityRestoring]?) -> Void) -> Bool {
    if userActivity.activityType == NSUserActivityTypeBrowsingWeb,
       let url = userActivity.webpageURL,
       RedirectComponent.applicationDidOpen(from: url) {
        return true
    }
    return RCTLinkingManager.application(application, continue: userActivity, restorationHandler: restorationHandler)
}
```

If your app uses the UIScene lifecycle (required for apps built with Xcode 27), the AppDelegate methods above are not called. Call `RedirectComponent.applicationDidOpen(from:)` from your `UISceneDelegate` instead: in `scene(_:openURLContexts:)`, in `scene(_:continue:)` for Universal Links, and in `scene(_:willConnectTo:options:)` for the URLs in `connectionOptions.urlContexts` and `connectionOptions.userActivities`.

3. Add [custom URL Scheme](https://developer.apple.com/documentation/xcode/defining-a-custom-url-scheme-for-your-app) to your app.

4. **For Apple Pay:** Follow the [Enable Apple Pay for iOS](https://docs.adyen.com/payment-methods/apple-pay/enable-apple-pay?tab=i_os_2) guide.

</details>

<details>
<summary><strong>Android Setup</strong></summary>

1. Set Kotlin, the Android API level and, on React Native 0.79, the Android Gradle plugin in `android/build.gradle` as listed in [Compatibility](docs/Compatibility.md#react-native).

2. Provide your Checkout activity to `AdyenCheckout` in `MainActivity.kt`:

```kotlin
import com.adyenreactnativesdk.AdyenCheckout
import android.os.Bundle

// ...

override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
    AdyenCheckout.setLauncherActivity(this)
}
```

3. Add `intent-filter` to your Checkout activity (for standalone components):

```xml
<intent-filter>
    <action android:name="android.intent.action.VIEW" />
    <category android:name="android.intent.category.DEFAULT" />
    <category android:name="android.intent.category.BROWSABLE" />
    <data android:scheme="myapp" android:path="/payment" />
</intent-filter>
```

4. Add `returnUrl` handler for standalone redirect components in `MainActivity.kt`:

```kotlin
import android.content.Intent

// ...

override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    AdyenCheckout.handleIntent(intent)
}
```

5. Ensure your app theme extends `Theme.MaterialComponents`:

```xml
<style name="AppTheme" parent="Theme.MaterialComponents.DayNight.NoActionBar">
    <!-- Your configuration here -->
</style>
```

</details>

# Usage

For general understanding of how prebuilt UI components of Adyen work you can follow [our documentation](https://docs.adyen.com/online-payments/prebuilt-ui).

## Configuration

To read more about other configuration, see the [full list][configuration].
Example of required configuration:

```typescript
import { Configuration } from '@adyen/react-native';

const configuration: Configuration = {
  environment: 'test', // When you're ready to accept real payments, change the value to a suitable live environment.
  clientKey: '{YOUR_CLIENT_KEY}',
  countryCode: 'NL',
  amount: { currency: 'EUR', value: 1000 }, // Value in minor units
  returnUrl: 'myapp://payment', // See description below.
};
```

### Return URL

> [!IMPORTANT]
>
> On `config` use a custom URL scheme or App/Universal link of your app(s).

<table>
<tr>
  <th> Scenario </th> 
  <th> How to use </th>
</tr>
<tr>
  <td> Advanced flow </td> 
  <td> 
    
  During `onSubmit(data, component, extras)` pass `"returnUrl": data.returnUrl` to make `/payments` API call. 
    
  </td>
</tr>
<tr>
  <td> Sessions flow (Drop-in) </td>
  <td>

Drop-in runs the payment in its own activity — both the full Drop-in and a single payment method started with `start('card')` and similar. On Android, fetch `returnUrl` with `AdyenDropIn.getReturnURL()`; on iOS, use your app's URL scheme.

```js
const returnUrl =
  Platform.OS === 'android'
    ? await AdyenDropIn.getReturnURL()
    : 'myapp://payment';
```

  </td>
</tr>
<tr>
  <td> Sessions flow (Components) </td>
  <td>

Components — embedded (`<CardView>`, `<ApplePayButton>`, `<GooglePayButton>`) or standalone (`start('applepay')`, `start('ideal')`, and similar) — redirect through your app. Use your app's URL scheme:

```js
const returnUrl = 'myapp://payment';
```

  </td>
</tr>
</table>

## Opening Payment component

To use `@adyen/react-native` you can use our helper component `AdyenCheckout` and helper functions from `useAdyenCheckout` with standalone component:

```javascript
import { useAdyenCheckout } from '@adyen/react-native';

const MyCheckoutView = () => {
  const { start } = useAdyenCheckout();

  return (
    <Button
      title="Open DropIn"
      onPress={() => {
        start('dropIn');
      }}
    />
  );
};
```

### Sessions Flow

> [!IMPORTANT]
>
> **Memoize your callbacks** with `useCallback` to prevent unnecessary re-renders and event listener re-registration. Inline functions will cause performance issues.

```javascript
import { AdyenCheckout } from '@adyen/react-native';
import { useCallback } from 'react';

const onComplete = useCallback((result, component) => {
  // Payment was completed - call `component.hide(true)` to dismiss the payment UI.
  // Call /sessions/(sessionId)?sessionResult={result} API to get more information about the payment outcome.
}, []);

const onError = useCallback((error, component) => {
  // Payment was terminated by shopper or encountered an error
  // Call `component.hide(false)` to dismiss the payment UI.
}, []);

<AdyenCheckout
  config={configuration}
  session={session}
  onComplete={onComplete}
  onError={onError}
>
  <MyCheckoutView />
</AdyenCheckout>;
```

### Advanced Flow

```javascript
import { AdyenCheckout } from '@adyen/react-native';
import { useCallback } from 'react';

const onSubmit = useCallback((data, component) => {
  // Call your server to make the `/payments` request
  // Pass `returnUrl: data.returnUrl` for cross-platform redirect flow
  // If response contains `action`, call `component.handle(response.action)`
  // Otherwise, call `component.hide(true | false)` to dismiss the payment UI
}, []);

const onAdditionalDetails = useCallback((paymentData, component) => {
  // Call your server to make the `/payments/details` request
  // Call `component.hide(true | false)` to dismiss the payment UI
}, []);

const onError = useCallback((error, component) => {
  // Payment was terminated by shopper or encountered an error
  // Call `component.hide(false)` to dismiss the payment UI
}, []);

<AdyenCheckout
  config={configuration}
  paymentMethods={paymentMethods}
  onSubmit={onSubmit}
  onAdditionalDetails={onAdditionalDetails}
  onError={onError}
>
  <MyCheckoutView />
</AdyenCheckout>;
```

## Handling Actions

Some payment methods require additional action from the shopper such as: to scan a QR code, to authenticate a payment with 3D Secure, or to log in to their bank's website to complete the payment. To handle these additional front-end challenges, use `nativeComponent.handle(action)` from `onSubmit` callback.

```javascript
const handleSubmit = (paymentData, nativeComponent) => {
  server.makePayment(paymentData)
    .then((response) => {
      if (response.action) {
        nativeComponent.handle(response.action);
      } else {
        nativeComponent.hide(response.result);
      }
    });
};

<AdyenCheckout
  ...
  onSubmit={handleSubmit}
  >
    ...
</AdyenCheckout>
```

### Standalone Action handling

For an API-only integration, use `AdyenAction.handle`.
Before you begin, follow the iOS and Android setup steps in [Manual Integration](#manual-integration).

Example:

```js
import { AdyenAction } from '@adyen/react-native';

const data = await AdyenAction.handle(apiResponse.action, {
  environment: 'test',
  clientKey: '{YOUR_CLIENT_KEY}',
});
const result = await ApiClient.paymentDetails(data);
```

# Documentation

- [Configuration][configuration]
- [Localization][localization]
- [UI Customization][customization]
- [Error codes](/docs/Error%20codes.md)
- [Drop-in documentation][adyen-docs-dropin]
- [Component documentation][adyen-docs-components]

## Contributing

We strongly encourage you to join us in contributing to this repository so everyone can benefit from:

- New features and functionality
- Resolved bug fixes and issues
- Any general improvements

Read our [**contribution guidelines**](CONTRIBUTING.md) to find out how.

For failed E2E jobs on pull requests, the data is collected and a diagnosis is requested in a private repository; see [Diagnose E2E Failure](.github/actions/diagnose-failure/README.md) for the flow and the `SDK_META_DISPATCH_TOKEN` setup.

# Support

If you have a feature request, or spotted a bug or a technical problem, [create a GitHub issue](https://github.com/Adyen/adyen-react-native/issues/new/choose). For other questions, contact our Support Team via [Customer Area](https://ca-live.adyen.com/ca/ca/contactUs/support.shtml) or via email: support@adyen.com

# License

MIT license. For more information, see the [LICENSE](LICENSE) file.

[configuration]: /docs/Configuration.md
[localization]: /docs/Localization.md
[customization]: /docs/Customization.md
[adyen-docs-dropin]: https://docs.adyen.com/online-payments/react-native/drop-in
[adyen-docs-components]: https://docs.adyen.com/online-payments/react-native/components
[r8-compatibility]: docs/Compatibility.md#android-r8-and-3d-secure-2-in-release-builds
