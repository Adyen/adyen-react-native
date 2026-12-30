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

  object Advanced : CheckoutFlow()

  class Sessions(
    override val session: CheckoutSession,
  ) : CheckoutFlow()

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

  fun sendError(
    bus: MessageBus,
    error: Exception,
  ) = select(advanced = { bus.onException(error) }, sessions = { bus.onSessionException(error) })
}
