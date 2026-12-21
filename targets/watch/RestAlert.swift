import SwiftUI
import UserNotifications
import WatchKit

/// Signals the end of the rests of the workout the watch measures (ADR 0112, ADR 0114): a local
/// notification, which taps the wrist with the app closed or the wrist down, and, with the app
/// open, a tap and the rest-over screen instead.
@MainActor
final class RestAlert: NSObject, ObservableObject, UNUserNotificationCenterDelegate {
  /// The rest a signal is set for: its workout, when it ends, and the set after it.
  struct Rest: Equatable {
    let workoutId: String
    let endsAt: Double
    /// As "Set 4 · 80 kg × 8".
    let next: String?
  }

  /// A rest that ended while the app was open, until Go.
  @Published var over: Rest?
  /// Whether the user lets the app notify, without which a rest's end is not signalled with the
  /// app closed; as last read.
  @Published private(set) var allowed = false
  /// Whether the user said no to notifications, as last read: the phone then keeps signalling the
  /// rests (ADR 0228).
  @Published private(set) var refused = false

  /// What the notification and the rest-over screen say.
  static var title: String { L10n.t("restOver") }

  private static let id = "rest-end"
  /// A rest that ended longer ago than this, when the app comes back, is not signalled again.
  private static let late: TimeInterval = 2
  private var rest: Rest?
  private var timer: Timer?

  override init() {
    super.init()
    UNUserNotificationCenter.current().delegate = self
    readPermission()
  }

  /// Asks to signal rests, once the user joins a workout or the phone starts one on the watch;
  /// tells whether it may.
  func requestPermission(_ answer: @escaping @MainActor (Bool) -> Void = { _ in }) {
    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound]) {
      granted, _ in
      Task { @MainActor in
        self.allowed = granted
        // A no now, or one given before, which the system answers without asking again.
        self.refused = !granted
        answer(granted)
      }
    }
  }

  /// Reads again whether the user lets the app notify, as they may change it in the settings;
  /// asks when they have not been asked yet and `asking`, as for a workout the watch measures.
  func readPermission(asking: Bool = false) {
    UNUserNotificationCenter.current().getNotificationSettings { settings in
      let status = settings.authorizationStatus
      Task { @MainActor in
        if asking && status == .notDetermined {
          self.requestPermission()
        } else {
          self.allowed = status == .authorized
          self.refused = status == .denied
        }
      }
    }
  }

  /// Signals the end of this rest, or of none, in place of the one before.
  func signal(_ rest: Rest?) {
    guard rest != self.rest else { return }
    if rest == nil, let current = self.rest {
      // The phone ends a rest by its own clock, which may run ahead of the watch's: one about to
      // end is still signalled.
      if current.endsAt / 1000 - Date().timeIntervalSince1970 < Self.late { return }
    }
    self.rest = rest
    timer?.invalidate()
    timer = nil
    let center = UNUserNotificationCenter.current()
    center.removePendingNotificationRequests(withIdentifiers: [Self.id])
    guard let rest else { return }
    over = nil
    let seconds = rest.endsAt / 1000 - Date().timeIntervalSince1970
    guard seconds > 0 else { return }
    let content = UNMutableNotificationContent()
    content.title = Self.title
    content.body = rest.next ?? ""
    content.sound = .default
    center.add(
      UNNotificationRequest(
        identifier: Self.id, content: content,
        trigger: UNTimeIntervalNotificationTrigger(timeInterval: seconds, repeats: false)))
    // Fires only while the app runs; with it closed, the notification signals the rest.
    timer = Timer.scheduledTimer(withTimeInterval: seconds, repeats: false) { [weak self] _ in
      Task { @MainActor in self?.ring(rest) }
    }
  }

  private func ring(_ rest: Rest) {
    guard rest == self.rest, Date().timeIntervalSince1970 - rest.endsAt / 1000 < Self.late else {
      return
    }
    WKInterfaceDevice.current().play(.notification)
    over = rest
  }

  /// With the app open, the rest-over screen shows instead of the notification.
  nonisolated func userNotificationCenter(
    _ center: UNUserNotificationCenter, willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    completionHandler([])
  }
}
