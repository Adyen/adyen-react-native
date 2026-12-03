import type { AppConfiguration } from '../settings/types';
import type { ConfigProvider } from './ConfigProvider';

export class InMemoryConfigProvider implements ConfigProvider {
  private current: AppConfiguration;

  constructor(readonly initialConfiguration: AppConfiguration) {
    this.current = { ...initialConfiguration };
  }

  async loadConfiguration(): Promise<AppConfiguration> {
    return { ...this.current };
  }

  async saveConfiguration(configuration: AppConfiguration): Promise<void> {
    this.current = configuration;
  }

  async updateConfiguration(partial: Partial<AppConfiguration>): Promise<void> {
    this.current = { ...this.current, ...partial };
  }
}
