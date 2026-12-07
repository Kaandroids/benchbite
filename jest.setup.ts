// Runs before every test file.

// The Supabase client refuses to start without these. Tests never reach the server: modules that
// call it are mocked.
process.env.EXPO_PUBLIC_SUPABASE_URL = 'http://127.0.0.1:54321';
process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY = 'test-publishable-key';

// Values kept on the device (src/lib/device-storage.ts), in memory for each test file, as the
// native store is not there; a test that needs to see them mocks the store itself.
jest.mock('expo-sqlite/kv-store', () => {
  const items = new Map<string, string>();
  return {
    Storage: {
      getItemSync: (key: string) => items.get(key) ?? null,
      setItemSync: (key: string, value: string) => void items.set(key, value),
      removeItemSync: (key: string) => void items.delete(key),
      clearSync: () => items.clear(),
    },
  };
});

// RevenueCat's SDK, whose native module is not there and whose web fallback Jest cannot load. The
// purchases are off in the tests, as no key is set; a test that needs the SDK mocks these calls.
jest.mock('react-native-purchases', () => ({
  __esModule: true,
  default: {
    configure: jest.fn(),
    logIn: jest.fn(() => Promise.resolve({ customerInfo: {}, created: false })),
    getOfferings: jest.fn(() => Promise.resolve({ all: {}, current: null })),
    checkTrialOrIntroductoryPriceEligibility: jest.fn(() => Promise.resolve({})),
    purchasePackage: jest.fn(),
    restorePurchases: jest.fn(),
    PURCHASES_ERROR_CODE: { PURCHASE_CANCELLED_ERROR: '1', PAYMENT_PENDING_ERROR: '20' },
    INTRO_ELIGIBILITY_STATUS: {
      INTRO_ELIGIBILITY_STATUS_UNKNOWN: 0,
      INTRO_ELIGIBILITY_STATUS_INELIGIBLE: 1,
      INTRO_ELIGIBILITY_STATUS_ELIGIBLE: 2,
    },
  },
}));
