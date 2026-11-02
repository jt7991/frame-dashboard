# Thanksgiving runner artwork

**Artwork and original animation:** Christian Tailor, “Thanksgiving Turkey.”

- Creator's source: https://dribbble.com/shots/3117255-Thanksgiving-Turkey
- Original GIF: https://cdn.dribbble.com/userupload/21469875/file/original-f39d5b13d0d07662b0eb1d052cf1cf88.gif
- Source SHA-256: `1195ec0f684b7bc03b60f44ee840a094b03bc4c40b00e73c89651279dcc60a3a`

The owner supplied this reference and approved the larger placement preview for their household frame. The artwork is by the credited artist; it is not original Frame Dashboard artwork or AI-generated artwork. The source page does not provide a redistribution license. Attribution here does not grant additional rights or declare the artwork freely licensed.

`turkey-runner.webp` packs the original 198 frames at their original 25 frames/second into 160×160 cells, 12 columns by 17 rows. The background connected to the image edges is made transparent and the antialiased boundary is unmatted; the same crop and scale across all frames preserve the artist's motion. White sneaker details remain. WebP quality 90 reduces download size while retaining transparency. Frame 198 wraps to frame 0. The last six cells are empty padding.

To reproduce with the unmodified, hash-matching source GIF and FFmpeg installed:

```sh
node scripts/pack-turkey-sprite.mjs path/to/original.gif
```

The browser loads only this local, preprocessed WebP. No external request, GIF decoding, pixel scan or atlas packing happens on the frame. Decoded sprite memory is about 20 MiB. `src/lib/turkey-sprite.ts` records the checked dimensions and timing.
