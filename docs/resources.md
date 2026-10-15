# Measured resources

Measured locally on 2026-10-14, Intel Core i7-10750H laptop, Docker containers limited to **2 CPUs**. These are not results from the owner's Coolify VPS. Container cgroup `memory.peak` includes charged memory/page cache, not merely Node RSS. CPU time is cumulative CPU-seconds across threads; it is not elapsed time or a percentage of the full server.

## This foundation (not just empty scaffolds)

Node 24 Alpine, Vite 8.3.4, Svelte 5, compiled production app with PocketBase SDK. Dependencies installed before these compilation measurements. Separate fresh container for each command; **1 GiB RAM ceiling**. Wall durations below include container startup/teardown.

| Command | Peak container memory | CPU time | Wall time |
|---|---:|---:|---:|
| Svelte/TypeScript checks | 255.1 MiB | 5.91 CPU-s | 3.86 s |
| Vite production build | 215.0 MiB | 1.55 CPU-s | 1.19 s |

The Dockerfile runs type checking and building sequentially. Do not add the two peaks as though they run concurrently. Dependency installation, BuildKit, image extraction, cache and other server applications require additional headroom; the numbers above are not the peak of an entire cold Docker deployment.

Production frontend output totals roughly 33 kB gzipped JavaScript for the display's entry/shared/display chunks, with about 10 kB additional editor-only JavaScript. Figures exclude photos and are the build tool's gzip estimates; configure HTTP compression at the proxy to realize transfer savings.

## Runtime

One PocketBase process, 4 prewarmed hook runtimes, 256 MiB test container ceiling. After real login/edit/upload/publish/device-read/revocation smoke tests:

- Docker stats: approximately **37.7 MiB memory**, **0.01% idle CPU** at the sampled instant.
- Container lifetime peak at that point: approximately **46.7 MiB**.
- Final local image: approximately **29.8 MB compressed content**; Docker reported approximately **110 MB total local disk usage** including unpacked storage. These are different measurements, not interchangeable image-size claims.

This is light-load evidence, not a concurrency or worst-case photo stress test. Direct API uploads can bypass editor resizing. Large photo decoding, multiple thumbnails, backups and the future Eufy bridge have separate costs. A 512 MiB initial runtime budget is more forgiving than treating the observed peak as a hard ceiling.

## Earlier framework starter comparison

Three compilation runs each, 2 CPUs/2 GiB ceiling, Node 24 Alpine:

| Scaffold | Peak memory range | CPU time range | Wall incl. container lifecycle |
|---|---:|---:|---:|
| Svelte + Vite default starter | 210.4–212.5 MiB | 1.40–1.66 CPU-s | 1.31–1.50 s |
| Minimal SvelteKit + Node adapter | 457.6–469.4 MiB | 4.18–4.31 CPU-s | 3.37–3.53 s |

Initial npm installs peaked at approximately 445 MiB and 517 MiB respectively, with network-dependent elapsed times. These are different official starters, not a feature-identical benchmark. No calendar, authentication backend, or full editor was implemented in those scaffolds. PocketBase was downloaded as an official checked binary; it was **not compiled from Go source**.

The initial scaffold runner's in-container `date +%s%N` counter was unsupported by BusyBox, so its derived `command_wall_s` values are invalid and excluded. Host `container_wall_s` timing remains usable. Raw earlier results are outside this repo under `~/Archives/frame-dashboard/dashboard-build-bench/results.json` on the owner's machine; actual foundation measurements are in ignored `.local/build-resources.json`.

## Practical Coolify budget

Start with around **1 GiB free headroom for builds**, preferably more while other workloads run, and do not compile several apps concurrently on a small VPS. Monitor real deploys; apply BuildKit/Coolify CPU limits if needed. A smaller frontend does not remove dependency installation and container image costs.
