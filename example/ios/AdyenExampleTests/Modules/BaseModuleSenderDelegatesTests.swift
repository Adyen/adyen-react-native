//
// Copyright (c) 2026 Adyen N.V.
//
// This file is open source and available under the MIT license. See the LICENSE file for more info.
//

import XCTest
@testable @_spi(AdyenInternal) import Adyen
@testable import adyen_react_native
@testable import AdyenCard

final class BaseModuleSenderDelegatesTests: XCTestCase {

    var sut: TestableBaseModuleSender!
    var mockEmitter: MockEmitter!

    override func setUp() {
        super.setUp()
        mockEmitter = MockEmitter()
        sut = TestableBaseModuleSender()
        sut.emitterOverride = mockEmitter
    }

    override func tearDown() {
        sut = nil
        mockEmitter = nil
        super.tearDown()
    }
    
    private func makeCardComponent() -> CardComponent {
        let paymentMethod = CardPaymentMethod(type: .bcmc, name: "Card", fundingSource: .credit, brands: [.bcmc])
        let context = AdyenContext(
            apiContext: try! APIContext(environment: Environment.test, clientKey: "local_DUMMYKEYFORTESTING"),
            payment: nil
        )
        return CardComponent(paymentMethod: paymentMethod, context: context)
    }

    // MARK: - PaymentComponentDelegate Tests

    @MainActor
    func test_embeddedSubmission_allowsOneAttemptUntilMerchantRetries() {
        let previous = EmbeddedComponentBusModule.shared
        defer { EmbeddedComponentBusModule.shared = previous }
        let bus = EmbeddedComponentBusModule()
        bus.emitterOverride = mockEmitter
        let proxy = bus.register(viewId: "card")
        var retries = 0
        proxy.onRetry = { retries += 1 }
        let component = MockPaymentComponent()
        let data = PaymentComponentData(paymentMethodDetails: InstantPaymentDetails(type: .payPal), amount: nil, order: nil)

        proxy.didSubmit(data, from: component)
        proxy.didSubmit(data, from: component)
        XCTAssertEqual(mockEmitter.eventCount(named: EventName.submit.rawValue), 1)

        bus.hide("card", success: false, event: [:])
        bus.hide("card", success: false, event: [:])
        XCTAssertEqual(retries, 1)
        proxy.didSubmit(data, from: component)
        XCTAssertEqual(mockEmitter.eventCount(named: EventName.submit.rawValue), 2)

        bus.hide("card", success: true, event: [:])
        proxy.didSubmit(data, from: component)
        XCTAssertEqual(mockEmitter.eventCount(named: EventName.submit.rawValue), 2)
    }

    @MainActor
    func test_embeddedFailureBeforeSubmission_restoresInteraction() {
        let previous = EmbeddedComponentBusModule.shared
        defer { EmbeddedComponentBusModule.shared = previous }
        let bus = EmbeddedComponentBusModule()
        bus.emitterOverride = mockEmitter
        let proxy = bus.register(viewId: "card")
        var restored = false
        proxy.onRetry = { restored = true }
        proxy.didFail(with: NSError(domain: "test", code: 1), from: MockPaymentComponent())

        XCTAssertTrue(restored)
        XCTAssertEqual(mockEmitter.eventCount(named: EventName.fail.rawValue), 1)
        XCTAssertEqual(mockEmitter.eventCount(named: EventName.submit.rawValue), 0)

        let card = MockPaymentComponent()
        card.valid = true
        proxy.paymentComponent = card
        bus.submit("card")
        restored = false
        proxy.didFail(with: NSError(domain: "test", code: 2), from: card)
        XCTAssertTrue(restored)
        bus.submit("card")
        XCTAssertEqual(card.submissions, 2)
    }

    @MainActor
    func test_sessionAction_routesToOriginalViewWithoutTakingOverPayments() {
        let previous = EmbeddedComponentBusModule.shared
        defer { EmbeddedComponentBusModule.shared = previous }
        let bus = EmbeddedComponentBusModule()
        bus.emitterOverride = mockEmitter
        let session = SessionHelperModule()
        let card = MockPaymentComponent()
        let other = MockPaymentComponent()
        let proxy = bus.register(viewId: "card")
        proxy.paymentComponent = card
        bus.register(viewId: "other").paymentComponent = other
        var retries = 0
        proxy.onRetry = { retries += 1 }

        session.trackSubmission(from: card)
        XCTAssertNil(session.takeSubmittingViewId(for: MockPaymentComponent()))
        XCTAssertEqual(session.takeSubmittingViewId(for: MockActionComponent()), "card")
        XCTAssertNil(session.takeSubmittingViewId(for: MockActionComponent()))
        XCTAssertEqual(mockEmitter.events.map(\.name), ["didChangeSubmissionStateCallback"])
        bus.hide("card", success: false, event: [:])
        XCTAssertEqual(retries, 1)

        session.trackSubmission(from: other)
        XCTAssertEqual(session.takeSubmittingViewId(for: other), "other")
        XCTAssertNil(session.takeSubmittingViewId(for: MockActionComponent()))
    }

    @MainActor
    func test_externalSubmit_reservesValidAttemptUntilRetry() {
        let previous = EmbeddedComponentBusModule.shared
        defer { EmbeddedComponentBusModule.shared = previous }
        let bus = EmbeddedComponentBusModule()
        bus.emitterOverride = mockEmitter
        let card = MockPaymentComponent()
        let proxy = bus.register(viewId: "card")
        proxy.paymentComponent = card
        bus.submit("card")
        XCTAssertEqual(card.submissions, 0)
        XCTAssertTrue(mockEmitter.events.isEmpty)

        card.valid = true
        bus.submit("card")
        bus.submit("card")
        XCTAssertEqual(card.submissions, 1)
        XCTAssertTrue(proxy.startAttempt())
        bus.submit("card")
        XCTAssertEqual(card.submissions, 1)

        bus.hide("card", success: false, event: [:])
        bus.submit("card")
        XCTAssertEqual(card.submissions, 2)
        bus.unregister(viewId: "card")
        XCTAssertTrue(bus.supportedEvents().contains("didChangeSubmissionStateCallback"))
        let states = mockEmitter.events.compactMap { $0.body as? [String: Any] }
        XCTAssertTrue(states.allSatisfy { $0.count == 2 && $0["viewId"] as? String == "card" })
        XCTAssertEqual(states.compactMap { $0["isSubmitting"] as? Bool }, [true, false, true])
        bus.submit("card")
        let error = mockEmitter.lastEvent(named: EventName.fail.rawValue)?.body as? [String: Any]
        XCTAssertEqual(error?["viewId"] as? String, "card")
    }

    func test_didSubmit_sendsSubmitEvent() {
        // GIVEN
        let details = InstantPaymentDetails(type: .payPal)
        let data = PaymentComponentData(paymentMethodDetails: details, amount: nil, order: nil)
        let component = MockPaymentComponent()

        // WHEN
        sut.didSubmit(data, from: component)

        // THEN
        XCTAssertEqual(mockEmitter.events.count, 1)
        XCTAssertEqual(mockEmitter.events[0].name, EventName.submit.rawValue)
        let body = mockEmitter.events[0].body as? [String: Any]
        XCTAssertNotNil(body?["paymentData"])
        let paymentData = body?["paymentData"] as? [String: Any]
        XCTAssertNotNil(paymentData?["paymentMethod"])
    }

    func test_didFail_fromPaymentComponent_sendsErrorEvent() {
        // GIVEN
        let error = NSError(domain: "test", code: 123, userInfo: [NSLocalizedDescriptionKey: "Test error"])
        let component = MockPaymentComponent()

        // WHEN
        sut.didFail(with: error, from: component)

        // THEN
        XCTAssertEqual(mockEmitter.events.count, 1)
        XCTAssertEqual(mockEmitter.events[0].name, EventName.fail.rawValue)
    }

    // MARK: - ActionComponentDelegate Tests

    func test_didFail_fromActionComponent_sendsErrorEvent() {
        // GIVEN
        let error = NSError(domain: "test", code: 456, userInfo: [NSLocalizedDescriptionKey: "Action error"])
        let component = MockActionComponent()

        // WHEN
        sut.didFail(with: error, from: component)

        // THEN
        XCTAssertEqual(mockEmitter.events.count, 1)
        XCTAssertEqual(mockEmitter.events[0].name, EventName.fail.rawValue)
    }

    func test_didComplete_fromActionComponent_sendsCompleteEvent() {
        // GIVEN
        let component = MockActionComponent()

        // WHEN
        sut.didComplete(from: component)

        // THEN
        XCTAssertEqual(mockEmitter.events.count, 1)
        XCTAssertEqual(mockEmitter.events[0].name, EventName.complete.rawValue)
        let body = mockEmitter.events[0].body as? [String: Any]
        XCTAssertEqual(body?["resultCode"] as? String, "PresentToShopper")
    }

    func test_didProvide_fromActionComponent_sendsProvideEvent() {
        // GIVEN
        let details = ThreeDS2Details.fingerprint("fingerprint123")
        let data = ActionComponentData(details: details, paymentData: "testPaymentData")
        let component = MockActionComponent()

        // WHEN
        sut.didProvide(data, from: component)

        // THEN
        XCTAssertEqual(mockEmitter.events.count, 1)
        XCTAssertEqual(mockEmitter.events[0].name, EventName.additionalDetails.rawValue)
    }

    // MARK: - CardComponentDelegate Tests

    func test_didChangeBIN_sendsChangeBinValueEvent() {
        // GIVEN
        let binValue = "411111"
        let component = makeCardComponent()

        // WHEN
        sut.didChangeBIN(binValue, component: component)

        // THEN
        XCTAssertEqual(mockEmitter.events.count, 1)
        XCTAssertEqual(mockEmitter.events[0].name, EventName.changeBinValue.rawValue)
        XCTAssertEqual(mockEmitter.events[0].body as? String, binValue)
    }

    func test_didChangeCardBrand_withBrands_sendsBinLookupEvent() {
        // GIVEN
        let brands = [CardBrand(type: .visa), CardBrand(type: .masterCard)]
        let component = makeCardComponent()

        // WHEN
        sut.didChangeCardBrand(brands, component: component)

        // THEN
        XCTAssertEqual(mockEmitter.events.count, 1)
        XCTAssertEqual(mockEmitter.events[0].name, EventName.binLookup.rawValue)
        let body = mockEmitter.events[0].body as? [[String: Any]]
        XCTAssertEqual(body?.count, 2)
        XCTAssertEqual(body?[0]["brand"] as? String, "visa")
        XCTAssertEqual(body?[1]["brand"] as? String, "mc")
    }

    func test_didChangeCardBrand_withNil_doesNotSendEvent() {
        // GIVEN
        let component = makeCardComponent()

        // WHEN
        sut.didChangeCardBrand(nil, component: component)

        // THEN
        XCTAssertEqual(mockEmitter.events.count, 0)
    }

    func test_didChangeCardBrand_withEmptyArray_doesNotSendEvent() {
        // GIVEN
        let component = makeCardComponent()

        // WHEN
        sut.didChangeCardBrand([], component: component)

        // THEN
        XCTAssertEqual(mockEmitter.events.count, 0)
    }

    func test_didSubmit_lastFour_doesNotSendEvent() {
        // GIVEN
        let component = makeCardComponent()

        // WHEN
        sut.didSubmit(lastFour: "1234", finalBIN: "411111", component: component)

        // THEN - No callback implemented, should not emit any event
        XCTAssertEqual(mockEmitter.events.count, 0)
    }
}

// MARK: - Mock Components

private final class MockPaymentComponent: SubmittableComponent {
    var valid = false
    var submissions = 0
    func validate() -> Bool { valid }
    func submit() { submissions += 1 }

    var context: AdyenContext = .init(
        apiContext: try! APIContext(environment: Environment.test, clientKey: "local_DUMMYKEYFORTESTING"),
        payment: nil
    )
    var delegate: PaymentComponentDelegate?
    var paymentMethod: PaymentMethod = InstantPaymentMethod(type: .payPal, name: "Test")
}

private final class MockActionComponent: ActionComponent {
    var context: AdyenContext = .init(
        apiContext: try! APIContext(environment: Environment.test, clientKey: "local_DUMMYKEYFORTESTING"),
        payment: nil
    )
    var delegate: ActionComponentDelegate?
}
