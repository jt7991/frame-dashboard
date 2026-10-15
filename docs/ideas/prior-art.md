# Community projects to learn from

Research leads collected during the discussion. Descriptions below reflect project documentation/community reports, not independent security audits or compatibility testing.

## Magic Frame

- https://magicframe.dev/
- https://github.com/jeremiaa/magic-frame

Documents custom JavaScript bundle uploads that hot-load across displays without container restarts. Also describes live dashboard editing, Home Assistant service buttons/entity updates, and Immich/WebDAV photos.

Most relevant precedent for dynamic widget delivery. Inspect its extension contract, update lifecycle, and isolation model before borrowing an approach. Polyform Noncommercial license: review terms before reusing code.

## Mado

- https://github.com/abradburne/mado

Native Android display app with a server hub, HTTP endpoints, and MCP tools for agents. Includes project updates, notifications, weather, artwork, and music controls. Useful precedent for an agent-addressable display.

Its README lists agent-drawn canvases as planned, not an existing arbitrary-scene mechanism. Native rendering is a different architectural choice from this repo’s WebView/browser display.

## Wes Bos photo-frame projects and community gallery

- https://github.com/wesbos/photo-frame-dashboard
- https://github.com/wesbos/photo-frame-dashboard/blob/main/docs/community-builds.md
- https://wesbos.com/hacking-smart-photo-frames

The gallery links to community reports of:

- Family calendars/notifications/lists through Dot and OpenClaw.
- BotFrame MCP notifications through a Cloudflare tunnel.
- A Svelte dashboard connected to Todoist and iCloud.
- Shopping lists, chess, calendars, cameras, household controls, and custom visual themes.
- Grok Bot usage displays and a Grok Bot voice-assistant frame.

These are inspiration and leads for further research, not proof that all builds support arbitrary generated widgets or secure dynamic code execution.

## Similar Pastigio hardware with Home Assistant

- https://community.home-assistant.io/t/frameo-as-hass-wall-mounted-dashboard/1026111

Author reports a Pastigio M15R4 with Rockchip RK3326, Android 8.1, and approximately 1 GB RAM. Similar platform to this project’s Pastigio FRAME156, but not the same model; do not assume firmware or recovery instructions are interchangeable.

Home Assistant could be an integration backend for supported devices/actions while keeping our own conversational display frontend. It is an option, not a required dependency.

## Suggested follow-up

Study Magic Frame’s hot-loaded widget mechanism and Mado’s agent interface before inventing both from scratch. Evaluate security, licensing, resource use, and fit with the existing PocketBase architecture before deciding to adopt anything.
