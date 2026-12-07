/**
 * ShelflessBookList Component
 *
 * The "no shelf" bookshelf layouts: books drawn large, with no shelf around
 * them, in one scrolling line.
 *
 * - 'stack': spines laid flat, one on top of the other, centred, scrolled up
 *   and down — like reading the spines of a stack of books on a table. The
 *   stack is built from the bottom of the screen up: the first book lies at
 *   the bottom and each later one on top of it.
 * - 'row': spines standing upright side by side on a shared baseline,
 *   scrolled left and right — like books on a shelf without the shelf.
 *
 * Books touch, as they do on a shelf, and each keeps its shelf size (scaled
 * up so the tallest takes most of the screen), so thick, thin, tall and short
 * books read as such. Tapping one measures where it sits
 * and hands that to the 3D book viewer, exactly as the shelf does, so the
 * book lifts out of its place and is put back into it; the same add button
 * opens the same add-book flow.
 */

import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
  type ListRenderItem,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SpineArtBox } from '@/components/BookSpine';
import { BorderRadius, Spacing, Typography, getSerifFontFamily } from '@/constants/theme';
import { useTheme } from '@/contexts/ThemeContext';
import { useSpineImageDimensions } from '@/hooks/useSpineImageDimensions';
import { measureBookOrigin, type BookOrigin } from '@/utils/bookOrigin';
import { getSpineImageRef } from '@/utils/placeholderSpine';
import { getShelflessSpineSize, type SpineSize } from '@/utils/shelfLayout';
import type { Book, ShelflessStyle } from '@/types';

/** Share of the screen's cross axis the longest spine may take */
const LENGTH_FRACTION = 0.88;
/** Keeps spines reasonable on a tablet or a landscape window */
const MAX_LENGTH = 640;
/** Thickness of the add-book slot at the end of the line */
const ADD_SLOT_THICKNESS = 64;

interface ShelflessBookListProps {
  books: Book[];
  /** 'stack' scrolls vertically with flat spines; 'row' scrolls sideways with upright ones */
  orientation: ShelflessStyle;
  /** Called with where the tapped book sits on screen, for the 3D lift-out */
  onBookPress: (book: Book, origin?: BookOrigin) => void;
  /** Book currently lifted into the 3D viewer; its spine is hidden meanwhile */
  hiddenBookId?: string | null;
  onAddBook?: () => void;
  isLoading?: boolean;
  /**
   * Height of chrome overlaid on the top of the list. Books are sized and
   * placed to clear it, and it never changes their size, so the header
   * showing or hiding doesn't reflow the spines.
   */
  topInset?: number;
}

/**
 * Books in shelf order: by position, with each vertical pile kept together in
 * its own order where its lowest book sits — the same order the shelf shows.
 */
export function orderBooksForDisplay(books: Book[]): Book[] {
  const piles = new Map<string, Book[]>();
  books.forEach((book) => {
    if (!book.stack_id) return;
    const pile = piles.get(book.stack_id) ?? [];
    pile.push(book);
    piles.set(book.stack_id, pile);
  });

  const groups: { position: number; books: Book[] }[] = [];
  const seenPiles = new Set<string>();
  books.forEach((book) => {
    if (!book.stack_id) {
      groups.push({ position: book.position, books: [book] });
      return;
    }
    if (seenPiles.has(book.stack_id)) return;
    seenPiles.add(book.stack_id);
    const pile = [...piles.get(book.stack_id)!].sort(
      (a, b) => (a.stack_position || 0) - (b.stack_position || 0)
    );
    groups.push({ position: Math.min(...pile.map((b) => b.position)), books: pile });
  });

  groups.sort((a, b) => a.position - b.position);
  return groups.flatMap((group) => group.books);
}

type ListItem = { kind: 'book'; book: Book; size: SpineSize } | { kind: 'add' };

export function ShelflessBookList({
  books,
  orientation,
  onBookPress,
  hiddenBookId = null,
  onAddBook,
  isLoading = false,
  topInset = 0,
}: ShelflessBookListProps) {
  const { colors } = useTheme();
  const isStack = orientation === 'stack';
  const [viewport, setViewport] = useState<{ width: number; height: number } | null>(null);

  const orderedBooks = useMemo(() => orderBooksForDisplay(books), [books]);
  const imageDimensions = useSpineImageDimensions(orderedBooks);

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    const { width, height } = event.nativeEvent.layout;
    setViewport((prev) =>
      prev && prev.width === width && prev.height === height ? prev : { width, height }
    );
  }, []);

  // A stack runs its spines across the width; a row stands them up the height.
  // A row's band sits in the height below the overlaid chrome.
  const crossAxis = viewport ? (isStack ? viewport.width : viewport.height - topInset) : 0;
  const maxLength = Math.min(MAX_LENGTH, Math.round(crossAxis * LENGTH_FRACTION));

  const items = useMemo<ListItem[]>(() => {
    if (maxLength <= 0) return [];
    const list: ListItem[] = orderedBooks.map((book) => ({
      kind: 'book',
      book,
      size: getShelflessSpineSize(book, imageDimensions[book.id], maxLength),
    }));
    if (onAddBook) list.push({ kind: 'add' });
    return list;
  }, [orderedBooks, imageDimensions, maxLength, onAddBook]);

  const renderItem = useCallback<ListRenderItem<ListItem>>(
    ({ item }) => {
      // A row stands every book on the same baseline, the bottom of a band
      // `maxLength` tall centred in the screen below the overlaid chrome, so
      // the tallest just fills it.
      const cellStyle = isStack
        ? { width: viewport?.width ?? 0 }
        : {
            height: viewport?.height ?? 0,
            justifyContent: 'flex-end' as const,
            paddingBottom: Math.max(
              0,
              Math.round(((viewport?.height ?? 0) - topInset - maxLength) / 2)
            ),
          };

      if (item.kind === 'add') {
        return (
          <View style={[styles.cell, cellStyle]}>
            <AddBookSlot
              isStack={isStack}
              length={Math.round(maxLength * 0.9)}
              onPress={onAddBook!}
            />
          </View>
        );
      }

      return (
        <View style={[styles.cell, cellStyle]}>
          <LargeSpine
            book={item.book}
            size={item.size}
            flat={isStack}
            hidden={item.book.id === hiddenBookId}
            onPress={onBookPress}
          />
        </View>
      );
    },
    [isStack, viewport, topInset, maxLength, onAddBook, hiddenBookId, onBookPress]
  );

  if (isLoading) {
    return (
      <View style={styles.status}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={[styles.statusText, { color: colors.textSecondary }]}>Loading books...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container} onLayout={handleLayout}>
      {viewport && (
        <FlatList
          // Remount when the direction flips: FlatList can't change `horizontal` in place.
          key={orientation}
          data={items}
          horizontal={!isStack}
          // The stack grows upward from the bottom of the screen: the first
          // book lies at the bottom and the add slot sits on top. (Not when
          // the list is empty, where an inverted list would turn the empty
          // message upside down.)
          inverted={isStack && items.length > 0}
          keyExtractor={(item) => (item.kind === 'add' ? 'add-book' : item.book.id)}
          renderItem={renderItem}
          extraData={renderItem}
          // The inverted stack's bottom padding is the room above its top
          // book, which keeps the top of a tall stack clear of the chrome.
          contentContainerStyle={
            isStack
              ? [styles.stackContent, { paddingBottom: Spacing.xxl + topInset }]
              : styles.rowContent
          }
          showsVerticalScrollIndicator={false}
          showsHorizontalScrollIndicator={false}
          ListEmptyComponent={
            <View
              style={[
                styles.status,
                { paddingTop: Spacing.xxl + topInset },
                isStack ? null : { width: viewport.width },
              ]}
            >
              <Ionicons name="book-outline" size={32} color={colors.textLight} />
              <Text style={[styles.statusText, { color: colors.textSecondary }]}>No books yet</Text>
            </View>
          }
          initialNumToRender={8}
          windowSize={7}
        />
      )}
    </View>
  );
}

interface LargeSpineProps {
  book: Book;
  /** Upright size: width is the spine's thickness, height its length */
  size: SpineSize;
  /** Lay the spine flat, top to the left (the stack layout) */
  flat: boolean;
  hidden: boolean;
  onPress: (book: Book, origin?: BookOrigin) => void;
}

const LargeSpine = React.memo(function LargeSpine({ book, size, flat, hidden, onPress }: LargeSpineProps) {
  const pressableRef = useRef<View>(null);
  const displayTitle = book.title?.trim() || 'Untitled';
  const displayAuthor = book.author?.trim() || 'Unknown Author';

  // A spine photo's title runs top to bottom, like a printed book's. Laid
  // flat it turns anticlockwise so the title reads left to right (top to the
  // left, the way a stacked book lies on the shelf and the way the 3D viewer
  // turns a `flat` origin); upright it stands as drawn.
  //
  // The cloth placeholder's title runs bottom to top, so it is turned half a
  // turn further each way: clockwise when laid flat, and upside down when
  // upright, so its title reads top to bottom like the photos beside it.
  const hasPhoto = Boolean(getSpineImageRef(book));
  const turn = flat ? (hasPhoto ? '-90deg' : '90deg') : hasPhoto ? null : '180deg';
  const art = (
    <View
      style={[
        styles.uprightArt,
        { width: size.width, height: size.height },
        flat && {
          left: (size.height - size.width) / 2,
          top: (size.width - size.height) / 2,
        },
        turn && { transform: [{ rotate: turn }] },
      ]}
    >
      <SpineArtBox book={book} width={size.width} height={size.height} />
    </View>
  );

  return (
    <Pressable
      ref={pressableRef}
      onPress={() => measureBookOrigin(pressableRef.current, flat, (origin) => onPress(book, origin))}
      style={({ pressed }) => [
        styles.spine,
        flat ? { width: size.height, height: size.width } : { width: size.width, height: size.height },
        pressed && styles.pressed,
        hidden && styles.hidden,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`${displayTitle} by ${displayAuthor}`}
    >
      <View style={styles.spineClip}>{art}</View>
    </Pressable>
  );
});

function AddBookSlot({
  isStack,
  length,
  onPress,
}: {
  isStack: boolean;
  length: number;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.addSlot,
        { borderColor: colors.textLight },
        isStack
          ? { width: length, height: ADD_SLOT_THICKNESS, flexDirection: 'row' }
          : { width: ADD_SLOT_THICKNESS, height: length },
        pressed && { backgroundColor: colors.backgroundDark },
      ]}
      accessibilityRole="button"
      accessibilityLabel="Add a new book"
    >
      <Ionicons name="add" size={28} color={colors.textSecondary} />
      {isStack && (
        <Text style={[styles.addLabel, { color: colors.textSecondary }]}>Add a book</Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  stackContent: {
    // The stack list is inverted, so its top padding is the gap under the
    // bottom book and its bottom padding the room above the top of the stack.
    paddingTop: Spacing.lg,
    paddingBottom: Spacing.xxl,
  },
  rowContent: {
    paddingHorizontal: Spacing.lg,
  },
  cell: {
    // Middle alignment on the cross axis for both directions
    alignItems: 'center',
    justifyContent: 'center',
  },
  spine: {
    borderRadius: 3,
    // Soft contact shadow so the books lift off the page without a shelf
    shadowColor: '#32190a',
    shadowOpacity: 0.28,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 6 },
    elevation: 5,
  },
  spineClip: {
    flex: 1,
    borderRadius: 3,
    overflow: 'hidden',
  },
  uprightArt: {
    position: 'absolute',
    left: 0,
    top: 0,
    overflow: 'hidden',
  },
  pressed: {
    opacity: 0.9,
    transform: [{ scale: 0.985 }],
  },
  hidden: {
    opacity: 0,
  },
  addSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.xs,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderRadius: BorderRadius.md,
  },
  addLabel: {
    fontSize: Typography.sizes.md,
    fontFamily: getSerifFontFamily('medium'),
  },
  status: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.sm,
    paddingVertical: Spacing.xxl,
  },
  statusText: {
    fontSize: Typography.sizes.sm,
  },
});

export default ShelflessBookList;
