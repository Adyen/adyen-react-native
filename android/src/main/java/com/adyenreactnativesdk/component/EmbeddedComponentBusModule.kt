package com.adyenreactnativesdk.component

import android.util.Log
import com.adyen.checkout.components.core.AddressLookupResult
import com.adyenreactnativesdk.component.base.BaseAddressModule
import com.adyenreactnativesdk.component.base.ModuleException
import com.adyenreactnativesdk.react.ComponentContract
import com.adyenreactnativesdk.util.messaging.EventName
import com.adyenreactnativesdk.util.messaging.MessageBus
import com.adyenreactnativesdk.util.messaging.MessageBusEmitter
import com.adyenreactnativesdk.util.messaging.TaggedEmitter
import com.adyenreactnativesdk.util.messaging.cardEvents
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.module.annotations.ReactModule

@ReactModule(name = EmbeddedComponentBusModule.COMPONENT_NAME)
class EmbeddedComponentBusModule(
  val context: ReactApplicationContext?,
  private val emitter: MessageBusEmitter,
) : BaseAddressModule(context, MessageBus(emitter)) {
  private val subscribedViews: MutableSet<String> = mutableSetOf()

  override fun getName(): String = COMPONENT_NAME

  override fun supportedEvents(): List<String> = super.supportedEvents() + EventName.cardEvents() + EventName.SUBMIT_STARTED.value

  override fun getConstants(): MutableMap<String, Any> = super.getConstants()

  @ReactMethod
  fun addListener(eventName: String?) { // No JS events expected
  }

  @ReactMethod
  fun removeListeners(count: Int?) { // No JS events expected
  }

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
    if (subscribedViews.isEmpty() && consumers.isEmpty()) {
      cleanup()
    }
  }

  private fun sendViewError(
    viewId: String,
    error: Exception,
  ) {
    if (session != null) return sendError(error)
    TaggedEmitter(emitter, viewId).sendError(EventName.ERROR, error)
  }

  private fun resolveConsumer(viewId: String): ComponentContract? =
    getConsumer(viewId) ?: run {
      sendViewError(viewId, ModuleException.NoConsumer(viewId))
      null
    }

  @ReactMethod
  fun submit(viewId: String) {
    resolveConsumer(viewId)?.onSubmit()
  }

  @ReactMethod
  fun handle(
    viewId: String,
    actionMap: ReadableMap?,
  ) {
    val consumer = resolveConsumer(viewId) ?: return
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
    resolveConsumer(viewId)?.onAddressLookupOptions(parseAddressOptions(array))
  }

  @ReactMethod
  fun confirm(
    viewId: String,
    success: Boolean,
    address: ReadableMap?,
  ) {
    val consumer = resolveConsumer(viewId) ?: return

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
    if (success) {
      unregister(viewId)
    } else {
      getConsumer(viewId)?.onStopLoading()
    }
  }

  override fun hide(
    success: Boolean,
    message: ReadableMap?,
  ) {
    cleanup()
  }

  /** Registry of viewId (reactTag) → ViewState implementing ComponentContract */
  private val consumers: MutableMap<String, ComponentContract> = mutableMapOf()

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

  companion object {
    const val COMPONENT_NAME = "AdyenComponentBus"
    private const val TAG = "EmbeddedComponentBusModule"
  }
}
