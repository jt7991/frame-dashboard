# Design history — not application views

The active application is `/editor`, authenticated `/preview?surface=…`, and paired `/display`. All use the approved device-widget renderer in `src/lib/Widget.svelte` and the same seasonal engine.

Superseded comparison boards and the approved standalone reference are preserved in `archive/holiday/`; they are not shipped in the production image. The separate port-8091 study server has been stopped.

`archive/legacy-renderer/` preserves the old illustration component. `archive/legacy-checks/` preserves historical checks and fixture-creation utilities; paths and assertions refer to their original study environment. **Do not run the old destructive browser check against saved preview data.**

Use `npm run test:browser` for the current suite. It creates and removes only its own disposable database, without preview credentials or existing data.
