import PocketBase, { LocalAuthStore, type RecordModel } from 'pocketbase';
import {DisplayAuthStore} from './display-auth';
export type { RecordModel };
const base = import.meta.env.VITE_POCKETBASE_URL || window.location.origin;
export const editorPB = new PocketBase(base, new LocalAuthStore('frame-editor'));
export const displayPB = new PocketBase(base, new DisplayAuthStore());
export function errorMessage(error: unknown): string {
  if (error instanceof Error) {
    const data = (error as Error & { response?: { data?: Record<string, { message?: string }> } }).response?.data;
    const details = data ? Object.values(data).map(x => x.message).filter(Boolean).join(' ') : '';
    return details || error.message;
  }
  return 'Something went wrong. Please try again.';
}
export async function photoUrls(pb: PocketBase, photos: RecordModel[], thumb = '1920x1080', signal?: AbortSignal) {
  if (!photos.length) return {} as Record<string, string>;
  const token = await pb.files.getToken({ requestKey: null, signal });
  return Object.fromEntries(photos.map(photo => [photo.id, pb.files.getURL(photo, photo.image, { thumb, token })]));
}
