import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { findNodeHandle, StyleSheet } from 'react-native';
import NativeCardView, {
  type LayoutChangeEvent,
} from '../specs/NativeCardView';
import { useAdyenCheckout } from '../hooks/useAdyenCheckout';
import type { PaymentMethod } from '../core/types';
import { useComponent } from '../hooks/useComponent';
import { EmbeddedComponentBus } from '../modules/embedded/EmbeddedComponentBus';

/** Configuration and notifications for an embedded card form. */
export interface CardViewProps {
  /** Defaults to the first available scheme payment method. */
  paymentMethod?: PaymentMethod;
  /**
   * Show the native submit button. Set to false to use an external button.
   * Read at initialization only. Remounting the form clears entered details.
   * @defaultValue true
   */
  showSubmitButton?: boolean;
  /**
   * Called with `true` when a valid submission begins and `false` when the form is ready for another attempt.
   * Invalid input does not start a submission. Completion is not a retry notification.
   * Use this to disable an external button through additional actions, not to determine the payment result.
   */
  onSubmissionStateChange?: (isSubmitting: boolean) => void;
}

/** Imperative controls available through the ref of a mounted {@link CardView}. */
export interface CardViewHandle {
  /** Validate the form and request submission. Invalid input displays field errors. */
  submit(): void;
}

const PAYMENT_METHOD_TYPE = 'scheme';

const styles = StyleSheet.create({
  cardView: {
    width: '100%',
  },
});

function CardViewComponent(
  { paymentMethod, showSubmitButton, onSubmissionStateChange }: CardViewProps,
  ref: React.ForwardedRef<CardViewHandle>
) {
  const { config, paymentMethods } = useAdyenCheckout();
  const { subscribe, unsubscribe } = useComponent();
  const nativeRef = useRef(null);
  const subscribedKey = useRef<string | null>(null);
  const onChange = useRef(onSubmissionStateChange);
  useLayoutEffect(() => {
    onChange.current = onSubmissionStateChange;
  }, [onSubmissionStateChange]);

  useImperativeHandle(
    ref,
    () => ({
      submit() {
        const id = subscribedKey.current;
        if (id !== null) EmbeddedComponentBus.submit(id);
      },
    }),
    []
  );

  const [size, setSize] = useState<LayoutChangeEvent>();

  const handleLayoutChange = useCallback(
    (event: { nativeEvent: LayoutChangeEvent }) => {
      setSize(event.nativeEvent);
    },
    []
  );

  const _paymentMethod = useMemo(
    () =>
      paymentMethod ??
      paymentMethods?.paymentMethods?.find(
        (x) => x.type === PAYMENT_METHOD_TYPE
      ),
    [paymentMethod, paymentMethods]
  );

  const hasPaymentMethod = !!_paymentMethod;
  useLayoutEffect(() => {
    if (!hasPaymentMethod) return;
    const tag = findNodeHandle(nativeRef.current);
    if (tag == null) return;

    const key = String(tag);
    subscribedKey.current = key;
    subscribe(key, (busy) => onChange.current?.(busy));
    return () => {
      subscribedKey.current = null;
      unsubscribe(key);
    };
  }, [hasPaymentMethod, subscribe, unsubscribe]);

  useEffect(() => {
    if (!_paymentMethod) {
      console.error(`No payment method found for type ${PAYMENT_METHOD_TYPE}`);
    }
  }, [_paymentMethod]);

  if (!_paymentMethod) {
    return null;
  }

  const configuration =
    showSubmitButton === undefined
      ? config
      : { ...config, card: { ...config.card, showSubmitButton } };

  return (
    <NativeCardView
      ref={nativeRef}
      paymentMethod={JSON.stringify(_paymentMethod)}
      configuration={JSON.stringify(configuration)}
      onLayoutChange={handleLayoutChange}
      style={[styles.cardView, { height: size?.height }]}
    />
  );
}

/**
 * Type-safe wrapper for the native CardView component.
 * Automatically serializes PaymentMethod and Configuration objects to JSON strings.
 */
export const CardView = React.forwardRef(CardViewComponent);
