# 0180. A contact form instead of a phone number

- **Status:** Accepted, amended by ADR-0181
- **Date:** 2026-11-28

## Context

The imprint must give a fast, direct way to reach us besides the email address. A phone number is
one, and a contact form that is answered is another; we would rather not publish a phone number.
The support page had only the two email addresses, and the app had no way to write to us at all.

## Decision

- **A contact form on the website's support page,** with a topic, the sender's address, an
  optional name and a message of up to 2,000 characters. It posts to an Edge Function,
  `send-contact-message`, which sends the message by email to `support@benchbite.com` with the
  sender's address as Reply-To, so an answer is an ordinary reply. The browser is then sent on to
  `support/sent` or `support/failed`; the latter gives the email address instead.
- **The message is not stored.** It lives only in the support mailbox. The database keeps what
  the limits need: hashes of the address and IP, the account in the app, and the time, for two
  days.
- **No email goes to the address typed,** not even a copy: the form cannot be used to send mail to
  someone else.
- **Guarded by Cloudflare Turnstile and limits:** the page shows the widget Auth's captcha uses
  (ADR 0171), and the function checks its token with the same secret. `count_contact_message()`
  allows five messages a day per address, five an hour and twenty a day per IP, and five a day per
  account.
- **Turnstile is allowed on the support page alone:** the page adds Cloudflare's origin to its
  Content-Security-Policy for scripts and frames (ADR 0129); the other pages keep theirs.
- **The app has the same form,** under a Help section of the settings: `contact-support`, for
  signed-in users and guests, sends it the same way. An account is answered at its own address,
  whatever the app sends; a guest gives one. It is limited per account and address, with no
  captcha, as the user is signed in. Its topics are the website's, with an idea in place of a
  problem, which the bug report will take. A selected topic is outlined in the text's colour
  rather than orange.
- **A bug report in the app,** under Help beside the contact form, sent through the same function
  as a problem: what went wrong, up to three screenshots if the user adds any (scaled on the
  device as a meal photo is, sent as attachments, kept nowhere), and the technical details the user sees before
  sending and can turn off: the app's version and build, the system, the device's model
  (`expo-device`) and the app's language. The function takes only those details, each short, and
  only JPEGs within the photos' sizes.

## Alternatives considered

- **A phone number:** it would be published to everyone, and calls need someone to answer them.
- **A form service such as Formspree:** another processor of what users write, for what one
  function does.
- **Storing the messages in a table, read in Studio:** answering by email is simpler, and a table
  of messages would be personal data to keep, export and delete.
- **An automatic reply to the sender:** it confirms the message, but lets anyone send our email to
  any address; the sent page confirms it instead.

## Consequences

- Answers come from the support mailbox, and the imprint can point to the form.
- The privacy policy must name the contact form, the data it sends and Cloudflare Turnstile when
  the legal texts are written.
- A person past the limits is told to write by email instead.
- A message that could not be sent is taken back from the count, so a mail service that is down
  does not use up the sender's limits.
