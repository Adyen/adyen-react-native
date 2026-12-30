import { useAdyenCheckout, type PaymentMethod } from '@adyen/react-native';
import { View } from 'react-native';
import AdaptiveText from '../../common/AdaptiveText';
import PaymentMethodListItem from './PaymentMethodListItem';
import Styles from '../../common/Styles';

interface PaymentMethodsListProps {
  title: string;
  paymentMethods: PaymentMethod[] | undefined;
}

const PaymentMethodsList = ({
  title,
  paymentMethods,
}: PaymentMethodsListProps) => {
  const { start } = useAdyenCheckout();

  if (!paymentMethods) {
    return null;
  }

  return (
    <View>
      <AdaptiveText style={Styles.paddedTitle}>{title}</AdaptiveText>
      {paymentMethods.map((paymentMethod) => {
        return (
          <PaymentMethodListItem
            key={paymentMethod.type + paymentMethod.name}
            title={paymentMethod.name}
            subtitle={getDisclaimer(paymentMethod.configuration)}
            icon={icon(paymentMethod)}
            testID={`payment-method-${paymentMethod.type}`}
            onPress={() => start(paymentMethod.type)}
          />
        );
      })}
    </View>
  );
};

function icon(paymentMethod: PaymentMethod) {
  return paymentMethod.type === 'scheme' ? 'card' : paymentMethod.type;
}

function getDisclaimer(configuration?: object): string | undefined {
  if (
    !configuration ||
    !('disclaimerMessage' in configuration) ||
    typeof configuration.disclaimerMessage !== 'string'
  ) {
    return undefined;
  }

  const linkText =
    'disclaimerLinkText' in configuration &&
    typeof configuration.disclaimerLinkText === 'string'
      ? configuration.disclaimerLinkText
      : '';
  return configuration.disclaimerMessage.replace(
    /%\{linkText\}/g,
    () => linkText
  );
}

export default PaymentMethodsList;
