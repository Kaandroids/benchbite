# 0240. Report profiles, and remove what breaks the rules

- **Status:** Accepted
- **Date:** 2026-12-30

## Context

Friends see each other's profile: a photo, a name, a username and an about text (ADR 0236, ADR
0237). App Review Guideline 1.2 asks an app with content from users to let them report it and block
users, and to act on reports in time; Google Play asks the same. The Digital Services Act asks a
host that removes content to tell its owner what was removed, why, and how to object (Art. 17).
Friends v1 has no chat and no comments, so the profile is the only content to moderate (#970).
Blocking exists already (ADR 0237).

## Decision

- **A report keeps the profile as it was.** `report_profile(reported, reason, also_block)` writes a
  row of `profile_reports` with the reason, from a fixed list (an offensive photo, an offensive name
  or text, pretending to be someone else, spam, something else), and the name, username, about
  text and photo path as they are then, so that support sees what was reported even if the owner
  changes it. It blocks the owner too when asked, as the report sheet offers.
- **Only a profile the reporter may see is reported**: a friend's, or that of someone a request
  stands between, as `can_see_profile()` decides (BB080 otherwise). Users read no report.
- **Reports cannot flood support.** The same profile is reported once a day by the same reporter,
  and a reporter keeps at most ten reports a day. A report over either limit is taken as sent and
  dropped, so the app says the same either way.
- **Each report emails support.** A trigger calls `send-profile-report` through
  `call_scheduled_function()` (ADR 0131), as the password emails do (ADR 0167). The email has the
  profile as reported, the photo attached while Storage has it, and the call that removes it.
- **Support removes parts of a profile in the SQL editor.** `remove_profile_content()`, which no
  client role may call, takes the parts, the reason and a note. It empties the photo, the about
  text, the username or the name, and keeps a row of `profile_removals` with the parts, the reason
  and support's note. A trigger calls `send-profile-removal`, which deletes the photo from Storage
  and emails the owner, in the language the account was made in, what was removed, why, and that
  they can write to support to object. The owner is told even if the photo cannot be deleted, which
  support then does by hand from the logged path. An account that keeps breaking the rules is
  banned in Auth, by hand, as `docs/deployment.md` says.
- **Both are kept for 180 days**, then a nightly job deletes them. Each is in the data export: the
  reports a user sent, and what was removed from their profile. A reporter's id goes when their
  account does, while the report stays for review; a report goes with the reported account.

## Alternatives considered

- **Copy the reported photo to a private bucket.** It would keep the photo for review if the owner
  deleted it before support looked, but needs a bucket and a purge of its own. The email already
  carries the photo as an attachment, sent seconds after the report, so the copy would add little.
- **A moderation screen in the app, or an admin page.** There is one maintainer and few reports;
  the email and a call in the SQL editor are enough until there are more.
- **Tell the reporter the outcome.** Not asked by the guideline for profiles, and it would tell the
  reporter about the owner's account; the report sheet says the owner is not told of the report.
- **Remove without telling the owner.** The Digital Services Act asks for a statement of reasons
  for removed content; an email with the reason and a way to object is the smallest that meets it.

## Consequences

- Support reads every report by email, and should act within a day or two. The two functions need
  the project URL and secret key in Vault, as the other triggers do; without them the report is
  kept and only a warning is logged.
- Reports of Bite's answers (#961) can be told the same way later, with a trigger of their own.
- The terms must name the rules for profiles and what happens when they are broken (#972).
