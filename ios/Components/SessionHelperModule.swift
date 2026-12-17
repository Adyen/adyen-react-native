//
// Copyright (c) 2024 Adyen N.V.
//
// This file is open source and available under the MIT license. See the LICENSE file for more info.
//

import Adyen
import AdyenNetworking
import React
import UIKit

protocol SessionErrorDelegate: AnyObject {
    func sendError(error: Error)
}

@objc(SessionHelper)
package final class SessionHelperModule: BaseModule, SessionErrorDelegate {

    private var submittingViewId: String?

    override package func supportedEvents() -> [String]! {
        EventName.sessionEvents.map(\.rawValue)
    }

    @objc
    func setSdkVersion(_ sdkVersion: String) {
        BaseModule.sdkVersion = sdkVersion
    }

    @objc
    override func hide(_ success: NSNumber, event: NSDictionary) {
        super.hide(success, event: event)
        // Delegate hide to the current active module (DropIn, GooglePay, etc.)
        if let activeModule = BaseModule.currentModule {
            activeModule.hide(success, event: event)
        }
    }

    @objc
    func createSession(_ sessionModelJSON: NSDictionary,
                       configuration: NSDictionary,
                       resolver: @escaping RCTPromiseResolveBlock,
                       rejecter: @escaping RCTPromiseRejectBlock) {
        let parser = RootConfigurationParser(configuration: configuration)
        let context: AdyenContext
        do {
            context = try parser.fetchContext(session: BaseModule.session)
        } catch {
            return rejecter("session", nil, error)
        }

        guard let id = sessionModelJSON["id"] as? String,
              let data = sessionModelJSON["sessionData"] as? String else {
            return rejecter("session", "Invalid session data", nil)
        }

        let config = AdyenSession.Configuration(sessionIdentifier: id, initialSessionData: data, context: context)
        ensureMainThread {
            AdyenSession.initialize(with: config, delegate: self, presentationDelegate: self) { result in
                switch result {
                case let .success(session):
                    self.submittingViewId = nil
                    let dto = SessionDTO(session: session)
                    resolver(dto.jsonObject)
                    BaseModule.session = session
                    BaseModule.sessionDelegate = self
                case let .failure(error):
                    rejecter("session", nil, error)
                }
            }
        }
    }

    private enum Key {
        static let viewId = "viewId"
        static let sessionId = "sessionId"
        static let sessionData = "sessionData"
    }

    override func sendError(error: any Error) {
        let errorToSend = checkErrorType(error)
        sendEvent(withName: EventName.failSession.rawValue, body: errorToSend.jsonObject)
    }

    func trackSubmission(from component: PaymentComponent) {
        let proxy = EmbeddedComponentBusModule.shared?.proxy(for: component)
        submittingViewId = proxy?.viewId
        _ = proxy?.startAttempt()
    }

    func takeSubmittingViewId(for component: Component) -> String? {
        let viewId: String?
        if let payment = component as? PaymentComponent {
            viewId = EmbeddedComponentBusModule.shared?.proxy(for: payment)?.viewId
        } else if component is ActionComponent {
            viewId = submittingViewId
        } else {
            return nil
        }
        if viewId == submittingViewId {
            submittingViewId = nil
        }
        return viewId
    }
}

extension SessionHelperModule: AdyenSessionDelegate {

    package func handlerForPayments(in component: PaymentComponent, session: AdyenSession) -> AdyenSessionPaymentsHandler? {
        ensureMainThread { [weak self] in
            guard session === BaseModule.session else { return }
            self?.trackSubmission(from: component)
        }
        return nil
    }

    package func didComplete(with result: AdyenSessionResult, component: Adyen.Component, session: AdyenSession) {
        ensureMainThread { [weak self] in
            guard let self, session === BaseModule.session else { return }
            var dict = result.jsonObject
            dict[Key.viewId] = self.takeSubmittingViewId(for: component)
            dict[Key.sessionId] = session.sessionContext.identifier
            dict[Key.sessionData] = session.sessionContext.data
            self.sendEvent(withName: EventName.completeSession.rawValue, body: dict)
        }
    }

    package func didFail(with error: Error, from component: Adyen.Component, session: AdyenSession) {
        ensureMainThread { [weak self] in
            guard let self, session === BaseModule.session else { return }
            var dict = self.checkErrorType(error).jsonObject
            dict[Key.viewId] = self.takeSubmittingViewId(for: component)
            self.sendEvent(withName: EventName.failSession.rawValue, body: dict)
        }
    }

    package func didOpenExternalApplication(component _: Adyen.ActionComponent, session _: AdyenSession) {
        // No-op: external application redirects are handled by the OS
    }
}
