/*
 * Copyright (c) 2026 Adyen N.V.
 *
 * This file is open source and available under the MIT license. See the LICENSE file for more info.
 */

package com.adyenreactnativesdk.react.base

internal class PaymentAttempt(
  private val onSubmissionStateChange: (Boolean) -> Unit = {},
) {
  private enum class State { READY, PREPARING, SUBMITTING, FINISHED }

  private var state = State.READY
    set(value) {
      val wasReady = field == State.READY
      field = value
      if (value != State.FINISHED && wasReady != (value == State.READY)) {
        onSubmissionStateChange(value != State.READY)
      }
    }

  private var inputValid = false

  @Synchronized
  fun updateInput(valid: Boolean) {
    inputValid = valid
    if (!valid && state == State.PREPARING) state = State.READY
  }

  @Synchronized
  fun requestSubmit(): Boolean {
    if (state != State.READY) return false
    if (inputValid) state = State.PREPARING
    return true
  }

  @Synchronized
  fun tryStart(): Boolean {
    if (state != State.READY && state != State.PREPARING) return false
    state = State.SUBMITTING
    return true
  }

  @Synchronized
  fun retry(): Boolean {
    if (state != State.SUBMITTING && state != State.PREPARING) return false
    state = State.READY
    return true
  }

  @Synchronized
  fun finish() {
    state = State.FINISHED
  }
}
