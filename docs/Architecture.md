# Architecture

## Data Flow

![Data Flow](./assets/Architecture.png)

## Directory Structure

```
src/
├── index.ts                              # Main entry point (barrel exports)
├── components/                           # React components
│   ├── index.ts
│   ├── AdyenCheckout.tsx                   # Main checkout component with context provider
│   ├── ApplePayButton.tsx                  # Apple Pay button component
│   ├── GooglePayButton.tsx                 # Google Pay button component
│   ├── CardView.tsx                        # Embedded card view (Fabric native component)
│   ├── utils/                              # Component utilities
│   │   ├── checkConfiguration.ts             # Configuration validation
│   │   ├── checkPaymentMethodsResponse.ts    # Payment methods validation
│   │   └── startEventListeners.ts            # Event listener setup for native components
│   └── common/
│       └── Styles.ts                         # Shared styles
├── core/                                 # Core types, constants, and configurations
│   ├── index.ts
│   ├── types.ts                            # Payment types and component interfaces
│   ├── constants.ts                        # Event enums, error codes, result codes
│   ├── components.ts                       # Payment method component mappings
│   └── configurations/                     # Configuration interfaces
│       ├── index.ts
│       ├── Configuration.ts
│       ├── AddressLookup.ts
│       ├── ApplePayConfiguration.ts
│       ├── CardsConfiguration.ts
│       ├── DropInConfiguration.ts
│       ├── GooglePayConfiguration.ts
│       ├── PartialPaymentConfiguration.ts
│       └── ThreeDSConfiguration.ts
├── hooks/                                # React hooks
│   ├── index.ts
│   ├── constants.ts                        # Error message constants
│   ├── useAdyenCheckout.ts                 # Context hook for checkout state
│   ├── useComponent.ts                     # Context hook for embedded component subscribe/unsubscribe
│   └── useSubscriptionManager.ts           # Manages event subscriptions for embedded components
├── plugin/                               # Expo config plugins
│   ├── withAdyen.ts                        # Main plugin entry
│   ├── withAdyenIos.ts                     # iOS-specific configuration
│   ├── withAdyenAndroid.ts                 # Android-specific configuration
│   └── ...                                 # Platform setup utilities
├── specs/                                # Fabric codegen specs
│   ├── NativeCardView.ts                    # CardView codegen spec (paymentMethod, configuration, onLayoutChange)
│   └── NativePlatformPayView.ts             # PlatformPayView codegen spec
└── modules/                              # Native module wrappers
    ├── index.ts
    ├── base/                               # Base wrapper classes
    │   ├── EventListenerWrapper.ts           # Abstract base for event handling
    │   ├── ModuleWrapper.ts                  # Abstract base with hide()
    │   ├── PaymentComponentWrapper.ts        # Abstract base with open()
    │   ├── ActionHandlingComponentWrapper.ts # Abstract base with handle()
    │   ├── ModuleMock.ts                     # Mock for unavailable modules
    │   ├── constants.ts                      # Module-specific constants
    │   ├── getWrapper.ts                     # Factory to resolve payment method wrappers
    │   └── utils.ts                          # Utility functions
    ├── action/                             # Standalone action handler
    │   ├── AdyenAction.ts
    │   └── ActionModuleWrapper.ts
    ├── applepay/                           # Apple Pay module
    │   ├── AdyenApplePay.ts
    │   └── ApplePayWrapper.ts
    ├── cse/                                # Client-side encryption
    │   ├── types.ts
    │   ├── AdyenCSEModule.ts
    │   └── AdyenCSEModuleWrapper.ts
    ├── dropin/                             # Drop-in module
    │   ├── AdyenDropIn.ts
    │   └── DropInWrapper.ts
    ├── embedded/                           # Embedded component bus (for CardView and future embedded views)
    │   ├── EmbeddedComponentBus.ts           # Singleton bus instance
    │   ├── EmbeddedComponentBusWrapper.ts    # Wrapper with subscribe/unsubscribe/handle/hide/update/confirm
    │   └── EmbeddedComponentProxy.ts         # Per-component proxy that binds a key to bus calls
    ├── googlepay/                          # Google Pay module
    │   ├── AdyenGooglePay.ts
    │   └── GooglePayWrapper.ts
    ├── instant/                            # Instant/redirect payments
    │   ├── AdyenInstant.ts
    │   └── InstantWrapper.ts
    └── session/                            # Session management
        ├── SessionHelperModule.ts
        ├── SessionWrapper.ts
        └── types.ts
```

## Class Hierarchy

### Wrapper Classes

Supported events are read from the native module's `getConstants().supportedEvents` at construction time.

```
NativeModule (local interface, extends TurboModule)
    │
    ▼
EventListenerWrapper<T>                                      # Abstract - manages event subscriptions
    │                                                          - reads supportedEvents from getConstants()
    │                                                          - isSupported(event)
    │                                                          - eventEmitterTarget (for NativeEventEmitter)
    │                                                          - addListener/removeListeners
    ▼
ModuleWrapper<T>                                             # Abstract - adds hide()
    │   implements AdyenComponent
    │
    ▼
PaymentComponentWrapper<T>                                   # Abstract - adds open()
    │
    ├──► ApplePayWrapper                                     # implements ApplePayModule, AdyenActionComponent
    │       + isAvailable()
    │
    ▼
ActionHandlingComponentWrapper<T>                            # Abstract - adds handle()
    │   implements AdyenActionComponent
    │
    ├──► GooglePayWrapper                                    # implements GooglePayModule
    │       + isAvailable()
    │
    ├──► InstantWrapper                                      # implements InstantModule
    │
    └──► DropInWrapper                                       # implements DropInModule
            + getReturnURL()
            + removeStored()                       (RemovesStoredPayment)
            + update(), confirm(), reject()        (AddressLookup)
            + provideBalance/Order/PaymentMethods  (PartialPayment)
```

### Embedded Component Wrappers

These handle communication for inline embedded views (CardView, future embedded components):

```
EventListenerWrapper<EmbeddedNativeModule>
    │
    └──► EmbeddedComponentBusWrapper                         # Bus for all embedded views
            - subscribe(key), unsubscribe(key)
            - handle(key, action), hide(key, success)
            - update(key, results), confirm(key, success, body)

EmbeddedComponentProxy                                       # Per-view proxy (not a wrapper subclass)
    implements AdyenActionComponent, AddressLookup, AdyenEventListener
    - constructor(wrapper, viewId)
    - handle(action) → wrapper.handle(key, action)
    - hide(success) → wrapper.hide(key, success)
    - update/confirm/reject → wrapper.update/confirm(key, ...)
```

### Standalone Wrappers (outside hierarchy)

These don't inherit from `EventListenerWrapper` as they don't need event subscription management:

```
ActionModuleWrapper                                          # implements ActionModule
    - handle(action, config) → Promise<PaymentDetailsData>
    - hide(success)
    - threeDS2SdkVersion

SessionWrapper                                               # implements SessionHelperModule
    - createSession(session, config) → Promise<SessionContext>
    - hide(success, option?)
    - assignCompletionHandler(callback) → EventSubscription
    - assignErrorHandler(callback) → EventSubscription
    - removeAllListeners()

AdyenCSEModuleWrapper                                        # implements AdyenCSEModule
    - encryptCard(card, publicKey)
    - encryptBin(bin, publicKey)
```

## Interface Dependencies

### Core Interfaces (`core/types.ts`)

```
AdyenComponent                    # Base interface
    │   hide(success, option?)
    │
    └──► AdyenActionComponent     # Extends AdyenComponent
            + handle(action)

ConditionalPaymentComponent       # Standalone interface
    isAvailable(paymentMethod, configuration) → Promise<boolean>
```

**Public module interfaces** mirror this structure, extending core interfaces:

- `ApplePayModule` — extends `AdyenActionComponent`, `ConditionalPaymentComponent`
- `GooglePayModule` — extends `AdyenActionComponent`, `ConditionalPaymentComponent`
- `InstantModule` — extends `AdyenActionComponent`
- `DropInModule` — extends `AdyenActionComponent` + partial payment & address lookup methods
- `ActionModule`, `AdyenCSEModule`, `SessionHelperModule` — standalone

### Configuration Hierarchy

```
BaseConfiguration
    │   environment, clientKey, countryCode, locale?
    │
    └──► EnvironmentConfiguration
            │   + amount
            │
            └──► Configuration
                    + analytics?
                    + dropin?
                    + card?
                    + applepay?
                    + googlepay?
                    + threeDS2?
                    + partialPayment?
```

## Native Class Hierarchies

### iOS Class Structure

```
RCTEventEmitter (React Native)
    │
    ▼
BaseModule                                           # Base class for all iOS modules
    │   - session: AdyenSession? (static)
    │   - currentModule: BaseModule? (static)
    │   - currentPresenter: UIViewController? (static)
    │   - currentComponent: Component?
    │   - hide(success, event)
    │   - present(component)
    │   - cleanUp()
    │   - sendError(error)
    │
    ├──► SessionHelperModule                         # Session management
    │       - createSession(sessionModel, config)
    │       - SessionErrorDelegate
    │       - AdyenSessionDelegate
    │
    ├──► ActionModule                                # Standalone action handler (Promise-based)
    │       - handle(action, config) → Promise
    │       - hide(success)
    │       - ActionComponentDelegate
    │
    └──► BaseModuleSender                            # Adds event sending helpers
            │   - supportedEvents() → [String]
            │   - constantsToExport() → ["supportedEvents": ...]
            │   - sendSubmitEvent(data)
            │   - sendCompleteEvent()
            │   - sendProvideEvent(actionData)
            │   - PaymentComponentDelegate
            │   - ActionComponentDelegate
            │   - CardComponentDelegate
            │
            ├──► ApplePayModule                      # Apple Pay component
            │       - open(paymentMethods, config)
            │       - isAvailable(paymentMethod, config)
            │
            ├──► BaseActionModule                    # Adds handle() for actions
            │       │   - actionHandler: AdyenActionComponent?
            │       │   - handle(action)
            │       │
            │       └──► InstantModule               # Instant/redirect payments
            │               - open(paymentMethods, config)
            │
            └──► BaseAddressModule                   # Adds address lookup support
                    │   - update(results)
                    │   - confirm(success, address)
                    │   - AddressLookupProvider protocol
                    │
                    ├──► DropInModule                # Drop-in component
                    │       - open(paymentMethods, config)
                    │       - handle(action)
                    │       - removeStored(success)
                    │       - getReturnURL()
                    │       - provideBalance/Order/PaymentMethods
                    │       - DropInComponentDelegate
                    │       - StoredPaymentMethodsDelegate
                    │       - PartialPaymentDelegate
                    │
                    └──► EmbeddedComponentBusModule   # Embedded component bus (singleton)
                            - delegates: [String: EmbeddedComponentDelegateProxy]
                            - subscribe/unsubscribe (JS lifecycle)
                            - register/unregister (native view lifecycle)
                            - submit/handle/update/confirm/hide (JS → native routing)
                            - Shared actionHandler for all embedded views
```

### Android Class Structure

```
ReactContextBaseJavaModule (React Native)
    │
    ▼
AppCompatModule                                      # Provides AppCompatActivity access
    │   - appCompatActivity: AppCompatActivity
    │
    ├──► ActionModule                                # Standalone action handler (Promise-based)
    │       - handle(action, config) → Promise
    │       - hide(success)
    │       - ActionComponentCallback
    │
    ▼
BaseModule                                           # Base class for payment modules
    │   - session: CheckoutSession? (companion)
    │   - currentModule: BaseModule? (companion)
    │   - messageBus: MessageBus
    │   - supportedEvents(): List<String> (abstract)
    │   - hide(success, message) (abstract)
    │   - getConstants() → ["supportedEvents": ...]
    │   - cleanup()
    │   - sendError(exception)
    │
    ├──► SessionHelperModule                         # Session management
    │       - createSession(sessionModel, config)
    │       - hide() delegates to currentModule
    │
    └──► BaseActionModule                            # Adds parseActionFromMap() + mainEvents()
            │
            ├──► GooglePayModule                     # Google Pay component
            │       - open(paymentMethods, config)
            │       - handle(action)
            │       - isAvailable(paymentMethods, config)
            │
            ├──► InstantModule                       # Instant/redirect payments
            │       - open(paymentMethods, config)
            │       - handle(action)
            │
            └──► BaseAddressModule                   # Adds parseAddressOptions/parseLookupAddress() + addressLookupEvents()
                    │
                    ├──► DropInModule                # Drop-in component
                    │       - open(paymentMethods, config)
                    │       - handle(action)
                    │       - removeStored(success)
                    │       - getReturnURL()
                    │       - update/confirm (address lookup)
                    │       - provideBalance/Order/PaymentMethods
                    │
                    └──► EmbeddedComponentBusModule  # Embedded component bus
                            - consumers: Map<String, ComponentContract> (per module, keyed by reactTag)
                            - subscribe/unsubscribe (JS lifecycle)
                            - register/unregister (native view lifecycle)
                            - submit/handle/update/confirm/hide (JS → native routing)
```

### Embedded Views (Fabric Native Components)

Embedded views render inline using Fabric. Props initialize the native view rather than `open()`. In Advanced flow, `hide()` resolves a payment attempt; React controls when the view is unmounted.

![Embedded Views](./assets/Embedded%20Views.png)

#### Architecture Overview

```
┌──────────────────────────────────────────────────────────────────────────┐
│  JS Layer                                                                │
│                                                                          │
│  CardView.tsx                                                            │
│    ├── ref → findNodeHandle() → reactTag                                 │
│    ├── subscribe(reactTag, onSubmissionStateChange) → embedded bus       │
│    ├── ref.submit() → EmbeddedComponentBus.submit(reactTag)              │
│    └── <NativeCardView paymentMethod={...} configuration={...} />        │
│                                                                          │
│  useSubscriptionManager                                                  │
│    ├── EmbeddedComponentBus.subscribe(key)                               │
│    ├── EmbeddedComponentProxy(bus, key) → startEventListeners()          │
│    └── Filters incoming events by viewId === key                         │
│                                                                          │
│  EmbeddedComponentProxy                                                  │
│    └── handle(action), hide(), update(), confirm() → routes to bus       │
└──────────────────────────────────────────────────────────────────────────┘
                                    │
                                    ▼
┌──────────────────────────────────────────────────────────────────────────┐
│  Native Layer (per-platform)                                             │
│                                                                          │
│  Native view mounts → props set → initialize payment component           │
│    ├── Creates Adyen SDK component                                       │
│    ├── Registers with EmbeddedComponentBusModule using reactTag key      │
│    └── TaggedEmitter tags all outgoing events with reactTag              │
│                                                                          │
│  EmbeddedComponentBusModule                                              │
│    ├── register(key, contract) — maps reactTag → native view state       │
│    ├── submit(key) — validate and submit the selected view               │
│    ├── handle(key, action) — routes actions from JS to correct view      │
│    └── unregister(key) — cleanup on dispose                              │
└──────────────────────────────────────────────────────────────────────────┘
```

#### Multi-Instance Support

Each embedded view instance uses its **reactTag** (view ID) as the bus registration key, enabling multiple views of the same type to coexist:

- **JS**: `findNodeHandle(ref)` → `subscribe(String(tag))`
- **Android**: `view.id.toString()` → `register(key, this)` + `TaggedEmitter(emitter, key)`
- **iOS**: `self.tag` → `viewId` → `register(viewId:)`

Events are tagged with the reactTag and filtered on the JS side by `startEventListeners`, which checks `rawData.viewId === key`.

Native view registration and JS event subscription have separate lifetimes. Replacing a listener must not unregister a mounted view or discard its pending address lookup. During unmount, the bus waits for both the last native view and the last JS subscription to go away before cleaning up, regardless of teardown order.

Commands and asynchronous replies have different routing rules. A `handle` command without a registered view reports `noConsumer` on Android or `componentNotRegistered` on iOS. Advanced flow errors include the originating `viewId`; Sessions errors use the session handler. Late `update` and `confirm` replies for a disposed view are ignored in both flows.

#### External submission

The native card form reads `showSubmitButton` at initialization (default `true`). The `submit(viewId)` command runs on the UI thread. Invalid input triggers native field validation without reserving an attempt. Valid input moves the attempt to `preparing` until the SDK accepts the submission. Further commands are ignored during preparation and submission.

Android tracks `isInputValid` independently of SDK readiness so the SDK can wait for the public key. On iOS, `SubmittableComponent.validate()` checks the form before `submit()` starts encryption.

`didChangeSubmissionStateCallback` carries `{ viewId, isSubmitting }`. React routes it only to the originating form's `onSubmissionStateChange` callback. Native code emits `true` on leaving `ready` for a valid attempt and `false` on returning to `ready`. Preparation, submission and additional actions form one busy interval. Finishing or disposing a view does not announce a retry. JS does not track a separate submission lock.

#### Advanced payment attempts

Each mounted view owns its attempt state. The first accepted native submission changes `ready` or `preparing` to `submitting`. Additional actions and payment details belong to that same attempt. The merchant calls `component.hide(false)` to restore interaction and return to `ready` for a retry. `component.hide(true)` or disposal finishes the registration. Neither JS listener changes nor another view's retry should end an active attempt.

#### Embedded Sessions outcomes

The native SDK still makes the payment requests. Android observes `onSubmit` and returns `false`; the per-view `TaggedEmitter` includes `viewId` on session results and errors. iOS keeps `AdyenSession` as the payment delegate. `handlerForPayments` records the originating view and returns `nil`. The session helper uses that view for an action result because the action component can differ from the payment component. This relies on the existing one-active-flow-per-session contract.

`AdyenCheckout` removes the routing tag before invoking merchant callbacks. For an embedded payment with a `Refused`, `Cancelled` or `Error` result, or a tagged component error, `component.hide(false)` resets the originating view instead of closing the whole session. No retry is automatic. A payment refusal does not establish whether the session is still usable; an expired or refused **session** requires a new checkout. Other results and untagged callbacks keep the normal `SessionHelper` behavior.

#### Android Embedded View Classes

```
SimpleViewManager<DynamicComponentView> (React Native)
    │
    ├──► CardViewManager                             # Stateless Fabric ViewManager
    │       - delegate: CardViewManagerDelegate       (codegen)
    │       - viewStates: Map<View, CardViewState>    (per-view state)
    │       - createViewInstance() → DynamicComponentView
    │       - onAfterUpdateTransaction() → state.renderView(view)
    │       - onDropViewInstance() → state.dispose()
    │       - setPaymentMethod/setConfiguration (prop setters)
    │
    └──► PlatformPayViewManager                      # Google/Apple Pay button
            - delegate: PlatformPayViewManagerDelegate (codegen)
            - setTheme/setType/setRadius

CardViewState                                        # Per-view state holder
    implements LayoutListener, ComponentContract
    - configuration, paymentMethod (props from JS)
    - viewId (reactTag)
    - cardComponentManager: CardComponentManager
    - renderView(view) — creates component, registers with bus
    - dispose(view) — unregisters, clears state
    - onSubmit/onPaymentResult/onAction/onAddressLookup* — delegates to cardComponentManager

CardComponentManager                                 # Creates and manages CardComponent
    - createComponent(config, paymentMethod) → CardComponent
    - onPaymentResult(success) — finishes or resets the per-view PaymentAttempt
    - handleAction(action)
    - setAddressLookupResult/updateAddressLookupOptions

DynamicComponentView : FrameLayout                   # Auto-resizing container
    - isViewSet: Boolean
    - layoutListener: LayoutListener
    - setView(view) — adds child, starts polling resize
    - onDispose() — stops polling, clears children

ComponentContract                                    # Interface for bus → view communication
    - onSubmit()
    - onPaymentResult(success)
    - onAction(action)
    - onAddressLookupResult(result)
    - onAddressLookupOptions(options)

ComponentAdvancedCallback                            # Bridges SDK callbacks → MessageBus (advanced flow)
ComponentSessionCallback                             # Bridges SDK callbacks → MessageBus (session flow)
```

#### iOS Embedded View Classes

```
RCTViewComponentView (Fabric)
    │
    ├──► ADYCardView                                 # Fabric component view
    │       - updateProps() → sets viewId, forwards to proxy
    │       - prepareForRecycle() → proxy.dispose()
    │       - CardComponentViewProxyDelegate (layout changes → eventEmitter)
    │
    └──► ADYPlatformPayView                          # Apple/Google Pay button
            - updateProps() → recreates PKPaymentButton
            - onPress → eventEmitter.onButtonPress

CardComponentViewProxy : UIStackView                 # Component lifecycle manager
    - paymentMethod, configuration (parsed NSDictionary)
    - viewId (reactTag from parent ADYCardView)
    - hasComponent: Bool
    - initializeComponentIfNeeded() — creates component, registers with bus
    - createCardComponent() → CardComponent
    - loadComponentView()/attachChildViewControllerIfNeeded() — VC containment + scroll disable
    - dispose() — unregisters, tears down VC hierarchy
    - reportContentHeight() → delegate.onLayoutChange

EmbeddedComponentBusModule : BaseAddressModule       # Singleton bus (shared instance)
    - delegates: [String: EmbeddedComponentDelegateProxy]
    - register(viewId:) → EmbeddedComponentDelegateProxy
    - unregister(viewId:)
    - subscribe/unsubscribe (JS lifecycle)
    - submit/handle/update/confirm/hide (JS → native routing)
    - Shared actionHandler for all embedded views

EmbeddedComponentDelegateProxy : NSObject            # Per-view delegate that tags events
    - viewId: String (reactTag)
    - weak bus: EmbeddedComponentBusModule
    - taggedBody() — injects viewId into event payloads
    - PaymentComponentDelegate, ActionComponentDelegate
    - CardComponentDelegate, AddressLookupProvider
```

#### Event Tagging (Android TaggedEmitter / iOS EmbeddedComponentDelegateProxy)

Both platforms inject a `viewId` field (the view's **reactTag**) into every event payload so the JS side can demux events from multiple simultaneous embedded views:

| Platform | Mechanism | Tags with |
|----------|-----------|-----------|
| Android  | `TaggedEmitter` wraps `MessageBusEmitter` | `jsonObject.put("viewId", viewId)` |
| iOS      | `EmbeddedComponentDelegateProxy.taggedBody()` | `dict["viewId"] = viewId` |

### Event Emission: iOS BaseModuleSender vs Android MessageBus

Both platforms use a centralized event emission layer that translates native SDK callbacks to JS events:

| Aspect               | iOS (`BaseModuleSender`)                                                       | Android (`MessageBus`)                                         |
| -------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------------- |
| **Role**             | Base class with event helper methods                                           | Aggregator implementing messenger protocols                    |
| **Inheritance**      | Modules extend `BaseModuleSender`                                              | Modules hold `MessageBus` instance                             |
| **Event helpers**    | `sendSubmitEvent()`, `sendCompleteEvent()`, `sendProvideEvent()`               | `onSubmit()`, `onFinished()`, `onAdditionalDetails()`          |
| **Delegate support** | `PaymentComponentDelegate`, `ActionComponentDelegate`, `CardComponentDelegate` | `SessionMessenger`, `AdvancedMessenger`, `CardMessenger`, etc. |
| **Emission target**  | `sendEvent(withName:body:)` via `RCTEventEmitter`                              | `RCTDeviceEventEmitter.emit()` via `Emitter` interface         |

```
┌─────────────────────────────────────────────────────────────────────────────────────┐
│                           Native SDK Callback                                       │
└─────────────────────────────────────────────────────────────────────────────────────┘
                                        │
              ┌─────────────────────────┴─────────────────────────┐
              ▼                                                   ▼
┌───────────────────────────────┐               ┌───────────────────────────────┐
│  iOS: BaseModuleSender        │               │  Android: MessageBus          │
│  - sendSubmitEvent(data)      │               │  - onSubmit(state, returnUrl) │
│  - sendCompleteEvent()        │               │  - onFinished()               │
│  - sendProvideEvent(action)   │               │  - onAdditionalDetails(data)  │
└───────────────────────────────┘               └───────────────────────────────┘
              │                                                   │
              ▼                                                   ▼
┌───────────────────────────────┐               ┌───────────────────────────────┐
│  RCTEventEmitter              │               │  Emitter → MessageBusEmitter  │
│  sendEvent(withName:body:)    │               │  → RCTDeviceEventEmitter      │
└───────────────────────────────┘               └───────────────────────────────┘
              │                                                   │
              └─────────────────────────┬─────────────────────────┘
                                        ▼
┌─────────────────────────────────────────────────────────────────────────────────────┐
│                           JavaScript Event Handler                                  │
└─────────────────────────────────────────────────────────────────────────────────────┘
```

## Common Native Module Patterns

### Lifecycle Pattern

Both platforms follow a consistent lifecycle for payment components:

1. **Session Setup** (optional) - `SessionHelperModule.createSession()` stores session in static/companion property
2. **Open** - Module sets `currentModule = self/this`, initializes component, presents UI
3. **Events** - Native SDK callbacks are translated to JS events via emitter
4. **Hide** - Cleanup resources, dismiss UI, clear static references

```
┌─────────────┐     ┌─────────────┐     ┌─────────────┐     ┌─────────────┐
│   Session   │────►│    Open     │────►│   Events    │────►│    Hide     │
│   (opt.)    │     │             │     │             │     │             │
└─────────────┘     └─────────────┘     └─────────────┘     └─────────────┘
      │                   │                   │                   │
      ▼                   ▼                   ▼                   ▼
 Store session      Set currentModule    Emit to JS         Clear refs
 in static prop     Present UI           via emitter        Dismiss UI
```

### Static State Management

Both platforms use static/companion properties for cross-module coordination:

| Property           | iOS               | Android            | Purpose                       |
| ------------------ | ----------------- | ------------------ | ----------------------------- |
| `session`          | `static var`      | `companion object` | Shared checkout session       |
| `currentModule`    | `static weak var` | `companion object` | Active module for delegation  |
| `currentPresenter` | `static var`      | N/A                | iOS presenter view controller |

### Error Routing Pattern

Errors are routed differently based on integration type:

```
                    ┌─────────────────┐
                    │  Error occurs   │
                    └────────┬────────┘
                             │
                    ┌────────▼────────┐
                    │ session != nil? │
                    └────────┬────────┘
                             │
              ┌──────────────┴──────────────┐
              │ YES                         │ NO
              ▼                             ▼
    ┌─────────────────┐           ┌─────────────────┐
    │ Session Error   │           │ Advanced Error  │
    │ (failSession)   │           │ (fail)          │
    └─────────────────┘           └─────────────────┘
```

### Hide Delegation Pattern

`SessionHelperModule.hide()` delegates to the active component module:

**Android:**

```kotlin
override fun hide(success: Boolean, message: ReadableMap?) {
  currentModule?.hide(success, message)
  cleanup()
}
```

**iOS:**

```swift
override func hide(_ success: NSNumber, event: NSDictionary) {
  super.hide(success, event: event)
  if let activeModule = BaseModule.currentModule {
    activeModule.hide(success, event: event)
  }
}
```

### Event Emission Differences

| Aspect            | iOS                             | Android                           |
| ----------------- | ------------------------------- | --------------------------------- |
| Base class        | `RCTEventEmitter`               | `ReactContextBaseJavaModule`      |
| Emit method       | `sendEvent(withName:body:)`     | `RCTDeviceEventEmitter.emit()`    |
| Event declaration | `supportedEvents() -> [String]` | `supportedEvents(): List<String>` |
| Constants export  | `constantsToExport()`           | `getConstants()`                  |

### Delegate/Callback Pattern

Both platforms translate native SDK delegates to JS events:

**iOS** - Protocol conformance:

```swift
extension DropInModule: PaymentComponentDelegate {
  func didSubmit(_ data: PaymentComponentData, ...) {
    sendSubmitEvent(data: data)
  }
}
```

**Android** - MessageBus delegation:

```kotlin
// SDK callback → MessageBus → Emitter → JS
messageBus.onSubmit(state, returnUrl)  // internally calls emitter.sendEvent()
```

## Event System

Supported events are exposed by native modules via `getConstants()` and read by the JS wrapper at construction:

```typescript
// EventListenerWrapper constructor reads from native module
constructor(nativeModule: T) {
  this.nativeModule = nativeModule;
  const constants = nativeModule.getConstants?.();
  this.supportedEvents = constants?.supportedEvents ?? [];
}

// AdyenCheckout conditionally subscribes based on native support
if (nativeComponent.isSupported(Event.onSubmit)) {
  subscriptions.push(
    eventEmitter.addListener(Event.onSubmit, handler)
  );
}
```

### Native Module Event Declaration

**iOS** - Override `constantsToExport()` in `BaseModule.swift`:

```swift
@objc override func constantsToExport() -> [AnyHashable: Any]! {
  ["supportedEvents": supportedEvents() ?? []]
}
```

**Android** - Override `getConstants()` in `BaseModule.kt`:

```kotlin
override fun getConstants(): MutableMap<String, Any> =
  mutableMapOf("supportedEvents" to supportedEvents())
```

### Event Reference

| Event                          | Description                      |
| ------------------------------ | -------------------------------- |
| `onSubmit`                     | Payment details submitted        |
| `onSubmissionStateChange`      | Embedded form busy or retry-ready |
| `onAdditionalDetails`          | Additional action details needed |
| `onComplete`                   | Payment completed (vouchers)     |
| `onError`                      | Error occurred                   |
| `onDisableStoredPaymentMethod` | Stored payment removal requested |
| `onAddressUpdate`              | Address lookup update            |
| `onAddressConfirm`             | Address confirmed                |
| `onCheckBalance`               | Balance check requested          |
| `onRequestOrder`               | New order requested              |
| `onCancelOrder`                | Order cancelled                  |
| `onBinValue`                   | BIN value changed                |
| `onBinLookup`                  | BIN lookup completed             |

#### Fabric View Events (Direct Events via codegen)

| Event            | Component        | Description                          |
| ---------------- | ---------------- | ------------------------------------ |
| `onLayoutChange` | `CardView`       | Embedded view size changed (w × h)   |
| `onButtonPress`  | `PlatformPayView`| Pay button tapped                    |
