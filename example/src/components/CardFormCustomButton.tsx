import { useRef } from 'react';
import { Button, ScrollView, View } from 'react-native';
import { CardView, type CardViewHandle } from '@adyen/react-native';
import Styles from './common/Styles';

const CardFormCustomButton = () => {
  const cardViewRef = useRef<CardViewHandle>(null);

  return (
    <ScrollView>
      <CardView ref={cardViewRef} showSubmitButton={false} />
      <View style={Styles.padded}>
        <Button
          testID="card-form-submit-button"
          title="Pay"
          onPress={() => cardViewRef.current?.submit()}
        />
      </View>
    </ScrollView>
  );
};

export default CardFormCustomButton;
