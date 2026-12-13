import XCTest

@testable import WatchLogic

final class ClockTests: XCTestCase {
  func testShowsMinutesAndSecondsUnderAnHour() {
    XCTAssertEqual(clock(0), "0:00")
    XCTAssertEqual(clock(40), "0:40")
    XCTAssertEqual(clock(3599), "59:59")
  }

  func testShowsHoursFromAnHourOn() {
    XCTAssertEqual(clock(3600), "1:00:00")
    XCTAssertEqual(clock(3725), "1:02:05")
  }
}
