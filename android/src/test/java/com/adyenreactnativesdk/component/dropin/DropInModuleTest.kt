/*
 * Copyright (c) 2026 Adyen N.V.
 *
 * This file is open source and available under the MIT license. See the LICENSE file for more info.
 */

package com.adyenreactnativesdk.component.dropin

import android.os.Looper
import androidx.activity.result.ActivityResultCallback
import androidx.activity.result.ActivityResultCaller
import com.adyen.checkout.dropin.BaseDropInServiceContract
import com.adyen.checkout.dropin.DropInResult
import com.adyen.checkout.dropin.DropInResultContract
import com.adyen.checkout.dropin.DropInServiceResult
import com.adyen.checkout.dropin.SessionDropInResult
import com.adyen.checkout.dropin.SessionDropInResultContract
import com.adyen.checkout.sessions.core.SessionPaymentResult
import com.adyenreactnativesdk.AdyenPaymentPackage
import com.adyenreactnativesdk.component.base.BaseModule
import com.adyenreactnativesdk.component.base.CheckoutFlow
import com.adyenreactnativesdk.component.base.ModuleException
import com.adyenreactnativesdk.util.messaging.EventName
import com.adyenreactnativesdk.util.messaging.MessageBus
import com.adyenreactnativesdk.util.messaging.MockEmitter
import com.facebook.react.bridge.JavaOnlyMap
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.mockito.kotlin.any
import org.mockito.kotlin.doAnswer
import org.mockito.kotlin.doReturn
import org.mockito.kotlin.inOrder
import org.mockito.kotlin.mock
import org.mockito.kotlin.never
import org.mockito.kotlin.times
import org.mockito.kotlin.verify
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf

@RunWith(RobolectricTestRunner::class)
class DropInModuleTest {
  private val config = mock<HeadlessJsTaskConfig>()
  private val context = mock<HeadlessJsTaskContext> { on { startTask(any()) } doReturn TASK_ID }

  private val emitter = MockEmitter()
  private val module = DropInModule(null, MessageBus(emitter))

  private val sessionPaymentResult =
    SessionPaymentResult(
      sessionId = "session123",
      sessionData = "data",
      sessionResult = "result",
      resultCode = "Authorised",
      order = null,
    )

  private lateinit var advancedCallback: ActivityResultCallback<DropInResult?>
  private lateinit var sessionCallback: ActivityResultCallback<SessionDropInResult?>

  @Before
  fun setUp() {
    BaseModule.currentModule = null
    injectMessageBus(MessageBus(emitter))
    DropInModule.advancedService = mock()
    DropInModule.register(resultCaller())
  }

  @After
  fun tearDown() {
    DropInModule.finishRunningTask()
    DropInModule.isInitialized = false
    DropInModule.isHiddenByApp = false
    DropInModule.advancedService = null
    DropInModule.sessionService = null
    BaseModule.currentModule = null
    BaseModule.checkoutFlow = CheckoutFlow.Advanced
    injectMessageBus(null)
  }

  @Test
  fun `commands follow the current flow and only advanced hide closes the service`() {
    val advanced = mock<BaseDropInServiceContract>()
    val sessions = mock<BaseDropInServiceContract>()
    DropInModule.advancedService = advanced
    DropInModule.sessionService = sessions
    val action = JavaOnlyMap.of("type", "redirect", "method", "GET", "url", "https://example.invalid")

    BaseModule.checkoutFlow = CheckoutFlow.Sessions(mock())
    module.handle(action)
    module.hide(true, null)
    verify(sessions).sendResult(any<DropInServiceResult.Action>())
    verify(sessions, never()).sendResult(any<DropInServiceResult.Error>())

    module.handle(action)
    module.hide(true, null)
    verify(advanced).sendResult(any<DropInServiceResult.Action>())
    verify(advanced).sendResult(any<DropInServiceResult.Error>())
    assertTrue(emitter.errors.isEmpty())
  }

  @Test
  fun `missing listener error identifies the current flow`() {
    val action = JavaOnlyMap.of("type", "redirect", "method", "GET", "url", "https://example.invalid")
    DropInModule.advancedService = null
    module.handle(action)
    BaseModule.checkoutFlow = CheckoutFlow.Sessions(mock())
    module.handle(action)
    assertEquals(listOf(EventName.ERROR, EventName.SESSION_ERROR), emitter.errors.map { it.eventName })
    assertEquals(
      listOf("No DropInService registered for: advanced", "No DropInService registered for: session"),
      emitter.errors.map { it.error.message },
    )
  }

  @Test
  fun `finishing ends the started task`() {
    // GIVEN
    DropInModule.startTask(context, config)

    // WHEN
    DropInModule.finishRunningTask()

    // THEN
    verify(context).finishTask(TASK_ID)
  }

  @Test
  fun `finishing twice ends the task once`() {
    // GIVEN
    DropInModule.startTask(context, config)

    // WHEN
    DropInModule.finishRunningTask()
    DropInModule.finishRunningTask()

    // THEN
    verify(context, times(1)).finishTask(TASK_ID)
  }

  @Test
  fun `starting again ends the previous task first`() {
    // GIVEN
    val nextContext = mock<HeadlessJsTaskContext> { on { startTask(any()) } doReturn TASK_ID + 1 }
    DropInModule.startTask(context, config)

    // WHEN
    DropInModule.startTask(nextContext, config)

    // THEN
    inOrder(context, nextContext) {
      verify(context).finishTask(TASK_ID)
      verify(nextContext).startTask(config)
    }
    verify(nextContext, never()).finishTask(any())
  }

  @Test
  fun `advanced result ends the task when no module is active`() {
    // GIVEN
    DropInModule.startTask(context, config)

    // WHEN
    advancedCallback.onActivityResult(DropInResult.CancelledByUser())
    shadowOf(Looper.getMainLooper()).idle()

    // THEN
    verify(context).finishTask(TASK_ID)
  }

  @Test
  fun `session result ends the task when no module is active`() {
    // GIVEN
    DropInModule.startTask(context, config)

    // WHEN
    sessionCallback.onActivityResult(SessionDropInResult.CancelledByUser())
    shadowOf(Looper.getMainLooper()).idle()

    // THEN
    verify(context).finishTask(TASK_ID)
  }

  @Test
  fun `advanced result reaches the app when no module is active`() {
    // WHEN
    advancedCallback.onActivityResult(DropInResult.CancelledByUser())

    // THEN
    assertEquals(EventName.ERROR, emitter.errors.single().eventName)
    assertTrue(emitter.errors.single().error is ModuleException.Canceled)
  }

  @Test
  fun `session result reaches the app when no module is active`() {
    // WHEN
    sessionCallback.onActivityResult(SessionDropInResult.CancelledByUser())

    // THEN
    assertEquals(EventName.SESSION_ERROR, emitter.errors.single().eventName)
    assertTrue(emitter.errors.single().error is ModuleException.Canceled)
  }

  @Test
  fun `advanced result after hide sends no event`() {
    // GIVEN
    module.hide(true, null)

    // WHEN
    advancedCallback.onActivityResult(DropInResult.Finished("Authorised"))

    // THEN
    assertTrue(emitter.events.isEmpty())
    assertTrue(emitter.errors.isEmpty())
  }

  @Test
  fun `session result after hide reaches the app`() {
    // GIVEN
    BaseModule.checkoutFlow = CheckoutFlow.Sessions(mock())
    module.hide(true, null)

    // WHEN
    sessionCallback.onActivityResult(SessionDropInResult.Finished(sessionPaymentResult))

    // THEN
    assertEquals(EventName.COMPLETE_SESSION, emitter.events.single().eventName)
    assertTrue(emitter.errors.isEmpty())
  }

  @Test
  fun `advanced result reaches the app when Drop-in was opened again after hide`() {
    // GIVEN
    module.hide(true, null)
    // Invalid input is enough: `open` forgets the earlier `hide` before it reads its arguments.
    module.open(null, mock())
    emitter.clear()

    // WHEN
    advancedCallback.onActivityResult(DropInResult.CancelledByUser())

    // THEN
    assertTrue(emitter.errors.single().error is ModuleException.Canceled)
  }

  /**
   * Injects [bus] into [AdyenPaymentPackage]'s companion-object backing field via reflection.
   * The `@Volatile private var _messageBus` compiles to a static field on the outer JVM class.
   */
  private fun injectMessageBus(bus: MessageBus?) {
    val field = AdyenPaymentPackage::class.java.getDeclaredField("_messageBus")
    field.isAccessible = true
    field.set(null, bus)
  }

  private fun resultCaller(): ActivityResultCaller =
    mock {
      on { registerForActivityResult(any<DropInResultContract>(), any()) } doAnswer {
        advancedCallback = it.getArgument(1)
        mock()
      }
      on { registerForActivityResult(any<SessionDropInResultContract>(), any()) } doAnswer {
        sessionCallback = it.getArgument(1)
        mock()
      }
    }

  private companion object {
    const val TASK_ID = 7
  }
}
