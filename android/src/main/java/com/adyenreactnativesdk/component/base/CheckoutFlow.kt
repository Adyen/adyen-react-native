/*
 * Copyright (c) 2026 Adyen N.V.
 *
 * This file is open source and available under the MIT license. See the LICENSE file for more info.
 */

package com.adyenreactnativesdk.component.base

import com.adyen.checkout.sessions.core.CheckoutSession
import com.adyenreactnativesdk.util.messaging.MessageBus

internal sealed class CheckoutFlow {
  open val session: CheckoutSession? get() = null

  abstract fun sendModuleError(
    bus: MessageBus,
    error: Exception,
  )

  abstract fun sendViewError(
    bus: MessageBus,
    viewId: String,
    error: Exception,
  )

  object Advanced : CheckoutFlow() {
    override fun sendModuleError(
      bus: MessageBus,
      error: Exception,
    ) = bus.onException(error)

    override fun sendViewError(
      bus: MessageBus,
      viewId: String,
      error: Exception,
    ) = bus.onViewException(viewId, error)
  }

  class Sessions(
    override val session: CheckoutSession,
  ) : CheckoutFlow() {
    override fun sendModuleError(
      bus: MessageBus,
      error: Exception,
    ) = bus.onSessionException(error)

    override fun sendViewError(
      bus: MessageBus,
      viewId: String,
      error: Exception,
    ) = sendModuleError(bus, error)
  }

  inline fun <T> select(
    advanced: () -> T,
    sessions: (CheckoutSession) -> T,
  ): T =
    when (this) {
      Advanced -> advanced()
      is Sessions -> sessions(session)
    }

  companion object {
    fun from(session: CheckoutSession?): CheckoutFlow = session?.let(::Sessions) ?: Advanced
  }
}
