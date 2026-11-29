import { Platform } from 'react-native';

import { technicalDetails } from './bug-report';

jest.mock('expo-application', () => ({
  nativeApplicationVersion: '0.1.0',
  nativeBuildVersion: '42',
}));
const device = { modelName: 'iPhone 18 Pro Max', osVersion: '26.1' as string | null };
jest.mock('expo-device', () => device);

it("names the app's version and build, the system, the device and the language", () => {
  Platform.OS = 'ios';
  Object.defineProperty(Platform, 'Version', { get: () => '26.1', configurable: true });
  expect(technicalDetails('tr')).toEqual({
    app: '0.1.0 (42)',
    system: 'iOS 26.1',
    device: 'iPhone 18 Pro Max',
    language: 'tr',
  });
});

it('names the Android release, not its API level', () => {
  Platform.OS = 'android';
  Object.defineProperty(Platform, 'Version', { get: () => 35, configurable: true });
  device.osVersion = '15';
  device.modelName = 'Pixel 9';
  expect(technicalDetails('de')).toMatchObject({ system: 'Android 15', device: 'Pixel 9' });
});
