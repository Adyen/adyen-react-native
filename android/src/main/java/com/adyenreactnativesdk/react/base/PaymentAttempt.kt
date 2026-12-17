/*
 * Copyright (c) 2026 Adyen N.V.
 *
 * This file is open source and available under the MIT license. See the LICENSE file for more info.
 */

package com.adyenreactnativesdk.react.base

import java.util.concurrent.atomic.AtomicReference

internal class PaymentAttempt {
  private enum class State { READY, SUBMITTING, FINISHED }

  private val state = AtomicReference(State.READY)

  fun tryStart(): Boolean = state.compareAndSet(State.READY, State.SUBMITTING)

  fun retry(): Boolean = state.compareAndSet(State.SUBMITTING, State.READY)

  fun finish() {
    state.set(State.FINISHED)
  }
}
