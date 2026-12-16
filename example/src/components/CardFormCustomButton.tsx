import {
  createContext,
  type RefObject,
  useContext,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Button, ScrollView, View } from 'react-native';
import { CardView, type CardViewHandle } from '@adyen/react-native';
import Styles from './common/Styles';

export const CardRetryContext = createContext<RefObject<
  (() => void) | null
> | null>(null);

const CardFormCustomButton = () => {
  const cardViewRef = useRef<CardViewHandle>(null);
  const [submitting, setSubmitting] = useState(false);
  const retry = useContext(CardRetryContext);

  useEffect(() => {
    if (!retry) return;
    retry.current = () => setSubmitting(false);
    return () => {
      retry.current = null;
    };
  }, [retry]);

  return (
    <ScrollView>
      <CardView
        ref={cardViewRef}
        showSubmitButton={false}
        onSubmitStarted={() => setSubmitting(true)}
      />
      <View style={Styles.padded}>
        <Button
          testID="card-form-submit-button"
          title={submitting ? 'Processing…' : 'Pay'}
          disabled={submitting}
          onPress={() => cardViewRef.current?.submit()}
        />
      </View>
    </ScrollView>
  );
};

export default CardFormCustomButton;
