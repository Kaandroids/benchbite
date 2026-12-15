<h1 align="center">Benchbite</h1>

<p align="center">
  Workouts and nutrition in one app, with a plan built around you and a coach to talk to.
</p>

<p align="center">
  <a href="https://github.com/Kaandroids/benchbite/actions/workflows/ci.yml"><img src="https://github.com/Kaandroids/benchbite/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/Kaandroids/benchbite/actions/workflows/ci.yml"><img src="https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Kaandroids/benchbite/badges/app.json" alt="Test coverage of the app"></a>
  <a href="https://github.com/Kaandroids/benchbite/actions/workflows/ci.yml"><img src="https://img.shields.io/endpoint?url=https://raw.githubusercontent.com/Kaandroids/benchbite/badges/functions.json" alt="Test coverage of the Edge Functions"></a>
  <img src="https://img.shields.io/badge/Expo-SDK%2058-000020?logo=expo" alt="Expo SDK 58">
  <img src="https://img.shields.io/badge/Supabase-Postgres-3ECF8E?logo=supabase&logoColor=white" alt="Supabase">
  <img src="https://img.shields.io/badge/TypeScript-strict-3178C6?logo=typescript&logoColor=white" alt="TypeScript">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue" alt="MIT license"></a>
</p>

<table align="center">
  <tr>
    <td><img src="docs/media/onboarding.gif" width="260" alt="The onboarding: a few questions, then a plan with daily targets and weekly workouts"></td>
    <td><img src="docs/media/workout-create.gif" width="260" alt="Making a workout: a name and days, three exercises from the library, and their sets"></td>
  </tr>
  <tr>
    <td align="center">The onboarding</td>
    <td align="center">Making a workout</td>
  </tr>
</table>

> **Status:** in development, with no release yet. Workouts, nutrition, progress, the AI coach,
> the health apps and the Apple Watch app work end to end; see the [roadmap](#roadmap).

## Highlights

- **A plan from a few questions.** The onboarding asks for the goal, body data and training
  preferences, then sets daily calorie and macro targets and builds a weekly workout plan that
  fits the chosen workout length. No account needed: people start as guests and sign up later.
- **Workouts that remember.** An exercise library that shows the muscles each exercise trains,
  exercises of one's own, last time's sets beside each set, a rest timer that notifies in the
  background, records and history per exercise, and alternatives of a workout for days with other
  gear.
- **On the wrist.** An Apple Watch app follows the workout started on the phone: tick and edit
  sets, time a hold, feel the rest end, see the heart rate, and keep logging with the iPhone out
  of reach.
- **With Apple Health and Health Connect.** Workouts can be saved to the health app, and workouts
  from other apps, steps, weight and a workout's heart rate are read back into the day.
- **Nutrition without the busywork.** A food library of the German BLS 4.0 in English, German and
  Turkish, recipes and foods of one's own, frequent and favourite foods, a meal estimated from a
  photo (a few a week on the free plan, with an account), water, and targets that follow the
  weight.
- **Bite, the coach.** A chat, typed or spoken, that knows the plan, the meals and the workouts,
  and keeps a notebook of what matters, such as an injury. Bite turns a meal described or
  photographed into a card to add with a tap, and proposes changes to workouts, targets, the food
  log, recipes, favourites and its notes as cards the user applies or undoes.
- **Progress and streaks.** Weight and body measurements over time, with body fat estimated from
  them, monthly summaries, and a daily streak with freezes for the days life gets in the way.
- **Free, with a premium plan to come.** The plan, logging and the health apps are free. Bite and
  more workouts are planned for premium, with a free trial for accounts; purchases open with the
  release.
- **Made to be used every day.** English, German and Turkish, light and dark mode, and reminders
  planned from the week.

## Screenshots

<table>
  <tr>
    <td><img src="docs/media/today.png" width="200" alt="Today: the week, the daily target and the next workout"></td>
    <td><img src="docs/media/workout.png" width="200" alt="Workouts: the active workouts and this week's history"></td>
    <td><img src="docs/media/nutrition.png" width="200" alt="Nutrition: the day's meals, macros and water"></td>
    <td><img src="docs/media/progress.png" width="200" alt="Progress: the weight over three months and last month's summary"></td>
  </tr>
  <tr>
    <td align="center">Today</td>
    <td align="center">Workouts</td>
    <td align="center">Nutrition</td>
    <td align="center">Progress</td>
  </tr>
  <tr>
    <td><img src="docs/media/bite.png" width="200" alt="Bite turning a message about lunch into a meal card"></td>
    <td><img src="docs/media/bite-proposal.png" width="200" alt="Bite noting a sore shoulder and proposing to swap an exercise in the upper body workout"></td>
    <td><img src="docs/media/workout-active.png" width="200" alt="A workout in progress with last time's sets and the rest timer"></td>
    <td><img src="docs/media/workout-finished.png" width="200" alt="A finished workout with its heart rate from the watch and its sets"></td>
  </tr>
  <tr>
    <td align="center">Bite makes a meal card</td>
    <td align="center">Bite proposes a change</td>
    <td align="center">During a workout</td>
    <td align="center">After a workout</td>
  </tr>
  <tr>
    <td><img src="docs/media/today-dark.png" width="200" alt="Today in dark mode"></td>
    <td><img src="docs/media/watch-set.png" width="200" alt="The Apple Watch app at a set: the heart rate, the weight and the reps, and Done"></td>
    <td><img src="docs/media/watch-rest.png" width="200" alt="The Apple Watch app counting a rest down, with the set after it"></td>
    <td><img src="docs/media/watch-summary.png" width="200" alt="The Apple Watch app's summary of a saved workout: time, sets, average heart rate and calories"></td>
  </tr>
  <tr>
    <td align="center">Dark mode</td>
    <td align="center">A set on the watch</td>
    <td align="center">A rest on the watch</td>
    <td align="center">Saved, on the watch</td>
  </tr>
</table>

The screenshots show a demo account made with `pnpm seed:demo`, and the watch's a sample like
its Upper body workout; [docs/media](docs/media/README.md) says how to take them again.

## Architecture

There is no separate backend server. The app talks to Supabase directly, row level security
decides what each user may read and write, and anything atomic or multi-table runs in Postgres
functions ([ADR 0001](docs/adr/0001-react-native-and-supabase.md)).

```mermaid
flowchart LR
  watch["Apple Watch app<br/>SwiftUI"]
  health["Apple Health ·<br/>Health Connect"]
  app["Mobile app<br/>Expo · React Native"]
  subgraph supabase["Supabase"]
    db[("Postgres<br/>row level security,<br/>functions, triggers, pg_cron")]
    auth["Auth"]
    storage["Storage"]
    fn["Edge Functions<br/>Deno"]
  end
  gemini["Gemini"]
  sentry["Sentry<br/>EU region"]

  watch <-- "the workout in progress" --> app
  watch -- "heart rate, calories" --> health
  app <-- "workouts, steps, weight,<br/>heart rate" --> health
  app -- "queries and rpc()" --> db
  app --> auth
  app -- "photos" --> storage
  app -- "plan, Bite" --> fn
  fn --> db
  fn -- "behind our own model interface" --> gemini
  db -- "scheduled jobs" --> fn
  app -- "crashes and errors, scrubbed" --> sentry
```

| Layer             | Technology                                                                |
| ----------------- | ------------------------------------------------------------------------- |
| Mobile            | React Native with Expo, Expo Router, TanStack Query, i18next              |
| Watch             | SwiftUI, built as a target beside the app, linked with WatchConnectivity  |
| Backend           | Supabase: Postgres with row level security, Auth, Storage, Edge Functions |
| Server-side logic | Postgres functions, triggers and pg_cron; Edge Functions in Deno          |
| AI                | Gemini, behind an interface of our own                                    |
| Crash reporting   | Sentry, in its EU region, errors and crashes only                         |
| Website           | Astro, on Netlify                                                         |
| Tests             | Jest and React Native Testing Library, pgTAP, Deno test, Maestro          |

## How it is built

- **Decisions are written down.** Every significant choice is an
  [Architecture Decision Record](docs/adr/README.md), from the stack to how Bite's photos are
  purged.
- **AI-assisted, reviewed by a person.** Work is planned with
  [Claude Code](https://claude.com/claude-code), implemented in pull requests by the
  `benchbite-bot` GitHub App, reviewed automatically for design, security, and logic and
  performance with the [review skills](.claude/skills/), which fix what has a clear fix before
  they report, and merged by the maintainer.
  [CONTRIBUTING.md](CONTRIBUTING.md) describes the flow.
- **Checked on every pull request.** CI runs types, lint, formatting, the app's tests,
  translations and the Edge Functions' checks, and on a local Supabase stack the database tests,
  the generated types and every plan the plan builder can make. The tests must keep running most
  of the code: a pull request that lets the coverage of the app or of the Edge Functions fall under
  its thresholds fails, and the badges above show where `main` stands. A change to the Apple Watch
  app is type-checked and tested, and its protocol with the phone checked, on a Mac.
- **Watched in production.** A daily workflow checks the hosted project's scheduled jobs and the
  month's AI spend, and Dependabot keeps dependencies current.
- **Security first.** Row level security on every table, schema changes only through migrations,
  only the publishable key in the app, and photo metadata stripped on the device.

## Getting started

To run the app with a local backend, follow [Development](docs/development.md): it covers the
prerequisites, the local Supabase stack, the Edge Functions and the scripts.
[Deployment](docs/deployment.md) covers the hosted project, its monitoring and installing a
release build on an iPhone.

## Roadmap

Planned work is tracked in [milestones](https://github.com/Kaandroids/benchbite/milestones) and
[issues](https://github.com/Kaandroids/benchbite/issues). Before the first release come build
profiles and a staging project, and hardening storage, auth and the
supply chain ([Release](https://github.com/Kaandroids/benchbite/milestone/12)).

## Documentation

- [Development](docs/development.md): running the app and the backend locally
- [Deployment](docs/deployment.md): the hosted project, its monitoring and installing on an iPhone
- [The stores' privacy details](docs/store-privacy.md): what to answer in App Store Connect and Google Play
- [Architecture Decision Records](docs/adr/README.md): why the app is built the way it is
- [CLAUDE.md](CLAUDE.md): the conventions every change follows
- [CONTRIBUTING.md](CONTRIBUTING.md): how changes get into the project

## Acknowledgements

The exercises, with their names, muscles and equipment, come from
[free-exercise-db](https://github.com/yuhonas/free-exercise-db) by Clint Plummer
([@yuhonas](https://github.com/yuhonas)) and contributors, published under the
[Unlicense](https://github.com/yuhonas/free-exercise-db/blob/main/LICENSE.md). Its pictures and
its steps are not used: the pictures' rights are not known
([ADR 0163](docs/adr/0163-take-the-exercise-pictures-out.md)), and the steps are written in the
project's own words ([ADR 0164](docs/adr/0164-write-the-exercises-steps-in-our-own-words.md)).

The food data comes from the [Bundeslebensmittelschlüssel (BLS) 4.0](https://blsdb.de) by the
Max Rubner-Institut, Karlsruhe, released under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The names in Turkish, some shortened
names and the portion sizes are our own.

The app shows these credits and the licences of the open source libraries it is made of in its
settings, under Licences and credits. After a dependency changes, `pnpm licences` writes that list
again ([ADR 0160](docs/adr/0160-show-the-licences-of-what-ships-in-the-app.md)).

## License

[MIT](LICENSE)
