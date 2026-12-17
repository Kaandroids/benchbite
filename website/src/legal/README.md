# Legal texts

The terms of use and the privacy policy, in each language of the website. German prevails; the
other languages are translations of it.

## Changing a text

A changed text on the website asks no one to accept it again: the app asks only when the server
names a new version of the terms (ADR 0156, ADR 0158).

- **The privacy policy** takes only its new date in `AS_OF` in `index.ts`.
- **The terms** take their new date too, and then a new version on the server, as
  `docs/deployment.md` describes in "Supported versions and the texts' versions": publish the text
  first, then add the row with a summary of what changed in each language of the app.

A fix that changes no rights or duties, such as a typo, needs no new version.
