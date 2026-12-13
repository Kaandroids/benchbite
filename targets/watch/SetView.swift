import SwiftUI

/// The set to do next: its values, which the Crown changes, and Done, which ticks it with them; for
/// a timed set its clock, with Start and Stop.
struct SetView: View {
  @EnvironmentObject private var phone: PhoneLink
  let workout: WatchWorkout
  /// The values changed here for the set shown, which go to the phone with its tick.
  @State private var drafts: [SetKey: [SetField: Draft]] = [:]
  @State private var editing: Editing?

  private var unit: WeightUnit { workout.unit }

  var body: some View {
    if let next = phone.nextSet(of: workout) {
      let set = next.set
      let key = SetKey(workoutId: workout.id, exercise: next.exerciseIndex, set: next.setIndex)
      // What a set ticked here hands on while the phone has not taken it (ADR 0178).
      let handed = phone.handedOn(to: next, of: workout)
      let draft = values(of: key, set: set)
      // What the set shows and the Crown starts at: the values changed here, else those handed
      // on, else the phone's.
      let shown = handed.merging(draft) { $1 }
      let editable = next.exercise.fields.filter { next.exercise.crown[$0] != nil }
      // The watch decides about its own drafts and what is handed on (ADR 0111, ADR 0178): the
      // Crown never turns a needed value to none, so a value changed here is never missing, nor
      // one handed on, which the phone fills in from the tick before.
      let missing = set.missing.filter { shown[$0] == nil }
      ScrollView {
        VStack(alignment: .leading, spacing: 6) {
          StatusLine(workout: workout)
          // The superset and the round it is in, as the phone shows it (ADR 0137).
          if let round = phone.supersetRound(of: next, in: workout) {
            Text(L10n.t("supersetRound", ["round": round.round, "rounds": round.rounds]))
              .font(.rounded(12, .heavy))
              .foregroundStyle(Theme.accent)
          }
          Text(workout.name(of: next.exercise))
            .font(.rounded(17, .heavy))
            .lineLimit(2)
          Text(subtitle(next))
            .font(.rounded(13))
            .foregroundStyle(Theme.secondary)
          // A timed set's time is its clock's, started and stopped here or on the phone, as the
          // phone decides; or while a start made here waits for it (ADR 0124).
          let started = phone.clockStart(
            of: workout, exercise: next.exerciseIndex, set: next.setIndex)
          let timed = set.timedByClock || started != nil
          let tickWaiting = phone.isTickWaiting(
            workoutId: workout.id, exercise: next.exerciseIndex, set: next.setIndex)
          if editable.isEmpty && !timed {
            Text(set.text).font(.rounded(22, .heavy))
          } else {
            HStack(spacing: 6) {
              if timed {
                // The set's own target time, else the plan's for the exercise.
                ClockTile(
                  startedAt: started,
                  target: set.targetSeconds ?? next.exercise.target.seconds)
              }
              ForEach(editable, id: \.self) { field in
                Button {
                  let fields = Array(editable.drop { $0 != field })
                  editing = Editing(
                    key: key, fields: fields,
                    starts: Dictionary(
                      uniqueKeysWithValues: fields.map { ($0, shown[$0] ?? set.value($0)) }),
                    phone: Dictionary(uniqueKeysWithValues: fields.map { ($0, set.value($0)) }),
                    handed: Dictionary(uniqueKeysWithValues: fields.map { ($0, handed[$0]) }))
                } label: {
                  let value = shown[field] ?? set.value(field)
                  ValueTile(
                    value: formatted(value.map { unit.shown(field, $0) }), unit: field.unit(unit))
                }
                .buttonStyle(.plain)
              }
            }
          }
          SetAction(
            kind: !timed ? .done : started == nil ? .start : .stop,
            // No start over the phone's clock of another set, which the phone would refuse.
            clockElsewhere: workout.clock.map {
              $0.exercise != next.exerciseIndex || $0.set != next.setIndex
            } ?? false,
            // Until the tiles fill in what the set needs; and PhoneLink sends no second tick
            // while one waits, which this shows.
            disabled: (!timed && !missing.isEmpty) || tickWaiting
          ) {
            phone.send(
              .startClock(workoutId: workout.id, exercise: next.exerciseIndex, set: next.setIndex))
          } tick: {
            // Done, or Stop: its tick stops the clock with the time it ran, as on the phone.
            phone.send(
              .setDone(
                workoutId: workout.id, exercise: next.exerciseIndex, set: next.setIndex,
                done: true, values: draft, rest: restStarted(by: next)))
          }
          // Unless the line at the top says what waits.
          if !phone.waiting.isEmpty, phone.setsWaitingOutOfReach(of: workout) == 0 {
            Text(L10n.t("waiting"))
              .font(.rounded(12))
              .foregroundStyle(Theme.warning)
          }
        }
        .foregroundStyle(Theme.text)
        .frame(maxWidth: .infinity, alignment: .leading)
      }
      .sheet(item: $editing) { editing in
        // The Crown turns what shows, in the workout's unit; the phone takes kilograms.
        ValueEditor(
          fields: editing.fields, crown: next.exercise.crown, weightUnit: unit,
          start: { field in (editing.starts[field] ?? nil).map { unit.shown(field, $0) } }
        ) { field, value in
          drafts[editing.key, default: [:]][field] = Draft(
            value: unit.stored(field, value, from: editing.starts[field] ?? nil),
            over: editing.phone[field] ?? nil, handed: editing.handed[field] ?? nil)
        }
      }
      // Once the phone moves on, the drafts and the editor of the set before go: a set ticked
      // or unticked on the phone starts again from the phone's values.
      .onChange(of: key) {
        editing = nil
        drafts = drafts.filter { $0.key == key }
      }
    } else {
      Text(L10n.t("allDone"))
        .font(.rounded(17, .heavy))
        .foregroundStyle(Theme.secondary)
    }
  }

  /// The values changed here for a set, but none the phone has changed since: the phone still has
  /// the value the draft was made over, or the one handed on then, which it gives the set when it
  /// takes the tick before (ADR 0178).
  private func values(of key: SetKey, set: WatchSet) -> [SetField: Double] {
    (drafts[key] ?? [:]).filter { field, draft in
      let phone = set.value(field)
      return phone == draft.over || (draft.handed != nil && phone == draft.handed)
    }.mapValues(\.value)
  }

  /// The rest a tick of the set starts, as the phone starts it (toggleDoneUnchecked in
  /// src/sessions/session.ts), with the set after it, so that the watch shows and signals it
  /// before the phone says, as with the wrist down at once.
  private func restStarted(by next: NextSet) -> (seconds: Int, next: String?)? {
    let after = phone.afterTicking(next, of: workout)
    guard after.rests else { return nil }
    return (next.exercise.restSeconds, after.next?.label)
  }

  private func subtitle(_ next: NextSet) -> String {
    let position = L10n.t(
      "position", ["number": next.setIndex + 1, "total": next.exercise.sets.count])
    return next.set.lastText.map { L10n.t("lastTime", ["position": position, "values": $0]) }
      ?? position
  }
}

/// A set of the workout the watch follows.
struct SetKey: Hashable {
  let workoutId: String
  let exercise: Int
  let set: Int
}

/// A value changed here, the phone's value it was changed over, and the value a tick waiting
/// before it handed on then (ADR 0178): one the phone changes to anything else after it wins, as
/// the latest change.
private struct Draft {
  let value: Double
  let over: Double?
  let handed: Double?
}

/// The editor open for a set, with the values it started from, taken when it opened, so that the
/// Crown turns from them however the set changes meanwhile.
private struct Editing: Identifiable, Hashable {
  let key: SetKey
  /// The value tapped and those after it.
  let fields: [SetField]
  let starts: [SetField: Double?]
  /// The phone's values then, which the changes are made over, and those handed on then.
  let phone: [SetField: Double?]
  let handed: [SetField: Double?]
  var id: Self { self }
}

private struct ValueTile: View {
  let value: String
  let unit: String

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Text(value)
        .font(.rounded(26, .heavy))
        .lineLimit(1)
        .minimumScaleFactor(0.6)
      Text(unit).font(.rounded(12))
        .foregroundStyle(Theme.secondary)
    }
    .tile()
  }
}

/// The set's button: Done, or Start and Stop for a set done with its clock (ADR 0124).
private struct SetAction: View {
  enum Kind { case done, start, stop }

  let kind: Kind
  let clockElsewhere: Bool
  let disabled: Bool
  let start: () -> Void
  let tick: () -> Void

  var body: some View {
    switch kind {
    case .start:
      Button(action: start) { Label(L10n.t("start"), systemImage: "play.fill") }
        .buttonStyle(PillButtonStyle())
        .disabled(clockElsewhere)
        .padding(.top, 4)
      if clockElsewhere {
        Text(L10n.t("clockElsewhere"))
          .font(.rounded(12))
          .foregroundStyle(Theme.secondary)
      }
    case .stop, .done:
      Button(action: tick) {
        Label(
          L10n.t(kind == .stop ? "stop" : "done"),
          systemImage: kind == .stop ? "stop.fill" : "checkmark")
      }
      .buttonStyle(PillButtonStyle())
      .disabled(disabled)
      .padding(.top, 4)
    }
  }
}

/// The clock of a timed set: 0:00 until it starts, then the time it runs, counted from its start,
/// with the target time beside it, the set's own or else the plan's (ADR 0124, ADR 0138).
private struct ClockTile: View {
  let startedAt: Double?
  let target: Double?

  var body: some View {
    VStack(alignment: .leading, spacing: 0) {
      Group {
        if let startedAt {
          // Counted here each second rather than with a timer style of Text, which shows only
          // "< 1 minute" when the screen dims, too coarse for a set of 40 seconds.
          let start = Date(timeIntervalSince1970: startedAt / 1000)
          TimelineView(.periodic(from: start, by: 1)) { context in
            Text(Self.format(max(0, Int(context.date.timeIntervalSince(start)))))
          }
          .foregroundStyle(Theme.accent)
        } else {
          Text(Self.format(0))
        }
      }
      .font(.rounded(26, .heavy))
      .monospacedDigit()
      .lineLimit(1)
      .minimumScaleFactor(0.6)
      Text(label)
        .font(.rounded(12))
        .foregroundStyle(Theme.secondary)
        .lineLimit(1)
        .minimumScaleFactor(0.7)
    }
    .tile()
  }

  /// 0:40, or 1:02:05 from an hour on.
  private static func format(_ seconds: Int) -> String {
    let time = Duration.seconds(seconds)
    return seconds < 3600
      ? time.formatted(.time(pattern: .minuteSecond))
      : time.formatted(.time(pattern: .hourMinuteSecond))
  }

  /// "TIME", or "TIME · TARGET 0:40" when there is a target time.
  private var label: String {
    guard let target, target > 0 else { return SetField.seconds.unit() }
    let time = Duration.seconds(target).formatted(.time(pattern: .minuteSecond))
    return L10n.t("target", ["unit": SetField.seconds.unit(), "time": time])
  }
}

extension View {
  /// The frame of a value's tile on the set: the value over what it is, on the tile's colour.
  fileprivate func tile() -> some View {
    padding(.horizontal, 8)
      .padding(.vertical, 6)
      .frame(maxWidth: .infinity, alignment: .leading)
      .background(Theme.tile, in: RoundedRectangle(cornerRadius: 14))
  }
}
