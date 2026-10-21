//
// Copyright (c) 2026 Adyen N.V.
//
// This file is open source and available under the MIT license. See the LICENSE file for more info.
//

import type { InitialState } from '@react-navigation/native';

/**
 * Initial navigation state for a launch with the `validationHarness` launch property (iOS
 * process argument `-validationHarness`, Android intent extra `--ez validationHarness true`).
 * The harness has no menu entry, so this is its only way in; Home stays underneath it so the
 * harness can navigate back.
 */
export function validationHarnessInitialState(
  validationHarness?: boolean
): InitialState | undefined {
  if (!validationHarness) {
    return undefined;
  }
  return {
    routes: [
      {
        name: 'HomeStack',
        state: {
          index: 1,
          routes: [{ name: 'Home' }, { name: 'ValidationRoutes' }],
        },
      },
    ],
  };
}
