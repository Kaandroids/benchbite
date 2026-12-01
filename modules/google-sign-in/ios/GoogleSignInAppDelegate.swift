import ExpoModulesCore
import GoogleSignIn

// Hands Google the address its sign-in comes back to the app with.
public class GoogleSignInAppDelegate: ExpoAppDelegateSubscriber {
  public func application(
    _ app: UIApplication, open url: URL,
    options: [UIApplication.OpenURLOptionsKey: Any] = [:]
  ) -> Bool {
    return GIDSignIn.sharedInstance.handle(url)
  }
}
