package com.adyenreactnativesdk.react.base

import com.adyen.checkout.components.core.ActionComponentData
import com.adyen.checkout.components.core.ComponentCallback
import com.adyen.checkout.components.core.ComponentError
import com.adyen.checkout.components.core.PaymentComponentState
import com.adyenreactnativesdk.util.messaging.MessageBus

class ComponentAdvancedCallback<T : PaymentComponentState<*>> internal constructor(
  private val messageBus: MessageBus,
  private val attempt: PaymentAttempt?,
) : ComponentCallback<T> {
  constructor(messageBus: MessageBus) : this(messageBus, null)

  override fun onStateChanged(state: T) {
    attempt?.updateInput(state.isInputValid)
  }

  override fun onSubmit(state: T) {
    if (attempt?.tryStart() == false) return
    messageBus.onSubmit(state, null)
  }

  override fun onAdditionalDetails(actionComponentData: ActionComponentData) {
    messageBus.onAdditionalDetails(actionComponentData)
  }

  override fun onError(componentError: ComponentError) {
    messageBus.onException(componentError.exception)
  }
}
