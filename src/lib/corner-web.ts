// Original, deterministic corner web. Build once, not during animation.
// Slightly irregular spokes and inward-bowed silk avoid a rigid fan/grid.
const angles = [0, 12, 25, 39, 53, 66, 79, 90];
const lengths = [1, .94, 1.02, .91, 1, .95, 1.01, .97];
function point(angle: number, radius: number) {
  const radians = angle * Math.PI / 180;
  return `${(Math.cos(radians) * radius).toFixed(1)} ${(Math.sin(radians) * radius * .82).toFixed(1)}`;
}
const spokes = angles.map((angle, i) => `M0 0L${point(angle, 450 * lengths[i])}`).join('');
const rings = [.12, .24, .38, .53, .69, .85, 1].map(fraction => {
  let path = `M${point(angles[0], 450 * fraction * lengths[0])}`;
  for (let i = 1; i < angles.length; i++) {
    const radius = 450 * fraction;
    const middle = (angles[i - 1] + angles[i]) / 2;
    const sag = radius * (lengths[i - 1] + lengths[i]) / 2 * .86;
    path += `Q${point(middle, sag)} ${point(angles[i], radius * lengths[i])}`;
  }
  return path;
}).join('');

// A narrow dark backing keeps the silk legible over bright photos; no filters,
// blur or extra animation layers are required on the low-memory frame.
export const cornerWeb = `<svg viewBox="0 0 460 380" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" xmlns="http://www.w3.org/2000/svg"><g class="web-outline" stroke="#10181e" stroke-width="5" opacity=".8"><path d="${spokes}"/><path d="${rings}"/></g><g class="web-silk" stroke="currentColor" stroke-width="1.9"><path d="${spokes}" stroke-width="2.5"/><path d="${rings}"/></g></svg>`;
