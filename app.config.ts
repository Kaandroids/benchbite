// The app's config is app.json. This gives the development build an identity of its own, so that it
// is installed beside a release build on the same phone rather than in its place (ADR 0096). A
// release build is made with APP_VARIANT=production, and an archive for the App Store also with
// IOS_BUILD_NUMBER, its build number (ADR 0213).
import type { ConfigContext, ExpoConfig } from 'expo/config';

// Google's OAuth clients (ADR 0185), which are not secrets: the web client, whose id Google's
// tokens carry on Android and Supabase checks, and an iOS client for each bundle id. Without the
// web client's id there is no Google sign-in, and on iOS none without the bundle id's iOS client
// either.
const GOOGLE_WEB_CLIENT_ID =
  '431236288905-76kv1ijlqtbv1v59nav1vqqos7h945en.apps.googleusercontent.com';
const GOOGLE_IOS_CLIENT_IDS = {
  production: '431236288905-i89r3on3untkq27bcht6gu4srrd4hg1k.apps.googleusercontent.com',
  development: '431236288905-nmd4cg01175tudre2tu3cvpevclsar4q.apps.googleusercontent.com',
};

const withGoogle = (app: ExpoConfig, iosClientId: string): ExpoConfig => ({
  ...app,
  plugins: [
    ...(app.plugins ?? []),
    ['./modules/google-sign-in/plugin.js', { iosClientId, webClientId: GOOGLE_WEB_CLIENT_ID }],
  ],
});

// The build number an archive for the App Store is given, as `pnpm build:ios:store` sets it: the
// app's and the watch app's, which must be the same and higher with each upload (ADR 0213).
const withBuildNumber = (app: ExpoConfig, buildNumber: string | undefined): ExpoConfig =>
  buildNumber ? { ...app, ios: { ...app.ios, buildNumber } } : app;

export default ({ config }: ConfigContext): ExpoConfig => {
  const app = config as ExpoConfig;
  if (process.env.APP_VARIANT === 'production') {
    return withGoogle(
      withBuildNumber(app, process.env.IOS_BUILD_NUMBER),
      GOOGLE_IOS_CLIENT_IDS.production,
    );
  }
  return withGoogle(
    {
      ...app,
      name: 'Benchbite Dev',
      scheme: 'benchbite-dev',
      ios: { ...app.ios, bundleIdentifier: 'com.benchbite.app.dev' },
      android: { ...app.android, package: 'com.benchbite.app.dev' },
    },
    GOOGLE_IOS_CLIENT_IDS.development,
  );
};
