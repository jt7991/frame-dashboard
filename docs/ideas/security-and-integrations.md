# Security and API integrations

Status: design considerations, not a completed security design or implemented protections.

## Threat model

Treat generated HTML/CSS/JS as untrusted. Never inject it directly into the authenticated dashboard document. Iframes reduce risk; they do not eliminate it.

Potential problems include credential theft, private-data exfiltration, deceptive UI, unauthorized writes, malicious uploads, compromised bot credentials, and code that exhausts device resources. The frame’s old WebView is an additional concern.

## Isolation layers

- Dedicated credential-free origin, preferably a separate site, for generated content.
- Sandboxed iframe with minimal permissions. Initially allow scripts but not same-origin privileges, top navigation, popups, forms, or downloads.
- Host-enforced CSP and other security headers restricting network connections, scripts, images, frames, and other resource types. Design and test these policies; blocking fetch alone is not complete egress protection.
- No dashboard tokens, integration secrets, or account sessions inside the sandbox.
- Restrictive browser permission policy for unnecessary device features.
- Generated content must not control its own security headers or sandbox settings.

An iframe sandbox without allow-same-origin produces an opaque origin. Message bridges must not trust origin strings alone (sandboxed messages can have origin "null"). Bind communication to the actual frame window and an instance-specific channel/handshake, validate message schemas, and account for iframe navigation/replacement. Backend authorization is still required.

No promise of a hard CPU/memory boundary: an infinite loop or expensive animation can impair the display. Test on the physical frame; maintain a host-controlled disable/recovery path.

## Upload and publication security

- Scoped authoring credentials, never general administrator access.
- Validate filenames/paths, file types, sizes, and quotas.
- Prevent path traversal and archive extraction hazards if package uploads are introduced.
- Never execute uploaded files on the hosting server.
- Immutable versions, explicit publication pointer, rollback, audit history.
- Restrict publication to the intended household/surface.
- Public widget URLs are not a privacy boundary.
- Previewing generated content must use isolation too, not privileged editor execution.

## API access

The widget requests named operations through a validated bridge. The host forwards allowed requests; the backend independently authenticates and authorizes them. Credentials stay server-side.

Example capabilities:

```text
chores.list
chores.complete
calendar.read
weather.read
```

Avoid an unrestricted credential-bearing HTTP proxy. Restrict destinations, methods, arguments, resource ownership, rate limits, and allowed effects. A declaration by generated code is a request for permission, not a grant.

Three cases:

1. **Existing integration:** new scenes use already approved capabilities without changing backend code.
2. **Widget-owned state:** generic storage can support checklists or counters, scoped to the authorized widget instance. Household-shared data needs explicit access rules.
3. **New external API:** credentials and operations require setup. Declarative HTTP connectors may cover simple cases, but OAuth/signing/custom logic may require backend work and deployment.

The current display accounts are read-only. Interactivity would require new narrowly scoped action permissions, not editor access. Anyone touching a household frame may be able to invoke exposed actions; sensitive operations should require approval on a trusted device.

## Initial posture

Start with visual-only scenes, selected photo access, no external network access, no sensitive actions, scoped upload credentials, and draft review. Consider automatic publication of low-risk visual edits after validation once the flow is proven.

Investigate updating WebView before treating this as a long-term untrusted-code execution environment. Security depends on correct browser enforcement as well as application design.
