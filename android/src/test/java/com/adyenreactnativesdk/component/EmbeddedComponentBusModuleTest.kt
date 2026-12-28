/*
 * Copyright (c) 2026 Adyen N.V.
 *
 * This file is open source and available under the MIT license. See the LICENSE file for more info.
 */

package com.adyenreactnativesdk.component

import com.adyenreactnativesdk.component.base.BaseModule
import com.adyenreactnativesdk.react.ComponentContract
import org.junit.After
import org.junit.Assert.assertNull
import org.junit.Assert.assertSame
import org.junit.Test
import org.mockito.kotlin.any
import org.mockito.kotlin.mock
import org.mockito.kotlin.verify

class EmbeddedComponentBusModuleTest {
  private val bus = EmbeddedComponentBusModule(null, mock())
  private val view = mock<ComponentContract>()

  @After
  fun tearDown() {
    BaseModule.currentModule = null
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
