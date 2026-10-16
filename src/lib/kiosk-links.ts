/** Display-only safety net: link activation must never take the kiosk away. */
export function guardKioskLinks(document: Document) {
  const events = ['click', 'auxclick', 'contextmenu'] as const;
  function blockLink(event: Event) {
    if (!event.composedPath().some(node => node instanceof Element && node.matches('a,area'))) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
  for (const event of events) document.addEventListener(event, blockLink, {capture:true});
  return () => { for (const event of events) document.removeEventListener(event, blockLink, {capture:true}); };
}
