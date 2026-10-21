//
// Copyright (c) 2026 Adyen N.V.
//
// This file is open source and available under the MIT license. See the LICENSE file for more info.
//

import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';

// The example workspace installs its own React and React Native copies; the renderer runs on the
// repository root copies, so the example module paths are pointed at those.
jest.mock('react', () =>
  jest.requireActual('../../../../../node_modules/react')
);
jest.mock('react/jsx-runtime', () =>
  jest.requireActual('../../../../../node_modules/react/jsx-runtime')
);
jest.mock('react-native', () =>
  jest.requireActual('../../../../../node_modules/react-native')
);

const mockRegisteredScreens: string[] = [];

// The navigation packages live only in the example workspace, which Jest does not resolve, so
// the stack records the screens it is given instead of rendering them.
jest.mock(
  '@react-navigation/native-stack',
  () => ({
    createNativeStackNavigator: () => ({
      Navigator: ({ children }: { children: unknown }) => children,
      Screen: ({ name }: { name: string }) => {
        mockRegisteredScreens.push(name);
        return null;
      },
    }),
  }),
  { virtual: true }
);

jest.mock('../../index', () => ({}));

jest.mock('../../../hooks/useAppContext', () => ({
  useAppContext: () => ({ navigateToSettings: () => undefined }),
}));

import Home from '../../Home/HomeView';
import { HomeStackNavigator } from '../../../router/HomeStackNavigator';
import { validationHarnessInitialState } from '../../../router/validationHarness';

const HARNESS_ROUTE = 'ValidationRoutes';
const TABS = ['Sessions', 'Advanced', 'API-Only'];

describe('validation harness reachability', () => {
  beforeEach(() => {
    mockRegisteredScreens.length = 0;
  });

  test('no Home menu tab exposes the validation harness', () => {
    const navigate = jest.fn();
    render(<Home {...({ navigation: { navigate } } as any)} />);

    const menuItems: string[] = [];
    for (const tab of TABS) {
      fireEvent.press(screen.getByTestId(`tab-${tab}`));
      const items = screen.queryAllByTestId(/^menu-item-/);
      expect(items.length).toBeGreaterThan(0);
      menuItems.push(...items.map((item) => item.props.testID as string));
    }

    expect(menuItems).not.toContain(`menu-item-${HARNESS_ROUTE}`);
    expect(menuItems).toEqual(
      expect.arrayContaining([
        'menu-item-SessionsDropInCheckout',
        'menu-item-SessionsComponentsCheckout',
        'menu-item-AdvancedCheckout',
        'menu-item-CustomCard',
        'menu-item-StoredCards',
      ])
    );
  });

  test('the home stack keeps the harness route registered', () => {
    render(<HomeStackNavigator />);

    expect(mockRegisteredScreens).toContain(HARNESS_ROUTE);
    expect(mockRegisteredScreens).toContain('Home');
  });

  test('the harness launch property opens the harness on top of Home', () => {
    render(<HomeStackNavigator />);

    const state = validationHarnessInitialState(true);
    const homeStack = state?.routes[0];
    expect(homeStack?.name).toBe('HomeStack');
    const stackRoutes = (homeStack?.state?.routes ?? []).map(
      (route) => route.name
    );
    expect(stackRoutes).toEqual(['Home', HARNESS_ROUTE]);
    expect(homeStack?.state?.index).toBe(1);
    stackRoutes.forEach((name) =>
      expect(mockRegisteredScreens).toContain(name)
    );
  });

  test('a normal launch keeps the default navigation state', () => {
    expect(validationHarnessInitialState(undefined)).toBeUndefined();
    expect(validationHarnessInitialState(false)).toBeUndefined();
  });
});
