import { deleteDoc, doc, getDoc, setDoc, writeBatch } from 'firebase/firestore';
import { db } from './firebase';
import { Actor, attempt, recordActivity } from './activity';
import type { Product } from '../types';

/**
 * Product photos uploaded by staff.
 *
 * The project has no Cloud Storage bucket (Spark plan), so each photo is compressed in the browser and kept
 * in its own Firestore document, `productImages/{productId}`. The product itself only stores a short
 * reference, `fsimg:{productId}:{version}`, so the live catalogue (766+ products) stays small and fast;
 * photos are fetched one by one as they scroll into view. A new version number on every change makes every
 * open shop and dashboard pick up the new photo straight away.
 */
export const STORED_IMAGE_PREFIX = 'fsimg:';
export const PLACEHOLDER_IMAGE = '/images/product-placeholder.svg';
export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
export const ACCEPT_ATTRIBUTE = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';

const MAX_UPLOAD_BYTES = 25 * 1024 * 1024; // the original file, before compression
const MAX_SIDE = 1000;
const TARGET_CHARS = 450_000; // about 330 KB of JPEG: sharp on phones, far under Firestore's 1 MB limit
const HARD_LIMIT_CHARS = 900_000;

export const isStoredImage = (url?: string) => Boolean(url?.startsWith(STORED_IMAGE_PREFIX));
export const isPlaceholderImage = (url?: string) => !url || url === PLACEHOLDER_IMAGE;
const storedImageId = (url: string) => url.slice(STORED_IMAGE_PREFIX.length).split(':')[0];

export interface PreparedImage { dataUrl: string; width: number; height: number; bytes: number }

/** Checks the file, then shrinks and re-encodes it as JPEG (white behind transparent PNG/WebP areas). */
export function prepareProductImage(file: File): Promise<PreparedImage> {
  const type = file.type.toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ACCEPTED_IMAGE_TYPES.includes(type) && !['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
    return Promise.reject(new Error('Choose a JPG, JPEG, PNG or WEBP image.'));
  }
  if (file.size > MAX_UPLOAD_BYTES) return Promise.reject(new Error('That image is over 25 MB. Choose a smaller photo.'));
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      let side = MAX_SIDE;
      for (let attempt = 0; attempt < 8; attempt++) {
        const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const quality = Math.max(0.5, 0.82 - attempt * 0.06);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length <= TARGET_CHARS || (attempt >= 4 && dataUrl.length <= HARD_LIMIT_CHARS)) {
          resolve({ dataUrl, width: canvas.width, height: canvas.height, bytes: Math.round(dataUrl.length * 0.75) });
          return;
        }
        if (attempt >= 3) side = Math.round(side * 0.85);
      }
      reject(new Error('Could not make that image small enough. Try another photo.'));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not read that image. Choose a JPG, PNG or WEBP photo.'));
    };
    img.src = url;
  });
}

/** Saves the photo and points the product at it. Returns the new reference for the product's imageUrl. */
export async function storeProductImage(productId: string, image: PreparedImage, actor: Actor): Promise<string> {
  const at = new Date().toISOString();
  await setDoc(doc(db, 'productImages', productId), {
    id: productId, productId, dataUrl: image.dataUrl, contentType: 'image/jpeg',
    width: image.width, height: image.height, bytes: image.bytes,
    updatedAt: at, updatedBy: actor.uid, updatedByName: actor.name,
  });
  const ref = `${STORED_IMAGE_PREFIX}${productId}:${Date.now().toString(36)}`;
  cache.set(ref, Promise.resolve(image.dataUrl));
  return ref;
}

/** Uploads a photo for an existing product (used from the product list). Name, price, stock stay as they are. */
export async function replaceProductImage(product: Pick<Product, 'id' | 'name'>, image: PreparedImage, actor: Actor): Promise<void> {
  await attempt(actor, photoEntry(product, 'Changed'), async () => pointAtImage(product, await storeProductImage(product.id, image, actor), actor, 'Changed'));
}

const photoEntry = (p: Pick<Product, 'id' | 'name'>, did: string) =>
  ({ action: 'photo_changed', area: 'products' as const, productId: p.id, productName: p.name, summary: `${did} the photo of ${p.name}` });

async function pointAtImage(product: Pick<Product, 'id' | 'name'>, imageUrl: string, actor: Actor, did: string) {
  const batch = writeBatch(db);
  const activityId = recordActivity(batch, actor, photoEntry(product, did));
  batch.update(doc(db, 'products', product.id), { imageUrl, updatedAt: new Date().toISOString(), activityId });
  await batch.commit();
}

/** Takes the photo off a product: it goes back to the placeholder and the stored photo is deleted. */
export async function removeProductImage(product: Pick<Product, 'id' | 'name'>, actor: Actor): Promise<void> {
  await attempt(actor, photoEntry(product, 'Removed'), () => pointAtImage(product, PLACEHOLDER_IMAGE, actor, 'Removed'));
  await deleteDoc(doc(db, 'productImages', product.id)).catch(() => undefined);
}

/** Deletes a stored photo that is no longer used (after a product's photo changed to a non-uploaded one). */
export async function deleteStoredImage(productId: string): Promise<void> {
  await deleteDoc(doc(db, 'productImages', productId)).catch(() => undefined);
}

const cache = new Map<string, Promise<string>>();

/** Turns a product's imageUrl into something an <img> can show, loading uploaded photos once per version. */
export function resolveImage(url: string): Promise<string> {
  if (!isStoredImage(url)) return Promise.resolve(url || PLACEHOLDER_IMAGE);
  let p = cache.get(url);
  if (!p) {
    p = getDoc(doc(db, 'productImages', storedImageId(url)))
      .then(s => (s.exists() && typeof s.data().dataUrl === 'string' ? (s.data().dataUrl as string) : PLACEHOLDER_IMAGE))
      .catch(() => {
        cache.delete(url); // try again next time
        return PLACEHOLDER_IMAGE;
      });
    cache.set(url, p);
  }
  return p;
}

/** Already loaded (no flash of the skeleton when a product re-renders). */
export function peekImage(url: string): string | undefined {
  if (!isStoredImage(url)) return url || PLACEHOLDER_IMAGE;
  return resolved.get(url);
}
const resolved = new Map<string, string>();
export function rememberResolved(url: string, src: string) { resolved.set(url, src); }
