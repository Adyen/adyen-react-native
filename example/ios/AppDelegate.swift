import AdyenCheckout
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider
import UIKit

@main
class AppDelegate: UIResponder, UIApplicationDelegate {
    var reactNativeDelegate: ReactNativeDelegate?
    var reactNativeFactory: RCTReactNativeFactory?

    private var launchOptions: [UIApplication.LaunchOptionsKey: Any]?

    func application(
        _ application: UIApplication,
        didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
    ) -> Bool {
        let delegate = ReactNativeDelegate()
        let factory = RCTReactNativeFactory(delegate: delegate)
        delegate.dependencyProvider = RCTAppDependencyProvider()

        reactNativeDelegate = delegate
        reactNativeFactory = factory
        self.launchOptions = launchOptions

        return true
    }

    func startReactNative(in window: UIWindow) {
        reactNativeFactory?.startReactNative(
            withModuleName: "AdyenExample",
            in: window,
            initialProperties: launchProperties(),
            launchOptions: launchOptions
        )
    }

    func application(
        _ application: UIApplication,
        configurationForConnecting connectingSceneSession: UISceneSession,
        options: UIScene.ConnectionOptions
    ) -> UISceneConfiguration {
        UISceneConfiguration(name: "Default Configuration", sessionRole: connectingSceneSession.role)
    }

    func application(_ application: UIApplication, open url: URL, options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        Checkout.handleReturn(url: url)
    }

    private func launchProperties() -> [String: Any] {
        let args = ProcessInfo.processInfo.arguments
        var properties: [String: Any] = [:]
        if let externalConfig = parseExternalConfig(args) {
            properties["externalConfig"] = externalConfig
        }
        if args.contains("-validationHarness") {
            properties["validationHarness"] = true
        }
        return properties
    }

    private func parseExternalConfig(_ args: [String]) -> String? {
        guard let configIndex = args.firstIndex(of: "-config"),
              configIndex + 1 < args.count else {
            return nil
        }

        let base64String = args[configIndex + 1]
        guard let data = Data(base64Encoded: base64String) else {
            return nil
        }
        return String(data: data, encoding: .utf8)
    }
}

class ReactNativeDelegate: RCTDefaultReactNativeFactoryDelegate {
    override func sourceURL(for bridge: RCTBridge) -> URL? {
        bundleURL()
    }

    override func bundleURL() -> URL? {
        #if DEBUG
            RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
        #else
            Bundle.main.url(forResource: "main", withExtension: "jsbundle")
        #endif
    }
}
