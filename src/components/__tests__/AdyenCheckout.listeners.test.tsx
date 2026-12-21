import { DeviceEventEmitter, Text, TouchableOpacity, View } from 'react-native';
import { describe, expect, test, jest, beforeEach } from '@jest/globals';
import { render, fireEvent } from '@testing-library/react-native';
import { Event } from '../../core';
import { AdyenCheckout } from '../AdyenCheckout';
import { useAdyenCheckout } from '../../hooks/useAdyenCheckout';

// Unlike AdyenCheckout.test.tsx, this suite keeps the real subscription manager and the real
// React Native emitter, so it covers how listeners of several flows interact.

function mockWrapper(name: string) {
  return {
    name,
    open: jest.fn(),
    hide: jest.fn(),
    handle: jest.fn(),
    isSupported: (event: string) =>
      ['didSubmitCallback', 'didFailCallback'].includes(event),
    eventEmitterTarget: { addListener: jest.fn(), removeListeners: jest.fn() },
  };
}

const mockWrappers: Record<string, ReturnType<typeof mockWrapper>> = {
  dropin: mockWrapper('DropIn'),
  googlepay: mockWrapper('GooglePay'),
};

jest.mock('../../modules/base/getWrapper', () => ({
  getWrapper: jest.fn((typeName: string) => ({
    nativeComponent: mockWrappers[typeName],
    paymentMethod: undefined,
  })),
}));

jest.mock('../../modules/session/SessionHelperModule', () => ({
  SessionHelper: {
    createSession: jest.fn(),
    hide: jest.fn(),
    removeAllListeners: jest.fn(),
    assignCompletionHandler: jest.fn(),
    assignErrorHandler: jest.fn(),
  },
}));

jest.mock('../../modules/embedded/EmbeddedComponentBus', () => ({
  EmbeddedComponentBus: { subscribe: jest.fn(), unsubscribe: jest.fn() },
}));

type CheckoutId = 'first' | 'second';
type TypeName = 'dropin' | 'googlepay';

const config = {
  environment: 'test' as const,
  clientKey: 'test_ABCDEFGH',
  countryCode: 'NL',
  returnUrl: 'myapp://checkout',
};

const paymentMethods = {
  paymentMethods: [{ type: 'scheme', name: 'Credit Card' }],
};

// Payload native modules emit when a modal flow submits a payment.
const submitEvent = {
  paymentData: { paymentMethod: { type: 'scheme' } },
};

function StartButtons({ id }: { id: CheckoutId }) {
  const { start } = useAdyenCheckout();
  return (
    <View>
      <TouchableOpacity testID={`${id}-dropin`} onPress={() => start('dropin')}>
        <Text>Drop-in</Text>
      </TouchableOpacity>
      <TouchableOpacity
        testID={`${id}-googlepay`}
        onPress={() => start('googlepay')}
      >
        <Text>Google Pay</Text>
      </TouchableOpacity>
    </View>
  );
}

/** Mounts two checkouts side by side, the way two screens of one app would be. */
function renderCheckouts() {
  const onSubmit = { first: jest.fn(), second: jest.fn() };
  const mounted = { first: true, second: true };

  const tree = () => (
    <View>
      {(['first', 'second'] as const)
        .filter((id) => mounted[id])
        .map((id) => (
          <AdyenCheckout
            key={id}
            config={config}
            paymentMethods={paymentMethods}
            onError={jest.fn()}
            onSubmit={onSubmit[id]}
          >
            <StartButtons id={id} />
          </AdyenCheckout>
        ))}
    </View>
  );

  const { getByTestId, rerender } = render(tree());

  return {
    onSubmit,
    start: (id: CheckoutId, typeName: TypeName) =>
      fireEvent.press(getByTestId(`${id}-${typeName}`)),
    unmount: (id: CheckoutId) => {
      mounted[id] = false;
      rerender(tree());
    },
  };
}

function nativeListenerBalance() {
  return Object.values(mockWrappers).reduce((balance, wrapper) => {
    const { addListener, removeListeners } = wrapper.eventEmitterTarget;
    const removed = removeListeners.mock.calls.reduce(
      (sum, [count]) => sum + (count as number),
      0
    );
    return balance + addListener.mock.calls.length - removed;
  }, 0);
}

describe('AdyenCheckout modal listeners', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('delivers a submission only to the checkout that started last', () => {
    const { onSubmit, start } = renderCheckouts();

    start('first', 'dropin');
    start('second', 'dropin');
    DeviceEventEmitter.emit(Event.onSubmit, submitEvent);

    expect(mockWrappers.dropin!.open).toHaveBeenCalledTimes(2);
    expect(onSubmit.second).toHaveBeenCalledTimes(1);
    expect(onSubmit.first).not.toHaveBeenCalled();
  });

  test('delivers a submission to an earlier checkout once it starts again', () => {
    const { onSubmit, start } = renderCheckouts();

    start('first', 'dropin');
    start('second', 'dropin');
    start('first', 'dropin');
    DeviceEventEmitter.emit(Event.onSubmit, submitEvent);

    expect(onSubmit.first).toHaveBeenCalledTimes(1);
    expect(onSubmit.second).not.toHaveBeenCalled();
  });

  test('delivers a submission once after one checkout started different components', () => {
    const { onSubmit, start } = renderCheckouts();

    start('first', 'googlepay');
    start('first', 'dropin');
    DeviceEventEmitter.emit(Event.onSubmit, submitEvent);

    expect(onSubmit.first).toHaveBeenCalledTimes(1);
    expect(onSubmit.first).toHaveBeenCalledWith(
      expect.objectContaining({ paymentMethod: { type: 'scheme' } }),
      mockWrappers.dropin,
      undefined
    );
  });

  test('ignores a submission tagged for an embedded view', () => {
    const { onSubmit, start } = renderCheckouts();

    start('first', 'dropin');
    DeviceEventEmitter.emit(Event.onSubmit, { ...submitEvent, viewId: '42' });

    expect(DeviceEventEmitter.listenerCount(Event.onSubmit)).toBe(1);
    expect(onSubmit.first).not.toHaveBeenCalled();
  });

  test('keeps the active checkout listening when an earlier checkout unmounts', () => {
    const { onSubmit, start, unmount } = renderCheckouts();

    start('first', 'dropin');
    start('second', 'dropin');
    unmount('first');
    DeviceEventEmitter.emit(Event.onSubmit, submitEvent);

    expect(onSubmit.second).toHaveBeenCalledTimes(1);
    expect(onSubmit.first).not.toHaveBeenCalled();
  });

  test('stops listening when the active checkout unmounts', () => {
    const { onSubmit, start, unmount } = renderCheckouts();

    start('first', 'dropin');
    start('second', 'dropin');
    unmount('second');
    DeviceEventEmitter.emit(Event.onSubmit, submitEvent);

    expect(DeviceEventEmitter.listenerCount(Event.onSubmit)).toBe(0);
    expect(onSubmit.first).not.toHaveBeenCalled();
    expect(onSubmit.second).not.toHaveBeenCalled();
  });

  test('releases every native listener it registered', () => {
    const { start, unmount } = renderCheckouts();

    start('first', 'googlepay');
    start('first', 'dropin');
    start('second', 'dropin');
    expect(nativeListenerBalance()).toBe(2);

    unmount('first');
    unmount('second');

    expect(nativeListenerBalance()).toBe(0);
    expect(DeviceEventEmitter.listenerCount(Event.onSubmit)).toBe(0);
  });
});
