import { useRef, useState } from 'react';
import { Button, ScrollView, Text, View } from 'react-native';
import { CardView, type CardViewHandle } from '@adyen/react-native';
import type { CheckoutStackParamList } from '../router/CheckoutNavigator';
import Styles from './common/Styles';

const CardWithCustomButton = () => {
  const card = useRef<CardViewHandle>(null);
  const [submitting, setSubmitting] = useState(false);

  return (
    <>
      <CardView
        ref={card}
        showSubmitButton={false}
        onSubmissionStateChange={setSubmitting}
      />
      <View style={Styles.padded}>
        <Button
          testID="card-form-submit-button"
          title={submitting ? 'Processing…' : 'Pay'}
          disabled={submitting}
          onPress={() => card.current?.submit()}
        />
      </View>
    </>
  );
};

type CardFormProps = {
  route: { params?: CheckoutStackParamList['CardForm'] };
};

const CardForm = ({ route }: CardFormProps) => {
  return (
    <ScrollView keyboardShouldPersistTaps="handled">
      <Text>Card Form Header</Text>
      {route.params?.customButton ? <CardWithCustomButton /> : <CardView />}
      <Text>Card Form Footer</Text>
    </ScrollView>
  );
};

export default CardForm;
