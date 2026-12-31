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

    func payment(for parser: RootConfigurationParser) -> Payment? {
        guard let context = session?.sessionContext,
              let countryCode = context.countryCode ?? parser.countryCode else {
            return parser.payment
        }
        return Payment(amount: context.amount, countryCode: countryCode)
    }

    func shopperLocale(for parser: RootConfigurationParser) -> String? {
        session?.sessionContext.shopperLocale ?? parser.shopperLocale
    }

    struct ComponentSetup<Delegate> {
        let flow: CheckoutFlow
        let paymentDelegate: Delegate
    }

    func opening(with advanced: PaymentComponentDelegate) -> ComponentSetup<PaymentComponentDelegate> {
        ComponentSetup(flow: self, paymentDelegate: session ?? advanced)
    }

    typealias DropInDelegates = DropInComponentDelegate & PartialPaymentDelegate & StoredPaymentMethodsDelegate

    func openingDropIn(with advanced: DropInDelegates) -> ComponentSetup<DropInDelegates> {
        ComponentSetup(flow: self, paymentDelegate: session ?? advanced)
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
