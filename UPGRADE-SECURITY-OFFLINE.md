# LaoRus upgrade notes: security, offline, admin audit

This change is intentionally limited to safe, reviewable improvements that do not alter user records or Firestore authorization:

- The service worker now caches small same-origin static assets (JSON lessons, scripts, styles, and images) after an online visit. It uses network-first behavior and only falls back to the cache offline. Assets larger than 5 MiB are not cached, and navigation still does not precache the large app shell.
- Vercel now sends `nosniff`, a restrictive referrer policy, and same-origin framing headers. The service worker is served with no-cache headers so its version updates are not held by the browser's HTTP cache.

## Important admin audit limitation

The existing Admin activity log is stored in the current browser's `localStorage`; it is not a server audit trail and can be cleared or modified by that browser. This change does not label it as tamper-resistant or silently move sensitive records to a new collection. A genuine server-side audit log needs a trusted backend endpoint, authorization checks, retention policy, and a protected audit-only write path. Do not treat Firestore's broad admin permissions as immutable audit storage.

## Security setup review before publishing rule changes

- Keep Gemini and any service-account credentials in Vercel environment variables; never commit them to the repository or browser code.
- Review `firestore.rules` against the live app's required read/write paths before publishing. Firebase rules are not deployed by a Git push, and a restrictive rule change can interrupt learner features.
- Test admin and ordinary-user access in Firebase Rules Playground or a non-production project before deploying rule changes.
- The Firebase web API key embedded in a web app is a client identifier, not a server secret. Protect the project with Firebase Security Rules, authorized domains, and API restrictions where supported.

## Offline behavior

A user must open the site while online at least once for pages/assets to enter the browser cache. Browser storage can be evicted, and API/Firestore/AI requests still require a network connection. Clearing site data removes the offline cache.
