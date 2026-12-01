import XCTest

@testable import WatchLogic

/// Weights shown and turned in pounds, kept in kilograms (#794, ADR 0188).
final class WeightUnitTests: XCTestCase {
  func testShowsAWeightInPoundsToATenth() {
    XCTAssertEqual(WeightUnit.lb.shown(.weightKg, 61.23), 135)
    XCTAssertEqual(WeightUnit.lb.shown(.weightKg, 60), 132.3)
    XCTAssertEqual(WeightUnit.kg.shown(.weightKg, 61.23), 61.23)
    // Only a weight converts.
    XCTAssertEqual(WeightUnit.lb.shown(.reps, 8), 8)
  }

  func testKeepsAWeightTurnedInPoundsAsKilogramsThatReadBackTheSame() {
    XCTAssertEqual(WeightUnit.lb.stored(.weightKg, 135), 61.23)
    XCTAssertEqual(WeightUnit.lb.stored(.weightKg, 135.5), 61.46)
    for tenth in stride(from: 50, through: 22040, by: 7) {
      let pounds = Double(tenth) / 10
      let kept = WeightUnit.lb.stored(.weightKg, pounds)
      XCTAssertEqual(WeightUnit.lb.shown(.weightKg, kept), pounds)
    }
    XCTAssertEqual(WeightUnit.kg.stored(.weightKg, 61.5), 61.5)
    // Turned on from a weight kept in pounds, onto the quarter kilogram, as the phone keeps one.
    XCTAssertEqual(WeightUnit.kg.stored(.weightKg, 61.73, from: 61.23), 61.75)
    XCTAssertEqual(WeightUnit.kg.stored(.weightKg, 61.23, from: 61.23), 61.23)
  }

  func testKeepsAWeightTurnedBackToWhereItStarted() {
    // 61.25 kg shows as 135 lb, which is 61.23 kg converted back.
    XCTAssertEqual(WeightUnit.lb.stored(.weightKg, 135, from: 61.25), 61.25)
    XCTAssertEqual(WeightUnit.lb.stored(.weightKg, 140, from: 61.25), 63.5)
    XCTAssertEqual(WeightUnit.lb.stored(.weightKg, 135, from: nil), 61.23)
    XCTAssertEqual(WeightUnit.kg.stored(.weightKg, 62.5, from: 60), 62.5)
  }

  func testTurnsPoundsOntoTheirFiveGrid() {
    let pounds = CrownRange(min: 5, max: 2204, step: 5, fine: 0.5)
    XCTAssertEqual(pounds.turned(132.3, by: 1, fast: true), 135)
    XCTAssertEqual(pounds.turned(135, by: 1, fast: false), 135.5)
  }

  func testReadsAWorkoutWithoutAUnitInKilograms() {
    XCTAssertEqual(workout([]).unit, .kg)
  }
}
