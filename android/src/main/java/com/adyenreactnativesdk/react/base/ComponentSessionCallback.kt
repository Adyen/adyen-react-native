package com.adyenreactnativesdk.react.base

import com.adyen.checkout.components.core.ComponentError
import com.adyen.checkout.components.core.PaymentComponentState
import com.adyen.checkout.components.core.action.Action
import com.adyen.checkout.sessions.core.SessionComponentCallback
import com.adyen.checkout.sessions.core.SessionPaymentResult
import com.adyenreactnativesdk.util.messaging.MessageBus

class ComponentSessionCallback<T : PaymentComponentState<*>> internal constructor(
  private val messageBus: MessageBus,
  private val attempt: PaymentAttempt?,
  private val onActionCallback: (Action) -> Unit,
) : SessionComponentCallback<T> {
  constructor(messageBus: MessageBus, onActionCallback: (Action) -> Unit) : this(messageBus, null, onActionCallback)

  override fun onStateChanged(state: T) {
    attempt?.updateInput(state.isInputValid)
  }

  override fun onSubmit(state: T): Boolean {
    attempt?.tryStart()
    return false
  }

  override fun onAction(action: Action) {
    onActionCallback(action)
  }

  override fun onFinished(result: SessionPaymentResult) {
    messageBus.onFinished(result)
  }

  override fun onError(componentError: ComponentError) {
    messageBus.onSessionException(componentError.exception)
  }
}
