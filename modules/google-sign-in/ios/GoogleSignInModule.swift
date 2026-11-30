import ExpoModulesCore
import GoogleSignIn

// Asks Google who the person is, with the Google Sign-In SDK. Its client ids are the GIDClientID and
// GIDServerClientID of Info.plist, which the app's config writes.
public class GoogleSignInModule: Module {
  public func definition() -> ModuleDefinition {
    Name("GoogleSignIn")

    Function("isConfigured") { () -> Bool in
      let clientId = Bundle.main.object(forInfoDictionaryKey: "GIDClientID") as? String
      return !(clientId ?? "").isEmpty
    }

    // The ID token, with the nonce in it as given, or nil when the person closed the sheet.
    AsyncFunction("signIn") { (nonce: String, promise: Promise) in
      guard let presenting = self.appContext?.utilities?.currentViewController() else {
        promise.reject("ERR_GOOGLE_NO_SCREEN", "There is no screen to show Google's sheet on")
        return
      }
      GIDSignIn.sharedInstance.signIn(
        withPresenting: presenting, hint: nil, additionalScopes: nil, nonce: nonce
      ) { result, error in
        if let error = error as? GIDSignInError, error.code == .canceled {
          promise.resolve(nil)
        } else if let error {
          promise.reject("ERR_GOOGLE_SIGN_IN", error.localizedDescription)
        } else if let token = result?.user.idToken?.tokenString {
          promise.resolve(token)
        } else {
          promise.reject("ERR_GOOGLE_SIGN_IN", "Google gave no ID token")
        }
      }
    }.runOnQueue(.main)
  }
}
