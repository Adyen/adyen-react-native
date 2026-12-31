//
// Copyright (c) 2026 Adyen N.V.
//
// This file is open source and available under the MIT license. See the LICENSE file for more info.
//

import Adyen

extension BaseModuleSender: EventEmitter {
    func send(event: EventName, body: Any?) {
        sendEvent(withName: event.rawValue, body: body)
    }
}

package class BaseModuleSender: BaseModule {

    /// Override for testing. When nil, uses self (RCTEventEmitter).
    internal var emitterOverride: EventEmitter?
    private var emitter: EventEmitter {
        emitterOverride ?? self
    }

    override package func stopObserving() { /* No JS events expected */ }
    override package func startObserving() { /* No JS events expected */ }
    
    override package func supportedEvents() -> [String]! {
        [EventName.fail, EventName.submit].map(\.rawValue)
    }

    @objc
    override package func constantsToExport() -> [AnyHashable: Any] {
        ["supportedEvents": supportedEvents() ?? []]
    }

    // MARK: - Event emmiter helpers

    internal func sendEvent(event: EventName) {
        emitter.send(event: event, body: [:])
    }

    internal func sendEvent(event: EventName, body: Any?) {
        emitter.send(event: event, body: body)
    }

    internal func sendSubmitEvent(data: PaymentComponentData) {
        let extra = (data.paymentMethod as? ApplePayDetails)?.extraData
        let response = SubmitData(paymentData: data.jsonObject, extra: extra)
        emitter.send(event: EventName.submit, body: response.jsonObject)
    }

    internal func sendCompleteEvent() {
        let result = ResultDTO(result: .presentToShopper)
        emitter.send(event: EventName.complete, body: result.jsonObject)
    }

    internal func sendProvideEvent(actionData: ActionComponentData) {
        emitter.send(event: EventName.additionalDetails, body: actionData.jsonObject)
    }

    override internal func sendError(error: Error) {
        sendError(error: error, in: BaseModule.checkoutFlow)
    }

    func present(component: PresentableComponent, in flow: CheckoutFlow) {
        present(component: component) { [weak self] error in self?.sendError(error: error, in: flow) }
    }

    func sendError(error: Error, in flow: CheckoutFlow) {
        let errorToSend = checkErrorType(error)
        flow.sendError(error) {
            emitter.send(event: EventName.fail, body: errorToSend.jsonObject)
        }
    }

}
