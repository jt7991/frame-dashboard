// Whether a paired display should copy the screenshot URL. The frame shows the
// publication; the editor may still be on a color draft of that same surface.
function isEinkLayout(layout) {
  if (!layout) return false;
  if (typeof layout === 'string') {
    try { layout = JSON.parse(layout); } catch (error) { return false; }
  }
  return Boolean(layout && layout.theme && layout.theme.kind === 'eink');
}

function surfaceIsEink(draft, publication) {
  return isEinkLayout(draft) || isEinkLayout(publication);
}

module.exports = { surfaceIsEink };
