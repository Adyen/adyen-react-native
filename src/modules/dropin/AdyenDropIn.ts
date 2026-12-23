import { AppRegistry, NativeModules, Platform } from 'react-native';
import type {
  AdyenActionComponent,
  Order,
  PaymentMethodsResponse,
} from '../../core';
import { ModuleMock } from '../base/ModuleMock';
import { DropInWrapper } from './DropInWrapper';

/** Must match `TASK_NAME` in `DropInModule.kt`. */
const DROP_IN_TASK = 'ADYEN_DROPIN_TASK';

// Android stops JS timers while Drop-in covers the React Native screen, and `fetch` resolves in a timer.
// The native module starts this task to keep timers running and finishes it itself, so the task never resolves.
// Without a registered task React Native finishes it at once (0.86 and newer).
if (Platform.OS === 'android') {
  AppRegistry.registerHeadlessTask(
    DROP_IN_TASK,
    () => () => new Promise<void>(() => {})
  );
}

/** Describes Drop-in module. */
export interface DropInModule extends AdyenActionComponent {
  /**
   * Provides return URL for current application.
   */
  getReturnURL: () => Promise<string>;

  /**
   * Reloads the DropIn with a new PaymentMethods object and partial payment order.
   * @param paymentMethods JSON response from \paymentMethods API endpoint
   * @param order The order information required for partial payments.
   */
  providePaymentMethods(
    paymentMethods: PaymentMethodsResponse,
    order: Order | undefined
  ): void;
}

/** Drop-in is our pre-built UI solution for accepting payments. Drop-in shows all payment methods as a list and handles actions. */
export const AdyenDropIn: DropInModule = new DropInWrapper(
  NativeModules.AdyenDropIn ?? ModuleMock
);
