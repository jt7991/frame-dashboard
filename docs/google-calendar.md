# Google Calendar

Google Calendar uses server-side, read-only OAuth. An editor can connect up to eight separate Google accounts, each serving multiple surfaces. A widget or photo screen can select up to eight calendars across those accounts, independent colors, an IANA timezone, and agenda (next seven civil dates), day (today), or week (Monday–Sunday). No calendar is selected automatically, and no example events are added.

## Server owner setup

1. Create a Google Cloud project and enable **Google Calendar API**.
2. Configure Google Auth Platform branding, audience and data access. Request exactly these scopes:
   - `https://www.googleapis.com/auth/calendar.events.readonly`
   - `https://www.googleapis.com/auth/calendar.calendarlist.readonly`
3. For an unattended installation, use an eligible Workspace **Internal** app or move an **External** app to **In production**, completing Google's verification requirements when applicable. External apps in **Testing** normally receive seven-day refresh tokens for these scopes; those credentials are unsuitable for a permanent display. Do not set the production acknowledgement below while the consent screen is still in Testing. The app cannot inspect Google's publishing status; this is an operator acknowledgement, not a verification bypass.
4. Create an OAuth client of type **Web application**. Add this exact authorized redirect URI, replacing the domain with the production HTTPS domain:

   `https://frame.example.com/api/frame/google/callback`

   The callback uses a Google-wide path so its URL is not tied to a particular service. If you previously entered `/api/frame/calendar/callback` while setting up this integration, replace it with `/api/frame/google/callback` in the OAuth client's authorized redirect URIs before connecting.

   Browser JavaScript origins are unnecessary for this server authorization-code flow. Use the editor on that same HTTPS origin; the callback relies on a Secure, HttpOnly, SameSite=Lax cookie. There is deliberately no insecure localhost credential mode.
5. Set these **PocketBase runtime** environment variables in Coolify/container configuration, never in frontend `VITE_*` variables or committed files:

   ```text
   GOOGLE_CALENDAR_CLIENT_ID=<Web application client ID>
   GOOGLE_CALENDAR_CLIENT_SECRET=<Web application client secret>
   FRAME_PUBLIC_ORIGIN=https://frame.example.com
   CALENDAR_TOKEN_KEY=<32 random ASCII characters>
   GOOGLE_CALENDAR_PRODUCTION=true
   ```

   `FRAME_PUBLIC_ORIGIN` is an HTTPS origin with no path or trailing slash. Generate the encryption key locally, for example `node -e "console.log(require('node:crypto').randomBytes(24).toString('base64'))"`. Store it in the deployment secret manager and a separate protected backup. Changing or losing this key requires reconnecting each Google account. The application does not load `.env` files itself; ensure the environment reaches the PocketBase process.
6. Deploy normally. PocketBase migrations create locked `calendar_connections`, `calendar_oauth`, and `calendar_cache` collections. Retain the existing persistent `pb_data` volume and protect database backups; event caches are private data even though credential fields are encrypted.
7. Sign into the editor, open **Integrations**, and select **Connect Google Calendar**. Approve both read-only permissions and offline access. On return, add a **Google Calendar** widget, refresh the calendar list, select calendars, set colors/timezone, save and publish. Resize week views wide enough for seven columns.

The connect action remains disabled until all server settings and the production acknowledgement are present. No client secret, access token or refresh token is returned to the browser. Google's public client ID appears in the authorization URL; Google's temporary authorization code arrives only at the server callback and is immediately exchanged there.

### Personal, work and family accounts

1. In **Integrations → Google Calendar**, optionally enter a **Name for new account** such as Work, then select **Add Google account**. The first connection uses **Connect Google Calendar**.
2. On Google's account chooser, sign in with the account that owns the calendar. For a family member, have that person authorize their own account. Approve both read-only Calendar permissions.
3. The account appears separately with its Google calendar identity, connection status, **Reconnect**, and **Disconnect and revoke access** controls. Adding another account preserves the other connections. Signing into an already-connected account updates that account rather than creating a duplicate or renaming it.
4. Open the Calendar widget or photo Calendar **View settings**, select **Refresh calendars**, and choose calendars under each account's heading. Colors and selection remain independent even when calendars have the same name or ID. Save and publish.

A work calendar shared externally as free/busy does not provide event titles. Direct authorization with the work account can read titles that account is permitted to read, **only if the employer permits this app's OAuth access and this use of work data**. Workspace administrators may need to approve the OAuth client and its two read-only scopes; an administrator block cannot be fixed with external sharing settings or by making the calendar public. See [Workspace app controls](https://knowledge.workspace.google.com/admin/apps/control-which-apps-access-google-workspace-data). There is no free/busy-only mode in this integration.

No new OAuth client, redirect URI, environment variable, Gmail/profile scope or Google verification exemption is introduced by multiple accounts. Account identity is resolved server-side from [CalendarList.get with `primary`](https://developers.google.com/workspace/calendar/api/v3/reference/calendarList/get) using the existing calendar-list permission. Previously connected accounts are identified before adding another; if that fails, reconnect the existing account first. When reconnecting, choose the same Google account; the callback rejects a different account without replacing the saved connection.

The migration preserves the original encrypted credentials, generation, publication, pairing and cached events. Existing selections without a connection ID stay pinned to that original account. Removing it does not silently bind those selections to another account. Pre-upgrade pending OAuth states are cancelled. New selections include only a backend connection record ID, calendar ID and color. Downgrading requires disconnecting additional accounts first.

### Calendar over a photo background

Choose **Display layout → Photo screens → Screen to customize → Calendar**. In **View settings**, choose Agenda, Day or Week, refresh the calendar list, select up to eight calendars and set colors/timezone. Shared preferences supplies the continuous background slideshow and clock. Save and publish to update the display.

The photo calendar uses large white type, a dark contrast scrim and ruled day groups without opaque widget panels. Agenda shows up to three upcoming days with two events per day; Day shows up to four events; Week shows seven columns with three events per day. Additional events/days are labelled. Empty, loading, unavailable, reconnect and bounded stale states use the same server cache rules as widgets. Calendar joins **Rotate screens** after calendars are selected; existing two-screen rotations stay unchanged until configured. With rotation off, the selected screen stays on the frame. The calendar settings are independent of dashboard Calendar widgets. E-ink continues using its widget grid.

## Refresh, privacy, and display behavior

- Refresh tokens and temporary access tokens are encrypted with PocketBase AES-256-GCM and a server environment key. Ordinary collection APIs are locked for editors, devices and anonymous callers. OAuth states are hashed, expire after ten minutes, and are browser-bound and consumed once.
- Provider requests go only to fixed Google HTTPS endpoints, with eight-second timeouts. Event instances are expanded with `singleEvents`, paginated (up to four 250-item pages per calendar) and projected to IDs, title, start/end and all-day status. Descriptions, attendees, meeting links and attachments are never cached or sent to displays. A missing summary is shown as “Busy”.
- The server fetches a rolling eight-day past / nine-day future window, covering the current week in every supported timezone and the next seven days. Timed instances use the selected timezone; all-day end dates are exclusive. A bounded full IANA timezone database supports DST in script-free e-ink rendering without a production Node service.
- Editor previews may fetch unsaved settings using that editor's own Google grant. A backend job refreshes published selections every five minutes. Paired devices read **only their own publication's widget settings and the matching private server cache**; a device request never fetches Google or accepts calendar/owner/timezone overrides. A newly published selection can take up to five minutes to warm if it was not previewed.
- Freshness is five minutes. Provider failures back off for one minute and retain the previous complete snapshot for at most six hours, visibly marked **Saved calendar · update unavailable**. Partial multi-calendar results never replace a complete snapshot. Older data becomes an unavailable state. Frame widgets retry their cache read every minute and clear expired data. A missing connection and revoked/expired grant have distinct connect/reconnect messages; they never display invented events.
- Cache snapshots cap at 500 normalized instances and 100,000 JSON characters (within the private collection's 512 KB bound). Truncation and per-widget omitted rows/days are labelled. Choose narrower calendar selections or larger widgets for dense schedules. Daily cleanup removes old cache entries and expired authorization states.
- Calendar colors appear as small markers alongside event titles/times; meaning does not depend on color. E-ink uses solid black markers, no motion, and the same cache boundary, including the script-free `/display?mode=eink` path. Color surfaces retain their existing theme.
- **Disconnect and revoke access** immediately deletes that account's local connection, cancels the editor's pending authorizations and removes snapshots that depend on that account, then attempts Google revocation. Other accounts and their independent snapshots remain. Mixed-account snapshots are removed completely. If Google cannot be reached, the editor explicitly asks you to remove Frame Dashboard from [Google Account connections](https://myaccount.google.com/connections) for the removed account. Data already painted on an offline display cannot be remotely erased; reconnecting displays receive the disconnected state on their next successful read. Reconnect updates only the chosen account across the editor's surfaces and requires renewed consent.
- Refresh credentials can still expire or be revoked because of user action, Workspace policy, inactivity, token limits, or other Google policy. Production consent does not guarantee perpetual authorization. Use **Reconnect Google Calendar** when requested. This integration never grants event editing, Google sign-in to the frame, or calendar selection from a device.
- Reverse proxies and application request logs must exclude OAuth callback query strings and authorization/cookie headers. Keep production logging restricted; codes are short-lived but must not be collected as analytics. The callback uses `no-store` and `no-referrer`, and redirects to an editor URL without query credentials. No real Google secret is needed for the test suite.

## Verification

Run `npm run test:calendar-accounts` for account controls, independent add/reconnect intent, denied authorization, grouped selection, duplicate calendar IDs across accounts, legacy selection preservation, multiple-account photo cache reads, per-account removal and mobile captures. Screenshots and the verification report live in `docs/screenshots/calendar-accounts/`. Account metadata is explicitly synthetic; no events are invented. OAuth and refresh behavior are tested with provider fixtures, including same-account deduplication, mismatched reconnect rejection, token rotation across multiple calendars, mixed-account stale fallback, cross-owner isolation and disconnect races. An actual PocketBase migration test verifies existing credentials/publications/cache/pairing survive and removing Work preserves Personal. Migration tests use separate local ports to coexist with other worktrees.

Run `npm run test:calendar-photo` for publication-backed photo agenda/day/week captures, empty/error/reconnect/setup/disconnected/stale states, continuous-background rotation, mobile editor settings, multiple calendar/color persistence and draft isolation. Captures and the verification report are in `docs/screenshots/calendar-photo/`. It uses a bundled sky photograph and empty caches, with no real credentials or invented events.

Run `npm run check`, `npm test`, `npm run build`, then `npm run test:calendar` with PocketBase 0.40.5 available at `.tools/pocketbase[.exe]` and Playwright Chromium installed (`npx playwright install chromium --no-shell`). The browser workflow creates and removes its own database, verifies empty/error/reconnect/setup states on color and e-ink surfaces, captures screenshots in `docs/screenshots/google-calendar`, checks mobile editor settings, and rejects external browser requests. It does not contact Google or manufacture events. Synthetic calendar-list metadata exercises multiple selection and color persistence; no event data is invented in the UI. Unit tests use explicitly synthetic provider responses to test token exchange/rotation, replay rejection, pagination, normalization, stale fallback, and DST. API tests exercise actual PocketBase encryption, collection locks, publication isolation and local revocation.

The full server timezone assets are committed with MIT notices. To update their pinned development dependency and tzdb, run `npm run vendor:calendar`, review the generated backend-only files, and rerun tests. They are never imported into the frontend bundles.

Live consent, Google revocation success, unattended refresh after deployment, and physical WebView 106/e-ink hardware remain owner deployment checks. The implementation does not change any physical frame URL.

References: [Google scopes](https://developers.google.com/workspace/calendar/api/auth), [server OAuth and offline access](https://developers.google.com/identity/protocols/oauth2/web-server), [refresh-token expiration](https://developers.google.com/identity/protocols/oauth2#expiration), [event instances and pagination](https://developers.google.com/workspace/calendar/api/v3/reference/events/list), [PocketBase encryption](https://pocketbase.io/jsvm/functions/_security.encrypt.html).
