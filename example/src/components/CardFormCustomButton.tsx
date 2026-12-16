import { createContext, useContext, useRef } from 'react';
import { Button, ScrollView, View } from 'react-native';
import { CardView, type CardViewHandle } from '@adyen/react-native';
import Styles from './common/Styles';

export const CardSubmittingContext = createContext(false);

const CardFormCustomButton = () => {
  const cardViewRef = useRef<CardViewHandle>(null);
  const submitting = useContext(CardSubmittingContext);

  return (
    <ScrollView>
      <CardView ref={cardViewRef} showSubmitButton={false} />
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
