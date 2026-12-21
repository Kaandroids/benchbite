# 0231. Report Bite's answers

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

App Review guideline 1.2 asks apps with generated content for a way to report what is
objectionable. Bite's answers come from a model and can be wrong, unsafe or offensive, but a user
had no way to tell us so from the chat (#944). The approved mock-up puts a quiet Report under each
answer and a sheet with four reasons, an optional note and Send report.

## Decision

- **Reports are rows in `coach_answer_reports`:** the user, the answer (`coach_messages.id`), a
  reason from the enum `coach_answer_report_reason` (`harmful`, `wrong`, `offensive`, `other`), an
  optional note of up to 1,000 characters, and when it was sent. The app inserts it directly; no
  function is needed for one row.
- **Row level security lets a user insert only a report of Bite's answer in a chat of their own,**
  in their own name. Users cannot read, change or delete reports, not even their own; they are read
  with the service role where answers are reviewed. Clients may only insert `message_id`, `reason`
  and `note`.
- **An answer is reported once.** A second report of it is refused as a unique violation, which
  the app takes as sent, as when it was reported from another device. This also bounds how many
  rows a user can write.
- **A report goes with its answer:** with its chat, when the user deletes it or its 30 days
  ([ADR 0170](0170-keep-bites-chats-for-30-days.md)) end, and with the user's account. The export holds
  a user's reports, as an access request covers them.
- **The app knows an answer by its stored id:** stored messages carry it, and a new answer gets it
  from coach-chat's `done` event, which has sent `messageId` all along. Report shows once an answer
  is kept and has ended, never while it streams, and also in a chat that is only to read, as its
  answers are still shown. An answer the user stopped is kept, but its `done` event is lost with
  the stopped stream, so Report shows under it once the chat is opened again.

## Alternatives considered

- **Keep a copy of the answer in the report, beyond its chat:** reports would outlive the 30 days
  and a deleted chat, which helps a review, but keeps chat content longer than the privacy policy
  says. Left for later, with a change to the policy, if reports turn out to be read too late.
- **Report through the support form or by email:** no new table, but the user leaves the chat, and
  the report does not say which answer it is about.
- **An Edge Function that also notifies us:** a notification is welcome, but one row needs no
  function; a trigger or job can notify later without changing the app.
- **Let users read and withdraw their reports:** nothing in the design shows them, and a report
  that can be withdrawn helps no review.

## Consequences

- Reports are read in the database for now; there is no review screen or notification yet.
- A report whose chat is deleted or ends is gone with it, so reports need to be read within the
  chat's 30 days.
- The migration only adds, so every supported build keeps working
  ([ADR 0157](0157-refuse-unsupported-builds-on-the-backend.md)); builds without this
  change simply offer no Report.
