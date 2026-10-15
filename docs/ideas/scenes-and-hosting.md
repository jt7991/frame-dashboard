# Scenes, generation, and hosting

Status: exploratory; not implemented.

## Conversation interface

Build a phone-friendly private household page: “What would you like the frame to show?” Include conversation history, preview, current generation status, and undo. A home-screen shortcut avoids needing an app-store application. Keyboard dictation provides an initial voice path.

The server calls a hosted model using server-held API credentials. This is separate from a consumer Grok Bot or ChatGPT subscription. Grok Bot could remain an additional authoring client through a scoped upload API, but should not be required for the household experience.

## Generation flow

1. Receive a request and identify the target frame.
2. Resolve relevant photos and approved data.
3. Supply current scene source, dimensions, selected asset references, and runtime constraints to the model.
4. Generate or revise HTML/CSS/JS.
5. Validate the artifact and render it in a test browser.
6. Publish the approved/eligible version and notify the display.
7. Preserve previous versions for undo.

Browser checks catch some errors, not every aesthetic issue or security problem. Screenshot-based review could help evaluate composition, but should be tested for cost and reliability.

## Scene rather than only widget

A scene may fill the screen and control background, typography, overlapping photos, animation, and interactive elements. The dashboard remains the host for permissions, assets, lifecycle, and versions. Small widgets can use the same basic hosting approach.

Tested scene foundations can improve reliability without becoming a fixed menu. The model should still be able to create custom compositions.

## Static hosting

An iframe points to a webpage; it does not generate that webpage. The authoring agent uploads static artifacts to one shared hosting service:

```text
request → generated artifact → validation → versioned storage → publication
                                                               ↓
                                                frame loads version URL
```

Example artifact:

```text
vacation-collage/v1/index.html
vacation-collage/v1/style.css
vacation-collage/v1/script.js
```

Start with a single HTML file containing inline CSS and JavaScript, with no external dependencies. Assets and richer packages can follow.

Possible fit for this repo:

- PocketBase: metadata, drafts, published version, permissions.
- Authenticated upload endpoint: validation, quotas, immutable version creation.
- Separate static host on the existing Coolify VPS: serves generated files with restrictive headers.
- Existing realtime publication path: signals a new scene version.

This requires an initial app/backend deployment. Subsequent supported scene changes are uploads and publication changes, not new containers or app builds. Novel backend integrations may still require development and deployment.

Use a dedicated, credential-free widget origin, preferably a separate site. Publicly served artifacts must contain no private photos, personal captions, account tokens, or other sensitive data. Supply private content through an authorized runtime path. If artifacts themselves must be private, design their delivery/authentication explicitly.

## Model choice and cost

Preference: inexpensive hosted model first. Luna was proposed; benchmark rather than assuming it can consistently produce attractive, correct scenes.

- Evaluate a set of real household requests and conversational edits.
- Include runtime compatibility with WebView 106 in generated-code constraints.
- Bound retries, output size, tool execution, and total spend.
- Optional stronger-model fallback should be explicit and budgeted.
- Rendering an already generated scene requires no ongoing model calls.
- Indexing images, searching, generation, reasoning, and retries have separate costs.

Do not treat quoted model names or token rates from a conversation as a permanent implementation contract. Recheck official availability and pricing when implementing.

## Open questions

- Which visual changes can publish automatically?
- How does a user choose among ambiguous photo matches?
- How should simultaneous household requests be serialized?
- How do version retention and photo deletion interact?
- Can WebView be updated, and what performance limits are appropriate?
- What happens on network loss or a failed scene load?
