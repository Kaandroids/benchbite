# 0190. Show the watch's weights in the workout's unit

- **Status:** Accepted
- **Date:** 2026-12-01

## Context

Workouts follow the profile's unit of weight (ADR 0188). The watch shows a set's values on tiles, turns them with the Crown by a range the phone sends (ADR 0125), and sends back what it changed, also while the phone is away (ADR 0178). Until now all of these were in kilograms.

## Decision

- **Values stay in kilograms on both ways:** the state's weights and the values a command sends, as the phone stores them. A tick waiting while the phone is away keeps its meaning if the unit changes meanwhile.
- **The phone sends the workout's unit** (`weightUnit`, `kg` or `lb`); the watch reads a state without it, from a phone before pounds, as kilograms.
- **The weight's Crown range is in that unit:** a user of pounds turns by 0.5 lb slowly and by 5 lb fast onto the 5 lb grid, up to 2,204 lb. The hint then reads "Slow 0.5 · fast 5 lb".
- **The watch converts only where a weight shows or is turned:** a tile and the editor show pounds to a tenth, and a value turned in pounds is sent as kilograms to the hundredth, which reads back the same. A weight turned back to where it started is sent as it was, not converted back. The phone keeps a weight from the watch to the hundredth, no longer to the quarter kilogram, so that it reads back the same; the watch rounds one turned in kilograms to the quarter itself, as the phone keeps one typed, also when it was kept in pounds before.
- **The set's texts stay the phone's,** as "135 lb × 8", written in the unit already.

## Alternatives considered

- **Every weight in the unit on both ways:** no conversion on the watch, but values that change their meaning with the unit, also those handed on while the phone is away, and fields named in kilograms that are not.
- **The Crown range in kilograms, converted on the watch:** one meaning for every number sent, but 5 lb as 2.26796185 kg would turn onto a grid of uneven numbers of pounds, unless the watch knew the rules of steps itself.

## Consequences

- The watch needs no rule of steps of its own: the phone still decides them.
- A value turned on the watch in pounds is stored to the hundredth of a kilogram, as one typed on the phone (ADR 0188).
- This amends ADR 0125, which left pounds' fine step open.
