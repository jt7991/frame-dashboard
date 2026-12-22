import { error, redirect } from '@sveltejs/kit';
import { calendarOutcome, takeCalendarReturn } from '../../../lib/calendar-return';
import type { PageLoad } from './$types';
import { loadEditorWorkspace } from '../../../lib/editor-workspace';

export const load: PageLoad = async ({ url, depends, untrack }) => {
  const requested = url.searchParams.get('surface');
  depends('frame:editor');
  const { editorPB: pb, photoUrls, errorMessage } = await import('../../../lib/pb');
  const editor = pb.authStore.record?.id;
  if (!requested && editor && pb.authStore.isValid && untrack(()=>calendarOutcome(url))) {
    let destination;
    try { destination = untrack(()=>takeCalendarReturn(sessionStorage,editor,url)); }
    catch { /* Storage can be unavailable. Integrations remains a safe landing page. */ }
    if (destination) redirect(307,destination);
  }
  try {
    return await loadEditorWorkspace(pb, requested, photoUrls);
  } catch (cause) {
    error(503, errorMessage(cause));
  }
};
