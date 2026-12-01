import SwiftUI

/// Changes a set's values with the Digital Crown: the one tapped, then, with a tap on it, the next,
/// each as the phone says the Crown turns it.
struct ValueEditor: View {
  /// The value tapped and those after it.
  let fields: [SetField]
  let crown: [SetField: CrownRange]
  /// The unit a weight shows and turns in, its range being in it too.
  let weightUnit: WeightUnit
  /// The value a field starts from: as changed so far, else the phone's; none when it has none.
  let start: (SetField) -> Double?
  /// A value the Crown turned.
  let change: (SetField, Double) -> Void

  @Environment(\.dismiss) private var dismiss
  @State private var index = 0

  var body: some View {
    let field = fields[index]
    if let range = crown[field] {
      // A view of its own for each value, so that moving on starts the Crown afresh.
      FieldEditor(
        field: field, range: range, weightUnit: weightUnit, start: start(field), next: advance
      ) {
        change(field, $0)
      }
      .id(field)
    }
  }

  /// The next value, or back to the set after the last.
  private func advance() {
    if index + 1 < fields.count {
      index += 1
    } else {
      dismiss()
    }
  }
}

private struct FieldEditor: View {
  /// Observed so that its texts follow the language (ADR 0123).
  @EnvironmentObject private var phone: PhoneLink
  let field: SetField
  let range: CrownRange
  let weightUnit: WeightUnit
  let next: () -> Void
  let change: (Double) -> Void

  /// The value shown, from the one it started from, kept however often the view is made again.
  @State private var value: Double
  /// The field had no value, so the one shown is taken as soon as it shows.
  private let empty: Bool
  /// The Crown's turn in detents, of which only the change counts, and when it last turned.
  @State private var turned = 0.0
  /// The last whole detent the value was turned to, as the Crown may report a turn in between.
  @State private var detent = 0.0
  @State private var lastTurn: Date?
  @FocusState private var focused: Bool

  /// How long after the sheet appears the focus is set, as set at once it may not land (#718).
  private static let focusDelay: Duration = .milliseconds(150)

  /// How far the Crown turns either way before it is brought back to the middle.
  private static let span = 1_000.0

  /// Detents closer than this are a fast turn, which goes by the coarse step (ADR 0125).
  private static let fastWithin: TimeInterval = 0.09

  init(
    field: SetField, range: CrownRange, weightUnit: WeightUnit, start: Double?,
    next: @escaping () -> Void, change: @escaping (Double) -> Void
  ) {
    self.field = field
    self.range = range
    self.weightUnit = weightUnit
    self.next = next
    self.change = change
    _value = State(initialValue: min(max(start ?? range.min, range.min), range.max))
    empty = start == nil
  }

  /// The step a value is shown a step away by: the fine one where there is one.
  private var shownStep: Double { range.fine ?? range.step }

  var body: some View {
    VStack(spacing: 8) {
      Text(field.label)
        .font(.rounded(13))
        .foregroundStyle(Theme.secondary)
      Button(action: next) {
        VStack(spacing: 0) {
          Text(neighbour(value + shownStep)).font(.rounded(15))
            .foregroundStyle(Theme.faint)
          Text(formatted(value))
            .font(.rounded(40, .heavy))
            .monospacedDigit()
            .lineLimit(1)
            .minimumScaleFactor(0.6)
          Text(neighbour(value - shownStep)).font(.rounded(15))
            .foregroundStyle(Theme.faint)
        }
        .padding(.vertical, 4)
        .padding(.horizontal, 18)
        .overlay(RoundedRectangle(cornerRadius: 20).stroke(Theme.accent, lineWidth: 3))
      }
      .buttonStyle(.plain)
      Text(hint)
        .font(.rounded(12))
        .foregroundStyle(Theme.secondary)
        .multilineTextAlignment(.center)
    }
    .foregroundStyle(Theme.text)
    .focusable()
    .focused($focused)
    // Detents the value keeps to its range by itself, by steps that differ with speed. A small
    // span, brought back to the middle as it nears an end: the system prepares each detent of the
    // span, and two million of them took the app past the watch's memory limit (#718).
    .digitalCrownRotation(
      $turned, from: -Self.span, through: Self.span, by: 1, sensitivity: .medium,
      isContinuous: false, isHapticFeedbackEnabled: true
    )
    // Only a turn changes a value there was: opening it, or moving on from it, changes none.
    // Whole detents only, timed from one to the next, whatever the Crown reports in between.
    .onChange(of: turned) {
      let next = CrownDetents.at(turned, from: detent, reach: Self.span)
      detent = next.detent
      if next.recentre { turned = 0 }
      guard next.turned != 0 else { return }
      Log.crown.debug("Turned \(next.turned, privacy: .public)")
      let now = Date()
      let fast = lastTurn.map { now.timeIntervalSince($0) < Self.fastWithin } ?? false
      lastTurn = now
      let previous = value
      value = range.turned(value, by: next.turned, fast: fast)
      if value != previous { change(value) }
    }
    // The Crown turns only the view in focus. Set as the sheet appears, the focus may not land
    // yet, and the Crown then goes to what is below (#718): it is set once the sheet shows, and
    // taken back whenever it is lost while the editor is open.
    .task {
      try? await Task.sleep(for: Self.focusDelay)
      focused = true
    }
    .onChange(of: focused) {
      Log.crown.info("Focus: \(focused, privacy: .public)")
      if !focused { focused = true }
    }
    .onAppear {
      if empty { change(value) }
    }
  }

  /// "Turn the Crown", with the steps it turns by.
  private var hint: String {
    let unit = field.unit(weightUnit).lowercased()
    if let fine = range.fine {
      return L10n.t(
        "turnCrownSpeed",
        ["fine": formatted(fine), "step": formatted(range.step), "unit": unit])
    }
    return range.step == 1
      ? L10n.t("turnCrown")
      : L10n.t("turnCrownSteps", ["step": formatted(range.step), "unit": unit])
  }

  /// The value a step away, or nothing past the ends.
  private func neighbour(_ value: Double) -> String {
    value >= range.min && value <= range.max ? formatted(value) : " "
  }
}
