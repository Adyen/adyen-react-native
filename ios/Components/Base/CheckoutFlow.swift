//
// Copyright (c) 2026 Adyen N.V.
//
// This file is open source and available under the MIT license. See the LICENSE file for more info.
//

import Adyen

internal enum CheckoutFlow {
    case advanced
    case sessions(AdyenSession)

    var session: AdyenSession? {
        guard case let .sessions(session) = self else { return nil }
        return session
    }

    func context(for parser: RootConfigurationParser) throws -> AdyenContext {
        try parser.fetchContext(session: session)
    }

    func shopperLocale(for parser: RootConfigurationParser) -> String? {
        session?.sessionContext.shopperLocale ?? parser.shopperLocale
    }

    func paymentDelegate(or advanced: PaymentComponentDelegate) -> PaymentComponentDelegate {
        session ?? advanced
    }

    typealias DropInDelegates = DropInComponentDelegate & PartialPaymentDelegate & StoredPaymentMethodsDelegate

    func dropInDelegate(or advanced: DropInDelegates) -> DropInDelegates {
        session ?? advanced
    }
}
