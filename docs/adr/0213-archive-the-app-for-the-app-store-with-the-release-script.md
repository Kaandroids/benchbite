# 0213. Archive the app for the App Store with the release script

- **Status:** Accepted
- **Date:** 2026-12-09

## Context

ADR 0161 made a release build one command, `pnpm build:ios:release`, which installs the app on a
connected iPhone, and left the archive for the App Store to a command of its own, with a rule for
build numbers. The first upload to TestFlight needs it now: App Store Connect takes a build only
from an archive, and only with a build number higher than any it has for the version. The watch
app travels inside the phone app, and Apple refuses an upload whose watch app has another build
number than the app.

`app.json` names no build number, so every build so far was `1`, and its version was `0.1.0`.

## Decision

- **`pnpm build:ios:store` archives the release,** as `scripts/build-ios-release.sh --store`. It
  makes every check the release build makes, from the hosted project's address and key to the Test
  Store key, and builds with `xcodebuild archive` for any iPhone instead of installing on one.
- **The build number is the minute the archive is made, in UTC,** as `202612091530`, so that the
  clock going back an hour cannot lower it. The script gives it to Expo as `IOS_BUILD_NUMBER`, and
  `app.config.ts` sets `ios.buildNumber` from it for the release alone. Expo writes it into the app,
  and the watch target takes the same, so the two always match. The script checks both in the
  archive before it calls the archive done.
- **The archive is kept where Xcode's Organizer lists it,** in `~/Library/Developer/Xcode/Archives`,
  and the script opens it there. **The maintainer uploads it by hand** with Distribute App, as ADR
  0161 says of the stores; Xcode signs it for distribution with the team's account.
- **The first version is 1.0.0.** The version in `app.json` changes by hand, for each version sent
  to review.

## Alternatives considered

- **Uploading from the script** with `xcodebuild -exportArchive` and an App Store Connect API key:
  one command to TestFlight, but another key with access to the account on the Mac, for an upload
  that takes a minute in the Organizer.
- **The number of commits on `main` as the build number:** short and readable, but a second archive
  of the same commit, as after a failed upload, could not be uploaded.
- **A counter in `app.json`:** the plainest, but each upload would need a pull request of its own.
- **Release-please for the version (#167):** versions from the commits, which is still planned; the
  archive takes whatever version `app.json` holds, so it does not wait for it.

## Consequences

- An upload needs nothing to be committed: archiving again a minute later gives a higher number.
- A build number tells when the build was made, not from which commit: archive from an up-to-date
  `main`, so that the minute names the commit.
- Two archives in the same minute would have the same number. The second is refused by App Store
  Connect, and archiving again a minute later fixes it.
- The script leaves `ios/` generated for the release, as `pnpm build:ios:release` does.
