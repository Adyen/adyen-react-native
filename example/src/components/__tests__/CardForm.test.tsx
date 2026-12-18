/*
 * Copyright (c) 2026 Adyen N.V.
 *
 * This file is open source and available under the MIT license. See the LICENSE file for more info.
 */

import { beforeEach, expect, jest, test } from '@jest/globals';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { CardViewProps } from '@adyen/react-native';
import CardForm from '../CardForm';

const mockSubmit = jest.fn();
let mockCard: CardViewProps;

jest.mock('react', () => jest.requireActual('../../../../node_modules/react'));
jest.mock('react-native', () =>
  jest.requireActual('../../../../node_modules/react-native')
);

jest.mock(
  '@adyen/react-native',
  () => {
    const react = require('react');
    return {
      CardView: react.forwardRef(function MockCard(
        props: CardViewProps,
        ref: unknown
      ) {
        mockCard = props;
        react.useImperativeHandle(ref, () => ({ submit: mockSubmit }));
        return null;
      }),
    };
  },
  { virtual: true }
);

beforeEach(() => {
  mockSubmit.mockClear();
});

test('the default form uses only the native button', () => {
  const { queryByTestId } = render(<CardForm route={{ params: undefined }} />);
  expect(mockCard.showSubmitButton).not.toBe(false);
  expect(queryByTestId('card-form-submit-button')).toBeNull();
});

test('the custom button follows native validation and retry notifications', () => {
  const { getByTestId } = render(
    <CardForm route={{ params: { customButton: true } }} />
  );
  const button = () => getByTestId('card-form-submit-button');
  expect(mockCard.showSubmitButton).toBe(false);
  fireEvent.press(button());
  expect(mockSubmit).toHaveBeenCalledTimes(1);
  expect(button()).toBeEnabled();
  act(() => mockCard.onSubmissionStateChange?.(true));
  expect(button()).toBeDisabled();
  fireEvent.press(button());
  expect(mockSubmit).toHaveBeenCalledTimes(1);
  act(() => mockCard.onSubmissionStateChange?.(false));
  fireEvent.press(button());
  expect(mockSubmit).toHaveBeenCalledTimes(2);
});

test('a new form ignores notifications from the previous screen', () => {
  const route = { params: { customButton: true } };
  const first = render(<CardForm route={route} />);
  const previous = mockCard.onSubmissionStateChange!;
  act(() => previous(true));
  first.unmount();
  const { getByTestId } = render(<CardForm route={route} />);
  expect(getByTestId('card-form-submit-button')).toBeEnabled();
  act(() => mockCard.onSubmissionStateChange?.(true));
  act(() => previous(false));
  expect(getByTestId('card-form-submit-button')).toBeDisabled();
});
