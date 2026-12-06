import ExpoModulesCore
import UIKit

// Asks iOS for time to finish work under way once the app goes to the background, such as Bite's
// answer coming (ADR 0197): without it iOS suspends the app within seconds and breaks its
// connections. Each hold has a key of its own, which JavaScript gives back once the work ended.
public class BackgroundTimeModule: Module {
  private var holds: [Int: UIBackgroundTaskIdentifier] = [:]
  private var lastKey = 0

  public func definition() -> ModuleDefinition {
    Name("BackgroundTime")

    // The hold's key, or 0 when iOS gives no time, as when background work is turned off.
    AsyncFunction("begin") { (name: String) -> Int in
      self.lastKey += 1
      let key = self.lastKey
      // Once the time is up iOS asks for the hold to end at once, or it ends the app.
      let task = UIApplication.shared.beginBackgroundTask(withName: name) { [weak self] in
        self?.end(key)
      }
      if task == .invalid { return 0 }
      self.holds[key] = task
      return key
    }.runOnQueue(.main)

    AsyncFunction("end") { (key: Int) in
      self.end(key)
    }.runOnQueue(.main)
  }

  /** Gives the hold's time back, once: on the main queue, as both functions and iOS call it. */
  private func end(_ key: Int) {
    guard let task = holds.removeValue(forKey: key) else { return }
    UIApplication.shared.endBackgroundTask(task)
  }
}
