//
// Copyright (c) 2026 Adyen N.V.
//
// This file is open source and available under the MIT license. See the LICENSE file for more info.
//

import Adyen
@testable import adyen_react_native
import XCTest

final class ActionModuleTests: XCTestCase {
    @MainActor
    func test_standaloneActionUsesOnlyItsConfiguration() async throws {
        let session = try await makeCheckoutSession()
        let previousFlow = BaseModule.checkoutFlow
        let previousPresenter = BaseModule.topPresenterProvider
        BaseModule.topPresenterProvider = { nil }
        defer {
            BaseModule.checkoutFlow = previousFlow
            BaseModule.topPresenterProvider = previousPresenter
        }

        let amount = ["currency": "USD", "value": 200] as [String: Any]
        let voucher: NSDictionary = [
            "type": "voucher", "paymentMethodType": "multibanco", "initialAmount": amount, "totalAmount": amount,
            "entity": "12345", "reference": "123456789", "merchantName": "Test", "merchantReference": "order",
            "expiresAt": "2030-01-01T12:00:00"
        ]
        func handler(configuration: NSDictionary) throws -> AdyenActionComponent {
            let module = ActionModule()
            module.handle(voucher, configuration: configuration, resolver: { _ in }, rejecter: { _, _, _ in })
            return try XCTUnwrap(module.currentComponent as? AdyenActionComponent)
        }

        for flow in [CheckoutFlow.advanced, .sessions(.init(session: session, errorDelegate: nil))] {
            BaseModule.checkoutFlow = flow
            let explicit = try handler(configuration: [
                "clientKey": "test_clientkey", "countryCode": "US", "amount": amount, "locale": "en-US"
            ])
            XCTAssertEqual(explicit.context.payment?.amount, Amount(value: 200, currencyCode: "USD"))
            XCTAssertEqual(explicit.context.payment?.countryCode, "US")
            XCTAssertEqual(explicit.configuration.localizationParameters, LocalizationParameters(enforcedLocale: "en-US"))

            let omitted = try handler(configuration: ["clientKey": "test_clientkey"])
            XCTAssertNil(omitted.context.payment)
            XCTAssertNil(omitted.configuration.localizationParameters)
        }
    }
}
