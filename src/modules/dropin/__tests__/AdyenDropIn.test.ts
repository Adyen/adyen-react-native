import { beforeEach, describe, expect, jest, test } from '@jest/globals';
import { readFileSync } from 'fs';
import { join } from 'path';

type TaskProvider = () => (data: unknown) => Promise<void>;

const ANDROID_DROP_IN_MODULE = join(
  __dirname,
  '../../../../android/src/main/java/com/adyenreactnativesdk/component/dropin/DropInModule.kt'
);
const ANDROID_TASK_NAME_PATTERN = /const val TASK_NAME = "([^"]+)"/;

const mockRegisterHeadlessTask =
  jest.fn<(taskKey: string, taskProvider: TaskProvider) => void>();
const mockPlatform = {
  OS: 'android',
  select: (options: Record<string, unknown>) =>
    options[mockPlatform.OS] ?? options.default,
};

jest.mock('react-native', () => ({
  AppRegistry: { registerHeadlessTask: mockRegisterHeadlessTask },
  NativeModules: {
    AdyenDropIn: {
      addListener: jest.fn(),
      removeListeners: jest.fn(),
      getConstants: () => ({ supportedEvents: [] }),
    },
  },
  Platform: mockPlatform,
}));

async function loadAdyenDropIn(os: 'android' | 'ios') {
  mockPlatform.OS = os;
  jest.resetModules();
  await import('../AdyenDropIn');
}

function readAndroidTaskName() {
  const source = readFileSync(ANDROID_DROP_IN_MODULE, 'utf8');
  return ANDROID_TASK_NAME_PATTERN.exec(source)?.[1];
}

describe('AdyenDropIn', () => {
  beforeEach(() => {
    mockRegisterHeadlessTask.mockClear();
  });

  test('registers the Drop-in headless task on Android', async () => {
    await loadAdyenDropIn('android');

    expect(mockRegisterHeadlessTask).toHaveBeenCalledTimes(1);
    expect(mockRegisterHeadlessTask.mock.calls[0]?.[0]).toBe(
      'ADYEN_DROPIN_TASK'
    );
  });

  test('registers the task name that Android native code starts', async () => {
    await loadAdyenDropIn('android');

    const androidTaskName = readAndroidTaskName();

    expect(androidTaskName).toBeDefined();
    expect(mockRegisterHeadlessTask.mock.calls[0]?.[0]).toBe(androidTaskName);
  });

  test('keeps the Drop-in headless task pending', async () => {
    await loadAdyenDropIn('android');
    const taskProvider = mockRegisterHeadlessTask.mock.calls[0]?.[1];
    const onSettled = jest.fn();

    taskProvider?.()({}).then(onSettled, onSettled);
    await new Promise((resolve) => setImmediate(resolve));

    expect(taskProvider).toBeDefined();
    expect(onSettled).not.toHaveBeenCalled();
  });

  test('does not register a headless task on iOS', async () => {
    await loadAdyenDropIn('ios');

    expect(mockRegisterHeadlessTask).not.toHaveBeenCalled();
  });
});
