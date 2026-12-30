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
        let helper = SessionHelperModule()
        let session = try await withCheckedThrowingContinuation { continuation in
            AdyenSession.initialize(
                with: .init(sessionIdentifier: "checkout", initialSessionData: "initial", context: context),
                delegate: helper,
                presentationDelegate: helper,
                baseAPIClient: SessionSetupStub(),
                completion: { continuation.resume(with: $0) }
            )
        }

        let sessionErrors = RecordingSessionDelegate()
        BaseModule.session = session
        BaseModule.sessionDelegate = sessionErrors
        defer {
            BaseModule.session = nil
            BaseModule.sessionDelegate = nil
            EmbeddedComponentBusModule.shared = nil
        }
        let bus = EmbeddedComponentBusModule()
        let viewEvents = MockEmitter()
        bus.emitterOverride = viewEvents
        _ = bus.register(viewId: "card")
        bus.createActionHandlerIfNeeded(context: context, locale: nil)

        bus.handle("card", action: ["type": "redirect", "method": "GET", "url": "https://example.invalid/redirect"])

        XCTAssertTrue(viewEvents.events.isEmpty)
        XCTAssertEqual(sessionErrors.errors.count, 1)
        guard case let .componentNotRegistered(viewId) = sessionErrors.errors.first as? ModuleException else {
            return XCTFail("Expected the missing action handler to produce componentNotRegistered")
        }
        XCTAssertEqual(viewId, "card")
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
        {"sessionData":"ready","amount":{"value":100,"currency":"EUR"},"paymentMethods":{"paymentMethods":[]},"configuration":{}}
        """
        completionHandler(Result { try JSONDecoder().decode(R.ResponseType.self, from: Data(response.utf8)) })
    }
}
