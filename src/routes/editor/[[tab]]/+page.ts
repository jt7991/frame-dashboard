import { error } from '@sveltejs/kit';
import type { PageLoad } from './$types';
import { loadEditorWorkspace } from '../../../lib/editor-workspace';

export const load: PageLoad = async ({ url, depends }) => {
  const requested = url.searchParams.get('surface');
  depends('frame:editor');
  const { editorPB: pb, photoUrls, errorMessage } = await import('../../../lib/pb');
  try {
    return await loadEditorWorkspace(pb, requested, photoUrls);
  } catch (cause) {
    error(503, errorMessage(cause));
  }
};
