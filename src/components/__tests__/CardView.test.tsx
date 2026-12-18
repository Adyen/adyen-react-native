/*
 * Copyright (c) 2026 Adyen N.V.
 *
 * This file is open source and available under the MIT license. See the LICENSE file for more info.
 */

import React, { createRef } from 'react';
import { render } from '@testing-library/react-native';
import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { CardView, type CardViewHandle } from '../CardView';

const mockSubscribe =
  jest.fn<(id: string, notify: (busy: boolean) => void) => void>();
const mockUnsubscribe = jest.fn();
const mockSubmit = jest.fn();
const mockConfig = {
  clientKey: 'test_key',
  card: { holderNameRequired: true },
};
const method = { type: 'scheme', name: 'Credit card' };

jest.mock('../../hooks/useAdyenCheckout', () => ({
  useAdyenCheckout: () => ({ config: mockConfig }),
}));

jest.mock('../../hooks/useComponent', () => ({
  useComponent: () => ({
    subscribe: mockSubscribe,
    unsubscribe: mockUnsubscribe,
  }),
}));

jest.mock('../../modules/embedded/EmbeddedComponentBus', () => ({
  EmbeddedComponentBus: { submit: (id: string) => mockSubmit(id) },
}));

jest.mock('../../specs/NativeCardView', () => {
  const react = require('react');
  const { View } = require('react-native');
  return react.forwardRef(function MockCard(
    props: object,
    ref: React.Ref<number>
  ) {
    react.useImperativeHandle(ref, () => 42);
    return react.createElement(View, { ...props, testID: 'native-card' });
  });
});

describe('CardView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('ignores submit until a payment method becomes available', () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const ref = createRef<CardViewHandle>();
      const { rerender } = render(<CardView ref={ref} />);
      ref.current?.submit();
      expect(mockSubmit).not.toHaveBeenCalled();
      expect(mockSubscribe).not.toHaveBeenCalled();
      rerender(<CardView ref={ref} paymentMethod={method} />);
      ref.current?.submit();
      expect(mockSubmit.mock.calls).toEqual([['42']]);
    } finally {
      error.mockRestore();
    }
  });

  test('submits only while a native card is mounted', () => {
    const ref = createRef<CardViewHandle>();
    const { unmount } = render(<CardView ref={ref} paymentMethod={method} />);
    const handle = ref.current!;
    handle.submit();
    unmount();
    handle.submit();
    expect(mockSubmit.mock.calls).toEqual([['42']]);
    expect(mockUnsubscribe).toHaveBeenCalledWith('42');
  });

  test.each([undefined, true, false])(
    'merges button visibility %s without mutating checkout config',
    (visible) => {
      const { getByTestId } = render(
        <CardView paymentMethod={method} showSubmitButton={visible} />
      );
      const config = JSON.parse(getByTestId('native-card').props.configuration);
      expect(config.card).toEqual({
        holderNameRequired: true,
        showSubmitButton: visible,
      });
      expect(mockConfig.card).not.toHaveProperty('showSubmitButton');
    }
  );

  test('uses the latest callback without replacing a mounted subscription', () => {
    const first = jest.fn();
    const next = jest.fn();
    const { rerender } = render(
      <CardView paymentMethod={method} onSubmissionStateChange={first} />
    );
    rerender(
      <CardView paymentMethod={{ ...method }} onSubmissionStateChange={next} />
    );
    expect(mockSubscribe).toHaveBeenCalledTimes(1);
    expect(mockUnsubscribe).not.toHaveBeenCalled();
    const notify = mockSubscribe.mock.calls[0]![1];
    notify(true);
    notify(false);
    expect(first).not.toHaveBeenCalled();
    expect(next.mock.calls).toEqual([[true], [false]]);
  });
});
