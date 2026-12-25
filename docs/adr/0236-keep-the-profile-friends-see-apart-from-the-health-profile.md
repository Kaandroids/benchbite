# 0236. Keep the profile friends see apart from the health profile

- **Status:** Accepted
- **Date:** 2026-12-25

## Context

Friends (milestone Friends) need something to recognise each other by: a photo, a name, a
username and a line about the user (#973). The approved mock-up puts it on an Edit profile screen
that Settings opens, in place of the row that only changed the name.

`profiles` already holds the name Benchbite greets with (`display_name`), but also sex, birth year,
height and other answers of the onboarding, which are health data that no friend may read. Row
level security works on rows, so friends who could read a user's row of `profiles` could read all
of it.

## Decision

- **A table of its own, `social_profiles`,** one row per user, holds the username, the about text
  and the path of the photo. The name stays `profiles.display_name`: one name, which Benchbite
  greets with and friends will see, so a user never keeps two in step. Friends will read it through
  a function that returns only the name (#821), never the row of `profiles`.
- **One function, `save_profile`, saves the name and the social profile together,** as one
  operation over two tables. It runs as the caller, so the policies and grants decide what it may
  write. A new photo is uploaded before it is called and removed again if the save fails; the photo
  it replaces is removed once the save went through.
- **Only users with an account have a social profile.** Friends need an account, so the insert and
  update policies, and the upload policy of the photos, refuse a token whose `is_anonymous` claim
  is true. Signing up keeps the user and turns the claim false. A guest's Edit profile changes the
  name alone and offers an account.
- **Usernames are unique, lower case, 3 to 20 letters, digits, `_` and `.`,** with no dot at
  either end or two in a row, and may stay empty until Friends asks for one. They are shown to
  friends but not searchable: friends are added by code or link alone (#821).
  `username_available(text)` tells the app as the user types; it runs as its owner and answers only
  yes or no. A username taken in between is refused by the unique index, which the app says as
  taken.
- **The about text is up to 150 characters,** with line breaks but no other control characters.
- **Photos are kept in the private bucket `profile-photos`** as `<user id>/<uuid>.jpg`, JPEG of at
  most 1 MB, as the photos of exercises ([ADR 0027](0027-private-exercise-photos.md)):
  each user reads, uploads and removes only their own folder, and the app shows them through
  signed URLs. A photo sits directly in the folder, where deleting the user finds it, and a token
  that outlives its user uploads none. A folder holds at most 3 photos: the one the profile names, a
  new one uploaded before the old is removed, and room for one a failed removal left behind, so no
  one fills the bucket by calling Storage directly. A new photo gets a new path; the old file is removed once the profile names the new
  one, and a file left behind by a failure is removed with the account.
- **Until friends exist, each user reads only their own profile and photos.** Who else may read
  them, friends and users with a pending request, comes with friendship in #821.
- **The data goes with the account and into the export:** the row through its foreign key, the
  photos with the user's other files in `deleteUser`; `export_tables()` and `export_buckets()` list
  them, as an access request covers them.

## Alternatives considered

- **New columns on `profiles`,** with a view or function for friends: one table fewer, but every
  policy and grant of `profiles` would have to keep friends away from its health data, and a later
  mistake there would expose it. A separate table keeps the two apart by construction.
- **A second name for friends,** apart from the greeting: more freedom, but two names to explain
  and keep, and the mock-up asks for one.
- **Usernames for guests:** they would reserve names for accounts that are removed after months
  without use, and a guest has no friends to show it to.
- **Case-insensitive `citext` usernames:** a new extension where storing lower case and a check do
  the same.

## Consequences

- Friends (#821, #966) can open `social_profiles` and the photos to friends with policies of their
  own, without touching `profiles`.
- `username_available` lets anyone signed in learn whether a username exists. Usernames are not
  secret, as friends see them, and knowing one gives no way to reach its user without their code.
- The privacy policy has to name the profile and its photo (#972).
