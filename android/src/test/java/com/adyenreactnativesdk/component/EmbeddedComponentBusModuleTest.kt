/*
 * Copyright (c) 2026 Adyen N.V.
 *
 * This file is open source and available under the MIT license. See the LICENSE file for more info.
 */

package com.adyenreactnativesdk.component

import com.adyen.checkout.components.core.action.RedirectAction
import com.adyen.checkout.core.Environment
import com.adyen.checkout.sessions.core.CheckoutSession
import com.adyen.checkout.sessions.core.SessionSetupResponse
import com.adyenreactnativesdk.component.base.BaseModule
import com.adyenreactnativesdk.component.base.CheckoutFlow
import com.adyenreactnativesdk.react.ComponentContract
import com.adyenreactnativesdk.util.messaging.EventName
import com.adyenreactnativesdk.util.messaging.MessageBus
import com.adyenreactnativesdk.util.messaging.MockEmitter
import com.facebook.react.bridge.JavaOnlyMap
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.kotlin.any
import org.mockito.kotlin.argThat
import org.mockito.kotlin.mock
import org.mockito.kotlin.verify
import org.mockito.kotlin.verifyNoInteractions
import org.robolectric.RobolectricTestRunner

@RunWith(RobolectricTestRunner::class)
class EmbeddedComponentBusModuleTest {
  private val emitter = MockEmitter()
  private val bus = EmbeddedComponentBusModule(null, MessageBus(emitter))
  private val view = mock<ComponentContract>()

  @After
  fun tearDown() {
    BaseModule.currentModule = null
    BaseModule.checkoutFlow = CheckoutFlow.Advanced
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
    BaseModule.checkoutFlow = CheckoutFlow.Sessions(mock())
    bus.handle("missing", null)

    assertEquals(EventName.SESSION_ERROR, emitter.errors.single().eventName)
    assertTrue(emitter.events.isEmpty())
  }

  @Test
  fun viewErrorKeepsItsSelectedSessionFlowIfCheckoutIsCleanedUpBeforeDelivery() {
    BaseModule.checkoutFlow = CheckoutFlow.Sessions(checkoutSession())
    val flowAtError = BaseModule.checkoutFlow
    val messageBus = MessageBus(emitter)
    val error = IllegalStateException("view command failed")

    SessionHelperModule(null, messageBus).hide(true, null)
    flowAtError.sendViewError(messageBus, "card", error)

    assertEquals(EventName.SESSION_ERROR, emitter.errors.single().eventName)
    assertSame(error, emitter.errors.single().error)
    assertTrue(emitter.events.isEmpty())
  }

  @Test
  fun sessionForwardsRedirectToTheRegisteredView() {
    BaseModule.checkoutFlow = CheckoutFlow.Sessions(checkoutSession())
    bus.register("card", view)
    val url = "https://example.invalid/redirect"

    bus.handle("card", JavaOnlyMap.of("type", "redirect", "method", "GET", "url", url))

    verify(view).onAction(argThat { this is RedirectAction && this.url == url })
    assertTrue(emitter.events.isEmpty())
    assertTrue(emitter.errors.isEmpty())
  }

  @Test
  fun lateAddressRepliesDoNotFailTheActiveSession() {
    BaseModule.checkoutFlow = CheckoutFlow.Sessions(mock())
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

  @Test
  fun lastViewGoingAwayKeepsTheSessionOfTheCheckout() {
    val session = checkoutSession()
    BaseModule.checkoutFlow = CheckoutFlow.Sessions(session)
    BaseModule.currentModule = bus
    bus.register("card", view)
    bus.subscribe("card")
    bus.unsubscribe("card")
    bus.unregister("card")

    assertNull(BaseModule.currentModule)
    assertSame(session, BaseModule.checkoutFlow.session)
  }

  @Test
  fun hidingAViewKeepsTheSessionOfTheCheckout() {
    val session = checkoutSession()
    BaseModule.checkoutFlow = CheckoutFlow.Sessions(session)
    bus.register("card", view)
    bus.hide("card", true, null)

    assertSame(session, BaseModule.checkoutFlow.session)
  }

  @Test
  fun hidingTheCheckoutEndsTheSession() {
    BaseModule.checkoutFlow = CheckoutFlow.Sessions(checkoutSession())
    BaseModule.currentModule = bus
    bus.register("card", view)
    SessionHelperModule(null, mock()).hide(true, null)

    assertSame(CheckoutFlow.Advanced, BaseModule.checkoutFlow)
    assertNull(BaseModule.currentModule)
  }

  private fun checkoutSession() =
    CheckoutSession(
      SessionSetupResponse(
        id = "session_id",
        sessionData = "session_data",
        amount = null,
        expiresAt = "2026-01-01T00:00:00Z",
        paymentMethodsApiResponse = null,
        returnUrl = null,
        configuration = null,
        shopperLocale = null,
      ),
      null,
      Environment.TEST,
      "test_client_key",
    )
}
