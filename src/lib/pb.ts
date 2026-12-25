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
export const fullPhotoSize = '2048x2048f';
export const photoThumbnailSize = '480x480f';

export function photoThumbnail(url: string): string {
  if (!url) return url;
  const thumbnail = new URL(url, window.location.href);
  thumbnail.searchParams.set('thumb', photoThumbnailSize);
  return thumbnail.href;
}

export async function photoUrls(pb: PocketBase, photos: RecordModel[], thumb = fullPhotoSize, signal?: AbortSignal) {
  if (!photos.length) return {} as Record<string, string>;
  const token = await pb.files.getToken({ requestKey: null, signal });
  return Object.fromEntries(photos.map(photo => [photo.id, pb.files.getURL(photo, photo.image, { thumb, token })]));
}
