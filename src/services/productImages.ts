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
const TARGET_CHARS = 320_000; // about 240 KB of JPEG: carton text stays sharp, and it loads quickly on mobile data
const HARD_LIMIT_CHARS = 900_000;

export const isStoredImage = (url?: string) => Boolean(url?.startsWith(STORED_IMAGE_PREFIX));
export const isPlaceholderImage = (url?: string) => !url || url === PLACEHOLDER_IMAGE;
const storedImageId = (url: string) => url.slice(STORED_IMAGE_PREFIX.length).split(':')[0];

export interface PreparedImage {
  dataUrl: string;
  width: number;
  height: number;
  bytes: number;
  /** The same file always gets the same fingerprint. It becomes the version in the product's reference. */
  fingerprint: string;
}

/** 53 bits over the original file: enough to recognise the same picture, and it works without https (phone preview). */
function fingerprintOf(bytes: Uint8Array): string {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < bytes.length; i++) {
    a = Math.imul(a ^ bytes[i], 2654435761);
    b = Math.imul(b ^ bytes[i], 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `p${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36).padStart(11, '0')}`;
}

/** The fingerprint of a product's uploaded picture. Pictures uploaded before fingerprints existed have none. */
export const fingerprintIn = (url?: string) => (isStoredImage(url) ? /:(p[0-9a-z]{11})$/.exec(url!)?.[1] ?? null : null);

/** Other products that already show this very picture. */
export const productsWithImage = <T extends Pick<Product, 'id' | 'imageUrl'>>(products: T[], fingerprint: string, exceptId?: string) =>
  products.filter(p => p.id !== exceptId && fingerprintIn(p.imageUrl) === fingerprint);

/** Says so when a picture is in the shop already, before it is saved a second time. */
export function sameImageNote(products: Pick<Product, 'id' | 'name' | 'imageUrl'>[], image: PreparedImage, productId?: string): { onThis: boolean; text: string } | null {
  if (products.some(p => p.id === productId && fingerprintIn(p.imageUrl) === image.fingerprint)) return { onThis: true, text: 'This product already shows this picture.' };
  const others = productsWithImage(products, image.fingerprint, productId).slice(0, 3).map(p => p.name);
  return others.length ? { onThis: false, text: `The same picture is already on ${others.join(', ')}. Save it only if it is right for this product too.` } : null;
}

/** Checks the file, then shrinks and re-encodes it as JPEG (white behind transparent PNG/WebP areas). */
export async function prepareProductImage(file: File): Promise<PreparedImage> {
  const type = file.type.toLowerCase();
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  if (!ACCEPTED_IMAGE_TYPES.includes(type) && !['jpg', 'jpeg', 'png', 'webp'].includes(ext)) {
    throw new Error('Choose a JPG, JPEG, PNG or WEBP image.');
  }
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('That image is over 25 MB. Choose a smaller photo.');
  const fingerprint = fingerprintOf(new Uint8Array(await file.arrayBuffer().catch(() => { throw new Error('Could not open that file. Choose it again.'); })));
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
          resolve({ dataUrl, width: canvas.width, height: canvas.height, bytes: Math.round(dataUrl.length * 0.75), fingerprint });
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

const imageRecord = (productId: string, image: PreparedImage, actor: Actor) => ({
  id: productId, productId, dataUrl: image.dataUrl, contentType: 'image/jpeg',
  width: image.width, height: image.height, bytes: image.bytes,
  updatedAt: new Date().toISOString(), updatedBy: actor.uid, updatedByName: actor.name,
});
const referenceTo = (productId: string, image: PreparedImage) => `${STORED_IMAGE_PREFIX}${productId}:${image.fingerprint}`;

/** Saves the photo and returns the new reference for the product's imageUrl (used while the whole product is saved). */
export async function storeProductImage(productId: string, image: PreparedImage, actor: Actor): Promise<string> {
  await setDoc(doc(db, 'productImages', productId), imageRecord(productId, image, actor));
  const ref = referenceTo(productId, image);
  cache.set(ref, Promise.resolve(image.dataUrl));
  return ref;
}

/**
 * Puts a photo on an existing product. Name, price and stock stay as they are. The photo and the product's reference
 * to it are saved together or not at all, so a lost connection can never leave one without the other.
 */
export async function replaceProductImage(product: Pick<Product, 'id' | 'name' | 'imageUrl'>, image: PreparedImage, actor: Actor): Promise<void> {
  const did = isPlaceholderImage(product.imageUrl) ? 'Added' : 'Replaced';
  const ref = referenceTo(product.id, image);
  await attempt(actor, photoEntry(product, did), () => pointAtImage(product, ref, actor, did, image));
  cache.set(ref, Promise.resolve(image.dataUrl));
}

const photoEntry = (p: Pick<Product, 'id' | 'name'>, did: string) =>
  ({ action: 'photo_changed', area: 'products' as const, productId: p.id, productName: p.name, summary: `${did} the photo of ${p.name}` });

async function pointAtImage(product: Pick<Product, 'id' | 'name'>, imageUrl: string, actor: Actor, did: string, image?: PreparedImage) {
  const batch = writeBatch(db);
  if (image) batch.set(doc(db, 'productImages', product.id), imageRecord(product.id, image, actor));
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

/**
 * Turns a product's imageUrl into something an <img> can show, loading uploaded photos once per version. A photo that
 * no longer exists becomes the placeholder; a lost connection is an error, so the picture can be tried again.
 */
export function resolveImage(url: string): Promise<string> {
  if (!isStoredImage(url)) return Promise.resolve(url || PLACEHOLDER_IMAGE);
  let p = cache.get(url);
  if (!p) {
    p = getDoc(doc(db, 'productImages', storedImageId(url)))
      .then(s => (s.exists() && typeof s.data().dataUrl === 'string' ? (s.data().dataUrl as string) : PLACEHOLDER_IMAGE))
      .catch(err => {
        cache.delete(url);
        throw err;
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
