import { useEffect, useMemo, useRef, useState } from 'react';
import { Image as RNImage } from 'react-native';
import { getSpineImageUrl } from '@/services/storage';
import { getSpineImageRef } from '@/utils/placeholderSpine';
import type { SpineImageDimensions } from '@/utils/shelfLayout';
import type { Book } from '@/types';

/**
 * Natural pixel size of each book's spine image, keyed by book id, filled in
 * as the images are measured. Books without a spine image, not measured yet,
 * or whose spine has changed since it was measured (another photo, or the
 * cloth placeholder) are absent, so callers fall back to the placeholder size.
 */
export function useSpineImageDimensions(books: Book[]): Record<string, SpineImageDimensions> {
  const [measured, setMeasured] = useState<
    Record<string, SpineImageDimensions & { spineRef: string }>
  >({});

  // Spine refs already queued for measurement. Tracked in a ref because the
  // state above would be read stale here, so it cannot tell us what is
  // already in flight. Keyed on book id *and* ref so picking a different
  // spine measures the new image.
  const requestedRef = useRef(new Map<string, string>());

  // Measurements outlive the effect run that started them, so they are tied
  // to the component's lifetime rather than cancelled per run: `books` gets a
  // new identity whenever the shelf's books are re-set, and cancelling there
  // would drop every request still in flight while the guard above stops
  // those books from ever being asked again — leaving them at their fallback
  // box, which crops the spine artwork to a shape it doesn't have.
  const isMountedRef = useRef(true);

  useEffect(() => {
    // Re-armed on mount because React re-runs mount effects (StrictMode in
    // development, and on fast refresh).
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    books.forEach((book) => {
      const spineRef = getSpineImageRef(book);
      if (!spineRef || requestedRef.current.get(book.id) === spineRef) return;
      requestedRef.current.set(book.id, spineRef);

      getSpineImageUrl(spineRef).then((url) => {
        if (!url || !isMountedRef.current) return;
        RNImage.getSize(
          url,
          (width, height) => {
            // Drop a late answer for a spine the book has since moved off.
            if (!isMountedRef.current || requestedRef.current.get(book.id) !== spineRef) return;
            setMeasured((prev) => ({ ...prev, [book.id]: { width, height, spineRef } }));
          },
          () => {
            // getSize failed — leave dimensions unknown; the placeholder size is used.
          }
        );
      });
    });
  }, [books]);

  return useMemo(() => {
    const current: Record<string, SpineImageDimensions> = {};
    books.forEach((book) => {
      const entry = measured[book.id];
      if (entry && entry.spineRef === getSpineImageRef(book)) {
        current[book.id] = { width: entry.width, height: entry.height };
      }
    });
    return current;
  }, [books, measured]);
}
