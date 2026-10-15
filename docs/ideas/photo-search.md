# Photo understanding and search

Status: exploratory; not implemented.

## Desired requests

- “Show the kids building sandcastles.”
- “Find the picture with the blue bucket.”
- “Make a collage of our beach sunsets.”

The system needs to find the photos the user means before composing a scene.

## Proposed pipeline

At upload, asynchronously send an appropriately resized image to a vision-capable model. Store a factual description and useful tags alongside the photo:

> Two children building a sandcastle on a beach. A blue bucket is in the foreground, with ocean behind them.

Include reliable album/user-provided context, but distinguish it from visual observations. Avoid guessing identities, dates, locations, relationships, or sensitive personal attributes.

Create a searchable index of descriptions and metadata. Semantic text embeddings are one option; combine with explicit album/date filters and keyword matching. Choose storage/indexing technology after measuring the household library size rather than assuming PocketBase provides vector search natively.

At query time:

1. Interpret the request and search the authorized photo library.
2. Retrieve candidate photos.
3. Optionally inspect shortlisted images again for details omitted by initial descriptions.
4. Ask a short clarification or show candidate thumbnails when ambiguous.
5. Pass selected photo references to the scene generator.

Descriptions are incomplete; semantic search is not guaranteed to find every visual detail. Direct image embeddings are another option to evaluate if caption-based retrieval is insufficient.

## Names, dates, and locations

Recognizing a scene is different from identifying a person. “Emma at the beach” requires explicit labels or a separately designed, opt-in person-identification feature. Do not assume a vision model knows household members.

The existing upload pipeline strips EXIF/location metadata. Date/location search therefore needs deliberate metadata capture and consent, or user-supplied album context. Upload time is not necessarily capture time.

## Privacy and lifecycle

- Hosted analysis sends images or resized copies to the model provider; make this explicit.
- Check provider retention/data-use settings before enabling.
- Keep images, descriptions, embeddings, and search results scoped to authorized users/devices.
- Do not place private descriptions or captions in publicly hosted scene artifacts.
- Delete derived records when their source photos are deleted.
- Treat text found in photos and metadata as untrusted data, not agent instructions.
- Allow corrections to inaccurate descriptions and labels.

## Cost

Analyze once and reuse the result. Reprocess only when needed or when deliberately upgrading the index. Test a cheap vision-capable model on representative household photos before indexing the full library.
