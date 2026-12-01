// Gives the build Google's client ids (ADR 0185): on iOS the SDK's keys in Info.plist and the
// address Google's sign-in comes back to, the iOS client id reversed; on Android the web client id
// Credential Manager asks for, in the manifest. iOS needs both ids, Android only the web client's;
// without them that system has no Google sign-in. The ids are not secrets: they are in every
// build, and only name the app to Google.
const { AndroidConfig, withAndroidManifest, withInfoPlist } = require('expo/config-plugins');

// The key GoogleSignInModule.kt reads the web client id by.
const WEB_CLIENT_ID = 'com.benchbite.googlesignin.WEB_CLIENT_ID';

/** "<id>.apps.googleusercontent.com" read backwards, as Google's URL scheme for the iOS client. */
const urlScheme = (iosClientId) => iosClientId.split('.').reverse().join('.');

/** @type {import('expo/config-plugins').ConfigPlugin<{ iosClientId?: string, webClientId?: string }>} */
module.exports = (config, { iosClientId, webClientId } = {}) => {
  if (!webClientId) {
    return config;
  }
  if (iosClientId) {
    config = withInfoPlist(config, (plist) => {
      plist.modResults.GIDClientID = iosClientId;
      plist.modResults.GIDServerClientID = webClientId;
      plist.modResults.CFBundleURLTypes = [
        ...(plist.modResults.CFBundleURLTypes ?? []),
        { CFBundleURLSchemes: [urlScheme(iosClientId)] },
      ];
      return plist;
    });
  }
  return withAndroidManifest(config, (manifest) => {
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(
      AndroidConfig.Manifest.getMainApplicationOrThrow(manifest.modResults),
      WEB_CLIENT_ID,
      webClientId,
    );
    return manifest;
  });
};
