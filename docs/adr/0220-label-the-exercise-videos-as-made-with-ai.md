# 0220. Label the exercise videos as made with AI

- **Status:** Accepted
- **Date:** 2026-12-15

## Context

The exercise videos (ADR 0176) are made with generative video tools and show a lifelike person
who does not exist. ADR 0176 showed them without a name or caption, so nothing told the user they
were made with AI. Article 50 of the EU AI Act asks for content like this to be disclosed as
artificially generated, and the App Store asks apps not to mislead about what they show. This is
done before the next submission of 1.0.0.

## Decision

- Each video carries a small badge on its lower left corner: a sparkles icon and "AI" ("KI" in
  German, "YZ" in Turkish), white on a dark, partly see-through pill. It shows over the poster
  and while the video plays. The mock-up was approved (option A of three).
- For screen readers, the video's label says it was made with AI.
- The badge is drawn by the app, not burned into the files, so the videos and the import script
  (ADR 0176) stay as they are, and installed apps label the videos already uploaded.

## Alternatives considered

- **A line under the video.** Clean over the video, but it is out of sight when one looks at the
  movement, and takes a row of the screen.
- **A pill saying "Made with AI".** Clearer on its own, but covers more of the video. The short
  badge is the usual sign.
- **Burn the label into the videos.** Every video would need to be made again, and the label
  could not follow the app's language.

## Consequences

- Every exercise video is labelled, from the version that ships this.
- Builds before it show the videos unlabelled until they are updated.
