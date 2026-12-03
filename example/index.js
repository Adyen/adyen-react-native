/**
 * @format
 */

import React from 'react';
import { AppRegistry } from 'react-native';
import App from './src/App';
import { InMemoryConfigProvider } from './src/config/InMemoryConfigProvider';
import { DEFAULT_CONFIGURATION } from './src/Configuration';
import ApiClient from './src/api/APIClient';
import { name as appName } from './app.json';

const localProvider = new InMemoryConfigProvider(DEFAULT_CONFIGURATION);

const DefaultApp = (props) => (
  <App {...props} configProvider={localProvider} apiClient={ApiClient} />
);

AppRegistry.registerComponent(appName, () => DefaultApp);
