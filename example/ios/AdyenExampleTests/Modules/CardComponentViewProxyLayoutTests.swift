//
// Copyright (c) 2026 Adyen N.V.
//
// This file is open source and available under the MIT license. See the LICENSE file for more info.
//

@_spi(AdyenInternal) import Adyen
@testable import adyen_react_native
import UIKit
import XCTest

/// The embedded card form where a scrolling page can put it: at the bottom of the screen, in the bottom safe area.
final class CardComponentViewProxyLayoutTests: XCTestCase {

    private var window: UIWindow?

    override func tearDown() {
        CardComponentViewProxy.appearanceProvider = AdyenAppearanceLoader.findStyle
        window?.isHidden = true
        window = nil
        BaseModule.session = nil
        EmbeddedComponentBusModule.shared = nil
        super.tearDown()
    }

    func test_mountedAtTheBottomEdge_layoutSettles() {
        // Before the fix, the layout of a card view mounted here never finished, so this test hung.
        executionTimeAllowance = 60

        // GIVEN a page with a bottom safe area
        let page = makePage()

        // WHEN a card view mounts 0 pt tall at the bottom edge, as React Native mounts it before its height arrives
        let cardView = mountCardView(in: page, atY: page.view.bounds.height)

        // THEN its layout settles, and it reports the form's height
        XCTAssertGreaterThan(cardView.reportedHeight, 0)
    }

    func test_sizedInTheBottomSafeArea_showsTheWholeForm() throws {
        // GIVEN a card view mounted on screen, 300 pt above the bottom edge of a page with a bottom safe area
        let page = makePage()
        let cardView = mountCardView(in: page, atY: page.view.bounds.height - 300)

        // WHEN it gets its height, which takes its bottom past the bottom edge
        cardView.frame.size.height = cardView.reportedHeight
        page.view.layoutIfNeeded()

        // THEN Adyen's scroll view is as tall as the form, so no part of the form is cut off
        let scrollView = try XCTUnwrap(cardView.formScrollView)
        XCTAssertEqual(scrollView.frame.height, cardView.reportedHeight, accuracy: 0.5)
    }

    func test_cardView_appliesAdyenAppearanceFormStyle() throws {
        // GIVEN an AdyenAppearance that tints everything teal, like the one in the example app.
        // The test bundle links its own copy of adyen_react_native, so `AdyenAppearanceLoader` cannot cast the
        // host app's `AdyenAppearance` to the test copy of `AdyenAppearanceProvider`. The style is provided directly.
        CardComponentViewProxy.appearanceProvider = { .init(tintColor: .systemTeal) }

        // WHEN a card view mounts
        let cardView = mountCardView(in: makePage(), atY: 100)

        // THEN its card component uses that form style
        let style = try XCTUnwrap(cardView.proxy.cardComponent?.configuration.style)
        XCTAssertEqual(style.mainButtonItem.button.backgroundColor, .systemTeal)
        XCTAssertEqual(style.textField.tintColor, .systemTeal)
    }

    func test_cardView_usesDefaultFormStyle_whenNoAppearance() throws {
        // GIVEN a host app without an AdyenAppearance
        CardComponentViewProxy.appearanceProvider = { nil }

        // WHEN a card view mounts
        let cardView = mountCardView(in: makePage(), atY: 100)

        // THEN its card component uses the default form style
        let style = try XCTUnwrap(cardView.proxy.cardComponent?.configuration.style)
        let defaultStyle = FormComponentStyle()
        XCTAssertEqual(style.mainButtonItem.button.backgroundColor, defaultStyle.mainButtonItem.button.backgroundColor)
        XCTAssertNotEqual(style.mainButtonItem.button.backgroundColor, .systemTeal)
    }

    func test_cardView_enforcesConfiguredLocale() throws {
        // GIVEN the expected French card number title from Adyen's localization bundle
        let frenchBundlePath = try XCTUnwrap(Bundle.coreInternalResources.path(forResource: "fr-FR", ofType: "lproj"))
        let frenchBundle = try XCTUnwrap(Bundle(path: frenchBundlePath))
        let key = "adyen.card.numberItem.title"
        let expectedCardNumberTitle = frenchBundle.localizedString(forKey: key, value: nil, table: nil)
        XCTAssertNotEqual(expectedCardNumberTitle, key)

        // WHEN a card view mounts with an explicit locale
        let cardView = mountCardView(
            in: makePage(),
            atY: 100,
            configuration: #"{"clientKey": "test_clientkey", "locale": "fr-FR"}"#
        )

        // THEN its card component enforces that locale and renders French form labels
        XCTAssertEqual(
            cardView.proxy.cardComponent?.configuration.localizationParameters,
            LocalizationParameters(enforcedLocale: "fr-FR")
        )
        XCTAssertTrue(
            cardView.allLabelTexts.contains(expectedCardNumberTitle),
            "Expected French card number label '\(expectedCardNumberTitle)', got: \(cardView.allLabelTexts)"
        )
    }

    func test_cardView_doesNotEnforceLocale_whenNoneConfigured() throws {
        // WHEN a card view mounts without a locale in configuration
        let cardView = mountCardView(
            in: makePage(),
            atY: 100,
            configuration: #"{"clientKey": "test_clientkey"}"#
        )

        // THEN its card component does not set enforced localization parameters
        let cardComponent = try XCTUnwrap(cardView.proxy.cardComponent)
        XCTAssertNil(cardComponent.configuration.localizationParameters)
    }

    func test_embeddedCardSubmission_emitsOnlyTheOriginatingViewId() throws {
        let host = mountCardView(in: makePage(), atY: 0)
        let component = try XCTUnwrap(host.proxy.cardComponent)
        let bus = try XCTUnwrap(EmbeddedComponentBusModule.shared)
        let emitter = MockEmitter()
        bus.emitterOverride = emitter
        _ = bus.register(viewId: "another-card")

        component.cardComponentDelegate?.didSubmit(lastFour: "1234", finalBIN: "411111", component: component)
        XCTAssertTrue(emitter.events.isEmpty)
        let data = PaymentComponentData(paymentMethodDetails: InstantPaymentDetails(type: .payPal), amount: nil, order: nil)
        component.delegate?.didSubmit(data, from: component)

        XCTAssertTrue(bus.supportedEvents().contains("didStartSubmitCallback"))
        XCTAssertEqual(emitter.events.map(\.name), ["didStartSubmitCallback", "didSubmitCallback"])
        XCTAssertEqual(emitter.events.first?.body as? [String: String], ["viewId": "card-view"])
    }

    func test_cardView_hidesSubmitButton_whenShowSubmitButtonIsFalse() {
        // GIVEN a card view with the default submit button vs one with showSubmitButton = false
        let defaultCardView = mountCardView(
            in: makePage(),
            atY: 100,
            configuration: #"{"clientKey": "test_clientkey"}"#
        )
        let defaultHeight = defaultCardView.reportedHeight

        let hiddenButtonCardView = mountCardView(
            in: makePage(),
            atY: 100,
            configuration: #"{"clientKey": "test_clientkey", "card": {"showSubmitButton": false}}"#
        )

        // THEN the card component without a submit button is shorter than the default form
        XCTAssertGreaterThan(hiddenButtonCardView.reportedHeight, 0)
        XCTAssertLessThan(hiddenButtonCardView.reportedHeight, defaultHeight)
    }

    // MARK: - Helpers

    private func makePage() -> UIViewController {
        let page = UIViewController()
        // A bottom safe area on any device, like the 34 pt home indicator area of an iPhone 17 Pro.
        page.additionalSafeAreaInsets.bottom = 34
        let scene = UIApplication.shared.connectedScenes.first as? UIWindowScene
        let window = scene.map(UIWindow.init(windowScene:)) ?? UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = page
        window.makeKeyAndVisible()
        page.view.layoutIfNeeded()
        self.window = window
        return page
    }

    /// Mounts a card view the way React Native does: its props arrive first, then it is added to the page 0 pt tall.
    private func mountCardView(
        in page: UIViewController,
        atY y: CGFloat,
        configuration: String = #"{"clientKey": "test_clientkey", "card": {"holderNameRequired": true, "showStorePaymentField": true}}"#
    ) -> CardViewHost {
        EmbeddedComponentBusModule.shared = EmbeddedComponentBusModule()
        let host = CardViewHost(frame: CGRect(x: 16, y: y, width: page.view.bounds.width - 32, height: 0))
        host.proxy.viewId = "card-view"
        host.proxy.setPaymentMethod(#"{"type": "scheme", "name": "Cards", "brands": ["mc", "visa"]}"#)
        host.proxy.setConfiguration(configuration)
        page.view.addSubview(host)
        page.view.layoutIfNeeded()
        return host
    }
}

/// Stands in for `ADYCardView`, the Fabric view that holds the proxy and passes its height to React Native.
private final class CardViewHost: UIView, CardComponentViewProxyDelegate {
    let proxy: CardComponentViewProxy
    private(set) var reportedHeight: CGFloat = 0

    override init(frame: CGRect) {
        proxy = CardComponentViewProxy(frame: CGRect(origin: .zero, size: frame.size))
        super.init(frame: frame)
        proxy.delegate = self
        proxy.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        addSubview(proxy)
    }

    @available(*, unavailable)
    required init?(coder: NSCoder) {
        fatalError("init(coder:) has not been implemented")
    }

    func onLayoutChange(width: CGFloat, height: CGFloat) {
        reportedHeight = height
    }

    /// The scroll view that Adyen's form is laid out in.
    var formScrollView: UIScrollView? {
        findSubview()
    }

    var allLabelTexts: [String] {
        collectLabelTexts(in: self)
    }

    private func collectLabelTexts(in view: UIView) -> [String] {
        var texts: [String] = []
        if let label = view as? UILabel, let text = label.text {
            texts.append(text)
        }
        for subview in view.subviews {
            texts.append(contentsOf: collectLabelTexts(in: subview))
        }
        return texts
    }
}
