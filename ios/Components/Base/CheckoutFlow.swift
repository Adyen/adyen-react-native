//
// Copyright (c) 2026 Adyen N.V.
//
// This file is open source and available under the MIT license. See the LICENSE file for more info.
//

import Adyen

internal enum CheckoutFlow {
    case advanced
    case sessions(SessionState)

    struct SessionState {
        let session: AdyenSession
        weak var errorDelegate: SessionErrorDelegate?
    }

    private var session: AdyenSession? {
        guard case let .sessions(state) = self else { return nil }
        return state.session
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

    func sendError(_ error: Error, advanced: () -> Void) {
        switch self {
        case .advanced: advanced()
        case let .sessions(state): state.errorDelegate?.sendError(error: error)
        }
    }

    func makeActionHandler(context: AdyenContext, locale: String?) -> AdyenActionComponent? {
        guard case .advanced = self else { return nil }

        let style = AdyenAppearanceLoader.findStyle()?.actionComponent ?? .init()
        var config = AdyenActionComponent.Configuration(style: style)
        if let locale {
            config.localizationParameters = LocalizationParameters(enforcedLocale: locale)
        }
        return AdyenActionComponent(context: context, configuration: config)
    }
}
