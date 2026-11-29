import { Platform } from 'react-native';

import { technicalDetails } from './bug-report';

jest.mock('expo-application', () => ({
  nativeApplicationVersion: '0.1.0',
  nativeBuildVersion: '42',
}));
jest.mock('expo-device', () => ({ modelName: 'iPhone 18 Pro Max' }));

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
