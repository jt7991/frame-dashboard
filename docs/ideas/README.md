# Ideas: a frame you can talk to

Exploratory notes from our conversation. These are product ideas, not implemented features or a finalized architecture.

## The experience

The goal is a frame that feels magical, not a widget builder or coding tool. Either household member can describe what they want and refine it conversationally.

> “Show our beach photos as overlapping Polaroids, with handwritten captions.”
> “Less cluttered. Make the picture of the kids bigger.”
> “Go back to how it was.”

The interface should remember the current scene, find relevant photos, make changes without repository edits or app redeploys, and support easy undo. Generation will take time and can fail; keep the existing scene visible until a replacement is ready.

## Notes

- [Scenes, generation, and hosting](scenes-and-hosting.md)
- [Photo understanding and search](photo-search.md)
- [Security and API access](security-and-integrations.md)
- [Community projects to learn from](prior-art.md)

## Direction discussed

- A phone-friendly household interface, reachable from a home-screen shortcut. No Grok Bot account required for each person.
- Text entry and phone keyboard dictation first; dedicated speech input or on-frame voice later.
- A cheap hosted, vision-capable model rather than local-first infrastructure. OpenAI Luna was discussed as a candidate; validate current model availability, pricing, and actual quality before choosing.
- Generate whole-screen **scenes**, not only rigid-grid widgets. Keep existing widgets useful where appropriate.
- Serve generated HTML/CSS/JS as versioned static artifacts inside sandboxed iframes.
- Search an indexed photo library so conversational references resolve to real images.
- Automatic publication may be appropriate for harmless visual changes; new data access and consequential actions require permission.

## First experiment

Use a small, explicitly selected photo album:

1. Ask for an overlapping Polaroid collage.
2. Generate and render a draft at the frame’s actual dimensions.
3. Check for script errors, missing images, and overflow.
4. Publish without rebuilding the dashboard.
5. Ask for a refinement, then undo it.
6. Test performance on the real frame before changing its normal display URL.

Follow with natural-language photo search and one narrowly scoped interactive feature. Avoid building an entire plugin platform before proving this experience.
