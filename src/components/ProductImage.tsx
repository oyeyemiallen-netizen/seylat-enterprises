import React, { useEffect, useRef, useState } from 'react';
import { isStoredImage, peekImage, PLACEHOLDER_IMAGE, rememberResolved, resolveImage } from '../services/productImages';

interface Props extends Omit<React.ImgHTMLAttributes<HTMLImageElement>, 'src'> {
  /** The product's imageUrl: a normal link, or a reference to an uploaded photo. */
  src?: string;
  /** Load as soon as it renders instead of when it scrolls near the screen. */
  eager?: boolean;
  /** Fill the box (crop) even for uploaded photos, e.g. a category cover. */
  crop?: boolean;
}

/**
 * Shows a product photo. Uploaded photos are fetched only when they come near the screen and kept in memory,
 * so long lists stay fast. Uploaded photos are shown whole (not cropped) on white, so carton text stays readable.
 */
export const ProductImage: React.FC<Props> = ({ src = '', eager, crop, className = '', alt = '', onError, ...rest }) => {
  const stored = isStoredImage(src);
  const [resolved, setResolved] = useState<string | undefined>(() => peekImage(src));
  const holder = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const known = peekImage(src);
    setResolved(known);
    if (known) return;
    let cancelled = false;
    const load = () => resolveImage(src).then(url => {
      rememberResolved(src, url);
      if (!cancelled) setResolved(url);
    });
    const el = holder.current;
    if (eager || !el || typeof IntersectionObserver === 'undefined') {
      load();
      return () => { cancelled = true; };
    }
    const io = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) {
        io.disconnect();
        load();
      }
    }, { rootMargin: '300px' });
    io.observe(el);
    return () => { cancelled = true; io.disconnect(); };
  }, [src, eager]);

  const cls = stored && !crop ? `${className.replace(/\bobject-cover\b/g, '')} object-contain bg-white` : className;
  if (!resolved) {
    // A same-sized grey box until the photo arrives (keeps the layout from jumping).
    return <img ref={holder} alt={alt} src={PLACEHOLDER_IMAGE} aria-busy="true" className={`${cls} animate-pulse opacity-60`} {...rest} />;
  }
  return (
    <img
      ref={holder}
      src={resolved}
      alt={alt}
      loading={eager ? undefined : 'lazy'}
      decoding="async"
      className={cls}
      onError={e => {
        if (e.currentTarget.src.indexOf(PLACEHOLDER_IMAGE) === -1) e.currentTarget.src = PLACEHOLDER_IMAGE;
        onError?.(e);
      }}
      {...rest}
    />
  );
};
