/*
 * Copyright (c) 2026 Adyen N.V.
 *
 * This file is open source and available under the MIT license. See the LICENSE file for more info.
 */

package com.adyenreactnativesdk.component.dropin

import com.adyen.checkout.dropin.DropInResult
import com.adyen.checkout.dropin.SessionDropInResult
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test

class DropInCallbackHandlerTest {
  private var closedCount = 0
  private lateinit var sut: DropInCallbackHandler

  @Before
  fun setUp() {
    closedCount = 0
    sut = DropInCallbackHandler(onDropInClosed = { closedCount++ }) { null }
  }

  @Test
  fun `cancelled advanced result reports Drop-in closed`() {
    // WHEN
    sut.onDropInResult(DropInResult.CancelledByUser())

    // THEN
    assertEquals(1, closedCount)
  }

  @Test
  fun `failed advanced result reports Drop-in closed`() {
    // WHEN
    sut.onDropInResult(DropInResult.Error("reason"))

    // THEN
    assertEquals(1, closedCount)
  }

  @Test
  fun `finished advanced result reports Drop-in closed`() {
    // WHEN
    sut.onDropInResult(DropInResult.Finished("result"))

    // THEN
    assertEquals(1, closedCount)
  }

  @Test
  fun `missing advanced result reports Drop-in closed`() {
    // GIVEN
    val result: DropInResult? = null

    // WHEN
    sut.onDropInResult(result)

    // THEN
    assertEquals(1, closedCount)
  }

  @Test
  fun `cancelled session result reports Drop-in closed`() {
    // WHEN
    sut.onDropInResult(SessionDropInResult.CancelledByUser())

    // THEN
    assertEquals(1, closedCount)
  }

  @Test
  fun `missing session result reports Drop-in closed`() {
    // GIVEN
    val result: SessionDropInResult? = null

    // WHEN
    sut.onDropInResult(result)

    // THEN
    assertEquals(1, closedCount)
  }
}
