package com.adyenreactnativesdk.component

import android.util.Log
import com.adyen.checkout.components.core.AddressLookupResult
import com.adyenreactnativesdk.component.base.BaseAddressModule
import com.adyenreactnativesdk.component.base.ModuleException
import com.adyenreactnativesdk.react.ComponentContract
import com.adyenreactnativesdk.util.messaging.EventName
import com.adyenreactnativesdk.util.messaging.MessageBus
import com.adyenreactnativesdk.util.messaging.cardEvents
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.module.annotations.ReactModule

@ReactModule(name = EmbeddedComponentBusModule.COMPONENT_NAME)
class EmbeddedComponentBusModule(
  val context: ReactApplicationContext?,
  messageBus: MessageBus,
) : BaseAddressModule(context, messageBus) {
  private val subscribedViews: MutableSet<String> = mutableSetOf()

  /** Registry of viewId (reactTag) → ViewState implementing ComponentContract */
  private val consumers: MutableMap<String, ComponentContract> = mutableMapOf()

  override fun getName(): String = COMPONENT_NAME

  override fun supportedEvents(): List<String> = super.supportedEvents() + EventName.cardEvents() + EventName.SUBMISSION_STATE_CHANGE.value

  override fun getConstants(): MutableMap<String, Any> = super.getConstants()

  @ReactMethod
  fun addListener(eventName: String?) { // No JS events expected
  }

  @ReactMethod
  fun removeListeners(count: Int?) { // No JS events expected
  }

  @Synchronized
  fun register(
    viewId: String,
    contract: ComponentContract,
  ) {
    consumers[viewId] = contract
  }

  @Synchronized
  fun unregister(viewId: String) {
    if (consumers.remove(viewId) != null) cleanupIfIdle()
  }

  @Synchronized
  private fun getConsumer(viewId: String): ComponentContract? = consumers[viewId]

  @Synchronized
  @ReactMethod
  fun subscribe(viewId: String) {
    subscribedViews.add(viewId)
  }

  @Synchronized
  @ReactMethod
  fun unsubscribe(viewId: String) {
    if (subscribedViews.remove(viewId)) cleanupIfIdle()
  }

  private fun cleanupIfIdle() {
    if (subscribedViews.isEmpty() && consumers.isEmpty()) cleanup()
  }

  private fun sendViewError(
    viewId: String,
    error: Exception,
  ) {
    if (session != null) return sendError(error)
    messageBus.onViewException(viewId, error)
  }

  @ReactMethod
  fun submit(viewId: String) {
    val consumer = getConsumer(viewId) ?: return sendViewError(viewId, ModuleException.NoConsumer(viewId))
    consumer.onSubmit()
  }

  @ReactMethod
  fun handle(
    viewId: String,
    actionMap: ReadableMap?,
  ) {
    val consumer =
      getConsumer(viewId)
        ?: return sendViewError(viewId, ModuleException.NoConsumer(viewId))
    val action =
      try {
        parseActionFromMap(actionMap)
      } catch (e: Exception) {
        Log.w(TAG, "Failed to parse action", e)
        return sendViewError(viewId, e)
      }

    consumer.onAction(action)
  }

  @ReactMethod
  fun update(
    viewId: String,
    array: ReadableArray?,
  ) {
    getConsumer(viewId)?.onAddressLookupOptions(parseAddressOptions(array))
  }

  @ReactMethod
  fun confirm(
    viewId: String,
    success: Boolean,
    address: ReadableMap?,
  ) {
    val consumer = getConsumer(viewId) ?: return

    if (success) {
      try {
        consumer.onAddressLookupResult(AddressLookupResult.Completed(parseLookupAddress(address)))
      } catch (e: Exception) {
        Log.w(TAG, "Failed to parse address lookup confirmation", e)
        consumer.onAddressLookupResult(AddressLookupResult.Error(e.localizedMessage))
      }
    } else {
      consumer.onAddressLookupResult(AddressLookupResult.Error(address?.getString("message")))
    }
  }

  @ReactMethod
  fun hide(
    viewId: String,
    success: Boolean,
    message: ReadableMap?,
  ) {
    val consumer = getConsumer(viewId) ?: return
    consumer.onPaymentResult(success)
    if (success) unregister(viewId)
  }

  override fun hide(
    success: Boolean,
    message: ReadableMap?,
  ) {
    cleanup()
  }

  companion object {
    const val COMPONENT_NAME = "AdyenComponentBus"
    private const val TAG = "EmbeddedComponentBusModule"
  }
}
