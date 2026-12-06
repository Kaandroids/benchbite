# 0197. Keep Bite's answer coming in the background

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

A user who sends Bite a message and leaves the app loses the answer's stream: iOS suspends an app within seconds of it going to the background and breaks its connections. Since ADR 0196 the chat reads the kept answer from the thread when the app comes back, but the answer did not come live, and one still being written is waited for. Most answers take 10 to 20 seconds (#828).

## Decision

- **While a message to Bite is on its way, the app holds time in the background** with `UIApplication.beginBackgroundTask`, which iOS gives for about 30 seconds, from when it is sent until the answer ended, failed or was stopped, the wait of ADR 0196 included.
- **A module of the app's own, `modules/background-time`,** gives `holdInBackground(name)`, which returns the function that gives the time back, once. Time that runs out ends the hold at once, as iOS asks, and ADR 0196 takes over.
- **iOS only:** Android keeps an app's connections for a while in the background, and a build without the module goes on as before.

## Alternatives considered

- **expo-background-task:** schedules work for later with BGTaskScheduler, at a time the system picks; it does not keep work under way going.
- **A background URLSession:** downloads go on after the app is suspended, but a stream of events is read as it comes, which only a running app can.
- **Only reading the thread again (ADR 0196):** works, but the answer does not come live, and the user waits for one still being written.

## Consequences

- An answer that ends within about 30 seconds of the app going to the background comes whole, and is there when the user comes back.
- Changing the module needs a new build, as with the app's other native modules.
