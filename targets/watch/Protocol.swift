import Foundation

// The messages of the protocol between the phone and the watch, as src/watch/protocol.ts defines
// them (ADR 0109). The phone keeps the workout and sends its state; the watch sends commands, each
// saying what a set should be, never what to toggle.

/// Raised with the phone's PROTOCOL_VERSION; a message of another version is dropped.
let protocolVersion = 1

// The state's types are Codable rather than only Decodable so that `pnpm check:watch` can write back
// what the watch read, which shows a field it does not read (#541).
struct WatchState: Codable {
  let v: Int
  let seq: Double
  let workout: WatchWorkout?
  /// How the latest workouts ended, latest first.
  let ended: [WatchEnded]
  /// The language chosen in Benchbite, which the watch shows its texts in (ADR 0123).
  let language: String?
  /// Whether the phone saves finished workouts to the health store (ADR 0105); none from a phone
  /// that does not say so yet.
  let savesWorkouts: Bool?

  /// Whether the watch saves the workout it followed to the health store, as the phone saves its
  /// own: only when the phone says so (ADR 0229).
  var savesToHealth: Bool { savesWorkouts == true }
}

/// How a workout ended: saved as a log, at the time it ended, or let go.
struct WatchEnded: Codable, Equatable {
  let id: String
  let saved: Bool
  let endedAt: Double?
  /// The sets a saved workout saved, of all its sets, and the records it set, for the summary
  /// (ADR 0119).
  let setsSaved: Int?
  let setCount: Int?
  let records: Int?
}

/// A workout the watch followed, saved on the phone, as the watch's summary shows it (ADR 0119).
struct FinishedWorkout {
  let id: String
  let title: String
  let startedAt: Double
  let endedAt: Double
  let setsSaved: Int
  let setCount: Int
  let records: Int

  /// The workout shown, if the state says the phone saved it: with the end, the sets and the
  /// records it was saved with, else as it was last sent. Only a workout the watch followed.
  static func saved(_ shown: WatchWorkout?, in state: WatchState) -> FinishedWorkout? {
    guard let shown, shown.follows,
      let end = state.ended.first(where: { $0.id == shown.id }), end.saved,
      let endedAt = end.endedAt
    else { return nil }
    return FinishedWorkout(
      id: shown.id, title: shown.title, startedAt: shown.startedAt, endedAt: endedAt,
      setsSaved: end.setsSaved ?? shown.setsToSave, setCount: end.setCount ?? shown.setsDone.count,
      records: end.records ?? 0)
  }
}

struct WatchWorkout: Codable {
  let id: String
  let name: String?
  let startedAt: Double
  let current: Int
  /// The set to do next; none when every set is done.
  let next: WatchNext?
  let rest: WatchRest?
  /// The clock of the timed set it measures (ADR 0124).
  let clock: WatchClock?
  /// How many sets finishing the workout saves: those done, and the one the phone's clock times.
  let setsToSave: Int
  let exercises: [WatchExercise]
  let applied: [String]
  /// The watch follows it, measuring it and signalling its rests while it can; else it offers to
  /// join.
  let follows: Bool
  /// The unit its weights are shown and turned in (ADR 0188); none from a phone before pounds.
  let weightUnit: WeightUnit?

  /// Kilograms unless the phone says otherwise.
  var unit: WeightUnit { weightUnit ?? .kg }
}

/// The unit a workout's weights are shown and turned in (#794, ADR 0190). Kilograms are what the
/// phone sends and takes either way: only what shows, and the Crown's range, are in the unit. As
/// weightIn() and weightToKg() in src/i18n/units.ts.
enum WeightUnit: String, Codable {
  case kg, lb

  static let kilogramsPerPound = 0.45359237

  /// A value as it shows: a weight in pounds to a tenth, as the phone shows it; others as they are.
  func shown(_ field: SetField, _ value: Double) -> Double {
    guard field == .weightKg, self == .lb else { return value }
    return (value / Self.kilogramsPerPound * 10).rounded() / 10
  }

  /// A value as it shows, in what the phone takes: a weight in pounds as kilograms to the
  /// hundredth, which keeps a tenth of a pound, and one in kilograms to the quarter, as the phone
  /// keeps one typed, also from a weight kept in pounds before; others as they are.
  func stored(_ field: SetField, _ value: Double) -> Double {
    guard field == .weightKg else { return value }
    return self == .lb
      ? (value * Self.kilogramsPerPound * 100).rounded() / 100 : (value * 4).rounded() / 4
  }

  /// A value turned from `start`, in what the phone takes: turned back to where it started, the
  /// value it started from, not that converted back, which the phone never had.
  func stored(_ field: SetField, _ value: Double, from start: Double?) -> Double {
    if let start, shown(field, start) == value { return start }
    return stored(field, value)
  }
}

struct WatchNext: Codable {
  let exercise: Int
  let set: Int
}

struct WatchClock: Codable {
  let exercise: Int
  let set: Int
  let startedAt: Double
}

struct WatchRest: Codable {
  let endsAt: Double
  let seconds: Int
}

/// The rest as the watch shows it: the phone's, or one a change made here, not applied yet, starts
/// or changes.
struct ShownRest: Equatable {
  let endsAt: Double
  let seconds: Int
  /// The set after it, as "Set 4 · 80 kg × 8".
  let next: String?
}

struct WatchExercise: Codable {
  let exerciseId: String
  /// None when the phone's library does not know it.
  let name: String?
  /// What its sets record: the weight and the reps, or a time with or without a distance.
  let fields: [SetField]
  /// What the plan aims at; for a timed set, its time, shown beside the clock.
  let target: WatchTarget
  /// The values the Crown changes, and how: never the time, which the clock measures.
  let crown: [SetField: CrownRange]
  let restSeconds: Int
  /// The superset it is in, done in rounds (ADR 0137); none on its own, or from a phone before
  /// supersets.
  let superset: Int?
  let sets: [WatchSet]
}

/// What the plan aims at; only the time is read, the rest of it being the phone's.
struct WatchTarget: Codable {
  let seconds: Double?
}

/// How the Crown turns a value: from `min` to `max`, by `step`; with `fine`, by it while turned
/// slowly and by `step` while turned fast (ADR 0125). A weight's in the workout's unit.
struct CrownRange: Codable {
  let min: Double
  let max: Double
  let step: Double
  let fine: Double?
}

/// A value a set records, as SetField in src/sets/fields.ts.
enum SetField: String, Codable, CodingKeyRepresentable {
  case weightKg, reps, seconds, meters

  /// Under a value, as "80 KG", or "175 LB" in a workout in pounds.
  func unit(_ weight: WeightUnit = .kg) -> String {
    switch self {
    case .weightKg: weight == .lb ? L10n.t("units.weightLb") : L10n.t("units.weightKg")
    case .reps: L10n.t("units.reps")
    case .seconds: L10n.t("units.seconds")
    case .meters: L10n.t("units.meters")
    }
  }

  /// Over a value the Crown turns.
  var label: String {
    switch self {
    case .weightKg: L10n.t("fields.weightKg")
    case .reps: L10n.t("fields.reps")
    case .seconds: L10n.t("fields.seconds")
    case .meters: L10n.t("fields.meters")
    }
  }
}

struct WatchSet: Codable {
  let weightKg: Double?
  let reps: Double?
  let seconds: Double?
  let meters: Double?
  let done: Bool
  /// What it still needs before the phone takes a tick; none when it can be ticked.
  let missing: [SetField]
  /// As the phone describes it: "80 kg × 8", "0:50" or "2000 m · 8:12".
  let text: String
  /// Last time's set of the same number, described the same way.
  let lastText: String?
  /// Done with its clock, Start and Stop in place of Done, as the phone shows it (ADR 0124).
  let timedByClock: Bool
  /// The time it aims for (ADR 0138), shown beside its clock; none without a target time, or from
  /// a phone before set targets.
  let targetSeconds: Double?

  func value(_ field: SetField) -> Double? {
    switch field {
    case .weightKg: weightKg
    case .reps: reps
    case .seconds: seconds
    case .meters: meters
    }
  }
}

/// A command for the phone, as JSON, made once with the time the user acted; the watch keeps its
/// workout and what it changes, to show it until the phone has applied it.
struct WatchCommand {
  /// What a command changes, which the watch shows until the phone has applied it.
  enum Change {
    /// With the rest it starts, as the watch reckons it until the phone says, and the values
    /// changed here that it sends.
    case tick(exercise: Int, set: Int, startsRest: ShownRest?, values: [SetField: Double])
    /// The rest ending at `endsAt`, or skipped.
    case rest(endsAt: Double?)
    case join
    /// The exercise picked from the list, whose sets come next once the phone opens it.
    case open(exercise: Int)
    /// The workout finished here, which the phone saves (ADR 0118).
    case finish
    /// The clock of a timed set started here, which a tick of the set stops (ADR 0124).
    case clock(exercise: Int, set: Int)
  }

  let id: String
  let workoutId: String
  let change: Change
  /// When the user did it, in milliseconds since the epoch.
  let at: Double
  let json: String

  /// Now, as a command's time, in whole milliseconds since the epoch.
  static func now() -> Double { (Date().timeIntervalSince1970 * 1000).rounded() }

  private init?(workoutId: String, change: Change, body: [String: Any], at: Double = now()) {
    let id = UUID().uuidString
    var message = body
    message["v"] = protocolVersion
    message["id"] = id
    message["at"] = at
    message["workoutId"] = workoutId
    guard let data = try? JSONSerialization.data(withJSONObject: message),
      let json = String(data: data, encoding: .utf8)
    else { return nil }
    self.id = id
    self.at = at
    self.workoutId = workoutId
    self.change = change
    self.json = json
  }

  /// Sets a set done or not done, as of now, with the values edited on the watch set first. A tick
  /// that starts a rest of `rest` seconds reckons its end from the command's own time, as the
  /// phone does (toggleDoneUnchecked in src/sessions/session.ts), so that a change of it made
  /// before the phone answers is of the rest the phone then has.
  static func setDone(
    workoutId: String, exercise: Int, set: Int, done: Bool, values: [SetField: Double],
    rest: (seconds: Int, next: String?)?
  ) -> WatchCommand? {
    var body: [String: Any] = ["type": "setDone", "exercise": exercise, "set": set, "done": done]
    if !values.isEmpty {
      body["values"] = Dictionary(uniqueKeysWithValues: values.map { ($0.key.rawValue, $0.value) })
    }
    let at = now()
    let startsRest = rest.map {
      ShownRest(
        endsAt: at + Double($0.seconds) * 1000, seconds: $0.seconds, next: $0.next)
    }
    return WatchCommand(
      workoutId: workoutId,
      change: .tick(exercise: exercise, set: set, startsRest: startsRest, values: values),
      body: body, at: at)
  }

  /// Follows the workout from now on.
  static func join(workoutId: String) -> WatchCommand? {
    WatchCommand(workoutId: workoutId, change: .join, body: ["type": "join"])
  }

  /// Opens the exercise on the phone, whose sets then come next (ADR 0117).
  static func open(workoutId: String, exercise: Int) -> WatchCommand? {
    WatchCommand(
      workoutId: workoutId, change: .open(exercise: exercise),
      body: ["type": "open", "exercise": exercise])
  }

  /// Starts the clock of a timed set, as of now (ADR 0124).
  static func startClock(workoutId: String, exercise: Int, set: Int) -> WatchCommand? {
    WatchCommand(
      workoutId: workoutId, change: .clock(exercise: exercise, set: set),
      body: ["type": "startClock", "exercise": exercise, "set": set])
  }

  /// Finishes the workout, which the phone then saves and ends (ADR 0118).
  static func finish(workoutId: String) -> WatchCommand? {
    WatchCommand(workoutId: workoutId, change: .finish, body: ["type": "finish"])
  }

  /// Makes the rest that ends at `of` end at `endsAt`, or skips it.
  static func setRest(workoutId: String, of: Double, endsAt: Double?) -> WatchCommand? {
    WatchCommand(
      workoutId: workoutId, change: .rest(endsAt: endsAt),
      body: ["type": "setRest", "of": of, "endsAt": endsAt ?? NSNull()])
  }

  /// The JSON, which the phone's module keeps for JavaScript without reading it.
  var payload: [String: Any] {
    ["command": json]
  }
}

extension WatchCommand.Change {
  /// Whether it starts a set's clock.
  var startsAClock: Bool {
    guard case .clock = self else { return false }
    return true
  }

  /// Whether it starts the clock of this set.
  func startsClock(exercise: Int, set: Int) -> Bool {
    guard case .clock(exercise, set) = self else { return false }
    return true
  }

  /// The exercise a pick opens, or a tick stays on, which the next set is found from.
  var leads: Int? {
    switch self {
    case .open(let exercise), .tick(let exercise, _, _, _): return exercise
    default: return nil
    }
  }

  func isTick(exercise: Int, set: Int) -> Bool {
    guard case .tick(exercise, set, _, _) = self else { return false }
    return true
  }

  var isRest: Bool {
    guard case .rest = self else { return false }
    return true
  }

  var isJoin: Bool {
    guard case .join = self else { return false }
    return true
  }

  var isFinish: Bool {
    guard case .finish = self else { return false }
    return true
  }

  /// The exercise a pick opens.
  var opens: Int? {
    guard case .open(let exercise) = self else { return nil }
    return exercise
  }

  /// The rest a tick starts, as the watch reckons it.
  var startsRest: ShownRest? {
    guard case .tick(_, _, let startsRest, _) = self else { return nil }
    return startsRest
  }
}

/// A value as the watch shows it: a weight to its quarter kilogram, without trailing zeros.
func formatted(_ value: Double?) -> String {
  guard let value else { return "—" }
  return value.formatted(.number.precision(.fractionLength(0...2)))
}

/// A length of time, as a clock: "0:40", or "1:02:05" from an hour on.
func clock(_ seconds: Int) -> String {
  let time = Duration.seconds(seconds)
  return seconds < 3600
    ? time.formatted(.time(pattern: .minuteSecond))
    : time.formatted(.time(pattern: .hourMinuteSecond))
}

/// A set of the workout, by its exercise and its place there.
struct SetIndex: Hashable {
  let exercise: Int
  let set: Int
}

/// The set to do next, as the phone found it.
struct NextSet {
  let exerciseIndex: Int
  let setIndex: Int
  let exercise: WatchExercise
  var set: WatchSet { exercise.sets[setIndex] }
  /// As "Set 4 · 80 kg × 8", or "Set 4" for a set without values yet, as a timed one before its
  /// clock.
  var label: String {
    self.set.text.isEmpty
      ? L10n.t("setNumber", ["number": setIndex + 1])
      : L10n.t("setLabel", ["number": setIndex + 1, "values": set.text])
  }
}

extension WatchWorkout {
  /// The first set from `exercise` that is not done nor in `ticked`, ticked here but not taken by
  /// the phone yet: in it, then in the exercises after it, then in those before it, as the phone's
  /// nextSetOf() goes from its open exercise.
  func firstOpenSet(from exercise: Int, skipping ticked: Set<SetIndex> = []) -> NextSet? {
    let count = exercises.count
    for step in 0..<count {
      let index = (exercise + step) % count
      let sets = exercises[index].sets
      if let next = sets.indices.first(where: {
        !isDone(SetIndex(exercise: index, set: $0), ticked)
      }) {
        return NextSet(exerciseIndex: index, setIndex: next, exercise: exercises[index])
      }
    }
    return nil
  }

  /// The exercises in one superset with the exercise at `index`, next to each other, in order
  /// (ADR 0137); none for one on its own.
  func supersetMembers(of index: Int) -> [Int] {
    guard exercises.indices.contains(index), let superset = exercises[index].superset else {
      return []
    }
    var first = index
    var last = index
    while first > 0, exercises[first - 1].superset == superset { first -= 1 }
    while last < exercises.count - 1, exercises[last + 1].superset == superset { last += 1 }
    return first == last ? [] : Array(first...last)
  }

  /// Whether a set is done, as the phone says or ticked here and waiting for the phone.
  private func isDone(_ set: SetIndex, _ ticked: Set<SetIndex>) -> Bool {
    exercises[set.exercise].sets[set.set].done || ticked.contains(set)
  }

  /// The sets of the exercise at `index` done, those in `ticked` among them.
  private func doneCount(_ index: Int, _ ticked: Set<SetIndex>) -> Int {
    exercises[index].sets.indices.filter { isDone(SetIndex(exercise: index, set: $0), ticked) }
      .count
  }

  /// Whether all the sets of the exercise at `index` are done, those in `ticked` among them; never
  /// for one with no sets.
  private func isExerciseDone(_ index: Int, _ ticked: Set<SetIndex>) -> Bool {
    let count = exercises[index].sets.count
    return count > 0 && doneCount(index, ticked) == count
  }

  /// Of a superset's exercises at `members`, the one not done with the fewest sets done, the first
  /// on a tie, as furthestBehind() in src/sessions/session.ts.
  private func furthestBehind(_ members: [Int], _ ticked: Set<SetIndex>) -> Int? {
    var behind: Int?
    for index in members where !isExerciseDone(index, ticked) {
      if let current = behind, doneCount(index, ticked) >= doneCount(current, ticked) { continue }
      behind = index
    }
    return behind
  }

  /// The round the superset of the exercise at `index` is in, of how many, with the sets in
  /// `ticked` taken as done, as supersetRound() in src/sessions/session.ts; none on its own.
  func supersetRound(of index: Int, ticked: Set<SetIndex>) -> (round: Int, rounds: Int)? {
    let members = supersetMembers(of: index)
    guard !members.isEmpty else { return nil }
    let rounds = members.map { exercises[$0].sets.count }.max() ?? 0
    guard let behind = furthestBehind(members, ticked) else { return (rounds, rounds) }
    return (doneCount(behind, ticked) + 1, rounds)
  }

  /// What a tick of a set of the exercise at `index` leads to, with the sets in `ticked` taken as
  /// done, the tick's set among them, as toggleDoneUnchecked() in src/sessions/session.ts: whether
  /// it starts the exercise's rest, and the set to do next. On its own, its rest and its next set;
  /// in a superset, the next exercise of the round with no rest, or after the round its rest and
  /// the exercise furthest behind, or past the superset once it is done.
  func afterTick(of index: Int, ticked: Set<SetIndex>) -> (rests: Bool, next: NextSet?) {
    guard exercises.indices.contains(index) else { return (false, nil) }
    let rests = exercises[index].restSeconds > 0
    let members = supersetMembers(of: index)
    guard let from = members.firstIndex(of: index), let last = members.last else {
      return (rests, firstOpenSet(from: index, skipping: ticked))
    }
    let round = doneCount(index, ticked)
    let rotated = members[(from + 1)...] + members[..<from]
    if let inRound = rotated.first(where: {
      doneCount($0, ticked) < round && !isExerciseDone($0, ticked)
    }) {
      return (false, firstOpenSet(from: inRound, skipping: ticked))
    }
    let next = furthestBehind(members, ticked) ?? (last + 1) % exercises.count
    return (rests, firstOpenSet(from: next, skipping: ticked))
  }

  /// The workout's name, or a plain one where it has none.
  var title: String { name ?? L10n.t("workout") }

  /// An exercise's name, or the workout's where the phone's library does not know it.
  func name(of exercise: WatchExercise) -> String {
    exercise.name ?? title
  }

  /// How many of its sets are done, of how many.
  var setsDone: (done: Int, count: Int) {
    let sets = exercises.flatMap(\.sets)
    return (sets.filter(\.done).count, sets.count)
  }

  /// The set to do next as the phone's state names it; the watch shows `PhoneLink.nextSet(of:)`,
  /// which goes on past what waits for the phone.
  var phoneNextSet: NextSet? {
    guard let next, exercises.indices.contains(next.exercise),
      exercises[next.exercise].sets.indices.contains(next.set)
    else { return nil }
    return NextSet(
      exerciseIndex: next.exercise, setIndex: next.set, exercise: exercises[next.exercise])
  }
}

extension WatchState {
  static func decode(_ json: String) -> WatchState? {
    guard let state = try? JSONDecoder().decode(WatchState.self, from: Data(json.utf8)),
      state.v == protocolVersion
    else { return nil }
    return state
  }
}
