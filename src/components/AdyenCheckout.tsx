import React, {
  useRef,
  useCallback,
  useEffect,
  type ReactNode,
  useState,
  useMemo,
} from 'react';
import { ErrorCode, ResultCode } from '../core';
import type {
  AdyenActionComponent,
  AdyenComponent,
  AdyenError,
  Configuration,
  PaymentDetailsData,
  PaymentMethodData,
  PaymentMethodsResponse,
  SessionConfiguration,
  SessionsResult,
} from '../core';
import {
  AdyenCheckoutContext,
  type AdyenCheckoutContextType,
} from '../hooks/useAdyenCheckout';
import { getWrapper } from '../modules/base/getWrapper';
import { SessionHelper } from '../modules/session/SessionHelperModule';
import { EmbeddedComponentBus } from '../modules/embedded/EmbeddedComponentBus';
import { EmbeddedComponentProxy } from '../modules/embedded/EmbeddedComponentProxy';
import type { SessionContext } from '../modules/session/types';
import { checkConfiguration } from './utils/checkConfiguration';
import { checkPaymentMethodsResponse } from './utils/checkPaymentMethodsResponse';
import {
  startEventListeners,
  type EventHandlerRefs,
} from './utils/startEventListeners';
import { AdyenComponentContext } from '../hooks/useComponent';
import { useSubscriptionManager } from '../hooks/useSubscriptionManager';

/**
 * Props for AdyenCheckout
 */
export type AdyenCheckoutProps = {
  /** Collection of all necessary configurations */
  config: Configuration;
  /** JSON response from Adyen API `\paymentMethods` */
  paymentMethods?: PaymentMethodsResponse;
  /** The payment session data from backend response. */
  session?: SessionConfiguration;
  /**
   * Event callback, called when the shopper selects the Pay button and payment details are valid.
   * @param data - The payment method data.
   * @param component - The Adyen payment component.
   * @param extra - Additional data (optional).
   */
  onSubmit?: (
    data: PaymentMethodData,
    component: AdyenActionComponent,
    extra?: any
  ) => void;
  /**
   * Event callback, called when payment about to be terminate.
   * @param data - The payment method data.
   * @param component - The Adyen payment component.
   */
  onError: (error: AdyenError, component: AdyenComponent) => void;
  /**
   * Event callback, called when a payment method requires more details, for example for native 3D Secure 2, or native QR code payment methods.
   * @param data - The payment method data.
   * @param component - The Adyen payment component.
   */
  onAdditionalDetails?: (
    data: PaymentDetailsData,
    component: AdyenActionComponent
  ) => void;
  /**
   * An optional callback function invoked when a payment session or component
   * interaction is successfully completed. This method provides the result of the session
   * and a reference to the Adyen component that triggered the completion.
   * @param result - The response object containing encoded result data and result code of the completed session.
   * @param component - The Adyen component instance that completed the interaction.
   */
  onComplete?: (result: SessionsResult, component: AdyenComponent) => void;
  /** Inner components */
  children: ReactNode;
};

function sessionComponent(viewId?: string): AdyenComponent {
  return viewId
    ? new EmbeddedComponentProxy(EmbeddedComponentBus, viewId)
    : SessionHelper;
}

export const AdyenCheckout: React.FC<AdyenCheckoutProps> = ({
  config,
  paymentMethods,
  session,
  onSubmit,
  onError,
  onAdditionalDetails,
  onComplete,
  children,
}) => {
  const onCompleteRef = useRef(onComplete);
  const onErrorRef = useRef(onError);
  const onSubmitRef = useRef(onSubmit);
  const onAdditionalDetailsRef = useRef(onAdditionalDetails);
  const configRef = useRef(config);

  const eventHandlerRefs = useMemo<EventHandlerRefs>(
    () => ({
      onSubmit: onSubmitRef,
      onError: onErrorRef,
      onComplete: onCompleteRef,
      onAdditionalDetails: onAdditionalDetailsRef,
      config: configRef,
    }),
    []
  );

  const { subscribe, unsubscribe, removeEventListeners, storeEventListeners } =
    useSubscriptionManager(eventHandlerRefs);

  const [sessionContext, setSessionContext] = useState<
    SessionContext | undefined
  >(undefined);

  const currentPaymentMethods = useMemo<
    PaymentMethodsResponse | undefined
  >(() => {
    return paymentMethods ?? sessionContext?.paymentMethods;
  }, [paymentMethods, sessionContext]);

  useEffect(() => {
    checkConfiguration(config);
    configRef.current = config;
  }, [config]);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    onErrorRef.current = onError;
  }, [onError]);

  useEffect(() => {
    onSubmitRef.current = onSubmit;
  }, [onSubmit]);

  useEffect(() => {
    onAdditionalDetailsRef.current = onAdditionalDetails;
  }, [onAdditionalDetails]);

  useEffect(() => {
    const completeHandler = ({
      viewId,
      ...result
    }: SessionsResult & { viewId?: string }) => {
      const failed = [
        ResultCode.refused,
        ResultCode.cancelled,
        ResultCode.error,
      ].includes(result.resultCode);
      onCompleteRef.current?.(
        result,
        failed ? sessionComponent(viewId) : SessionHelper
      );
    };
    const errorHandler = ({
      viewId,
      ...error
    }: AdyenError & { viewId?: string }) =>
      onErrorRef.current?.(error, sessionComponent(viewId));

    SessionHelper.assignCompletionHandler(completeHandler);
    SessionHelper.assignErrorHandler(errorHandler);

    return () => {
      SessionHelper.removeAllListeners();
      SessionHelper.hide(true);
    };
  }, []);

  useEffect(() => {
    if (session && !sessionContext) {
      SessionHelper.createSession(session, configRef.current)
        .then((sessionResponse) => setSessionContext(sessionResponse))
        .catch((error) => {
          const errorDTO: AdyenError = {
            message: String(error),
            errorCode: ErrorCode.sessionError,
          };
          onErrorRef.current?.(errorDTO, SessionHelper);
        });
    }
  }, [session, sessionContext]);

  const start = useCallback(
    (typeName: string) => {
      const validPaymentMethods = checkPaymentMethodsResponse(
        currentPaymentMethods
      );

      const { nativeComponent, paymentMethod } = getWrapper(
        typeName,
        validPaymentMethods
      );

      removeEventListeners(nativeComponent);
      const listeners = startEventListeners(nativeComponent, eventHandlerRefs);
      storeEventListeners(nativeComponent, listeners);

      if (paymentMethod) {
        const singlePaymentMethods = { paymentMethods: [paymentMethod] };
        const singlePaymentConfig = {
          ...configRef.current,
          dropin: { skipListWhenSinglePaymentMethod: true },
        };
        nativeComponent.open(singlePaymentMethods, singlePaymentConfig);
      } else {
        nativeComponent.open(validPaymentMethods, configRef.current);
      }
    },
    [
      eventHandlerRefs,
      currentPaymentMethods,
      removeEventListeners,
      storeEventListeners,
    ]
  );

  const checkoutContextValue = useMemo<AdyenCheckoutContextType>(
    () => ({
      start,
      config,
      paymentMethods: currentPaymentMethods,
      isReady: currentPaymentMethods !== undefined,
    }),
    [currentPaymentMethods, start, config]
  );

  return (
    <AdyenCheckoutContext.Provider value={checkoutContextValue}>
      <AdyenComponentContext.Provider
        value={useMemo(
          () => ({ subscribe, unsubscribe }),
          [subscribe, unsubscribe]
        )}
      >
        {children}
      </AdyenComponentContext.Provider>
    </AdyenCheckoutContext.Provider>
  );
};
