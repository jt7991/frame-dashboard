# Coolify deployment

The owner selected **https://frame.jakey.fyi**: `/editor` for management, authenticated `/preview?surface=…` for saved drafts, and `/display` for the paired frame. Deployment of this application has not been verified. Coolify application access has not been supplied, and the physical frame has not been redirected.

Current rollout blocker: DNS resolves to `178.156.189.158`, but TLS presents **TRAEFIK DEFAULT CERT**, not a certificate for `frame.jakey.fyi`. Configure this hostname on the correct Coolify application, confirm its DNS points at that server, and issue a valid HTTPS certificate. Do not bypass certificate checks or enter pairing credentials until `curl -I https://frame.jakey.fyi` validates successfully.

## Application

1. Push this repository to a Git remote you control (not done automatically).
2. Add a Coolify application from that repository, using the **Dockerfile** build pack and `/Dockerfile`.
3. Set internal port **8080**. Set the domain to **https://frame.jakey.fyi**. Let Coolify's reverse proxy terminate TLS; do not publish port 8080 directly to the internet.
4. Add persistent storage at **`/pb/pb_data`** before first deployment. All database records, accounts, uploads and local backups live there. A Docker rebuild must not replace it.
5. Runtime runs as UID/GID **10001**. Docker named volumes inherit the image directory ownership on first use; for host bind mounts, provision ownership to 10001:10001. Do not use world-writable permissions.
6. Health check: `GET /api/health` on port 8080.
7. Build on the VPS. Start with roughly **1 GB free build headroom**, ideally more alongside Coolify and other applications. The measured foundation builds below that, but dependency installation, BuildKit and other deployments consume additional memory. Runtime can start with 256 MB for testing; 512 MB gives more upload/thumbnail headroom. These are starting budgets, not measured production guarantees.

No runtime Node process, npm install, Postgres, Redis or separate frontend server is required. No Google or Eufy credentials are needed for the foundation.

## First account: do this before public exposure

Use a temporary IP allowlist / trusted proxy access while bootstrapping. In the Coolify application terminal:

```sh
./pocketbase superuser create YOUR_ADMIN_EMAIL YOUR_STRONG_UNIQUE_PASSWORD
```

The working directory is `/pb`; the default data path is `/pb/pb_data`. Avoid exposing real passwords through shell history or screenshots. You can instead use PocketBase's initial setup URL from the private application logs.

Visit `https://frame.jakey.fyi/_/` and create a **users** record with your editor email and a strong password (12+ characters recommended). This is separate from the superuser. Then sign in at `/editor`.

Before general exposure:

- Restrict admin access (PocketBase superuser IP whitelist and/or proxy access rules), and enable appropriate authentication protections.
- Enable PocketBase rate limiting in settings, including auth requests, upload requests, publish and device-creation endpoints. Confirm limits include the custom `/api/frame/` routes.
- Configure SMTP if password-reset flows are desired; an editor password-recovery UI is not in this milestone.
- Bound request sizes at the proxy and app; photos accept at most 20 MB per file. Do not allow unbounded concurrent uploads or thumbnail generation.
- Set proxy security headers, including `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, and frame embedding restrictions. Validate a CSP against the app and PocketBase admin separately before enforcing it; don't break inline theme styles or realtime connections.

Do not put a superuser token in the editor, frame, build arguments, public environment variables, or Eufy bridge.

For experimental Eufy live alerts, keep `/api/frame/door-stream/` and protected `/api/files/` responses out of CDN/proxy caches. Allow authenticated multipart segment uploads up to 2.2 MB without long request buffering. Do not log file-token query strings. Rate limits must accommodate one video upload roughly every two seconds and playlist/segment reads per viewing display. Video temporarily occupies the PocketBase volume (up to eight 2 MB segments per active surface); include this traffic in VPS bandwidth, backups and privacy planning. Encoding happens on Windows, not the VPS. Never place Eufy credentials in Coolify build variables.

## Pair a display

1. Create a surface, edit it, then **Publish surface**.
2. Open **Displays → Create private display link**.
3. Open the link on a browser to validate the published layout and photos. An e-ink surface’s Copy link is already `/display?mode=eink&email=…&password=…`. A color surface’s link stays `/display#email=…&password=…`.
4. After the owner approves, change Home HQ's saved URL on the actual frame to that link. The existing demo must remain until this test succeeds.

The link contains a device login secret; don't paste it into public issues or shell logs. Keep the two-finger Android Settings escape route and USB ADB available during rollout.

## Automatic app updates

Deploy the complete Docker image atomically and keep one replica. Do not add proxy/CDN caching for HTML or `/version.json`. Fingerprinted assets may be cached normally. The display reads build identity about every five minutes, and when the page becomes visible or the network returns, then reloads when the id changes. Failures stay on the current page. A three-second press in the top-left corner forces a reload on a keyboard-less frame. Editor/draft-preview sessions show a reload action instead of discarding unsaved edits. Normal web changes do not require an APK reinstall.

The first deployment that introduces this updater requires opening/reloading the kiosk once. Test two successive releases on the actual device and verify pairing survives before declaring rollout complete. Browser coverage, failure behavior and offline limits are documented in [device-renderer.md](device-renderer.md).

## Backups

Enable PocketBase's built-in backups to an **off-server S3-compatible bucket**. A local backup on the same VPS is not sufficient disaster recovery. Separately account for files stored externally if switching to S3 uploads.

Test restoration into a separate disposable instance before relying on backups. Do not copy a live SQLite data directory as though it were a consistent snapshot. Use PocketBase's backup facility, or stop the app for a filesystem-level copy.

## Upgrades

PocketBase is pre-1.0. The Dockerfile pins **0.40.5** and verifies the release archive SHA-256 for each architecture. Review upstream migration/release notes, take a verified backup, test the upgrade in a separate instance, then update the version and hashes deliberately.

Application migrations run on startup. Back up before deploying new migrations. Rolling back the container image is not necessarily sufficient to roll back the database schema.

## Scaling

Run **one replica** against this SQLite volume. Do not mount the same data directory into multiple PocketBase instances. If requirements outgrow one server, revisit architecture rather than introducing unsafe shared-file scaling.
