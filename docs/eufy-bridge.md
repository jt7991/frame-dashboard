# Experimental Eufy Windows live relay

Prefer an AI to handle the commands? Use [the Windows setup prompt](eufy-ai-setup.md), also available in the editor’s Integrations tab. It can download the project onto a fresh Windows PC; enter credentials privately rather than in chat.

This optional relay runs on an always-on Windows PC for the **T8213 battery doorbell with T8010/HomeBase 2**. A ring or person push signal opens a real, silent P2P live stream and sends short video segments to Frame. It does not use notification thumbnails, recordings, RTSP, or a simulated video feed.

While the camera starts, the original dashboard stays visible with a small corner spinner. Empty video and native controls stay hidden until the player receives a real decoded frame during playback. If the browser blocks autoplay, an accessible **Play doorbell video** button appears instead. The camera then fills the display edge to edge, without a surrounding header, footer, border or padding. Video keeps its proportions and crops to fill screens with a different aspect ratio. Brief buffering leaves the last frame visible. A small overlaid close button or Escape returns to the dashboard; paused and error messages appear only when needed. Playback remains muted, with native video controls available after the first frame.

Small **Top** and **Bottom** buttons at the bottom-left of a paired, non-e-ink display request live video without waiting for a visitor. They appear only when that dashboard has a bridge configured. Labels stay small, with larger invisible touch targets; during playback they sit just above the native video controls. Switching cameras stops the previous session before starting the next. These select the upper or lower half of the T8213's vertically stacked feed on Windows, not a second device serial. Manual views use the same protected, muted, temporary fullscreen player and appear on all paired displays for that dashboard.

The same buttons are available on your phone: open `/editor` in a current browser, sign in normally and select the surface with your doorbell. You do not need a paired display account or private display link. Only the surface owner can request video through the editor; fullscreen live view uses that isolated editor login and returns to your draft without navigation. Rings do not automatically interrupt the editor. A phone-requested view also appears on that surface's paired displays, and switching interrupts the shared stream. Current Chrome/Android and Safari with Media Source / Managed Media Source support are required; older phone browsers may need updating. Real phone/Safari hardware verification remains part of your setup test.

**Manual controls require both the updated dashboard and an updated, rebuilt, running Windows relay.** An older/offline relay reports “Start or update the Windows bridge” rather than queuing an unexpected future view. Before updating an existing Windows checkout, inspect its branch and worktree and preserve any local transcoding/cropping changes; do not overwrite them or assume they exist in Git. After safely integrating the update, run `npm ci --ignore-scripts`, `npm run check`, `npm test`, and `npm run build` in `bridge/eufy`, then restart its single `npm start` process (or scheduled task). Keep `.env` and private SDK state intact. Test both buttons with actual moving video; software tests cannot prove the lower-camera framing on your hardware.

**Experimental and hardware-unverified.** The implementation has been checked against the published `eufy-security-client` **4.1.1-1** API. Software tests exercise synthetic H.264 and H.265 input through real FFmpeg, including on Windows; these do not establish real doorbell/HomeBase playback or trigger compatibility. The SDK lists these models, but its [README](https://github.com/bropat/eufy-security-client#readme) warns that Eufy is retiring legacy endpoints. This release is a temporary stopgap; login, discovery, push, or P2P may stop working without warning. Completing the hardware checklist below is required before claiming this setup works.

## What runs where

Frame's existing server handles bridge authentication, events, segments, and playback authorization. The standalone package in `bridge/eufy` runs only on the Windows bridge PC. **Do not add Node, FFmpeg, this package, Eufy credentials, or its state to the production Docker image.** No production package or container change is needed for the relay.

The PC makes outbound HTTPS calls to Frame and Eufy and uses the SDK's outbound push/P2P connections, including UDP reply traffic. It starts no HTTP server, webhook listener, or browser and needs no router port forwarding or inbound firewall rule. P2P necessarily uses local network sockets; this is not a promise of zero UDP sockets. The default `EUFY_P2P=quickest` permits Eufy's remote P2P relay; `local` restricts it to the LAN.

In normal waiting mode, the relay also polls Frame for manual camera requests every two seconds. Only an authenticated device paired to that dashboard can request a view; only its own bridge can claim it. Requests have a 25-second startup deadline, newer pending requests supersede older ones, and the normal 45-second local / 60-second server session limits still apply. `--test-live` remains a single hardware trial, not the manual-request listener.

Automatic cloud inventory polling is disabled; device inventory is loaded during login. Restart the relay after changing account shares or device inventory. Push/P2P connections remain managed by the experimental SDK.

Each accepted event:

1. Creates a Frame event with a UUID that remains unchanged across retries.
2. Requests `startStationLivestream` for exactly `EUFY_DEVICE_SERIAL`.
3. Accepts SDK codecs **H.264 (`0`)** and **H.265/HEVC (`1`)** and verifies a raw Annex B prefix and codec-specific NAL header. Before starting FFmpeg, it checks the first parameter-set header and corrects conflicting SDK metadata: event-triggered streams can be reported as H.264 while supplying HEVC. The probe preserves every input byte, shares the startup deadline, and never logs video data. Other NAL types retain the reported codec; unknown SDK codecs and container input still fail clearly. FFmpeg uses the matching raw input demuxer. H.265 input requires FFmpeg's HEVC decoder and is transcoded to H.264 for displays. No H.265 encoder is needed for the relay; the synthetic HEVC test fixture uses libx265.
4. Discards audio and transcodes with FFmpeg/libx264 to baseline H.264, `yuv420p`, at most 1280×720, 15 fps, and a fixed 30-frame GOP. Optional `EUFY_VIDEO_CROP=top-half` removes the lower half of a stacked dual-camera feed before scaling/uploading, keeping the upper camera's proportions; the default `none` preserves the full feed. Two-second MPEG-TS HLS segments target roughly 250 KB each with a controlled bitrate, well below the 2 MB upload limit.
5. Uploads only entries published in FFmpeg's completed playlist, strictly in sequence. An upload retries its same sequence; it never skips a failed file. A segment must finish uploading within six seconds of file completion, with at most five seconds spent uploading it. A slow link aborts the session instead of accumulating stale video.
6. Stops capture/upload by 45 seconds from the event, posts stop on completion or failure, removes its temporary video, and returns to waiting. Frame independently expires the event at 60 seconds and eventually deletes expired media.

The first complete segment must be uploaded within **15 seconds** of the event. That is a failure deadline, not a guaranteed playback latency: the display also needs network and player buffering time. Frame keeps eight segment files and puts the newest six in its playlist. Subsequent ring/person overlaps do not extend a session. Events are ignored during an active session; an eight-second initial debounce and at least three seconds after cleanup absorb late duplicates. A `false` push/reset is ignored and **does not mean the visitor departed**.

There is **no sound, microphone access, two-way talk, visitor departure detection, or continuous recording**. The SDK's input frame-rate metadata supplies timestamps because its video stream contains raw NAL units. Incorrect metadata can affect timing. Running live sessions consumes doorbell battery and may interrupt another viewer.

## Windows setup

1. No existing checkout is required on Windows. Install Git from its official source if needed, then clone `main` into a new private local directory outside synced folders:

   ```powershell
   git clone --branch main --single-branch https://github.com/jt7991/frame-dashboard.git C:\Frame
   ```

   Use another new directory if `C:\Frame` already exists; do not overwrite it or discard changes in an existing checkout. Alternatively, open the repository on GitHub, select `main`, and use **Code → Download ZIP**, then extract into a new private directory. Sign in privately if repository access requires authentication; never embed a token in the clone URL. Confirm `bridge/eufy/package.json` and this document are present. Use the same Windows user for initial login and scheduled execution. Keep the PC awake and connected to the network; a sleeping/offline PC cannot relay events.
2. Install Node.js **24 or newer** (24 LTS recommended), and a trusted FFmpeg Windows build containing **libx264**, the HEVC decoder/raw demuxer for H.265 cameras, the HLS muxer, and `ffprobe`. The software media tests additionally require libx265 to generate their synthetic H.265 input. Add its `bin` directory to PATH or set `FFMPEG_PATH` to the full executable path. Verify in PowerShell:

   ```powershell
   node --version
   ffmpeg -version
   ffmpeg -hide_banner -encoders | Select-String libx264
   ffmpeg -hide_banner -decoders | Select-String '\bhevc\b'
   ffmpeg -hide_banner -demuxers | Select-String '\bhevc\b'
   ffmpeg -hide_banner -encoders | Select-String libx265
   ffprobe -version
   ```

3. In Frame's door settings, create a dedicated bridge credential for the intended dashboard. Put its generated email/password in `FRAME_BRIDGE_EMAIL` and `FRAME_BRIDGE_PASSWORD`. These are **not** your Frame editor login and **not** your Eufy login. The bridge credential can submit door events/video for its dashboard; it cannot read other dashboard data. Revoke it in Frame when retiring the PC.
4. Prefer a **separate Eufy account invited to only this HomeBase/doorbell**. Accept the invitation in the official app before starting; the relay does not accept invitations or change device/security settings. Use this account's region, email, password, and the doorbell's serial number, **not the HomeBase serial**. The device account still needs permission to view live video. Shared accounts can have reduced permissions or receive different push signals; prove both live access and push on the shared account. Simultaneous logins/viewers may invalidate sessions or contend for the station's single P2P stream. Avoid reusing your everyday app account or running two relay instances.
5. Install and build the standalone package:

   ```powershell
   Set-Location C:\Frame\bridge\eufy
   npm ci --ignore-scripts
   npm run build
   Copy-Item .env.example .env
   notepad .env
   ```

   Set `FRAME_URL` to the Frame HTTPS **origin**, without a path, query, or embedded credentials. HTTP is allowed only for `localhost`, `127.0.0.1`, or `[::1]` development. For example:

   ```dotenv
   FRAME_URL=https://frame.example.com
   FRAME_BRIDGE_EMAIL=generated-address@bridges.invalid
   FRAME_BRIDGE_PASSWORD="generated-password"
   EUFY_EMAIL=invited-account@example.com
   EUFY_PASSWORD="your-eufy-password"
   EUFY_DEVICE_SERIAL=T8213_REPLACE_WITH_REAL_SERIAL
   EUFY_COUNTRY=US
   FFMPEG_PATH="C:\ffmpeg\bin\ffmpeg.exe"
   EUFY_P2P=quickest
   # Optional for a vertically stacked dual-camera feed:
   EUFY_VIDEO_CROP=top-half
   ```

   Replace the serial placeholder with the actual alphanumeric serial. Quote passwords with spaces or `#`; use the other quote type if the value contains a quote. Node's native env-file parser loads `.env` from the working directory. Do not paste credentials into command arguments, screenshots, tickets, or chat.
6. Restrict `.env`, `.state`, and `.tmp` to this Windows user and trusted administrators using NTFS permissions. The relay creates directories/files with private Unix modes where supported, but **Windows requires ACLs**. In File Explorer → Properties → Security → Advanced, inspect inherited permissions and remove unrelated users' read access for this private checkout before signing in. Git-ignore is not an access control or backup exclusion.

`.state/` contains SDK account/push tokens, device identity, a single-instance lock, and a temporary captcha image. `.tmp/` contains the current silent video. `.env`, `.state/`, `.tmp/`, generated `dist/`, dependencies, and logs are ignored locally by `bridge/eufy/.gitignore`. Do not sync or publish them; `.state` grants account access. Logout/revoke trusted devices in Eufy when decommissioning, stop the task, revoke the Frame bridge, then delete those local paths. Temporary video is deleted after each session and residue is removed on the next start; a killed process, disk failure, backups, or antivirus can leave recoverable files.

## First login and real live trial

Run interactively before enabling Task Scheduler:

```powershell
Set-Location C:\Frame\bridge\eufy
npm start -- --test-live
```

This command **requests a real live camera session and creates a Frame `ring` alert**. It does not fake a visitor signal from Eufy and does not test Eufy push delivery. It exits after that session. Exit code zero means the relay encoded and uploaded video; verify visible playback separately. A failure exits nonzero. No real account is accessed by `npm test`, `npm run check`, or `npm start -- --help`.

If Eufy requests MFA, enter the code at the hidden terminal prompt. For a captcha, open `bridge/eufy/.state/captcha.png` locally and enter its text; the file is removed afterward. Each answer has a 120-second timeout, each SDK initialization/login operation a 15-second deadline, and at most four challenge rounds are allowed. Do not disable MFA. Persisted private SDK state should avoid prompting on later starts, but Eufy may require fresh login. An unattended task exits when a challenge is needed; log in manually again. Do not automate MFA/captcha responses or repeatedly retry bad credentials.

Then run the waiting relay:

```powershell
npm start
```

Look for push connectivity and the waiting message, press the actual doorbell, and then test person detection. In the Eufy app, enable notifications for the bridge account, doorbell rings and person detection; ensure the current HomeBase security mode permits those push events and that person detection itself is enabled. App labels vary by firmware. Test every security mode you use. This relay does not change push, detection, guard mode, or power settings for you. It deliberately ignores general motion, other devices, and false/reset events. Push delivery is required for automatic activation even when manual live video works.

On the tablet, also test **Top**, then **Bottom** while video is open, close the view, and open it again. Confirm the correct moving camera image each time, continued silence, and automatic return to the dashboard. A manual switch deliberately interrupts the current automatic or manual view; ordinary overlapping ring/person signals still do not interrupt an active session.

When replacing a view that delivered video, the Windows relay waits for both the SDK's local stream-stop event and a successful stop-command response for the same station/channel. The SDK emits its local stop event when it sends STOP, before the camera acknowledges it. A start that never delivered video has no local stop event: cleanup uses the stop-command response and inactive stream state instead. After cleanup the relay closes its own station P2P connection and waits for its matching close event. The next start allows one second after that close for the previous camera session to settle, then requests a fresh stream without another cloud login. This interval is cancellable, counts against the normal startup deadline, and keeps no camera capture open. Stop/transport cleanup still shares a three-second deadline. Missing/rejected confirmation retires the SDK and exits instead of reusing uncertain camera state. `sdk_stop_acknowledgement_timeout_restart_required` identifies a missing camera response; `sdk_station_disconnect_timeout_restart_required` identifies an unconfirmed transport close. Restart interactively after inspecting connectivity and competing live viewers. Do not repeatedly restart or increase session limits to hide this failure.

## Task Scheduler

After successful interactive login and hardware verification, create a task under the **same Windows account**:

- **Trigger:** At startup (optionally delay 30 seconds for networking), or at logon for a desktop-only PC. Choose “Run whether user is logged on or not” only after testing under that user's stored state.
- **Action / Program:** Full path to `node.exe`, for example `C:\Program Files\nodejs\node.exe`.
- **Arguments:** `--env-file=.env dist/cli.js` (no `--test-live`).
- **Start in:** `C:\Frame\bridge\eufy` without surrounding quotes in this field. This determines `.env` loading.
- **Settings:** “Do not start a new instance”; disable the default execution time limit for this long-running task. Configure power/sleep conditions for the intended always-on PC. Administrator privileges are unnecessary.
- **Recovery:** Start manually after a network outage or login failure initially. Avoid unlimited automatic restart loops; MFA/account lockouts require interactive repair. Task Scheduler's Run and Last Run Result help distinguish an exiting task from a healthy long-running one.

Windows task setup verified on 2026-10-19: `Frame Eufy Relay` runs as the existing user with limited privileges and the documented Node arguments/working directory. Its user-sign-in trigger has a 30-second delay, `IgnoreNew` prevents duplicate instances, and `PT0S` removes the execution time limit. An immediate task start reused the private SDK state and connected to Eufy push; a repeated Run left exactly one relay process. The task-owned Node process is launched by Windows rather than the T3 terminal. This interactive-token setup requires the Windows user to remain signed in (locking the desktop is fine) and the PC to remain awake. Sleep settings were not changed. Automatic failure retries are disabled initially to avoid repeated authentication challenges; the separately authorized monitor reports exits and persistent failures. Task execution across a reboot/sign-out has not been tested.

On 2026-10-20 the owner confirmed actual moving live video after opening a Top/Bottom view under this Windows background task. This verifies task-owned playback using the stored account state; it does not establish restart behavior across Windows sign-out/reboot or long-term availability of the experimental Eufy services.

Manage this task from PowerShell using `Start-ScheduledTask -TaskName 'Frame Eufy Relay'` to start, `Stop-ScheduledTask -TaskName 'Frame Eufy Relay'` to stop, and `Disable-ScheduledTask -TaskName 'Frame Eufy Relay'` to disable future sign-in starts. Stop and disable together to leave it disconnected. Stop can forcibly end Node; server expiry and next-start local cleanup still apply. Before an interactive repair, stop the task, verify no relay remains, then run `npm start` manually from `bridge/eufy`; stop that foreground instance before starting the task again.

Stop the foreground relay with Ctrl+C. Task Scheduler may forcibly terminate a task; Frame's 60-second event expiry is the fallback, and the next start clears leftover temporary video. If a stale `.state/relay.lock` blocks startup, confirm no relay `node.exe` process remains before removing the lock. The relay automatically removes a lock whose PID no longer exists. Keep exactly one instance per state directory and one relay for the dashboard.

The relay also writes its sanitized status messages to `.state/relay-status.log`, rotating into `.state/relay-status.previous.log` at 256 KiB (two files, about 512 KiB total). These are operational logs, separate from the SDK session files. They inherit the private state directory's NTFS permissions and remain ignored by Git. Only the bridge's status messages are recorded; SDK console output, error bodies, credentials, challenge answers, camera bytes and display links are never copied into these files. A five-minute heartbeat records push connectivity, uptime, and process memory totals. Graceful shutdown records its reason and exit code; a log that stops without a shutdown/exit entry can indicate external termination, power loss, or a native process failure. A missing entry alone does not establish which happened. Terminal write errors are ignored so a lost output pipe does not itself become an uncaught exception. This does not keep the relay alive if Windows or the terminal host terminates its process; unattended operation still needs the separately approved Task Scheduler setup.

For an explicitly authorized recurring health check, run `node dist/monitor.js` from `bridge/eufy` after building. This checks the relay process, the two operational status logs, and its own `.state/relay-monitor-status.json` alert-deduplication file, without loading `.env` or contacting the camera. It reports JSON for outages, duplicate instances, a status log older than twelve minutes, three recent unsuccessful sessions without a subsequent successful upload, or sustained high memory/push disconnection across two checks. Intentional view-switch cancellations are ignored. A recurring T3 task can run it every five minutes and report new problems/recoveries in the existing conversation; T3 must remain running and the PC must remain awake. Monitoring does not install Windows startup/recovery tasks or restart the bridge automatically. Process health and successful segment uploads do not establish visible moving playback on the physical display.

Logs intentionally contain only fixed status/error messages, segment counts, connection/stream state, and numeric live-start command return codes. Startup diagnostics distinguish a queued SDK request from an accepted camera command and actual video arrival; they filter responses to the configured camera's station/channel. SDK logging and raw FFmpeg/server error bodies are suppressed because they can contain tokens, passwords, private names, serials, or account details. A `sdk_command_timeout_restart_required` retires the SDK and exits: its promises cannot be cancelled safely. The process bounds shutdown to six seconds. Frame HTTP attempts have a 2.5-second timeout, at most three attempts under a shared action deadline, and at most one token refresh after a 401. Redirects are rejected so credentials do not follow another origin. `stop` has its own three-second cleanup deadline; expiry handles an unreachable server.

## Live-video proof checklist

Person-only follow-up on 2026-10-18: a true person push reached the running Windows relay, but its first session failed with `video_is_not_raw_Annex_B_H264` after the SDK reported H.264. Added a bounded, byte-preserving parameter-set probe to correct conflicting H.264/HEVC metadata, with fragmented-header and mislabeled-HEVC encoding regression coverage, plus sanitized push/signal diagnostics. Type checking and the full standalone suite passed with the installed FFmpeg/ffprobe paths. After restart, a fresh person-only event opened real moving video on the frame, confirmed by the owner; its first silent segment uploaded about 5.6 seconds after the person signal. That successful session reported HEVC directly, so the metadata-correction branch is covered by software fixtures rather than a confirmed hardware override.

Initial Windows trial on 2026-10-17 (Node 24.21.0, FFmpeg 9.0.2): the T8213/HomeBase 2 supplied H.265 input. The relay transcoded and uploaded real video, stopped at its local 45-second limit, and removed temporary video. The owner confirmed moving muted playback, return to the dashboard, and a subsequent physical-ring session with the upper-camera crop. All 25 standalone relay software tests passed. Person-only activation, overlapping triggers, additional guard modes, failure/expiry behavior on the physical display, and unattended startup remain unverified; firmware versions, account role and display latency were not recorded. This initial result does not complete the checklist or establish long-term SDK compatibility.

Follow-up Windows verification on 2026-10-17: all 59 standalone relay software tests passed. A local diagnostic received real video on two consecutive starts separated by confirmed stop/transport close and a one-second interval. After applying the restart interval, the owner reported success for Top moving video, switching to Bottom moving video, closing and reopening Top, and opening Bottom again after automatic return to the dashboard. Relay logs corroborated consecutive H.265 starts and completed silent-segment uploads without exiting. Close currently dismisses playback on that display; it does not immediately cancel the shared capture, which retains the 45-second local limit. Person-only push activation and the remaining checklist items are still unverified.

Record the date, Windows/Node/FFmpeg versions, doorbell/HomeBase firmware, account role, and selected streaming quality without sharing secrets. Until all applicable items pass, keep the deployment labeled experimental/hardware-unverified.

- [ ] `npm run check` and `npm test` pass on the Windows PC. The media test needs FFmpeg and ffprobe on PATH (`FFMPEG_PATH` and `FFPROBE_PATH` can override test executable paths).
- [ ] Initial login handles MFA/captcha, and a restart reuses `.state` without interactive input. A noninteractive challenge exits instead of hanging.
- [ ] `--test-live` produces the first uploaded segment within 15 seconds. The intended Frame display shows an actual **moving** live image: wave at the doorbell or show a clock; save redacted evidence of visible motion and measured event-to-playback latency. A thumbnail, successful HTTP response, or “opening” message does not prove live video.
- [ ] A physical ring starts live video; a separate true person signal starts it too. An unrelated camera and general motion do not. Verify push connectivity with the shared account and every relevant guard mode.
- [ ] Overlapping ring/person signals produce one event/session. False/reset signals do not end it early. The display returns to its normal view after completion; a later event opens a fresh session.
- [ ] No audio plays, no microphone permission is requested, and talkback is unavailable. Video stops by the 45-second local limit, the Frame event expires by 60 seconds, and `.tmp` is empty after graceful cleanup.
- [ ] A slow/unavailable Frame link aborts without skipping sequence numbers or replaying stale video. Disconnect during startup and upload, revoke a bridge credential, and stop/kill the relay; verify bounded failure and eventual expiry. Restore access and repeat a new event.
- [ ] Test unattended restart through Task Scheduler, sleep/wake, firewall/network policy, and a competing Eufy app viewer. Assess doorbell battery use over a realistic day before relying on it.

If manual live fails, first check the selected serial, live-view permission in the official app, supported H.264/H.265 metadata and raw stream format, FFmpeg HEVC decoding support for H.265 input, network/P2P access, and the SDK's current API-retirement status. If manual live works but a physical ring does not, check push connectivity, account-specific notification permissions, and guard-mode settings. This integration cannot guarantee operation after Eufy retires the required endpoints.
