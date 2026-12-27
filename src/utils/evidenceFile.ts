/** True when a stored upload is really the photo or PDF it says it is. Anything else is never opened. */
export const isSafeEvidence = (e: { contentType: string; dataUrl: string }) =>
  ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'].includes(e.contentType) && e.dataUrl.startsWith(`data:${e.contentType};base64,`);

/**
 * Turns a payment screenshot, photo or PDF slip into a small data URL that can be stored with the
 * payment (the free Firebase plan has no file storage). Images are resized and compressed.
 */
export async function readEvidenceFile(file: File): Promise<{ fileName: string; contentType: string; dataUrl: string }> {
  const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read that file.'));
    reader.readAsDataURL(blob);
  });

  if (file.type === 'application/pdf') {
    if (file.size > 600_000) throw new Error('That PDF is too large (max 600 KB). Upload a screenshot instead.');
    return { fileName: file.name, contentType: 'application/pdf', dataUrl: await asDataUrl(file) };
  }
  if (!file.type.startsWith('image/')) throw new Error('Upload a screenshot, photo or PDF of your payment.');

  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error('Could not open that image.'));
      i.src = url;
    });
    let maxSide = 1400;
    for (let attempt = 0; attempt < 4; attempt++) {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      if (dataUrl.length < 850_000) return { fileName: file.name.replace(/\.\w+$/, '') + '.jpg', contentType: 'image/jpeg', dataUrl };
      maxSide = Math.round(maxSide * 0.7);
    }
    throw new Error('That image is too large. Try a smaller screenshot.');
  } finally {
    URL.revokeObjectURL(url);
  }
}
