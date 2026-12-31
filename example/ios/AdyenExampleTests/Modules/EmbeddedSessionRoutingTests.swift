//
// Copyright (c) 2026 Adyen N.V.
//
// This file is open source and available under the MIT license. See the LICENSE file for more info.
//

import Adyen
@testable import adyen_react_native
import AdyenNetworking
@testable import AdyenSession
import XCTest

final class EmbeddedSessionRoutingTests: XCTestCase {

    @MainActor
    func test_handleForRegisteredView_reportsComponentNotRegisteredToSessionOnly() async throws {
        let context = try AdyenContext(
            apiContext: APIContext(environment: Environment.test, clientKey: "local_DUMMYKEYFORTESTING"),
            payment: nil
        )
        let session = try await makeCheckoutSession(context: context)

        let sessionErrors = RecordingSessionDelegate()
        BaseModule.checkoutFlow = .sessions(.init(session: session, errorDelegate: sessionErrors))
        defer {
            BaseModule.checkoutFlow = .advanced
            EmbeddedComponentBusModule.shared = nil
        }
        let bus = EmbeddedComponentBusModule()
        let viewEvents = MockEmitter()
        bus.emitterOverride = viewEvents
        _ = bus.register(viewId: "card")
        bus.createActionHandlerIfNeeded(context: context, locale: nil, flow: BaseModule.checkoutFlow)

        bus.handle("card", action: ["type": "redirect", "method": "GET", "url": "https://example.invalid/redirect"])

        XCTAssertTrue(viewEvents.events.isEmpty)
        XCTAssertEqual(sessionErrors.errors.count, 1)
        guard case let .componentNotRegistered(viewId) = sessionErrors.errors.first as? ModuleException else {
            return XCTFail("Expected the missing action handler to produce componentNotRegistered")
        }
        XCTAssertEqual(viewId, "card")
    }

    @MainActor
    func test_instantUsesTheActiveSessionOrItsOwnDelegate() async throws {
        let previousPresenter = BaseModule.topPresenterProvider
        BaseModule.topPresenterProvider = { nil }
        defer {
            BaseModule.topPresenterProvider = previousPresenter
            BaseModule.checkoutFlow = .advanced
        }
        let module = InstantModule()
        module.emitterOverride = MockEmitter()
        let methods: NSDictionary = ["paymentMethods": [["type": "paybybank_AIS_DD", "name": "Pay by Bank"]]]
        let session = try await makeCheckoutSession()
        for activeSession in [nil, session] {
            BaseModule.checkoutFlow = activeSession.map { .sessions(.init(session: $0, errorDelegate: nil)) } ?? .advanced
            module.open(methods, configuration: configuration)
            let component = try XCTUnwrap(module.currentComponent as? PayByBankUSComponent)
            let expectedDelegate: PaymentComponentDelegate = activeSession ?? module
            XCTAssertTrue(component.delegate === expectedDelegate)
            XCTAssertEqual(component.context.payment?.amount.value, activeSession == nil ? 1000 : 100)
        }
    }

    @MainActor
    func test_dropInUsesActiveFlowForPaymentCallbacksAndErrors() async throws {
        let module = DropInModule()
        let emitter = MockEmitter()
        module.emitterOverride = emitter
        let errors = RecordingSessionDelegate()
        let configuration: NSDictionary = [
            "clientKey": "test_clientkey", "amount": ["value": 200, "currency": "USD"], "countryCode": "US"
        ]
        let methods: NSDictionary = ["paymentMethods": [["name": "Cards", "type": "scheme", "brands": ["visa"]]]]
        let previousPresenter = BaseModule.topPresenterProvider
        BaseModule.topPresenterProvider = {
            BaseModule.checkoutFlow = .advanced
            return nil
        }
        defer {
            BaseModule.topPresenterProvider = previousPresenter
            BaseModule.checkoutFlow = .advanced
        }
        let session = try await makeCheckoutSession()
        BaseModule.checkoutFlow = .sessions(.init(session: session, errorDelegate: errors))
        module.open(methods, configuration: configuration)
        let sessions = try XCTUnwrap(module.currentComponent as? DropInComponent)
        XCTAssertTrue(sessions.delegate === session)
        XCTAssertTrue(sessions.partialPaymentDelegate === session)
        XCTAssertTrue(sessions.storedPaymentMethodsDelegate === session)
        XCTAssertEqual(sessions.context.payment?.amount.value, 100)
        XCTAssertEqual((errors.errors.first as? ModuleException)?.errorCode, "notKeyWindow")
        XCTAssertTrue(emitter.events.isEmpty)

        module.cleanUp()
        module.open(methods, configuration: configuration)
        let advanced = try XCTUnwrap(module.currentComponent as? DropInComponent)
        XCTAssertTrue(advanced.delegate === module)
        XCTAssertTrue(advanced.partialPaymentDelegate === module)
        XCTAssertTrue(advanced.storedPaymentMethodsDelegate === module)
        XCTAssertEqual(advanced.context.payment?.amount.value, 200)
        XCTAssertEqual(emitter.events.map(\.name), [EventName.fail.rawValue])
        XCTAssertEqual(errors.errors.count, 1)
    }
}

@MainActor
func makeCheckoutSession(context: AdyenContext? = nil) async throws -> AdyenSession {
    let context = try context ?? AdyenContext(
        apiContext: APIContext(environment: Environment.test, clientKey: "local_DUMMYKEYFORTESTING"),
        payment: nil
    )
    let helper = SessionHelperModule()
    return try await withCheckedThrowingContinuation { continuation in
        AdyenSession.initialize(
            with: .init(sessionIdentifier: "checkout", initialSessionData: "initial", context: context),
            delegate: helper,
            presentationDelegate: helper,
            baseAPIClient: SessionSetupStub(),
            completion: { continuation.resume(with: $0) }
        )
    }
}

private final class RecordingSessionDelegate: SessionErrorDelegate {
    var errors: [Error] = []

    func sendError(error: Error) {
        errors.append(error)
    }
}

private final class SessionSetupStub: APIClientProtocol {
    func perform<R: Request>(_: R, completionHandler: @escaping (Result<R.ResponseType, Error>) -> Void) {
        let response = """
        {"sessionData":"ready","amount":{"value":100,"currency":"EUR"},"countryCode":"NL","shopperLocale":"nl-NL",
         "paymentMethods":{"paymentMethods":[]},"configuration":{}}
        """
        completionHandler(Result { try JSONDecoder().decode(R.ResponseType.self, from: Data(response.utf8)) })
    }
}
