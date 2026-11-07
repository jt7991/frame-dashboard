# Multiple Google accounts

Captured by `npm run test:calendar-accounts` using a disposable PocketBase database. Personal, Work and Family names/emails are explicitly QA metadata. No Google account is signed in, no OAuth credentials are supplied, and no calendar events are invented. The test browser mocks OAuth control readiness and a denied connect response; selection, publishing, device cache reads and account removal use real local server routes.

- `accounts-desktop.jpg`, `accounts-mobile.jpg`: separate account identities/status/actions, Family reconnect state and Add Google account.
- `selection-desktop.jpg`, `selection-mobile.jpg`: grouped account selection; the same calendar ID and label selected from Personal and Work with separate colors; preserved legacy selection.
- `combined-photo-empty.jpg`: an actual published mixed-account empty snapshot over the shared photo background.
- `verification.json`: passing assertions, browser errors and external browser request count.

The workflow verifies failed authorization keeps existing connections, reconnect targets only Work, and removing Work clears the mixed cache while Personal remains connected. Actual work-account authorization, employer approval, populated event rendering and physical frame verification require the owner.
