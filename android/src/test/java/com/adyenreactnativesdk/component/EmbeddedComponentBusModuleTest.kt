/*
 * Copyright (c) 2026 Adyen N.V.
 *
 * This file is open source and available under the MIT license. See the LICENSE file for more info.
 */

package com.adyenreactnativesdk.component

import com.adyen.checkout.components.core.PaymentComponentState
import com.adyen.checkout.sessions.core.SessionPaymentResult
import com.adyenreactnativesdk.component.base.BaseModule
import com.adyenreactnativesdk.react.ComponentContract
import com.adyenreactnativesdk.react.base.ComponentAdvancedCallback
import com.adyenreactnativesdk.react.base.ComponentSessionCallback
import com.adyenreactnativesdk.react.base.PaymentAttempt
import com.adyenreactnativesdk.util.messaging.EventName
import com.adyenreactnativesdk.util.messaging.MessageBus
import com.adyenreactnativesdk.util.messaging.MockEmitter
import com.adyenreactnativesdk.util.messaging.TaggedEmitter
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.kotlin.any
import org.mockito.kotlin.mock
import org.mockito.kotlin.times
import org.mockito.kotlin.verify
import org.mockito.kotlin.verifyNoInteractions
import org.mockito.kotlin.whenever
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class EmbeddedComponentBusModuleTest {
  private val emitter = MockEmitter()
  private val bus = EmbeddedComponentBusModule(null, MessageBus(emitter))
  private val view = mock<ComponentContract>()

  @After
  fun tearDown() {
    BaseModule.currentModule = null
    BaseModule.session = null
  }

  @Test
  fun submitRoutesToOnlyTheRequestedView() {
    val other = mock<ComponentContract>()
    bus.register("card", view)
    bus.register("other", other)
    bus.submit("card")
    verify(view).onSubmit()
    verifyNoInteractions(other)
    bus.submit("missing")
    assertEquals("missing", (emitter.events.single().payload as JSONObject).getString("viewId"))
  }

  @Test
  fun externalSubmitAllowsValidationAndReservesValidInputUntilRetry() {
    val attempt = PaymentAttempt()
    val callback = ComponentSessionCallback<PaymentComponentState<*>>(MessageBus(emitter), attempt) {}
    val state = mock<PaymentComponentState<*>>()
    callback.onStateChanged(state)
    assertTrue(attempt.requestSubmit())
    assertTrue(attempt.requestSubmit())

    whenever(state.isInputValid).thenReturn(true)
    callback.onStateChanged(state)
    assertTrue(attempt.requestSubmit())
    assertFalse(attempt.requestSubmit())
    assertFalse(callback.onSubmit(state))
    assertFalse(attempt.requestSubmit())
    assertTrue(attempt.retry())
    assertTrue(attempt.requestSubmit())
    attempt.finish()
    assertFalse(attempt.requestSubmit())
  }

  @Test
  fun submissionNotificationsOnlyReportChangesInReadinessForTheOriginatingView() {
    val messages = MessageBus(TaggedEmitter(emitter, "card"))
    val attempt = PaymentAttempt(messages::onSubmissionStateChange)
    attempt.requestSubmit()
    assertTrue(emitter.events.isEmpty())
    attempt.updateInput(true)
    attempt.requestSubmit()
    attempt.requestSubmit()
    attempt.tryStart()
    attempt.retry()
    attempt.tryStart()
    attempt.finish()

    assertTrue(bus.supportedEvents().contains("didChangeSubmissionStateCallback"))
    val states =
      emitter.events.map {
        assertEquals("didChangeSubmissionStateCallback", it.eventName.value)
        val body = it.payload as JSONObject
        assertEquals(2, body.length())
        assertEquals("card", body.getString("viewId"))
        body.getBoolean("isSubmitting")
      }
    assertEquals(listOf(true, false, true), states)
  }

  @Test
  fun invalidInputCancelsPreparationButNotAnAcceptedPayment() {
    val attempt = PaymentAttempt()
    attempt.updateInput(true)
    assertTrue(attempt.requestSubmit())
    attempt.updateInput(false)
    assertTrue(attempt.requestSubmit())
    attempt.updateInput(true)
    assertTrue(attempt.requestSubmit())
    assertTrue(attempt.tryStart())
    attempt.updateInput(false)
    assertFalse(attempt.requestSubmit())
  }

  @Test
  fun sessionSubmissionStaysNativeAndTagsTheOutcomeForMerchantRetry() {
    val attempt = PaymentAttempt()
    val messages = MessageBus(TaggedEmitter(emitter, "card"))
    val callback = ComponentSessionCallback<PaymentComponentState<*>>(messages, attempt) {}
    val state = mock<PaymentComponentState<*>>()

    assertFalse(callback.onSubmit(state))
    assertFalse(attempt.tryStart())
    assertTrue(emitter.events.isEmpty())
    callback.onFinished(
      SessionPaymentResult(
        sessionId = "session",
        sessionData = "data",
        sessionResult = "result",
        resultCode = "Refused",
        order = null,
      ),
    )

    val event = emitter.events.single()
    assertEquals(EventName.COMPLETE_SESSION, event.eventName)
    assertEquals("card", (event.payload as JSONObject).getString("viewId"))
    assertTrue(attempt.retry())
    assertFalse(callback.onSubmit(state))
    assertFalse(attempt.tryStart())
  }

  @Test
  fun advancedSubmissionAcceptsOneAttemptUntilMerchantRetries() {
    val messages = mock<MessageBus>()
    val attempt = PaymentAttempt()
    val callback = ComponentAdvancedCallback<PaymentComponentState<*>>(messages, attempt)
    val state = mock<PaymentComponentState<*>>()

    whenever(state.isInputValid).thenReturn(true)
    callback.onStateChanged(state)
    assertTrue(attempt.requestSubmit())
    assertFalse(attempt.requestSubmit())
    callback.onSubmit(state)
    callback.onSubmit(state)
    verify(messages).onSubmit(state, null)

    assertTrue(attempt.retry())
    callback.onSubmit(state)
    verify(messages, times(2)).onSubmit(state, null)

    attempt.finish()
    assertFalse(attempt.retry())
    callback.onSubmit(state)
    verify(messages, times(2)).onSubmit(state, null)
  }

  @Test
  fun failedAttemptKeepsViewRegisteredUntilSuccess() {
    bus.register("card", view)
    bus.hide("card", false, null)
    verify(view).onPaymentResult(false)
    bus.confirm("card", false, null)
    verify(view).onAddressLookupResult(any())

    bus.hide("card", true, null)
    verify(view).onPaymentResult(true)
    bus.handle("card", null)
    assertEquals("noConsumer", (emitter.events.single().payload as JSONObject).getString("errorCode"))
  }

  @Test
  fun missingActionTargetPreservesTheReleasedCodeAndTagsTheView() {
    bus.handle("missing", null)

    val event = emitter.events.single()
    assertEquals(EventName.ERROR, event.eventName)
    val body = event.payload as JSONObject
    assertEquals("missing", body.getString("viewId"))
    assertEquals("noConsumer", body.getString("errorCode"))
  }

  @Test
  fun invalidActionReportsTheRegisteredView() {
    bus.register("card", view)
    bus.handle("card", null)

    val event = emitter.events.single()
    assertEquals(EventName.ERROR, event.eventName)
    assertEquals("card", (event.payload as JSONObject).getString("viewId"))
    verifyNoInteractions(view)
  }

  @Test
  fun sessionCommandErrorsStillReachTheSessionHandler() {
    BaseModule.session = mock()
    bus.handle("missing", null)

    assertEquals(EventName.SESSION_ERROR, emitter.errors.single().eventName)
    assertTrue(emitter.events.isEmpty())
  }

  @Test
  fun lateAddressRepliesDoNotFailTheActiveSession() {
    BaseModule.session = mock()
    bus.register("active", mock())
    bus.register("removed", view)
    bus.unregister("removed")
    bus.update("removed", null)
    bus.confirm("removed", false, null)

    assertTrue(emitter.errors.isEmpty())
    assertTrue(emitter.events.isEmpty())
    verifyNoInteractions(view)
  }

  @Test
  fun resubscriptionKeepsTheMountedViewAndItsCheckout() {
    BaseModule.currentModule = bus
    bus.register("card", view)
    bus.subscribe("card")
    bus.unsubscribe("card")
    bus.subscribe("card")
    bus.confirm("card", false, null)

    verify(view).onAddressLookupResult(any())
    assertSame(bus, BaseModule.currentModule)
    bus.unsubscribe("card")
    assertSame(bus, BaseModule.currentModule)
    bus.unregister("card")
    assertNull(BaseModule.currentModule)
  }

  @Test
  fun sameViewIdInDifferentReactContextsRoutesToItsOwnConsumer() {
    val otherBus = EmbeddedComponentBusModule(null, mock())
    val otherView = mock<ComponentContract>()
    bus.register("card", view)
    otherBus.register("card", otherView)
    bus.confirm("card", false, null)
    otherBus.confirm("card", false, null)

    verify(view).onAddressLookupResult(any())
    verify(otherView).onAddressLookupResult(any())
  }

  @Test
  fun disposalBeforeUnsubscriptionWaitsForTheFinalListener() {
    BaseModule.currentModule = bus
    bus.register("card", view)
    bus.subscribe("card")
    bus.unregister("card")
    assertSame(bus, BaseModule.currentModule)
    bus.unsubscribe("card")
    assertNull(BaseModule.currentModule)
  }
}
