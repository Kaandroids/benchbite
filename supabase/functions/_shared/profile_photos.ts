// Where the photos of users' profiles are kept (ADR 0236), shared by the app that writes them and
// the functions that read and remove them, so that they agree. This file imports nothing, so that
// the app can bundle it.

/** The private bucket of the photos of users' profiles, in "<user id>/". */
export const PROFILE_PHOTOS_BUCKET = 'profile-photos';
