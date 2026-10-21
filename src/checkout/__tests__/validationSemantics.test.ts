//
// Copyright (c) 2026 Adyen N.V.
//
// This file is open source and available under the MIT license. See the LICENSE file for more info.
//

import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import type {
  CheckoutEvent,
  CheckoutEventKind,
  ControllerDescriptor,
} from '../../specs/NativeAdyenCheckout';

type AnyFn = (...args: any[]) => any;

jest.mock('../../specs/NativeAdyenCheckout', () => ({
  __esModule: true,
  default: {
    setupSession: jest.fn(),
    setupAdvanced: jest.fn(),
    isAvailable: jest.fn(),
    createController: jest.fn(),
    submitController: jest.fn(),
    startDropIn: jest.fn(),
    respond: jest.fn(),
    invalidate: jest.fn(),
    onCheckoutEvent: jest.fn(),
  },
}));

import { AdyenCheckout } from '..';
import { AdyenDropIn } from '../../modules/dropin/AdyenDropIn';
import type { Checkout } from '../../core';

const native = require('../../specs/NativeAdyenCheckout').default as Record<
  | 'setupSession'
  | 'setupAdvanced'
  | 'isAvailable'
  | 'createController'
  | 'submitController'
  | 'startDropIn'
  | 'respond'
  | 'invalidate'
  | 'onCheckoutEvent',
  jest.Mock<AnyFn>
>;

const PAYMENT_METHODS = {
  paymentMethods: [
    { type: 'scheme', name: 'Card' },
    { type: 'ideal', name: 'iDEAL' },
  ],
  storedPaymentMethods: [
    {
      id: 'stored-1',
      type: 'scheme',
      name: 'Stored card',
      supportedShopperInteractions: ['Ecommerce'],
    },
  ],
};
const SESSION = { id: 'session-id', sessionData: 'session-data' };
const CONFIGURATION = {
  environment: 'test' as const,
  clientKey: 'test_ABCDEFGH',
  returnUrl: 'myapp://checkout',
};
const STALE = { code: 'staleCheckout' };
const BUSY = { code: 'operationBusy', phase: 'presentation' };

type Flow = 'sessions' | 'advanced';

interface NativeCheckoutState {
  readonly paymentMethodIds: Set<string>;
  readonly controllers: Map<string, ControllerDescriptor>;
  operationId?: string;
}

/** Mirrors the native bridge error shape: a code plus a message carrying private identities. */
function bridgeError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

/**
 * A minimal native coordinator speaking the generated spec protocol: opaque checkout and
 * controller identities, a single operation slot per checkout, correlated events, and the
 * portable error codes. It exists so the JS layer is exercised end-to-end, not to model native
 * behavior beyond what the JS layer relies on.
 */
class FakeCoordinator {
  private listener?: (event: CheckoutEvent) => unknown;
  private sequence = 0;
  private readonly checkouts = new Map<string, NativeCheckoutState>();
  lastCheckoutId = '';

  constructor() {
    native.onCheckoutEvent.mockImplementation((listener: AnyFn) => {
      this.listener = listener;
      return { remove: () => undefined };
    });
    native.setupAdvanced.mockImplementation(async (json: string) =>
      this.setup('advanced', JSON.parse(json))
    );
    native.setupSession.mockImplementation(async () =>
      this.setup('sessions', PAYMENT_METHODS)
    );
    native.isAvailable.mockImplementation(
      async (checkoutId: string, paymentMethodId: string) =>
        this.live(checkoutId).paymentMethodIds.has(paymentMethodId)
    );
    native.createController.mockImplementation(
      async (checkoutId: string, paymentMethodId: string) => {
        const state = this.live(checkoutId);
        let controller = state.controllers.get(paymentMethodId);
        if (!controller) {
          controller = {
            controllerId: this.nextId('controller'),
            requiresUserInteraction: true,
          };
          state.controllers.set(paymentMethodId, controller);
        }
        return controller;
      }
    );
    native.submitController.mockImplementation(
      async (checkoutId: string, controllerId: string) => {
        const state = this.live(checkoutId);
        const known = [...state.controllers.values()].some(
          (controller) => controller.controllerId === controllerId
        );
        if (!known) {
          throw bridgeError('invalidTarget', `Unknown ${controllerId}`);
        }
        this.beginOperation(checkoutId, state);
      }
    );
    native.startDropIn.mockImplementation(async (checkoutId: string) => {
      this.beginOperation(checkoutId, this.live(checkoutId));
    });
    native.respond.mockResolvedValue(undefined);
    native.invalidate.mockImplementation(async (checkoutId: string) => {
      this.checkouts.delete(checkoutId);
    });
  }

  reset(): void {
    // The JS layer subscribes to native events once per process, so the listener survives.
    this.checkouts.clear();
  }

  operationOf(checkoutId: string): string | undefined {
    return this.checkouts.get(checkoutId)?.operationId;
  }

  /** Suspends the active operation on a merchant callback, as native does for `onSubmit`. */
  requestSubmit(checkoutId: string): Promise<unknown> {
    return this.emit({
      checkoutId,
      operationId: this.operationOf(checkoutId),
      requestId: this.nextId('request'),
      kind: 'advancedSubmit',
      payloadJson:
        '{"paymentMethod":{"type":"scheme"},"returnUrl":"myapp://checkout"}',
    });
  }

  /** Ends the active operation with a terminal event; native disposes the checkout with it. */
  finish(
    checkoutId: string,
    kind: Extract<CheckoutEventKind, 'completion' | 'error'>,
    payload: object = {}
  ): Promise<unknown> {
    const operationId = this.operationOf(checkoutId);
    this.checkouts.delete(checkoutId);
    return this.emit({
      checkoutId,
      operationId,
      kind,
      payloadJson: JSON.stringify(payload),
    });
  }

  private emit(event: CheckoutEvent): Promise<unknown> {
    if (!this.listener) throw new Error('No checkout event listener');
    return Promise.resolve(this.listener(event));
  }

  private setup(flow: Flow, paymentMethods: typeof PAYMENT_METHODS) {
    const checkoutId = this.nextId('checkout');
    const regular = paymentMethods.paymentMethods.map((paymentMethod) => ({
      ...paymentMethod,
      id: this.nextId('pm'),
    }));
    const stored = paymentMethods.storedPaymentMethods ?? [];
    this.checkouts.set(checkoutId, {
      paymentMethodIds: new Set([...regular, ...stored].map(({ id }) => id)),
      controllers: new Map(),
    });
    this.lastCheckoutId = checkoutId;
    return {
      checkoutId,
      flow,
      paymentMethodsJson: JSON.stringify({
        paymentMethods: regular,
        storedPaymentMethods: stored,
      }),
    };
  }

  private live(checkoutId: string): NativeCheckoutState {
    const state = this.checkouts.get(checkoutId);
    if (!state) {
      throw bridgeError('staleCheckout', `CheckoutCoordinator<${checkoutId}>`);
    }
    return state;
  }

  private beginOperation(checkoutId: string, state: NativeCheckoutState) {
    if (state.operationId) {
      throw bridgeError(
        'operationBusy',
        `CheckoutCoordinator<${checkoutId}> ${state.operationId} is active`
      );
    }
    state.operationId = this.nextId('operation');
  }

  private nextId(prefix: string): string {
    this.sequence += 1;
    return `${prefix}-private-${this.sequence}`;
  }
}

const bridge = new FakeCoordinator();
const advancedCallbacks = {
  onSubmit: jest.fn<AnyFn>(),
  onAdditionalDetails: jest.fn<AnyFn>(),
  onComplete: jest.fn<AnyFn>(),
  onError: jest.fn<AnyFn>(),
};
const sessionCallbacks = {
  onComplete: jest.fn<AnyFn>(),
  onError: jest.fn<AnyFn>(),
};

function setup(flow: Flow): Promise<Checkout> {
  return flow === 'sessions'
    ? AdyenCheckout.setup(SESSION, CONFIGURATION, sessionCallbacks)
    : AdyenCheckout.setupAdvanced(
        PAYMENT_METHODS,
        CONFIGURATION,
        advancedCallbacks
      );
}

function deferred<Value>() {
  let resolve!: (value: Value) => void;
  const promise = new Promise<Value>((settle) => {
    resolve = settle;
  });
  return { promise, resolve };
}

/**
 * Reports how a promise has settled once pending native work had a chance to run. A promise that
 * is still `pending` here was queued or dropped rather than rejected.
 */
async function settlement(promise: Promise<unknown>) {
  let outcome: { status: string; reason?: unknown } = { status: 'pending' };
  promise.then(
    () => {
      outcome = { status: 'fulfilled' };
    },
    (reason: unknown) => {
      outcome = { status: 'rejected', reason };
    }
  );
  await new Promise((resolve) => setTimeout(resolve, 0));
  return outcome;
}

function cardOf(checkout: Checkout) {
  return checkout.paymentMethods.regular.first((pm) => pm.type === 'scheme')!;
}

describe('checkout validation semantics over the native bridge protocol', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    bridge.reset();
  });

  describe('stale commands after invalidate', () => {
    test.each<Flow>(['sessions', 'advanced'])(
      'the %s flow invalidates once and then rejects every command with staleCheckout',
      async (flow) => {
        const checkout = await setup(flow);
        const checkoutId = bridge.lastCheckoutId;
        const card = cardOf(checkout);
        const controller = await checkout.createController(card);

        await checkout.invalidate();
        await expect(checkout.invalidate()).resolves.toBeUndefined();
        await Promise.all([checkout.invalidate(), checkout.invalidate()]);

        expect(native.invalidate).toHaveBeenCalledTimes(1);
        expect(native.invalidate).toHaveBeenCalledWith(checkoutId);

        const outcomes = await Promise.allSettled([
          checkout.createController(card),
          checkout.isAvailable(card),
          controller.submit(),
          AdyenDropIn.start(checkout),
        ]);

        expect(outcomes).toEqual([
          {
            status: 'rejected',
            reason: { ...STALE, phase: 'presentation' },
          },
          { status: 'rejected', reason: { ...STALE, phase: 'query' } },
          {
            status: 'rejected',
            reason: { ...STALE, phase: 'presentation' },
          },
          {
            status: 'rejected',
            reason: { ...STALE, phase: 'presentation' },
          },
        ]);
        // Stale rejection is decided in JS; native receives no command for a released identity.
        expect(native.createController).toHaveBeenCalledTimes(1);
        expect(native.isAvailable).not.toHaveBeenCalled();
        expect(native.submitController).not.toHaveBeenCalled();
        expect(native.startDropIn).not.toHaveBeenCalled();
      }
    );

    test('stale rejections carry only the portable error code and phase', async () => {
      const checkout = await setup('advanced');
      const controller = await checkout.createController(cardOf(checkout));
      await checkout.invalidate();

      const reason = await controller.submit().catch((error: unknown) => error);

      expect(reason).toStrictEqual({
        code: 'staleCheckout',
        phase: 'presentation',
      });
      expect(JSON.stringify(reason)).not.toContain('private');
    });
  });

  describe('contender rejection while an operation is in flight', () => {
    test('competing submits and Drop-in starts reject operationBusy while the owner callback is suspended', async () => {
      const merchantSubmit = deferred<unknown>();
      advancedCallbacks.onSubmit.mockReturnValueOnce(merchantSubmit.promise);
      const checkout = await setup('advanced');
      const checkoutId = bridge.lastCheckoutId;
      const card = await checkout.createController(cardOf(checkout));
      const stored = await checkout.createController(
        checkout.paymentMethods.stored.first()!
      );

      await expect(card.submit()).resolves.toBeUndefined();
      const ownerOperation = bridge.operationOf(checkoutId);
      const ownerCallback = bridge.requestSubmit(checkoutId);

      const contenders = await Promise.all([
        settlement(card.submit()),
        settlement(stored.submit()),
        settlement(AdyenDropIn.start(checkout)),
      ]);

      expect(contenders).toEqual([
        { status: 'rejected', reason: BUSY },
        { status: 'rejected', reason: BUSY },
        { status: 'rejected', reason: BUSY },
      ]);
      // Each contender reached native once and was rejected there; JS neither retried nor queued.
      expect(native.submitController).toHaveBeenCalledTimes(3);
      expect(native.startDropIn).toHaveBeenCalledTimes(1);
      expect(advancedCallbacks.onSubmit).toHaveBeenCalledTimes(1);
      expect(bridge.operationOf(checkoutId)).toBe(ownerOperation);

      merchantSubmit.resolve({ type: 'completed', resultCode: 'Authorised' });
      await ownerCallback;
      expect(native.respond).toHaveBeenCalledTimes(1);
      expect(native.respond).toHaveBeenCalledWith(
        expect.objectContaining({
          checkoutId,
          operationId: ownerOperation,
          kind: 'advancedSubmit',
          payloadJson: '{"type":"completed","resultCode":"Authorised"}',
        })
      );

      await bridge.finish(checkoutId, 'completion', {
        resultCode: 'Authorised',
      });
      expect(advancedCallbacks.onComplete).toHaveBeenCalledTimes(1);
      expect(advancedCallbacks.onComplete).toHaveBeenCalledWith({
        resultCode: 'Authorised',
      });
      expect(advancedCallbacks.onError).not.toHaveBeenCalled();
    });

    test.each<Flow>(['sessions', 'advanced'])(
      'the %s flow Drop-in operation rejects competing controller submits and Drop-in starts with operationBusy',
      async (flow) => {
        const checkout = await setup(flow);
        const checkoutId = bridge.lastCheckoutId;
        const controller = await checkout.createController(cardOf(checkout));

        await expect(AdyenDropIn.start(checkout)).resolves.toBeUndefined();

        const contenders = await Promise.all([
          settlement(controller.submit()),
          settlement(AdyenDropIn.start(checkout)),
        ]);

        expect(contenders).toEqual([
          { status: 'rejected', reason: BUSY },
          { status: 'rejected', reason: BUSY },
        ]);

        await bridge.finish(checkoutId, 'error');
        const callbacks =
          flow === 'sessions' ? sessionCallbacks : advancedCallbacks;
        expect(callbacks.onError).toHaveBeenCalledTimes(1);
        expect(callbacks.onComplete).not.toHaveBeenCalled();
      }
    );

    test('the busy rejection carries only the portable error code and phase', async () => {
      const checkout = await setup('advanced');
      const controller = await checkout.createController(cardOf(checkout));
      await controller.submit();

      const reason = await controller.submit().catch((error: unknown) => error);

      expect(reason).toStrictEqual(BUSY);
      expect(JSON.stringify(reason)).not.toContain('private');
    });
  });
});
