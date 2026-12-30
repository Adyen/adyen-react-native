/*
 * Copyright (c) 2022 Adyen N.V.
 *
 * This file is open source and available under the MIT license. See the LICENSE file for more info.
 */

package com.adyenreactnativesdk.component.base

import android.annotation.SuppressLint
import com.adyen.checkout.components.core.PaymentMethod
import com.adyen.checkout.components.core.PaymentMethodsApiResponse
import com.adyen.checkout.components.core.internal.util.CheckoutPlatform
import com.adyen.checkout.components.core.internal.util.CheckoutPlatformParams
import com.adyen.checkout.sessions.core.CheckoutSession
import com.adyenreactnativesdk.AdyenCheckout
import com.adyenreactnativesdk.util.ReactNativeJson
import com.adyenreactnativesdk.util.messaging.MessageBus
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReadableMap
import org.json.JSONException

abstract class BaseModule(
  reactContext: ReactApplicationContext?,
  val messageBus: MessageBus,
) : AppCompatModule(reactContext) {
  /** Override to provide supported events for this module */
  abstract fun supportedEvents(): List<String>

  override fun getConstants(): MutableMap<String, Any> = mutableMapOf("supportedEvents" to supportedEvents())

  abstract fun hide(
    success: Boolean,
    message: ReadableMap?,
  )

  protected fun getPaymentMethodsApiResponse(paymentMethods: ReadableMap?): PaymentMethodsApiResponse =
    try {
      val jsonObject = ReactNativeJson.convertMapToJson(paymentMethods)
      PaymentMethodsApiResponse.SERIALIZER.deserialize(jsonObject)
    } catch (e: JSONException) {
      throw ModuleException.InvalidPaymentMethods(e)
    }

  protected fun getPaymentMethod(
    paymentMethodsResponse: PaymentMethodsApiResponse,
    paymentMethodNames: Set<String>,
  ): PaymentMethod? = paymentMethodsResponse.paymentMethods?.firstOrNull { paymentMethodNames.contains(it.type) }

  /** Whether [cleanup] also ends the checkout session. A module that does not own the session overrides this. */
  protected open val endsSessionOnCleanup: Boolean = true

  protected fun cleanup() {
    if (endsSessionOnCleanup) checkoutFlow = CheckoutFlow.Advanced
    currentModule = null
    AdyenCheckout.removeComponent()
  }

  protected fun sendError(exception: Exception) {
    if (session == null) {
      messageBus.onException(exception)
    } else {
      messageBus.onSessionException(exception)
    }
  }

  companion object {
    internal var checkoutFlow: CheckoutFlow = CheckoutFlow.Advanced

    var session: CheckoutSession?
      get() = checkoutFlow.session
      internal set(value) {
        checkoutFlow = CheckoutFlow.from(value)
      }

    var currentModule: BaseModule? = null
      internal set

    @Volatile
    var sdkVersion: String? = null
      internal set

    // This is intended.
    @SuppressLint("RestrictedApi")
    fun configureAnalytics() {
      sdkVersion?.let {
        CheckoutPlatformParams.overrideForCrossPlatform(CheckoutPlatform.REACT_NATIVE, it)
      }
    }
  }
}
