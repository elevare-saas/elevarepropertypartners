import {request} from '@/lib/http';
import type {AdminListing, AiDraftInput, ListingInput, ListingStatus} from '@/types/admin';

const base = '/admin/listings';
const one = (r: {listing: AdminListing}) => r.listing;
const path = (id: string) => `${base}/${encodeURIComponent(id)}`;

export const listingsApi = {
  list: (signal?: AbortSignal) => request<{listings: AdminListing[]}>(base, {signal}).then(r => r.listings),
  create: (input: ListingInput) => request<{listing: AdminListing}>(base, {body: input}).then(one),
  update: (id: string, input: ListingInput) =>
    request<{listing: AdminListing}>(path(id), {method: 'PUT', body: input}).then(one),
  setStatus: (id: string, status: ListingStatus) =>
    request<{listing: AdminListing}>(`${path(id)}/status`, {method: 'PATCH', body: {status}}).then(one),
  setStatusMany: (ids: string[], status: ListingStatus) =>
    request<{listings: AdminListing[]}>(`${base}/status`, {body: {ids, status}}).then(r => r.listings),
  remove: (id: string) => request<{ok: true}>(path(id), {method: 'DELETE'}),
  removeMany: (ids: string[]) => request<{deleted: number}>(`${base}/delete`, {body: {ids}}).then(r => r.deleted),
  removeAll: () => request<{deleted: number}>(`${base}/delete`, {body: {all: true}}).then(r => r.deleted),

  /* JPG/PNG/WebP, shrunk first if large (throws a readable message if still over 4 MB); answers the URL for the
     listing's `photo` */
  uploadPhoto: async (file: File) => {
    const form = new FormData();
    form.append('photo', await shrink(file));
    return request<{url: string}>(`${base}/photo`, {form}).then(r => r.url);
  }
};

/* Properties → Add with AI (backend/src/routes/aiDrafts.ts) */
export const aiDraftsApi = {
  status: (signal?: AbortSignal) =>
    request<{enabled: boolean; maxImages: number; maxPhotos: number}>('/admin/ai-drafts/status', {signal}),
  /* one property → a draft listing written by the AI */
  create: (input: AiDraftInput) => request<{listing: AdminListing}>('/admin/ai-drafts', {body: input}).then(one)
};

/* the server takes photos up to 4 MB (the host caps a request at ~4.5 MB) */
const MAX_UPLOAD = 4 * 1024 * 1024;
const MAX_SIDE = 2560;
const SHRINK_OVER = 1.5 * 1024 * 1024;
const mb = (n: number) => (n / 1024 / 1024).toFixed(1);
const toBlob = (canvas: HTMLCanvasElement, type: string, quality: number) =>
  new Promise<Blob | null>(r => canvas.toBlob(r, type, quality));

/* photos over 1.5 MB or 2560 px are redrawn at most 2560 px on the long edge, as WebP (JPEG where the browser can't
   write WebP), turned the way the camera meant (EXIF orientation). Smaller ones go as they are. If the browser can't
   decode the file, the original is sent; anything still over 4 MB is refused here with a clear message. */
async function shrink(file: File): Promise<File> {
  let out = file;
  try {
    const img = await createImageBitmap(file, {imageOrientation: 'from-image'});
    const long = Math.max(img.width, img.height);
    if (file.size > SHRINK_OVER || long > MAX_SIDE) {
      const scale = Math.min(1, MAX_SIDE / long);
      const canvas = Object.assign(document.createElement('canvas'), {
        width: Math.round(img.width * scale),
        height: Math.round(img.height * scale)
      });
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.85, 0.7]) {
        let blob = await toBlob(canvas, 'image/webp', quality);
        if (blob?.type !== 'image/webp') blob = await toBlob(canvas, 'image/jpeg', quality);
        if (blob && blob.size < out.size) {
          const ext = blob.type === 'image/webp' ? '.webp' : '.jpg';
          out = new File([blob], file.name.replace(/\.[^.]+$/, '') + ext, {type: blob.type});
        }
        if (out.size <= MAX_UPLOAD) break;
      }
    }
    img.close();
  } catch {
    /* can't decode here: send the original */
  }
  if (out.size > MAX_UPLOAD)
    throw new Error(
      `“${file.name}” is too large to upload (${mb(out.size)} MB; the limit is ${mb(MAX_UPLOAD)} MB). ` +
        'Please save it smaller (for example as a JPEG under 2560 px) and try again.'
    );
  return out;
}
