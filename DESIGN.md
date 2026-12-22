---
name: Frame Dashboard
description: A labelled control desk for personal household surfaces.
colors:
  primary: "#087f83"
  ink: "#173746"
  muted: "#566d70"
  workspace: "#edf2f1"
  page: "#f7faf9"
  panel: "#ffffff"
  line: "#dde6e5"
  control-line: "#c7d6d5"
  field: "#f8faf9"
  accent-soft: "#e5f2ef"
  clock-tint: "#e4f1eb"
  clock-ink: "#347465"
  photo-tint: "#efebf7"
  photo-ink: "#776493"
  note-tint: "#f8efdf"
  note-ink: "#8b6b34"
  countdown-tint: "#e8eff8"
  countdown-ink: "#507197"
  canvas: "#102d3b"
  widget: "#173d4d"
  canvas-ink: "#f5fafb"
  canvas-accent: "#80d9cb"
typography:
  body:
    fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.6
  title:
    fontFamily: "system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 650
    letterSpacing: "-0.03em"
  label:
    fontFamily: "system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 400
rounded:
  control: "8px"
  field: "7px"
  default-widget: "16px"
spacing:
  small: "8px"
  medium: "16px"
  section: "24px"
components:
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.panel}"
    rounded: "{rounded.control}"
    padding: "9px 14px"
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "9px 14px"
---

# Design System: Frame Dashboard

## Household editor access

Displays includes a Household section using the existing settings typography, ruled rows and teal actions. The owner creates a private link, sees its expiry, replaces/cancels it, or revokes the single member from an email-labelled row. Members see their shared-access status without owner controls. The `/invite` page uses a narrow form with email, password and confirmation, explicit expired/used-link errors and no public registration link. Form fields and rows stack at phone widths. Copy explains the full shared scope and last-write-wins saves.

## Current display contract

Photo horizon is an opt-in distance-reading alternative to the widget dashboard. The editor's **Preset view** selector offers Dashboard, Photo clock, Forecast, and a one-minute rotation between the latter two. Existing publications stay unchanged until the owner selects and publishes a preset. See [docs/photo-horizon.md](docs/photo-horizon.md).

The approved device-inspired renderer supersedes the Classic/Photo-first and illustration treatments described in the historical sections below. The editor's control-desk design remains current. See [docs/device-renderer.md](docs/device-renderer.md) for the authoritative display, photo-treatment, effects, asset and deployment-update contract. Historical studies are archived, not active application views.

## Overview

**Creative North Star: "Home switchboard"**

The user chose a plainly labelled control desk: a large frame preview, an available-widget shelf and a contextual inspector. Expression lives in the editable surface; editor controls stay consistent and readable. This is an operating tool, not a decorative dashboard of fabricated metrics.

**Key Characteristics:**
- Soft, cool sage-gray workbench with white control panels.
- Restrained teal for primary actions and selection.
- Photo-first display defaults inspired by the user's Skylight reference; legacy marine layouts remain supported.
- Labelled actions, consistent lightweight SVG icons and familiar form controls.

## Colors

### Primary

Teal marks publishing, active navigation and selected controls. It is not a general decoration color.

### Neutral

Marine ink supplies text; muted blue-gray supplies supporting labels. The editor canvas rests on a cooler workbench while inspector panels stay white. Thin rules separate tools without adding nested cards.

**The Separate Surfaces Rule.** Editor colors are stable product chrome. A user's display theme changes the preview and display, not the editor's navigation or controls.

## Typography

A system UI stack is used intentionally for the operating interface. The shared device display uses self-hosted Nunito Sans (SIL OFL); no font request leaves the application origin. Historical font fields remain readable but no longer select separate display designs. Workspace titles are moderately sized and medium weight; form labels and helper copy are compact. The display's clock uses tabular numerals, as do numeric editor fields. Notes use natural wrapping, never injected HTML. Editor titles use stronger hierarchy without a font download; compact supporting type remains subordinate to the preview.

Display typography is fluid and derives from widget type. Preview typography is reduced for the editor canvas. Optional serif display styling uses Georgia; it does not change the editor. The rounded face was chosen for the user's friendly Skylight-inspired frame, not for the editor chrome.

## Layout

The desktop editor places a 16:9 preview between a narrow widget shelf and contextual inspector. The top action bar keeps saving and publishing visible. At 850px and below, the preview comes first. A screen selector replaces the row of layout names. **Add widget** and the contextual settings open in a bottom sheet, with **Done** pinned above its scrollable content. Tapping a grid widget opens settings. Dragging moves it, and **Resize** shows the handles. The workspace tabs and save status stay visible in the mobile header.

The display uses a 12-column by 8-row CSS Grid occupying the viewport. Widget sizes and positions use whole grid cells. Overlaps and out-of-bounds placements are rejected. The current preview assumes landscape 16:9; portrait-specific composition is not delivered.

## Elevation & Depth

Most surfaces are flat. The preview alone has an offset, softly blurred shadow to lift it from the workbench. Focus is an outline, never a glow. Quiet hover transitions respect reduced-motion preferences.

## Shapes

Controls have gently rounded corners, fields slightly tighter corners, and display widgets use the surface's selectable corner radius. Preview geometry remains a rectangular frame rather than a rounded fake device. Borders are thin and cool-toned.

## Components

### Read-only frame navigation and movable photo overlays

Weather is a large click/tap target on Dashboard and Photo clock, opening Forecast temporarily. An explicit Back control and a five-minute inactivity timer return to the prior view, not a hardcoded default. The underlying view stays mounted but inert/hidden; rotation is paused while covered. Navigation never publishes layout changes. Back uses a high-contrast outlined button and remains above repositioned weather content.

Clock and weather positions in photo presets are independently editable, without introducing dashboard widgets. `FloatingRegion.svelte` renders percentage-of-frame offsets in editor, preview and display. Editor-only dashed outlines support mouse/touch drag and keyboard arrows; drag labels appear on hover/focus so miniature clock digits remain unobscured. Cancellation discards gestures and pointer release commits them. Outlines now hug measured content rather than reserving large invisible boxes. A corner handle scales text and icons proportionally (35–200%, constrained by canvas space), with arrow-key resizing and no frame-side edit controls. View settings offers independent Left justified / Right justified choices for each overlay. Clock/weather placement is independent of flow, so resizing one cannot push the other off-screen. Reset overlay layout restores position, size and alignment for the current preset. Frame viewers see no drag controls. Editor rotation previews are pinned to the view being configured. Dashboard grid geometry remains separate.

### Weather iconography

All weather views use the **Meteocons fill** set by Bas Milius, vendored unmodified from `@meteocons/svg-static@0.1.0`. Thirteen local SVG assets cover sun/moon, partly cloudy day/night, overcast, drizzle, rain, freezing precipitation, snow, fog, thunderstorms and unknown data. The upstream MIT license and provenance live in `public/weather-icons/`. Use the shared `WeatherSymbol.svelte` renderer and WMO mapping in `weather.ts`; do not redraw weather symbols or load icons from a CDN. Assets are static and decorative, with condition text supplied by the surrounding weather UI.

### Photo horizon presets

`Horizon.svelte` supplies the same composition to the editor, saved-draft preview and display. Uploaded photos fill the background; a blue-black `rgba(9,22,31,…)` scrim ranges from .32 to .91 opacity, with .64 at the clock. A solid `#253e49` fallback keeps unconfigured/photo-error states useful. White primary type, `#e0e8eb` supporting text and `#dbe5eb` lows remain independent of widget theme colors. No card borders compete with reading at a distance. The shared display-wide holiday now tints photo-view backgrounds and contrast scrims; white distance-reading type remains fixed. The same bounded seasonal effects run in every full-screen view, with static-only editor previews and reduced-motion support. Photo-view webs use smaller 200/140px corners (on the 1920px stage) and the Halloween header is inset to keep clock digits clear.

The self-hosted Frame Device/Nunito Sans face uses tabular numbers. All dimensions scale from measured surface width, including editor miniatures, without container-query dependence on the frame. Photo clock time is 17% of width; forecast time is 9%, daily temperatures 6.4%, and rain chance 2.8%. These intentionally oversized figures serve the owner's approximately 20-foot viewing distance. Actual-device legibility remains a test gate, not a claim.

The preset preserves the entire widget layout but never reads its content. Photo clock and Forecast each own separate clock, weather and background-photo settings under `layout.presets`. The editor replaces the widget shelf/inspector with a View settings panel for these views. Rotation exposes a Settings for selector. Both clocks default to device-local time (blank timezone); photo selection and weather configuration are independent per view. A one-time migration copies legacy preset photos/weather into separate records without changing dashboard widgets. Its three forecast columns show tomorrow and the following two days, with icons, explicitly labelled highs/lows and rain chance. Today's view shows current temperature and today's range/rain. Unknown readings are dashes; weather failure never becomes fabricated data. Background photos change no faster than 15 seconds. Optional view rotation is once per minute; the clock remains visible in both views.

### Buttons

Primary publishing is filled teal. Saving is a bordered secondary action. Tab navigation is text with an active underline. Destructive widget removal is a labelled outline action, not an unexplained trash icon. Focus outlines stay clearly visible.

### Inputs / Fields

Fields have white backgrounds, clear labels and a thin blue-gray boundary. Position and size form a compact two-by-two group. Textareas are resizable; long messages wrap. Color inputs are labelled swatches.

### Navigation

A surface selector changes the active dashboard. Workspace tabs separate layout, photos, paired displays and integration status. Unimplemented integrations state that they are upcoming rather than presenting fake connected toggles.

### Widget shelf and empty states

Widget rows pair compact, pastel-tinted type icons with labels and helper text. The shelf remains a tool list, not a collection of promotional cards. Icons share a 24-unit grid and 1.6px rounded strokes. Category tints distinguish clock, photos, notes and countdowns without changing the meaning of publishing teal. Empty states explain the next action with a quiet illustration; they never invent content.

### Live canvas

The same widget renderer is shared between editor and display. Selecting a widget links it to the inspector and reveals right-edge, bottom-edge, and bottom-right resize handles. Mouse and touch dragging move or resize on the grid; focused resize handles also accept arrow keys. Live dimensions accompany the preview; blocked overlaps receive a warm warning outline and explanation, with the original geometry preserved on release. Escape or pointer cancellation discards the gesture. Labelled numeric position and size fields remain available for precision. Saving and publishing remain separate actions. Canvas-relative preview type scales with the actual available preview width, with a fallback for older browsers; published display typography remains unchanged. Touch targets remain larger than their visible resize grips, keeping the frame legible on phones.

Canvas-only control details: white handles use the editor teal `#087f83`; hover fill `#d9f4ee`, selected outline `#0ca397`, hover outline `#6aaca9`, focus ring `#f6ba4c`. Blocked geometry uses outline `#ef9b83`, badge `#ffdfd5`, and text `#7b291d`. Handle grip radii of 2px and dimension badge radii of 4px are intentional small-control exceptions.

## Photo-first display system

The user explicitly chose **photos first, inspired by Skylight**. This is a distinct Experience surface, not a redesign of the editor. Daytime household viewing calls for a pale background and readable dark type rather than the original marine panels.

- New-surface composition: a photo spans eight columns and all eight rows on the left; a clock/date and note divide the right four columns. All positions remain editable.
- Default theme: background `#f3f4f7`, text `#303743`, surface `#ffffff`, accent `#8465b0`, 24px spacing and 24px corners at the frame's actual 1920×1080 resolution.
- Clock: rounded tabular numerals up to 148px, small day tile, weekday/month/year, separated AM/PM and actual resolved timezone. Custom clock titles are retained in its supporting line. Large digits are an intentional distance-reading exception to editorial title scales.
- Note: lavender surface derived by mixing 16% accent into the selected widget background; a small note glyph, title and readable multiline text. Countdown/photo empty surfaces use a 9% accent mix. Derived colors are computed as hex in TypeScript for WebView 106; no `color-mix()` or backdrop blur.
- Photos remain unobstructed by generic labels. Custom slideshow titles appear on a contrast scrim; multiple selected photos display their real position count. Missing/unselected photos have an honest placeholder, never built-in fake personal imagery.
- Existing themes with no `appearance` remain classic. The editor's Display style selector explicitly opts an existing draft into the new palette/type treatment; it never silently migrates a publication.
- `Surface.svelte` is the single read-only full-screen renderer for device publications and authenticated saved-draft previews. `Widget.svelte` also serves the interactive canvas. Preview spacing, corners and typography scale to match the physical frame.
- `/preview?surface=…` requires editor authorization, reads only the saved draft and is labelled not published. Device authentication remains independent. There is no public draft-preview token.
- The local “Photo-first preview” is a separate unpublished surface with a visibly labelled, protected Unsplash sample. It does not alter an owner's existing surface or the physical frame URL. Its provenance is in `.local/photo-first-preview.json`.

## Weather and Polaroid extensions

Calendar extends the same device and editor vocabulary: theme-colored flat surface, ruled day groups, titles followed by times, seven columns for week views, and small configurable calendar markers. Empty/loading/error/connect/reconnect states contain no sample events. Widget typography scales with width (12–28px agenda/day, 10–24px week, compact 10–20px); script-free and live e-ink intentionally use black/white, 20px headings, 14–16px body and 11px status text. Small week views should be widened in the inspector. No color carries meaning without text. Editor controls retain the existing labelled field and button system.

The owner requested configurable weather and optional Polaroid slideshows; both extend the photo-first frame, not the editor's identity.

- Weather panels use a cool-blue tint computed by mixing 18% `#8fbad8` into the selected widget background. Rounded, static sun/moon/cloud/rain/snow/storm SVGs convey actual WMO conditions. Charcoal typography remains the same as the clock/note; forecasts never contain invented values. The city leads, with the complete selected place retained in the accessible name, title tooltip and inspector. A large temperature with a smaller raised unit balances an oversized, softly layered weather illustration. Conditions and feels-like/wind sit below the temperature. A ruled three-column forecast rail groups each day with its icon, bold high, quieter low and precipitation probability, without nested cards. Four rows show the full forecast; smaller widgets become compact while retaining provider attribution.
- Weather location is per widget and starts unset. City/US ZIP search, choosing among real results and unit selection live in the inspector; there is no browser geolocation prompt. Loading, no-result, unavailable and bounded stale states explain themselves. Editor-only preview requests allow unsaved configuration to be inspected without making it available to devices.
- `Photo presentation` is a slideshow-level setting, defaulting to Full bleed. Polaroid uses a white paper sheet, 2.5% side/top padding, 10% bottom padding, static -1.5° rotation and an offset soft shadow. Its custom slideshow title sits in the paper margin. No extra font, texture, duplicated image or animation loop is used. User fit/crop, selection, interval and shuffle still apply.
- Existing layouts/publications are not silently changed. No weather location or personal photos were configured on the owner's behalf.

## Optional holiday illustrations

Holiday styling extends the display only; it never recolors editor chrome or overwrites the saved base palette. The authoritative celebration is the shared display-wide holiday, controlled through **Seasonal theme · all views** in every view's inspector. Widget-specific holiday values remain readable for compatibility but no longer override the shared holiday. Photo widgets retain a separate seasonal-surround toggle. Existing layouts and newly added widgets remain unthemed. The selector offers None, Halloween, Thanksgiving, Christmas, or opt-in Automatic. Automatic uses the frame's local civil date to select the nearest of those three holidays within 30 days (inclusive); otherwise the original style returns. It changes at midnight without republishing. The editor shows the resolved theme for its current local date. Retired holidays are absent from both the picker and calendar.

The three-theme catalogue in `src/lib/holidays.ts` supplies high-contrast foreground, accent, surface, and soft colors. Halloween uses slate and plum, Thanksgiving uses harvest paper and copper, and Christmas uses evergreen and gold. Only the three matching local SVG assets remain in `public/holidays/`. Bounded screen effects provide Halloween bats/spider/webs, Thanksgiving leaves and a running turkey, and Christmas snow. Effects ignore pointer events, respect reduced motion, and leave editor manipulation static. Runtime and asset details are in `docs/device-renderer.md`. Photo crop settings and optional seasonal surrounds remain independent.

Theme identifiers and illustration booleans are validated server-side. Off restores original semantic colors without altering content. See `docs/holiday-themes.md` for coverage and verification limits.

## Do's and Don'ts

### Do
- Keep editor chrome stable while surface themes vary.
- Use the actual widget renderer in previews.
- Clearly label published state, errors, empty libraries and unconfigured integrations.
- Keep display-only code free of editor tooling.

### Don't
- Represent an unimplemented integration as connected.
- Add arbitrary HTML/script widgets to bypass the layout contract.
- Hide essential controls behind unlabeled icons.
- Add a font download or expensive visual effect to the frame without measuring it.
