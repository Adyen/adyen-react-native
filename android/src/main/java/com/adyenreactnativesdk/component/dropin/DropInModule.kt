/*
 * Copyright (c) 2021 Adyen N.V.
 *
 * This file is open source and available under the MIT license. See the LICENSE file for more info.
 */

package com.adyenreactnativesdk.component.dropin

import android.util.Log
import androidx.activity.result.ActivityResultCaller
import androidx.activity.result.ActivityResultLauncher
import com.adyen.checkout.components.core.BalanceResult
import com.adyen.checkout.components.core.CheckoutConfiguration
import com.adyen.checkout.components.core.OrderResponse
import com.adyen.checkout.components.core.PaymentMethodsApiResponse
import com.adyen.checkout.dropin.AddressLookupDropInServiceResult
import com.adyen.checkout.dropin.BalanceDropInServiceResult
import com.adyen.checkout.dropin.BaseDropInServiceContract
import com.adyen.checkout.dropin.DropIn
import com.adyen.checkout.dropin.DropIn.startPayment
import com.adyen.checkout.dropin.DropInCallback
import com.adyen.checkout.dropin.DropInServiceResult
import com.adyen.checkout.dropin.ErrorDialog
import com.adyen.checkout.dropin.OrderDropInServiceResult
import com.adyen.checkout.dropin.RecurringDropInServiceResult
import com.adyen.checkout.dropin.SessionDropInCallback
import com.adyen.checkout.dropin.internal.ui.model.DropInResultContractParams
import com.adyen.checkout.dropin.internal.ui.model.SessionDropInResultContractParams
import com.adyen.checkout.redirect.RedirectComponent
import com.adyenreactnativesdk.AdyenPaymentPackage
import com.adyenreactnativesdk.component.base.BaseAddressModule
import com.adyenreactnativesdk.component.base.CheckoutFlow
import com.adyenreactnativesdk.component.base.ModuleException
import com.adyenreactnativesdk.configuration.CheckoutConfigurationFactory
import com.adyenreactnativesdk.util.AdyenConstants
import com.adyenreactnativesdk.util.ReactNativeJson
import com.adyenreactnativesdk.util.messaging.EventName
import com.adyenreactnativesdk.util.messaging.MessageBus
import com.adyenreactnativesdk.util.messaging.cardEvents
import com.adyenreactnativesdk.util.messaging.dropInEvents
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.UiThreadUtil
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import com.facebook.react.jstasks.HeadlessJsTaskContext
import java.lang.ref.WeakReference

class DropInModule(
  reactContext: ReactApplicationContext?,
  messageBus: MessageBus,
) : BaseAddressModule(reactContext, messageBus) {
  private val integration: String
    get() = checkoutFlow.select(advanced = { "advanced" }, sessions = { "session" })

  private val service: BaseDropInServiceContract
    get() =
      checkoutFlow.select(advanced = { advancedService }, sessions = { sessionService })
        ?: throw ModuleException.NoModuleListener(integration)

  override fun getConstants(): MutableMap<String, Any> = mutableMapOf("supportedEvents" to supportedEvents())

  @ReactMethod
  fun addListener(eventName: String?) { // No JS events expected
  }

  @ReactMethod
  fun removeListeners(count: Int?) { // No JS events expected
  }

  @ReactMethod
  fun getReturnURL(promise: Promise) {
    promise.resolve(RedirectComponent.getReturnUrl(reactApplicationContext))
  }

  override fun getName(): String = COMPONENT_NAME

  override fun supportedEvents(): List<String> = super.supportedEvents() + EventName.cardEvents() + EventName.dropInEvents()

  @ReactMethod
  fun open(
    paymentMethodsData: ReadableMap?,
    configuration: ReadableMap,
  ) {
    isHiddenByApp = false
    if (!isInitialized) {
      return sendError(ModuleException.NoActivity())
    }
    val checkoutConfiguration: CheckoutConfiguration
    val paymentMethodsResponse: PaymentMethodsApiResponse
    try {
      paymentMethodsResponse = getPaymentMethodsApiResponse(paymentMethodsData)
      checkoutConfiguration = CheckoutConfigurationFactory.get(configuration)
    } catch (e: java.lang.Exception) {
      return sendError(e)
    }

    val flow = checkoutFlow
    currentModule = this
    startBackgroundService()
    flow.select(
      advanced = {
        startPayment(
          reactApplicationContext,
          dropInLauncher,
          paymentMethodsResponse,
          checkoutConfiguration,
          AdvancedCheckoutService::class.java,
        )
      },
      sessions = { session ->
        startPayment(reactApplicationContext, dropInSessionLauncher, session, checkoutConfiguration, SessionCheckoutService::class.java)
      },
    )
  }

  @ReactMethod
  fun handle(actionMap: ReadableMap?) {
    try {
      val action = parseActionFromMap(actionMap)
      service.sendResult(DropInServiceResult.Action(action))
    } catch (e: Exception) {
      sendError(e)
    }
  }

  @ReactMethod
  override fun hide(
    success: Boolean,
    message: ReadableMap?,
  ) {
    isHiddenByApp = true
    if (checkoutFlow === CheckoutFlow.Advanced) {
      proxyHideDropInCommand(success, message)
    }

    cleanup()
    stopBackgroundService()
  }

  @ReactMethod
  fun update(array: ReadableArray?) {
    service.sendAddressLookupResult(AddressLookupDropInServiceResult.LookupResult(parseAddressOptions(array)))
  }

  @ReactMethod
  fun confirm(
    success: Boolean,
    address: ReadableMap?,
  ) {
    val result =
      if (success) {
        try {
          AddressLookupDropInServiceResult.LookupComplete(parseLookupAddress(address))
        } catch (e: Exception) {
          AddressLookupDropInServiceResult.Error(ErrorDialog(message = e.localizedMessage), null, false)
        }
      } else {
        val error = address?.getString("message")?.let { ErrorDialog(message = it) }
        AddressLookupDropInServiceResult.Error(error, null, false)
      }
    service.sendAddressLookupResult(result)
  }

  @ReactMethod
  fun removeStored(success: Boolean) {
    val id = storedPaymentMethodID
    if (id == null) {
      Log.w(TAG, "No stored payment method was marked for removal")
      return
    }

    val result =
      when {
        success -> {
          RecurringDropInServiceResult.PaymentMethodRemoved(id)
        }

        else -> {
          RecurringDropInServiceResult.Error(null, null, false)
        }
      }
    service.sendRecurringResult(result)
    storedPaymentMethodID = null
  }

  @ReactMethod
  fun provideBalance(
    success: Boolean,
    balance: ReadableMap?,
    error: ReadableMap?,
  ) {
    val result =
      if (success) {
        val jsonObject = ReactNativeJson.convertMapToJson(balance)
        val balanceResult = BalanceResult.SERIALIZER.deserialize(jsonObject)
        BalanceDropInServiceResult.Balance(balanceResult)
      } else {
        val message = error?.getString(AdyenConstants.PARAMETER_MESSAGE)
        BalanceDropInServiceResult.Error(null, message, true)
      }
    service.sendBalanceResult(result)
  }

  @ReactMethod
  fun provideOrder(
    success: Boolean,
    order: ReadableMap?,
    error: ReadableMap?,
  ) {
    val result =
      if (success) {
        val jsonObject = ReactNativeJson.convertMapToJson(order)
        val orderResponse = OrderResponse.SERIALIZER.deserialize(jsonObject)
        OrderDropInServiceResult.OrderCreated(orderResponse)
      } else {
        val message = error?.getString(AdyenConstants.PARAMETER_MESSAGE)
        OrderDropInServiceResult.Error(null, message, true)
      }
    service.sendOrderResult(result)
  }

  @ReactMethod
  fun providePaymentMethods(
    paymentMethods: ReadableMap,
    map: ReadableMap?,
  ) {
    val pmJsonObject = ReactNativeJson.convertMapToJson(paymentMethods)
    val paymentMethods = PaymentMethodsApiResponse.SERIALIZER.deserialize(pmJsonObject)
    val order =
      map?.let {
        val jsonObject = ReactNativeJson.convertMapToJson(it)
        OrderResponse.SERIALIZER.deserialize(jsonObject)
      }

    service.sendResult(DropInServiceResult.Update(paymentMethods, order))
  }

  private fun proxyHideDropInCommand(
    success: Boolean,
    message: ReadableMap?,
  ) {
    val messageString = message?.getString(AdyenConstants.PARAMETER_MESSAGE)
    val result =
      if (success && messageString != null) {
        DropInServiceResult.Finished(messageString)
      } else {
        DropInServiceResult.Error(null, messageString, true)
      }
    service.sendResult(result)
  }

  private fun startBackgroundService() {
    val config =
      HeadlessJsTaskConfig(
        TASK_NAME,
        Arguments.createMap(),
        0,
        true,
      )
    // HeadlessJsTaskContext expects the UI thread; React methods run on the native modules thread.
    UiThreadUtil.runOnUiThread {
      startTask(HeadlessJsTaskContext.getInstance(reactApplicationContext), config)
    }
  }

  companion object {
    private lateinit var dropInSessionLauncher: ActivityResultLauncher<SessionDropInResultContractParams>
    private lateinit var dropInLauncher: ActivityResultLauncher<DropInResultContractParams>
    private const val TAG = "DropInComponent"
    private const val COMPONENT_NAME = "AdyenDropIn"
    private const val TASK_NAME = "ADYEN_DROPIN_TASK"
    internal var sessionService: BaseDropInServiceContract? = null
    internal var advancedService: BaseDropInServiceContract? = null
    var storedPaymentMethodID: String? = null
    var isInitialized = false

    // True from `hide()` until the next `open()`. Not derived from `currentModule`, which another
    // module's cleanup can clear while Drop-in is still open.
    @Volatile
    internal var isHiddenByApp = false

    // Kept here and not in the module, because the Drop-in result can arrive after `currentModule` was cleared.
    // Used on the UI thread only. Weak, because React Native asks not to keep a HeadlessJsTaskContext alive.
    private var runningTask: Pair<WeakReference<HeadlessJsTaskContext>, Int>? = null

    internal fun startTask(
      context: HeadlessJsTaskContext,
      config: HeadlessJsTaskConfig,
    ) {
      finishRunningTask()
      runningTask = WeakReference(context) to context.startTask(config)
    }

    internal fun finishRunningTask() {
      runningTask?.let { (context, taskId) -> context.get()?.finishTask(taskId) }
      runningTask = null
    }

    private fun stopBackgroundService() {
      UiThreadUtil.runOnUiThread { finishRunningTask() }
    }

    fun register(activity: ActivityResultCaller) {
      val callbackHandler =
        DropInCallbackHandler(
          // The React Native screen is resumed again, so JS timers run without the task.
          onDropInClosed = { stopBackgroundService() },
          // Advanced flow: the app has handled the payment outcome before it calls `hide()`,
          // so the result of the closing Drop-in must not reach it as a second event.
          isHiddenByApp = { isHiddenByApp },
        ) { AdyenPaymentPackage.messageBusOrNull() }
      dropInSessionLauncher =
        DropIn.registerForDropInResult(
          activity,
          callbackHandler as SessionDropInCallback,
        )
      dropInLauncher =
        DropIn.registerForDropInResult(
          activity,
          callbackHandler as DropInCallback,
        )
      isInitialized = true
    }
  }
}
