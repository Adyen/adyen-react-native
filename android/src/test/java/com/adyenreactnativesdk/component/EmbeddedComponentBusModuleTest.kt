/*
 * Copyright (c) 2026 Adyen N.V.
 *
 * This file is open source and available under the MIT license. See the LICENSE file for more info.
 */

package com.adyenreactnativesdk.component

import com.adyen.checkout.components.core.PaymentComponentState
import com.adyenreactnativesdk.component.base.BaseModule
import com.adyenreactnativesdk.react.ComponentContract
import com.adyenreactnativesdk.react.base.ComponentAdvancedCallback
import com.adyenreactnativesdk.react.base.ComponentSessionCallback
import com.adyenreactnativesdk.util.messaging.EventName
import com.adyenreactnativesdk.util.messaging.MessageBus
import com.adyenreactnativesdk.util.messaging.MessageBusEmitter
import com.adyenreactnativesdk.util.messaging.TaggedEmitter
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.mockito.Mockito.mock
import org.mockito.Mockito.times
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoMoreInteractions
import org.mockito.kotlin.argumentCaptor
import org.mockito.kotlin.eq
import org.mockito.kotlin.inOrder

class EmbeddedComponentBusModuleTest {
  private val emitter = mock(MessageBusEmitter::class.java)
  private val consumer = mock(ComponentContract::class.java)
  private val sut = EmbeddedComponentBusModule(context = null, emitter)

  @After
  fun tearDown() {
    BaseModule.currentModule = null
  }

  @Test
  fun advancedSubmitSignalsStartBeforeForwardingPaymentData() {
    val bus = mock(MessageBus::class.java)
    val state = mock(PaymentComponentState::class.java)
    val callback = ComponentAdvancedCallback<PaymentComponentState<*>>(bus)

    callback.onSubmit(state)

    inOrder(bus) {
      verify(bus).onSubmitStarted()
      verify(bus).onSubmit(state, null)
    }
  }

  @Test
  fun sessionSubmitSignalsOnlyTheViewIdWithoutTakingOverPayment() {
    val bus = MessageBus(TaggedEmitter(emitter, VIEW_ID))
    val callback = ComponentSessionCallback<PaymentComponentState<*>>(bus) {}

    assertFalse(callback.onSubmit(mock(PaymentComponentState::class.java)))

    val event = argumentCaptor<EventName>()
    val body = argumentCaptor<JSONObject>()
    verify(emitter).sendEvent(event.capture(), body.capture())
    verifyNoMoreInteractions(emitter)
    assertEquals("didStartSubmitCallback", event.firstValue.value)
    assertTrue(sut.supportedEvents().contains(event.firstValue.value))
    assertEquals(1, body.firstValue.length())
    assertEquals(VIEW_ID, body.firstValue.getString("viewId"))
  }

  @Test
  fun resubscribingPreservesMountedConsumerUntilDisposal() {
    BaseModule.currentModule = sut
    sut.register(VIEW_ID, consumer)
    sut.subscribe(VIEW_ID)
    sut.unsubscribe(VIEW_ID)
    sut.subscribe(VIEW_ID)
    sut.submit(VIEW_ID)

    verify(consumer).onSubmit()
    assertSame(sut, BaseModule.currentModule)
    sut.unsubscribe(VIEW_ID)
    sut.unregister(VIEW_ID)
    assertNull(BaseModule.currentModule)
  }

  @Test
  fun disposingBeforeUnsubscribeCleansUpAfterLastSubscription() {
    BaseModule.currentModule = sut
    sut.register(VIEW_ID, consumer)
    sut.subscribe(VIEW_ID)
    sut.unregister(VIEW_ID)
    assertSame(sut, BaseModule.currentModule)
    sut.unsubscribe(VIEW_ID)
    assertNull(BaseModule.currentModule)
  }

  @Test
  fun missingConsumerErrorIncludesViewId() {
    sut.submit(VIEW_ID)
    sut.handle("action", null)
    sut.update("lookup", null)
    sut.confirm("confirm", true, null)

    val body = argumentCaptor<JSONObject>()
    verify(emitter, times(4)).sendEvent(eq(EventName.ERROR), body.capture())
    assertEquals(listOf(VIEW_ID, "action", "lookup", "confirm"), body.allValues.map { it.getString("viewId") })
    assertTrue(body.allValues.all { it.getString("errorCode") == "componentNotRegistered" })
  }

  @Test
  fun submitRoutesToRegisteredConsumer() {
    sut.register(VIEW_ID, consumer)

    sut.submit(VIEW_ID)

    verify(consumer, times(1)).onSubmit()
  }

  @Test
  fun hideFailureStopsLoadingWithoutUnregisteringConsumer() {
    sut.register(VIEW_ID, consumer)

    sut.hide(VIEW_ID, success = false, message = null)

    verify(consumer, times(1)).onStopLoading()
    sut.submit(VIEW_ID)
    verify(consumer, times(1)).onSubmit()
  }

  companion object {
    private const val VIEW_ID = "card-view"
  }
}
