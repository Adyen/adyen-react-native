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
│   └── useSubscriptionManager.ts           # Manages event subscriptions for modal flows and embedded components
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
    │   - checkoutFlow: CheckoutFlow (static)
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
                            - handle/update/confirm/hide (JS → native routing)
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
    │   - checkoutFlow: CheckoutFlow (companion)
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
                            - handle/update/confirm/hide (JS → native routing)
```

### Embedded Views (Fabric Native Components)

Embedded views are rendered inline within the React tree using Fabric codegen. Unlike modal-based modules (Drop-in, Instant), they don't use `open()`/`hide()` — instead, props drive initialization and an event bus routes callbacks.

![Embedded Views](./assets/Embedded%20Views.png)

#### Architecture Overview

```
┌──────────────────────────────────────────────────────────────────────────┐
│  JS Layer                                                                │
│                                                                          │
│  CardView.tsx                                                            │
│    ├── ref → findNodeHandle() → reactTag                                 │
│    ├── subscribe(reactTag) → EmbeddedComponentBus                        │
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
│  ViewManager creates view → props set → renderComponentIfNeeded()        │
│    ├── Creates Adyen SDK component                                       │
│    ├── Registers with EmbeddedComponentBusModule using reactTag key      │
│    └── TaggedEmitter tags all outgoing events with reactTag              │
│                                                                          │
│  EmbeddedComponentBusModule                                              │
│    ├── register(key, contract) — maps reactTag → native view state       │
│    ├── handle(key, action) — routes actions from JS to correct view      │
│    └── unregister(key) — cleanup on dispose                              │
└──────────────────────────────────────────────────────────────────────────┘
```

#### Multi-Instance Support

Each embedded view instance uses its **reactTag** (view ID) as the bus registration key, enabling multiple views of the same type to coexist:

- **JS**: `findNodeHandle(ref)` → `subscribe(String(tag))`
- **Android**: `view.id.toString()` → `register(key, this)` + `TaggedEmitter(emitter, key)`
- **iOS**: `self.tag` → `viewId` → `register(viewId:)`

Events are tagged with the reactTag and filtered on the JS side by `startEventListeners`, which checks `rawData.viewId === key`. Listeners of modal flows have no key and ignore tagged events (see [Listener Ownership](#listener-ownership)).

Native view registration and JS event subscription have separate lifetimes. Replacing a listener must not unregister a mounted view or discard its pending address lookup. During unmount, the bus waits for both the last native view and the last JS subscription to go away before cleaning up, regardless of teardown order.
That cleanup releases only what belongs to the views: the active module and component, and on iOS also the action handler and the presenters. It does not end the checkout session: the session belongs to `AdyenCheckout`, which can outlive its views, for example when the shopper leaves the card screen and opens it again. A view mounted later is still created for the same session. The bus overrides `endsSessionOnCleanup` (Android) / `endsSessionOnCleanUp` (iOS) to `false` for this.

Commands and asynchronous replies have different routing rules. A `handle` command without a registered view reports `noConsumer` on Android or `componentNotRegistered` on iOS. Advanced flow errors include the originating `viewId`; Sessions errors use the session handler. Late `update` and `confirm` replies for a disposed view are ignored in both flows.

On iOS only Advanced creates a bridge action handler for Instant or the embedded bus. The bus
shares one handler and sets its delegate to the target view for each action. With a registered
Sessions view but no handler, `handle` still reports `componentNotRegistered` to the session
handler. On Android a valid action goes to the registered view in either flow; modal actions use
the service or view model selected for that flow. Neither platform applies the embedded rule to
its standalone action module. `AdyenAction.handle(action, configuration)` is allowed during
Sessions and uses only the configuration supplied to that call. It does not inherit the
active checkout's payment or shopper locale.

#### Android Embedded View Classes

```
SimpleViewManager<DynamicComponentView> (React Native)
    │
    ├──► CardViewManager                             # Stateless Fabric ViewManager
    │       - delegate: CardViewManagerDelegate       (codegen)
    │       - viewStates: Map<View, CardViewState>    (per-view state)
    │       - createViewInstance() → DynamicComponentView
    │       - onAfterUpdateTransaction() → state.renderComponentIfNeeded()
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
    - renderComponentIfNeeded(view) — creates component, registers with bus
    - dispose(view) — unregisters, clears state
    - onAction/onAddressLookup* — delegates to cardComponentManager

CardComponentManager                                 # Creates and manages CardComponent
    - createComponent(config, paymentMethod) → CardComponent
    - handleAction(action)
    - setAddressLookupResult/updateAddressLookupOptions

DynamicComponentView : FrameLayout                   # Auto-resizing container
    - isViewSet: Boolean
    - layoutListener: LayoutListener
    - setView(view) — adds child, starts polling resize
    - onDispose() — stops polling, clears children

ComponentContract                                    # Interface for bus → view communication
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
    - isViewSet: Bool
    - renderComponentIfNeeded() — creates component, registers with bus
    - createComponent() → CardComponent
    - embedComponentView() — VC containment + scroll disable
    - dispose() — unregisters, tears down VC hierarchy
    - reportContentHeight() → delegate.onLayoutChange

EmbeddedComponentBusModule : BaseAddressModule       # Singleton bus (shared instance)
    - delegates: [String: EmbeddedComponentDelegateProxy]
    - register(viewId:) → EmbeddedComponentDelegateProxy
    - unregister(viewId:)
    - subscribe/unsubscribe (JS lifecycle)
    - handle/update/confirm/hide (JS → native routing)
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

1. **Session Setup** (optional) - `SessionHelperModule.createSession()` installs the Sessions checkout flow
2. **Open** - Module sets `currentModule = self/this`, initializes component, presents UI
3. **Events** - Native SDK callbacks are translated to JS events via emitter
4. **Hide** - Cleanup resources, dismiss UI, clear static references

The session ends when `SessionHelperModule.hide()` runs (called by the app or when `AdyenCheckout` unmounts) or when a modal module (Drop-in, Google Pay, Apple Pay, Instant) is hidden. An embedded view going away does not end it, see [Multi-Instance Support](#multi-instance-support).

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

Both platforms start in Advanced. Successful setup installs Sessions before resolving the
`createSession` promise, so the new session is already active when the resolver runs. A module that owns cleanup restores Advanced;
removing an embedded view does not.

On iOS, Drop-in, Apple Pay and Instant capture the checkout flow once at `open()`. Embedded
card initialization does the same at registration. Context, locale, delegates and action-handler
creation use that snapshot, so a session change during setup cannot mix two flows in one component.
Creating a replacement session still uses the flow active at the time of setup.
The API environment, client key and analytics still come from
configuration. For payment, session amount and country take precedence (configured country is
the fallback); for locale, the session's shopper locale takes precedence over configuration.

| Property           | iOS               | Android            | Purpose                       |
| ------------------ | ----------------- | ------------------ | ----------------------------- |
| `checkoutFlow`     | `static var`      | `companion object` | Active checkout integration   |
| `currentModule`    | `static weak var` | `companion object` | Active module for delegation  |
| `currentPresenter` | `static var`      | N/A                | iOS presenter view controller |

### Error Routing Pattern

Errors are routed differently based on integration type:

On iOS, opening errors (including a missing presenter) use the opening snapshot. Later bridge
error callbacks read the current `CheckoutFlow` when the error occurs. In Advanced, modal errors
are untagged and embedded errors carry `viewId`. Sessions
errors go to the session handler without a view tag. On iOS the Sessions value references the
session helper weakly; if it is gone there is no fallback to the module or view emitter.

On Android the caller reports either a module error or a view error to the selected flow.
Advanced preserves that distinction; Sessions sends both to the session handler. Neither
variant reads the global flow again, so cleanup cannot redirect an error already being routed.

```
                    ┌─────────────────┐
                    │  Error occurs   │
                    └────────┬────────┘
                             │
                    ┌────────▼────────┐
                    │  Sessions flow? │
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

### Drop-in Keep-Alive Task (Android)

Android stops JS timers while the React Native activity is paused, and Drop-in runs in its own activity. `fetch` resolves in a timer, so without help an app callback such as `onSubmit` cannot finish a request while Drop-in is open.

`DropInModule.open()` therefore starts a headless JS task named `ADYEN_DROPIN_TASK`, which keeps timers running. `modules/dropin/AdyenDropIn.ts` registers a task with the same name that never resolves. React Native 0.86 and newer finish a headless task at once when no JS task is registered for its name, so the name must match on both sides.

Native code ends the task in `hide()` and when the Drop-in result arrives (`DropInCallbackHandler`), which also covers a Drop-in that the shopper cancelled. The running task is tracked in the `DropInModule` companion and not through `currentModule`, because another module's `cleanup()` can clear `currentModule` while Drop-in is still open.

### Drop-in Result After `hide` (Android)

The Android Drop-in reports its result when its activity closes. In the Advanced flow that is after the app called `hide()`, because `hide()` is what closes Drop-in. The app has handled the payment outcome by then, so `DropInCallbackHandler` ignores a result that arrives after `hide()`. It recognises this by a flag in the `DropInModule` companion, which `hide()` sets and the next `open()` clears. Like the keep-alive task, the flag does not rely on `currentModule`: another module's `cleanup()` can clear `currentModule` while Drop-in is still open, and that Drop-in's result must still reach the app.

Without this rule `hide(true)` would be followed by `onComplete` with `PresentToShopper`, and `hide(false)` by a second `onError`.

A voucher is different: Drop-in closes on its own, before the app calls `hide()`, so that result still reaches `onComplete` as `PresentToShopper`.

The rule applies to the Advanced flow only. In the Sessions flow `hide()` does not close Drop-in, so a result that arrives after `hide()` is not caused by it. It can be a payment the shopper completed afterwards, and it always reaches the app.

### Event Emission Differences

| Aspect            | iOS                             | Android                           |
| ----------------- | ------------------------------- | --------------------------------- |
| Base class        | `RCTEventEmitter`               | `ReactContextBaseJavaModule`      |
| Emit method       | `sendEvent(withName:body:)`     | `RCTDeviceEventEmitter.emit()`    |
| Event declaration | `supportedEvents() -> [String]` | `supportedEvents(): List<String>` |
| Constants export  | `constantsToExport()`           | `getConstants()`                  |

### Delegate/Callback Pattern

`CheckoutFlow` selects payment delegates on iOS (including the partial-payment and stored-method
delegates for Drop-in). Card-specific and Apple Pay authorization delegates remain with the bridge.
On Android the flow selects the existing Drop-in service/launcher, component view model and SDK
provider overload; it does not implement a second callback system. A fragment restores its flow
from its own arguments, not from the module's current flow. Google Pay passes the current session
when availability returns, not when the availability check starts.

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

### Listener Ownership

Every native event reaches JS through one global emitter keyed only by event name, so listeners are scoped on the JS side:

- **Modal flows** (Drop-in, Instant, Google Pay, Apple Pay) emit untagged events and run one at a time. `useSubscriptionManager` keeps a single set of modal listeners for the whole app: `start()` removes the listeners of any earlier flow, including one started by another `AdyenCheckout`, before adding its own. Modal listeners ignore events that carry a `viewId`.
- **Embedded views** emit events tagged with their `viewId`, and the listeners of each view handle only events with its own tag.

### Native Module Event Declaration

**iOS** - Override `constantsToExport()` in `BaseModule.swift`:

```swift
@objc override func constantsToExport() -> [AnyHashable: Any] {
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
