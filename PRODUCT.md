# Frame Dashboard

<!-- impeccable:product-schema 1 -->

## Platform

web

## Stack

User approved Svelte + Vite frontend with PocketBase backend, built on their remote Coolify VPS. Static dashboard and editor web apps; no production Node process. One container with persistent PocketBase storage. TypeScript.

## Users

The owner configures a household dashboard from a phone or laptop browser; an Android photo frame displays the published dashboard.

## Product Purpose

Build a highly customizable dashboard controlled through a separate web editor, without editing code or rebuilding to change content and layouts.

## Operating Context

Actual display: Pastigio FRAME156, Rockchip RK3326, Android 8.1, 1920×1080, WebView 106, approximately 1 GB RAM. Home HQ kiosk already runs a separate hosted demo. Do not change the frame URL until the replacement is tested and owner approves. Backend is on a remote Coolify VPS; Windows PC at home is available as a future Eufy bridge.

## Capabilities and Constraints

Approved first stage: editor/display foundation, clock and photo uploads. User explicitly requested multiple surfaces; each is a separate named dashboard with its own draft and published layout. Multiple displays may share a surface. Save draft layouts, preview, publish. Customizable placement, sizing and themes. Weather supports per-widget configurable place search and units with cached current conditions/forecasts. Slideshows support optional Polaroid presentation. Google Calendar remains a subsequent stage. The owner requires Eufy T8213/HomeBase 2 live video on ring/person detection through the Windows bridge, not snapshots. The implemented live relay/player is experimental and requires hardware verification; current firmware and community SDK compatibility are not established. Upload photos directly; no Google Photos integration. Support iPhone orientation and HEIC conversion deliberately; conversion implementation remains open. Keep build and runtime lean. Frame access must be read-only and separate from editor authorization. Secret integration credentials must not reach browsers or frame.

## Evidence on Hand

A real Android frame is attached and tested. Prior demo, kiosk source and private firmware backups are archived outside this repository at `~/Archives/frame-dashboard/photo-frame-dashboard` on the owner's machine. This repository is the sole active project; benchmark experiments are archived alongside the starter. No owner's photos, Google OAuth credentials, server access, Eufy credentials or real calendar data supplied. User selected the Home switchboard editor direction in the local decision page, then explicitly chose a photo-first Skylight-inspired frame and requested optional Polaroid slideshow styling. Weather location must be configurable, not assumed; personal photos will be supplied by the owner later. Product name remains a working label.

## Product Principles

- Editing happens in a browser; published display changes never require a rebuild.
- Drafts cannot leak to the frame before publishing.
- Keep editor tools out of the display bundle.
- Clearly distinguish working features, sample content, and unconfigured integrations.
- Private household content requires explicit access controls and durable backups.

## Open Decisions

Product name is a working label. Editor direction is selected; per-surface styling remains user configurable. Domain, Coolify resources and account configuration are not provided. Google integration setup remains a later phase. The owner confirmed T8213/HomeBase 2 with an always-on Windows bridge and explicitly requires automatic live video for someone at the door, not snapshots. An experimental muted live-video path is implemented, but actual Eufy compatibility, credentials, latency and frame playback need hardware verification before deployment.
