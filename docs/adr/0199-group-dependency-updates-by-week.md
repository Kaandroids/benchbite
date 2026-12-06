# 0199. Group dependency updates by week

- **Status:** Accepted
- **Date:** 2026-12-06

## Context

Dependabot (ADR 0130) grouped only the app's development tools and the website's Astro with `vite`. Every other update came as a pull request of its own: in early December nine were open at once, each with its own CI run and merge, for patch and minor versions that are checked the same way. `@sentry/react-native` was among them, though Expo pins it in `bundledNativeModules.json`; it and `react-native-webview`, pinned too, were missing from the list of packages left to Expo.

## Decision

- **Minor and patch versions come in one pull request a week for each place:** the app's packages, development tools and runtime together; the website's, beside the Astro group; the Edge Functions' imports; and the workflows' actions.
- **A major version comes in a pull request of its own**, as it may need code changes and is reviewed on its own.
- **`@sentry/react-native` and `react-native-webview` are left to Expo** with the other packages it pins.

## Alternatives considered

- **Runtime packages and development tools in separate groups:** two pull requests a week for the app where one is checked by the same CI.
- **Majors in the group too:** one failing major would hold back every fix in the week's pull request.
- **A monthly schedule:** fewer pull requests, but fixes wait up to a month beyond the cooldown.

## Consequences

- Most weeks bring at most four pull requests, plus one for each major version.
- When the week's pull request fails CI, its packages are found by updating them one at a time on its branch.
