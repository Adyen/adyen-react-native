/*
 * Copyright (c) 2026 Adyen N.V.
 *
 * This file is open source and available under the MIT license. See the LICENSE file for more info.
 */

package com.adyenreactnativesdk.component.dropin

import com.adyen.checkout.dropin.DropInResult
import com.adyen.checkout.dropin.SessionDropInResult
import com.adyen.checkout.sessions.core.SessionPaymentResult
import com.adyenreactnativesdk.component.base.ModuleException
import com.adyenreactnativesdk.util.messaging.EventName
import com.adyenreactnativesdk.util.messaging.MessageBus
import com.adyenreactnativesdk.util.messaging.MockEmitter
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test

class DropInCallbackHandlerTest {
  private var closedCount = 0
  private var isHiddenByApp = false
  private lateinit var mockEmitter: MockEmitter
  private lateinit var sut: DropInCallbackHandler

  private val sessionPaymentResult =
    SessionPaymentResult(
      sessionId = "session123",
      sessionData = "data",
      sessionResult = "result",
      resultCode = "Authorised",
      order = null,
    )

  @Before
  fun setUp() {
    closedCount = 0
    isHiddenByApp = false
    mockEmitter = MockEmitter()
    val messageBus = MessageBus(mockEmitter)
    sut =
      DropInCallbackHandler(
        onDropInClosed = { closedCount++ },
        isHiddenByApp = { isHiddenByApp },
      ) { messageBus }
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

  @Test
  fun `finished advanced result sends COMPLETE_VOUCHER event`() {
    // WHEN
    sut.onDropInResult(DropInResult.Finished("finish_with_action"))

    // THEN
    assertEquals(1, mockEmitter.events.size)
    assertEquals(EventName.COMPLETE_VOUCHER, mockEmitter.events[0].eventName)
    val payload = mockEmitter.events[0].payload as JSONObject
    assertEquals("PresentToShopper", payload.getString("resultCode"))
  }

  @Test
  fun `cancelled advanced result sends ERROR event`() {
    // WHEN
    sut.onDropInResult(DropInResult.CancelledByUser())

    // THEN
    assertEquals(1, mockEmitter.errors.size)
    assertEquals(EventName.ERROR, mockEmitter.errors[0].eventName)
    assertTrue(mockEmitter.errors[0].error is ModuleException.Canceled)
  }

  @Test
  fun `finished session result sends COMPLETE_SESSION event`() {
    // WHEN
    sut.onDropInResult(SessionDropInResult.Finished(sessionPaymentResult))

    // THEN
    assertEquals(1, mockEmitter.events.size)
    assertEquals(EventName.COMPLETE_SESSION, mockEmitter.events[0].eventName)
  }

  @Test
  fun `finished advanced result after hide sends no event`() {
    // GIVEN
    isHiddenByApp = true

    // WHEN
    sut.onDropInResult(DropInResult.Finished("Authorised"))

    // THEN
    assertTrue(mockEmitter.events.isEmpty())
    assertTrue(mockEmitter.errors.isEmpty())
    assertEquals(1, closedCount)
  }

  @Test
  fun `failed advanced result after hide sends no event`() {
    // GIVEN
    isHiddenByApp = true

    // WHEN
    sut.onDropInResult(DropInResult.Error("Refused"))

    // THEN
    assertTrue(mockEmitter.events.isEmpty())
    assertTrue(mockEmitter.errors.isEmpty())
    assertEquals(1, closedCount)
  }

  @Test
  fun `finished session result after hide sends COMPLETE_SESSION event`() {
    // GIVEN
    isHiddenByApp = true

    // WHEN
    sut.onDropInResult(SessionDropInResult.Finished(sessionPaymentResult))

    // THEN
    assertEquals(EventName.COMPLETE_SESSION, mockEmitter.events.single().eventName)
    assertTrue(mockEmitter.errors.isEmpty())
    assertEquals(1, closedCount)
  }

  @Test
  fun `failed session result after hide sends SESSION_ERROR event`() {
    // GIVEN
    isHiddenByApp = true

    // WHEN
    sut.onDropInResult(SessionDropInResult.Error("reason"))

    // THEN
    assertTrue(mockEmitter.events.isEmpty())
    assertEquals(EventName.SESSION_ERROR, mockEmitter.errors.single().eventName)
    assertEquals(1, closedCount)
  }
}
