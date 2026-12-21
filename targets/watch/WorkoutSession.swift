import Foundation
import HealthKit
import WatchKit

/// The watch's workout session for the workout it follows (ADR 0113): it keeps the app running with
/// the wrist down, measures the heart rate and the calories, and, when the phone saves its log,
/// saves the watch's workout to the health store with them, as a watch's workout app does, while
/// the phone saves workouts there too (ADR 0230). A workout the phone lets go of is left out.
///
/// What the phone last said decides, whatever order things happen in: `sync` keeps each state it
/// sends, and each step that ends, whether taking up a session after a relaunch, asking the user
/// or a session ending, looks at it again. Before the phone has said anything since launch, nothing
/// starts or ends.
@MainActor
final class WorkoutSession: NSObject, ObservableObject {
  /// The latest heart rate, in beats a minute, while a session runs and measures it.
  @Published private(set) var heartRate: Int?
  /// What the session of the workout saved last measured over it, for its summary (ADR 0119).
  @Published private(set) var totals: Totals?

  struct Totals {
    let workoutId: String
    /// The average heart rate, in beats a minute, and the active calories; none when not measured.
    let averageBpm: Int?
    let kcal: Int?
  }

  private nonisolated static let heartRateType = HKQuantityType(.heartRate)
  private nonisolated static let calories = HKQuantityType(.activeEnergyBurned)
  private static let workoutIdKey = "workoutSession.workoutId"

  /// How long a heart rate is shown without a newer one: the sensor measures every few seconds
  /// during a workout, and stops once the watch is off the wrist (ADR 0116).
  private static let heartRateFor: TimeInterval = 30
  /// As long as a workout can be on the phone: one older is let go of, as left open there.
  private static let longest: TimeInterval = 12 * 3600

  private let store = HKHealthStore()
  /// The phone's latest state, none until it has sent one since launch.
  private var said: WatchState?
  /// While a session the system kept running while the app was ended is taken up.
  private var recovering = false
  /// While the user is asked to allow the health store.
  private var asking = false
  /// Workouts whose session ended from outside, as by another workout app, not started again.
  private var stopped: Set<String> = []

  private var session: HKWorkoutSession?
  private var builder: HKLiveWorkoutBuilder?
  /// The phone's workout the session measures, whose rests the watch signals while it runs
  /// (ADR 0114); kept so that a session taken up knows it.
  @Published private(set) var measuring: String? {
    didSet { UserDefaults.standard.set(measuring, forKey: Self.workoutIdKey) }
  }
  /// While the workout of the session that ended is saved or left out.
  private var ending = false
  /// Ends a session that has run as long as a workout can.
  private var cap: Timer?
  /// Forgets the heart rate once no newer one came for `heartRateFor`.
  private var heartRateExpiry: Timer?
  /// The phone opened the app to start a workout on the watch too (ADR 0115).
  private enum PhoneStart {
    /// While the session before still ran or ended: the next may start in the background for a
    /// while once it has ended.
    case deferred(since: Date)
    /// A session started for it waits for its workout, and ends with the timer.
    case waiting(Timer)
  }

  private var phoneStart: PhoneStart?
  /// How long a session started for the phone waits for its workout, and a deferred start holds.
  private static let wait: TimeInterval = 60
  /// The workout of a session started in the background that has not run yet: one the system
  /// refuses is started again once the app is active, not taken for stopped from outside.
  private var startedInBackground: String?

  #if DEBUG
    /// Shows what a sample says a session measured, with no session of its own (Sample.swift).
    func show(_ sample: Sample) {
      heartRate = sample.bpm
      if let workoutId = sample.states.compactMap(\.workout).last?.id {
        totals = Totals(workoutId: workoutId, averageBpm: sample.averageBpm, kcal: sample.kcal)
      }
    }
  #endif

  /// Takes up the session the system kept running while the app was ended, which it says by
  /// launching the app to recover it; until then nothing starts or ends.
  func recover() {
    guard HKHealthStore.isHealthDataAvailable() else { return }
    guard session == nil else {
      Log.session.info("Recovery asked with a session already held")
      return
    }
    Log.session.info("Recovering the active session")
    recovering = true
    store.recoverActiveWorkoutSession { [weak self] session, error in
      Task { @MainActor in
        guard let self else { return }
        if let error {
          Log.session.error("Could not recover: \(error.localizedDescription, privacy: .public)")
        }
        let workoutId = UserDefaults.standard.string(forKey: Self.workoutIdKey)
        Log.session.info(
          "Recovered: \(session != nil, privacy: .public), for \(workoutId ?? "none", privacy: .public)"
        )
        if let session {
          self.adopt(session, workoutId: workoutId)
        }
        self.recovering = false
        self.reconcile()
      }
    }
  }

  /// Starts a session at once for the workout the phone starts on the watch too, which opened the
  /// app for it (ADR 0115): the one time a session may start with the app in the background, as
  /// the system launches it there. It takes the workout once the phone's state says the watch
  /// follows it, and ends when none comes.
  /// While the session of the workout before still runs or ends, as when the phone ends one to
  /// start the next, the next session starts once it has ended.
  func startForPhone() {
    guard HKHealthStore.isHealthDataAvailable(),
      store.authorizationStatus(for: HKObjectType.workoutType()) != .notDetermined
    else { return }
    Log.session.info("The phone opened the app to start a workout")
    guard session == nil, !ending, !recovering else {
      Log.session.info("Start deferred: a session is held, ends or is recovered")
      phoneStart = .deferred(since: Date())
      return
    }
    guard let session = makeSession() else { return }
    adopt(session, workoutId: nil)
    session.startActivity(with: Date())
    let timer = Timer.scheduledTimer(withTimeInterval: Self.wait, repeats: false) { [weak self] _ in
      Task { @MainActor in self?.stopWaiting(session) }
    }
    phoneStart = .waiting(timer)
    reconcile()
  }

  /// Ends the session started for the phone if it still waits for its workout.
  private func stopWaiting(_ session: HKWorkoutSession) {
    guard session === self.session, case .waiting = phoneStart, measuring == nil else { return }
    Log.session.info("No workout came for the phone's start")
    end(session, saved: false, toHealth: false, at: Date())
  }

  /// Forgets the phone's start, once a session takes its workout or ends.
  private func clearPhoneStart() {
    if case .waiting(let timer) = phoneStart { timer.invalidate() }
    phoneStart = nil
  }

  /// Looks again once the app is active, when a session can start.
  func becameActive() {
    reconcile()
  }

  /// Takes a state the phone sent: the workout it runs, whether the watch follows it, and how the
  /// latest ended.
  func sync(_ state: WatchState) {
    said = state
    reconcile()
  }

  /// Starts, ends or keeps the session as the phone said, once nothing else is under way.
  private func reconcile() {
    guard !recovering, !asking, !ending else { return }
    if session != nil, measuring == nil, case .waiting = phoneStart {
      guard let workout = followed() else { return }
      clearPhoneStart()
      measuring = workout.workoutId
      collect(from: Self.date(workout.startedAt))
      return
    }
    guard let said else {
      if session != nil { Log.session.info("Holding the session until the phone says something") }
      return
    }
    if let session {
      guard let measuring else {
        Log.session.info("Ending a session that measures no workout")
        return end(session, saved: false, toHealth: false, at: Date())
      }
      if let end = said.ended.first(where: { $0.id == measuring }) {
        Log.session.info("The phone ended \(measuring, privacy: .public), saved \(end.saved, privacy: .public)")
        self.end(
          session, saved: end.saved, toHealth: said.savesToHealth,
          at: end.endedAt.map(Self.date) ?? Date())
      } else if let running = said.workout?.id, running != measuring {
        Log.session.info(
          "The phone runs \(running, privacy: .public), not \(measuring, privacy: .public)")
        // The phone runs another workout, and says nothing of how this one ended. Running none,
        // as while it starts or signs in again, it may still run this one.
        self.end(session, saved: false, toHealth: false, at: Date())
      } else if let start = builder?.startDate, Date().timeIntervalSince(start) > Self.longest {
        Log.session.info("Ending \(measuring, privacy: .public): it ran too long")
        self.end(session, saved: false, toHealth: false, at: Date())
      } else if said.workout == nil {
        Log.session.info(
          "Keeping \(measuring, privacy: .public): the phone runs none and has not said it ended")
      }
      return
    }
    // A session cannot start with the app in the background, save for one the phone opened the
    // app for (`startForPhone`); it starts once the app is active.
    var forPhone = false
    if case .deferred(let since) = phoneStart {
      forPhone = Date().timeIntervalSince(since) < Self.wait
    }
    let background = WKApplication.shared().applicationState == .background
    guard let followed = followed(), HKHealthStore.isHealthDataAvailable(), forPhone || !background
    else { return }
    if store.authorizationStatus(for: HKObjectType.workoutType()) == .notDetermined {
      asking = true
      store.requestAuthorization(
        toShare: [HKObjectType.workoutType(), Self.calories, Self.heartRateType],
        read: [Self.calories, Self.heartRateType]
      ) { _, _ in
        Task { @MainActor in
          self.asking = false
          self.reconcile()
        }
      }
      return
    }
    begin(followed, inBackground: background)
  }

  /// The phone's workout the watch is to follow, if any: one it follows that has not ended, nor
  /// been stopped here.
  private func followed() -> (workoutId: String, startedAt: Double)? {
    guard let said, let workout = said.workout, workout.follows, !stopped.contains(workout.id),
      !said.ended.contains(where: { $0.id == workout.id })
    else { return nil }
    return (workoutId: workout.id, startedAt: workout.startedAt)
  }

  /// Measures the phone's workout, from when it started there, so that the saved workout covers
  /// the log's time and the phone takes it for the same workout (ADR 0105, ADR 0106).
  private func begin(_ followed: (workoutId: String, startedAt: Double), inBackground: Bool) {
    Log.session.info(
      "Starting for \(followed.workoutId, privacy: .public), in the background \(inBackground, privacy: .public)"
    )
    guard let session = makeSession() else {
      stopped.insert(followed.workoutId)
      return
    }
    adopt(session, workoutId: followed.workoutId)
    clearPhoneStart()
    startedInBackground = inBackground ? followed.workoutId : nil
    let start = Self.date(followed.startedAt)
    session.startActivity(with: start)
    collect(from: start)
  }

  /// A session for a strength workout, with a builder that measures it; none when it cannot be.
  private func makeSession() -> HKWorkoutSession? {
    let configuration = HKWorkoutConfiguration()
    configuration.activityType = .traditionalStrengthTraining
    configuration.locationType = .indoor
    do {
      let session = try HKWorkoutSession(healthStore: store, configuration: configuration)
      session.associatedWorkoutBuilder().dataSource = HKLiveWorkoutDataSource(
        healthStore: store, workoutConfiguration: configuration)
      return session
    } catch {
      Log.session.error("Could not start: \(error.localizedDescription, privacy: .public)")
      return nil
    }
  }

  /// Collects the session's measurements from `start`, and ends it once it has run too long.
  private func collect(from start: Date) {
    builder?.beginCollection(withStart: start) { _, error in
      if let error { Log.session.error("Could not collect: \(error.localizedDescription, privacy: .public)") }
    }
    limit(from: start)
  }

  /// Looks again once the session has run as long as a workout can, as the phone, not opened,
  /// may never say it ended.
  private func limit(from start: Date) {
    cap?.invalidate()
    let left = max(1, start.addingTimeInterval(Self.longest + 1).timeIntervalSinceNow)
    cap = Timer.scheduledTimer(withTimeInterval: left, repeats: false) { [weak self] _ in
      Task { @MainActor in self?.reconcile() }
    }
  }

  /// Ends the session, then its workout, to the time the log ends: summed up when the phone saved
  /// its log, and saved to the health store when it also saves workouts there (ADR 0230), else
  /// left out. The workout is closed at once, as the session's own news of its end can wait while
  /// the app is in the background, and the workout closes only once the session has ended.
  private func end(
    _ session: HKWorkoutSession, saved: Bool, toHealth: Bool, at end: Date
  ) {
    guard let builder else {
      Log.session.error("Cannot end a session without its builder")
      return
    }
    let workoutId = measuring
    self.session = nil
    self.builder = nil
    measuring = nil
    heartRate = nil
    heartRateExpiry?.invalidate()
    heartRateExpiry = nil
    cap?.invalidate()
    cap = nil
    clearPhoneStart()
    startedInBackground = nil
    ending = true
    if session.state != .ended { session.end() }
    builder.endCollection(withEnd: max(end, builder.startDate ?? end)) { _, error in
      if let error {
        Log.session.error("Could not end: \(error.localizedDescription, privacy: .public)")
        builder.discardWorkout()
      } else if saved {
        let totals = workoutId.map { Self.totals(of: builder, for: $0) }
        Task { @MainActor in self.totals = totals }
        if toHealth {
          builder.finishWorkout { _, error in
            if let error {
              Log.session.error("Could not save: \(error.localizedDescription, privacy: .public)")
            }
          }
        } else {
          Log.session.info("Not saved to the health store: the phone does not save workouts")
          builder.discardWorkout()
        }
      } else {
        builder.discardWorkout()
      }
      Task { @MainActor in
        self.ending = false
        self.reconcile()
      }
    }
  }

  /// A session that ended from outside, as by another workout app, or failed, is left out, and not
  /// started again; save for one the system refused to start in the background, which starts
  /// again once the app is active.
  private func sessionEnded(_ session: HKWorkoutSession) {
    guard session === self.session else { return }
    Log.session.info("The session ended from outside, for \(self.measuring ?? "none", privacy: .public)")
    if let measuring, measuring != startedInBackground { stopped.insert(measuring) }
    end(session, saved: false, toHealth: false, at: Date())
  }

  /// A session that runs started, wherever it started.
  private func sessionRuns(_ session: HKWorkoutSession) {
    guard session === self.session else { return }
    startedInBackground = nil
  }

  private func adopt(_ session: HKWorkoutSession, workoutId: String?) {
    self.session = session
    session.delegate = self
    builder = session.associatedWorkoutBuilder()
    builder?.delegate = self
    measuring = workoutId
    if let start = builder?.startDate { limit(from: start) }
  }

  private func measured(_ beats: Int?, by builder: HKLiveWorkoutBuilder) {
    // A reading the ending session's builder still sends is not the next workout's.
    guard builder === self.builder, !ending else { return }
    heartRate = beats
    heartRateExpiry?.invalidate()
    heartRateExpiry = Timer.scheduledTimer(withTimeInterval: Self.heartRateFor, repeats: false) {
      [weak self] _ in
      Task { @MainActor in self?.heartRate = nil }
    }
  }

  /// What the builder measured over the whole workout.
  private nonisolated static func totals(of builder: HKLiveWorkoutBuilder, for workoutId: String)
    -> Totals
  {
    let perMinute = HKUnit.count().unitDivided(by: .minute())
    let bpm = builder.statistics(for: heartRateType)?.averageQuantity()?.doubleValue(for: perMinute)
    let kcal = builder.statistics(for: calories)?.sumQuantity()?.doubleValue(for: .kilocalorie())
    return Totals(
      workoutId: workoutId, averageBpm: bpm.map { Int($0.rounded()) },
      kcal: kcal.map { Int($0.rounded()) })
  }

  private static func date(_ milliseconds: Double) -> Date {
    Date(timeIntervalSince1970: milliseconds / 1000)
  }
}

extension WorkoutSession: HKWorkoutSessionDelegate {
  nonisolated func workoutSession(
    _ workoutSession: HKWorkoutSession, didChangeTo toState: HKWorkoutSessionState,
    from fromState: HKWorkoutSessionState, date: Date
  ) {
    switch toState {
    case .running: Task { @MainActor in self.sessionRuns(workoutSession) }
    case .ended: Task { @MainActor in self.sessionEnded(workoutSession) }
    default: break
    }
  }

  nonisolated func workoutSession(_ workoutSession: HKWorkoutSession, didFailWithError error: Error)
  {
    Log.session.error("Failed: \(error.localizedDescription, privacy: .public)")
    Task { @MainActor in self.sessionEnded(workoutSession) }
  }
}

extension WorkoutSession: HKLiveWorkoutBuilderDelegate {
  nonisolated func workoutBuilder(
    _ workoutBuilder: HKLiveWorkoutBuilder, didCollectDataOf collectedTypes: Set<HKSampleType>
  ) {
    guard collectedTypes.contains(Self.heartRateType) else { return }
    let perMinute = HKUnit.count().unitDivided(by: .minute())
    let beats = workoutBuilder.statistics(for: Self.heartRateType)?.mostRecentQuantity()
      .map { Int($0.doubleValue(for: perMinute).rounded()) }
    Task { @MainActor in self.measured(beats, by: workoutBuilder) }
  }

  nonisolated func workoutBuilderDidCollectEvent(_ workoutBuilder: HKLiveWorkoutBuilder) {}
}
