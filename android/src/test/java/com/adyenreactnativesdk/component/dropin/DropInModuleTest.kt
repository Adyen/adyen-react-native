/*
 * Copyright (c) 2026 Adyen N.V.
 *
 * This file is open source and available under the MIT license. See the LICENSE file for more info.
 */

package com.adyenreactnativesdk.component.dropin

import android.os.Looper
import androidx.activity.result.ActivityResultCallback
import androidx.activity.result.ActivityResultCaller
import com.adyen.checkout.dropin.DropInResult
import com.adyen.checkout.dropin.DropInResultContract
import com.adyen.checkout.dropin.SessionDropInResult
import com.adyen.checkout.dropin.SessionDropInResultContract
import com.adyenreactnativesdk.component.base.BaseModule
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import org.junit.After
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

  private lateinit var advancedCallback: ActivityResultCallback<DropInResult?>
  private lateinit var sessionCallback: ActivityResultCallback<SessionDropInResult?>

  @Before
  fun setUp() {
    BaseModule.currentModule = null
    DropInModule.register(resultCaller())
  }

  @After
  fun tearDown() {
    DropInModule.finishRunningTask()
    DropInModule.isInitialized = false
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
