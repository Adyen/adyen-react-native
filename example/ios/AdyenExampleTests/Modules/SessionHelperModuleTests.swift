//
// Copyright (c) 2026 Adyen N.V.
//
// This file is open source and available under the MIT license. See the LICENSE file for more info.
//

@testable import adyen_react_native
import XCTest

final class SessionHelperModuleTests: XCTestCase {
    @MainActor
    func test_resolverSeesTheNewSessionAndItsErrorDelegate() async throws {
        let session = try await makeCheckoutSession()
        let helper = SessionHelperModule()
        let previous = BaseModule.checkoutFlow
        BaseModule.checkoutFlow = .advanced
        defer { BaseModule.checkoutFlow = previous }

        var resolutions = 0
        helper.install(session) { payload in
            resolutions += 1
            XCTAssertEqual((payload as? [String: Any])?["id"] as? String, session.sessionContext.identifier)
            guard case let .sessions(active) = BaseModule.checkoutFlow else {
                return XCTFail("Session must already be installed when the promise resolves")
            }
            XCTAssertTrue(active.session === session)
            XCTAssertTrue(active.errorDelegate === helper)
        }
        XCTAssertEqual(resolutions, 1)
    }
}
