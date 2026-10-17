import { redirect } from '@sveltejs/kit';
import { editorLocationURL, readEditorLocation } from '../lib/editor-navigation';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ url }) => {
  redirect(307, editorLocationURL(url, readEditorLocation(url)).href);
};
