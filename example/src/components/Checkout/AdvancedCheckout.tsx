import { useEffect, useCallback, useRef, useState } from 'react';
import { Text, ActivityIndicator, View } from 'react-native';
import { AdyenCheckout } from '@adyen/react-native';
import type {
  AdyenActionComponent,
  PaymentMethodsResponse,
  PaymentMethodData,
  PaymentDetailsData,
  AdyenError,
  AdyenComponent,
  StoredPaymentMethod,
} from '@adyen/react-native';
import Styles from '../common/Styles';
import { CardRetryContext } from '../CardFormCustomButton';
import TopView from './components/TopView';
import { useAppContext } from '../../hooks/useAppContext';
import { processAdyenError } from './utils/processAdyenError';
import { processError } from './utils/processError';
import { PaymentResponse } from '../../api/types';
import { CheckoutNavigator } from '../../router/CheckoutNavigator';
import { checkoutConfiguration } from '../../settings/checkoutConfiguration';

const AdvancedCheckout = () => {
  const { configuration, processResult, apiClient } = useAppContext();
  const [loading, setLoading] = useState(true);
  const retryCard = useRef<(() => void) | null>(null);
  const pendingCards = useRef(new WeakMap<AdyenComponent, () => void>());
  const [initError, setError] = useState<string | undefined>(undefined);
  const [paymentMethods, setPaymentMethods] = useState<
    PaymentMethodsResponse | undefined
  >(undefined);

  useEffect(() => {
    const refreshPaymentMethods = async () => {
      try {
        const paymentMethodsResponse =
          await apiClient.paymentMethods(configuration);
        setPaymentMethods(paymentMethodsResponse);
      } catch (e) {
        setError(String(e));
      } finally {
        setLoading(false);
      }
    };
    refreshPaymentMethods();
  }, [configuration, setPaymentMethods, setLoading, apiClient]);

  const finishCardSubmission = useCallback((component: AdyenComponent) => {
    const retry = pendingCards.current.get(component);
    pendingCards.current.delete(component);
    if (retry && retry === retryCard.current) retry();
  }, []);

  const didSubmit = useCallback(
    async (
      data: PaymentMethodData,
      nativeComponent: AdyenActionComponent,
      _extra: any // extra info for Apple and Google Pay
    ) => {
      if (data.paymentMethod.type === 'scheme' && retryCard.current) {
        if (pendingCards.current.has(nativeComponent)) return;
        pendingCards.current.set(nativeComponent, retryCard.current);
      }
      try {
        const result = await apiClient.payments(
          data,
          configuration,
          data.returnUrl
        );
        if (result.action) {
          nativeComponent.handle(result.action);
          return;
        }
        processResult(result, nativeComponent);
      } catch (error) {
        processError(error, nativeComponent);
      }
      finishCardSubmission(nativeComponent);
    },
    [configuration, processResult, apiClient, finishCardSubmission]
  );

  const didProvide = useCallback(
    async (data: PaymentDetailsData, nativeComponent: AdyenActionComponent) => {
      try {
        const result = await apiClient.paymentDetails(data);
        processResult(result, nativeComponent);
      } catch (error) {
        processError(error, nativeComponent);
      } finally {
        finishCardSubmission(nativeComponent);
      }
    },
    [processResult, apiClient, finishCardSubmission]
  );

  const didFail = useCallback(
    async (error: AdyenError, nativeComponent: AdyenComponent) => {
      finishCardSubmission(nativeComponent);
      processAdyenError(error, nativeComponent);
    },
    [finishCardSubmission]
  );

  const didComplete = useCallback(
    async (result: PaymentResponse, nativeComponent: AdyenComponent) => {
      finishCardSubmission(nativeComponent);
      processResult(result, nativeComponent);
    },
    [processResult, finishCardSubmission]
  );

  const onDisableStoredPaymentMethod = useCallback(
    async (
      storedPaymentMethod: StoredPaymentMethod,
      resolve: () => void,
      reject: () => void
    ) => {
      const success = await apiClient.tryRemoveStoredCard(
        storedPaymentMethod.id,
        configuration
      );
      if (success) {
        resolve();
      } else {
        reject();
      }
    },
    [configuration, apiClient]
  );

  if (loading) {
    return (
      <View style={Styles.centeredContent}>
        <ActivityIndicator size="large" />
      </View>
    );
  }

  if (initError) {
    return (
      <View style={Styles.centeredContent}>
        <Text testID="checkout-error" style={Styles.errorText}>
          {initError}
        </Text>
      </View>
    );
  }

  const baseConfig = checkoutConfiguration(configuration);
  const checkoutConfig = {
    ...baseConfig,
    dropin: {
      ...baseConfig.dropin,
      onDisableStoredPaymentMethod,
    },
  };

  return (
    <View style={Styles.page}>
      <TopView />
      <AdyenCheckout
        config={checkoutConfig}
        paymentMethods={paymentMethods}
        onSubmit={didSubmit}
        onAdditionalDetails={didProvide}
        onComplete={didComplete}
        onError={didFail}
      >
        <CardRetryContext.Provider value={retryCard}>
          <CheckoutNavigator
            showDropIn={true}
            showEmbeddedComponents={true}
            showDropBasedComponents={true}
            showInstant={true}
          />
        </CardRetryContext.Provider>
      </AdyenCheckout>
    </View>
  );
};

export default AdvancedCheckout;
