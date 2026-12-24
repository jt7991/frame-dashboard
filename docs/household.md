# Household editor access

Open **Share → Create invite link** to invite one person to every current and future frame. Choose **Share invite** on supported devices or **Copy invite link** and send it privately. It expires after 24 hours and works once. Replacing or cancelling the invite invalidates the previous link. The invitee uses an unused email and a password to create their account, then lands in **Photos** to upload pictures. Use **Check status** to see who accepted without leaving the page.

The member can edit and publish all of the owner's surfaces, manage photos and albums, pair/revoke displays, and manage integrations. Only the owner can invite or revoke household members. **Revoke member access** immediately removes shared API and protected-photo access, including from an existing member session. The account remains, but no longer sees the owner's content. Revocation also cancels pending calendar authorization exchanges. Paired devices keep working; revoke a display separately if its credentials should stop working.

Drafts remain last-write-wins. Coordinate edits: saving an older open draft can overwrite another editor's changes. There is no merge, presence or conflict-resolution feature. Invitations create new accounts only; existing accounts cannot be joined or recovered through an invite, including a previously revoked account with the same email. Use the existing account-management setup process for recovery.

## Storage and security

- `users.householdMember` is one optional relation on the existing owner account. A unique index prevents a member from joining multiple owners. No role hierarchy or ownership transfer is introduced.
- `1794220000_household_invites.js` adds that relation, private invite/rate-limit collections, and the calendar OAuth initiator relation. It extends editor access rules without changing device clauses, existing owner IDs, drafts, files, publications or frame URLs. Existing owners have an empty member relation. Public `users.createRule` remains locked.
- Custom editor endpoints resolve the owner using the live relation. Collection rules also read the live owner relation. A member cannot assign or change membership through the generic users API, or access another household's records.
- Tokens use 64 random alphanumeric characters; only SHA-256 hashes are stored. The link carries its token in the URL fragment, so it is excluded from HTTP access logs and referrers. Acceptance consumes the invite, creates the account and assigns membership in one transaction. Invalid submissions leave the invite usable until expiry.
- Creation allows six attempts per owner per hour. Acceptance allows ten attempts per source IP per minute, regardless of authentication. Durable transaction counters enforce limits across concurrent requests and restarts; expired counters are removed in bounded batches. Behind a proxy, configure PocketBase's trusted proxy headers correctly so source-IP limits identify the client.
- Schema rollback removes sharing rules, membership metadata, pending invitations and rate counters. Existing accounts and household content are retained. Deploy the matching hooks, UI and migration together through the normal deployment process after review.

## Verification

`npm test` includes `tests/household-api.test.mjs`, which upgrades a populated pre-household database and exercises real PocketBase authorization. It covers preserved device sessions/data, invite expiry/replacement/replay/concurrent acceptance, account validation, membership tampering, shared surface/photo/album/publish/display/bridge/calendar access, non-member isolation, immediate revocation, protected file tokens, closed registration and durable concurrent throttling.

`npm run test:household` builds the app and runs the real UI against a disposable PocketBase database. It checks invite creation/acceptance, shared saves/publishing/uploads/albums, member restrictions, revocation and replay. Desktop (1440 px) and mobile (390 px) screenshots are written to `.impeccable/review/household/`: `invite-create-{desktop,mobile}.png`, `invite-accept-{desktop,mobile}.png` and `members-{desktop,mobile}.png`.
