import ExpoModulesCore
import UIKit

// Asks iOS for time to finish work under way once the app goes to the background, such as Bite's
// answer coming (ADR 0197): without it iOS suspends the app within seconds and breaks its
// connections. Each hold has a key of its own, which JavaScript gives back once the work ended.
public class BackgroundTimeModule: Module {
  private let holds = Holds()

  public func definition() -> ModuleDefinition {
    Name("BackgroundTime")

    // The hold's key, or 0 when iOS gives no time, as when background work is turned off.
    AsyncFunction("begin") { (name: String) -> Int in
      self.holds.begin(name)
    }.runOnQueue(.main)

    AsyncFunction("end") { (key: Int) in
      self.holds.end(key)
    }.runOnQueue(.main)
  }
}

/// The holds under way, on the main queue. iOS's handler for a hold whose time is up keeps them,
/// so that it ends the hold also once the module is gone, as after a reload of JavaScript in
/// development: a hold left open past its time ends the app.
private final class Holds {
  private var tasks: [Int: UIBackgroundTaskIdentifier] = [:]
  private var lastKey = 0

  func begin(_ name: String) -> Int {
    lastKey += 1
    let key = lastKey
    let task = UIApplication.shared.beginBackgroundTask(withName: name) {
      self.end(key)
    }
    if task == .invalid { return 0 }
    tasks[key] = task
    return key
  }

  /// Gives the hold's time back, once: on the main queue, as both functions and iOS call it.
  func end(_ key: Int) {
    guard let task = tasks.removeValue(forKey: key) else { return }
    UIApplication.shared.endBackgroundTask(task)
  }
}
