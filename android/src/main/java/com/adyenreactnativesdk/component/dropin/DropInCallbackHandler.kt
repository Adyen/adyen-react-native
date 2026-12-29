package com.adyenreactnativesdk.component.dropin

import com.adyen.checkout.dropin.DropInCallback
import com.adyen.checkout.dropin.DropInResult
import com.adyen.checkout.dropin.SessionDropInCallback
import com.adyen.checkout.dropin.SessionDropInResult
import com.adyenreactnativesdk.component.base.ModuleException
import com.adyenreactnativesdk.util.messaging.MessageBus

class DropInCallbackHandler(
  private val onDropInClosed: () -> Unit = {},
  private val isHiddenByApp: () -> Boolean = { false },
  private val messageBusProvider: () -> MessageBus?,
) : DropInCallback,
  SessionDropInCallback {
  private fun getMessageBus(): MessageBus? = runCatching { messageBusProvider() }.getOrNull()

  override fun onDropInResult(dropInResult: DropInResult?) {
    onDropInClosed()
    if (isHiddenByApp()) return
    val messageBus = getMessageBus() ?: return
    when (dropInResult) {
      is DropInResult.CancelledByUser -> messageBus.onException(ModuleException.Canceled())
      is DropInResult.Error -> messageBus.onException(ModuleException.Unknown(dropInResult.reason))
      is DropInResult.Finished -> messageBus.onFinished()
      null -> messageBus.onException(ModuleException.Unknown("DropIn result is null"))
    }
  }

  override fun onDropInResult(sessionDropInResult: SessionDropInResult?) {
    onDropInClosed()
    // No `isHiddenByApp` check: `hide()` does not close a Sessions Drop-in, so its result is
    // never caused by `hide()` and can be a payment the shopper completed afterwards.
    val messageBus = getMessageBus() ?: return
    when (sessionDropInResult) {
      is SessionDropInResult.CancelledByUser -> messageBus.onSessionException(ModuleException.Canceled())
      is SessionDropInResult.Error -> messageBus.onSessionException(ModuleException.Unknown(sessionDropInResult.reason))
      is SessionDropInResult.Finished -> messageBus.onFinished(sessionDropInResult.result)
      null -> messageBus.onSessionException(ModuleException.Unknown("DropIn result is null"))
    }
  }
}
