import { Text, TouchableOpacity, View } from 'react-native';
import { describe, expect, test, jest, beforeEach } from '@jest/globals';
import { render, waitFor, fireEvent } from '@testing-library/react-native';
import { AdyenCheckout } from '../AdyenCheckout';
import { useAdyenCheckout } from '../../hooks/useAdyenCheckout';
import { SessionHelper } from '../../modules/session/SessionHelperModule';
import { EmbeddedComponentBus } from '../../modules/embedded/EmbeddedComponentBus';

// Mock functions must be defined before jest.mock calls due to hoisting
const mockOpen = jest.fn();
const mockHide = jest.fn();
const mockIsSupported = jest.fn().mockReturnValue(true);
const mockCreateSession = jest.fn();

const mockNativeModule = {
  addListener: jest.fn(),
  removeListeners: jest.fn(),
};

jest.mock('../../modules/base/getWrapper', () => ({
  getWrapper: jest.fn(() => ({
    nativeComponent: {
      name: 'DropIn',
      open: mockOpen,
      hide: mockHide,
      isSupported: mockIsSupported,
      addListener: jest.fn(),
      removeListeners: jest.fn(),
      eventEmitterTarget: mockNativeModule,
    },
    paymentMethod: undefined,
  })),
}));

jest.mock('../../modules/embedded/EmbeddedComponentBus', () => ({
  EmbeddedComponentBus: { hide: jest.fn() },
}));

jest.mock('../../hooks/useSubscriptionManager', () => ({
  useSubscriptionManager: jest.fn(() => ({
    subscribe: jest.fn(),
    unsubscribe: jest.fn(),
    removeEventListeners: jest.fn(),
    storeEventListeners: jest.fn(),
  })),
}));

jest.mock('../../modules/session/SessionHelperModule', () => ({
  SessionHelper: {
    createSession: (session: any, config: any) =>
      mockCreateSession(session, config),
    hide: jest.fn(),
    removeAllListeners: jest.fn(),
    assignCompletionHandler: jest.fn(),
    assignErrorHandler: jest.fn(),
  },
}));

// Test data
const mockConfig = {
  environment: 'test' as const,
  clientKey: 'test_ABCDEFGH',
  countryCode: 'NL',
  returnUrl: 'myapp://checkout',
};

const mockPaymentMethods = {
  paymentMethods: [
    { type: 'scheme', name: 'Credit Card' },
    { type: 'ideal', name: 'iDEAL' },
  ],
};

// Consumer component to test context
function TestConsumer() {
  const { start, config, paymentMethods, isReady } = useAdyenCheckout();
  return (
    <View>
      {isReady && (
        <TouchableOpacity testID="start-btn" onPress={() => start('dropin')}>
          <Text>Start</Text>
        </TouchableOpacity>
      )}
      <Text testID="ready">{isReady ? 'ready' : 'not-ready'}</Text>
      <Text testID="config">{config.clientKey}</Text>
      <Text testID="payment-methods">
        {paymentMethods?.paymentMethods?.length ?? 0}
      </Text>
    </View>
  );
}

describe('AdyenCheckout', () => {
  const onError = jest.fn();
  const onSubmit = jest.fn();
  const onComplete = jest.fn();
  const onAdditionalDetails = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    mockCreateSession.mockReset();
  });

  describe('session outcomes', () => {
    function mountCheckout() {
      render(
        <AdyenCheckout
          config={mockConfig}
          onComplete={onComplete}
          onError={onError}
        >
          <View />
        </AdyenCheckout>
      );
      return {
        complete: jest.mocked(SessionHelper.assignCompletionHandler).mock
          .calls[0]![0],
        fail: jest.mocked(SessionHelper.assignErrorHandler).mock.calls[0]![0],
      };
    }

    test.each(['Refused', 'Cancelled', 'Error'])(
      'routes a merchant retry after %s to the original embedded view',
      (resultCode) => {
        const { complete } = mountCheckout();
        complete({ resultCode, viewId: 'card' } as any);
        const [result, component] = onComplete.mock.calls[0] as any;
        expect(result).toEqual({ resultCode });
        expect(EmbeddedComponentBus.hide).not.toHaveBeenCalled();
        component.hide(false);
        expect(EmbeddedComponentBus.hide).toHaveBeenCalledWith('card', false, {
          message: '',
        });
        expect(SessionHelper.hide).not.toHaveBeenCalled();
      }
    );

    test('routes an embedded error to its own view', () => {
      const { fail } = mountCheckout();
      fail({ message: 'cancelled', viewId: 'other' } as any);
      const [error, component] = onError.mock.calls[0] as any;
      expect(error).toEqual({ message: 'cancelled' });
      component.hide(false);
      expect(EmbeddedComponentBus.hide).toHaveBeenCalledWith('other', false, {
        message: '',
      });
    });

    test('preserves the session handler for untagged and terminal results', () => {
      const { complete, fail } = mountCheckout();
      complete({ resultCode: 'Refused' } as any);
      complete({ resultCode: 'Authorised', viewId: 'card' } as any);
      complete({ resultCode: 'Pending', viewId: 'card' } as any);
      fail({ message: 'session expired' } as any);
      for (const [, component] of [
        ...onComplete.mock.calls,
        ...onError.mock.calls,
      ]) {
        expect(component).toBe(SessionHelper);
      }
    });
  });

  describe('rendering', () => {
    test('should render children', () => {
      const { getByTestId } = render(
        <AdyenCheckout
          config={mockConfig}
          paymentMethods={mockPaymentMethods}
          onError={onError}
        >
          <Text testID="child">Test Child</Text>
        </AdyenCheckout>
      );

      expect(getByTestId('child')).toBeTruthy();
    });

    test('should provide context to children', () => {
      const { getByTestId } = render(
        <AdyenCheckout
          config={mockConfig}
          paymentMethods={mockPaymentMethods}
          onError={onError}
        >
          <TestConsumer />
        </AdyenCheckout>
      );

      expect(getByTestId('config').props.children).toBe('test_ABCDEFGH');
    });
  });

  describe('context values', () => {
    test('should set isReady to true when paymentMethods provided', () => {
      const { getByTestId } = render(
        <AdyenCheckout
          config={mockConfig}
          paymentMethods={mockPaymentMethods}
          onError={onError}
        >
          <TestConsumer />
        </AdyenCheckout>
      );

      expect(getByTestId('ready').props.children).toBe('ready');
    });

    test('should set isReady to false when no paymentMethods', () => {
      const { getByTestId } = render(
        <AdyenCheckout config={mockConfig} onError={onError}>
          <TestConsumer />
        </AdyenCheckout>
      );

      expect(getByTestId('ready').props.children).toBe('not-ready');
    });

    test('should expose paymentMethods count in context', () => {
      const { getByTestId } = render(
        <AdyenCheckout
          config={mockConfig}
          paymentMethods={mockPaymentMethods}
          onError={onError}
        >
          <TestConsumer />
        </AdyenCheckout>
      );

      expect(getByTestId('payment-methods').props.children).toBe(2);
    });
  });

  describe('session handling', () => {
    test('should create session when session prop provided', async () => {
      const sessionConfig = { id: 'session_123', sessionData: 'test_data' };
      const sessionResponse = {
        id: 'session_123',
        sessionData: 'response_data',
        paymentMethods: mockPaymentMethods,
      };
      mockCreateSession.mockResolvedValue(sessionResponse);

      render(
        <AdyenCheckout
          config={mockConfig}
          session={sessionConfig}
          onError={onError}
        >
          <TestConsumer />
        </AdyenCheckout>
      );

      await waitFor(() => {
        expect(mockCreateSession).toHaveBeenCalledWith(
          sessionConfig,
          mockConfig
        );
      });
    });

    test('should call onError when session creation fails', async () => {
      const sessionConfig = { id: 'session_123', sessionData: 'test_data' };
      mockCreateSession.mockRejectedValue(new Error('Session failed'));

      render(
        <AdyenCheckout
          config={mockConfig}
          session={sessionConfig}
          onError={onError}
        >
          <TestConsumer />
        </AdyenCheckout>
      );

      await waitFor(() => {
        expect(onError).toHaveBeenCalledWith(
          expect.objectContaining({
            message: expect.stringContaining('Session failed'),
            errorCode: 'sessionError',
          }),
          expect.anything()
        );
      });
    });

    test('should create session even if paymentMethods provided', async () => {
      const sessionConfig = { id: 'session_123', sessionData: 'test_data' };
      const sessionResponse = {
        id: 'session_123',
        sessionData: 'response_data',
        paymentMethods: mockPaymentMethods,
      };
      mockCreateSession.mockResolvedValue(sessionResponse);

      render(
        <AdyenCheckout
          config={mockConfig}
          paymentMethods={mockPaymentMethods}
          session={sessionConfig}
          onError={onError}
        >
          <TestConsumer />
        </AdyenCheckout>
      );

      await waitFor(() => {
        // Session is created regardless of paymentMethods prop
        expect(mockCreateSession).toHaveBeenCalled();
      });
    });
  });

  describe('start function', () => {
    test('should call getWrapper and open when start is called', async () => {
      const { getWrapper } = require('../../modules/base/getWrapper');

      const { getByTestId } = render(
        <AdyenCheckout
          config={mockConfig}
          paymentMethods={mockPaymentMethods}
          onError={onError}
          onSubmit={onSubmit}
        >
          <TestConsumer />
        </AdyenCheckout>
      );

      // Simulate calling start through context
      const startBtn = getByTestId('start-btn');
      fireEvent.press(startBtn);

      expect(getWrapper).toHaveBeenCalledWith('dropin', mockPaymentMethods);
      expect(mockOpen).toHaveBeenCalledWith(mockPaymentMethods, mockConfig);
    });

    test('should throw error if paymentMethods undefined when start called', () => {
      const { getByTestId } = render(
        <AdyenCheckout config={mockConfig} onError={onError}>
          <TestConsumer />
        </AdyenCheckout>
      );

      // isReady is false, so start button won't be shown
      expect(() => getByTestId('start-btn')).toThrow();
    });
  });

  describe('props', () => {
    test('should accept all optional callbacks', () => {
      expect(() =>
        render(
          <AdyenCheckout
            config={mockConfig}
            paymentMethods={mockPaymentMethods}
            onError={onError}
            onSubmit={onSubmit}
            onComplete={onComplete}
            onAdditionalDetails={onAdditionalDetails}
          >
            <text>Test</text>
          </AdyenCheckout>
        )
      ).not.toThrow();
    });

    test('should work with only required props', () => {
      expect(() =>
        render(
          <AdyenCheckout config={mockConfig} onError={onError}>
            <text>Test</text>
          </AdyenCheckout>
        )
      ).not.toThrow();
    });
  });
});
