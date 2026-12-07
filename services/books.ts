/**
 * Books Service
 *
 * Handles all CRUD operations for books and bookshelf items:
 * - Global book records (shared across users)
 * - Per-user bookshelf item placement (position, review, rating, stacking)
 * - Community book operations
 *
 * Schema:
 *   books          – global data: title, author, image_url, isbn, is_community
 *   bookshelf_items – per-user: book_id, shelf_id, position, review, rating, stack fields
 *
 * The service returns a combined `Book` type (join of both tables) for UI consumption.
 *
 * Usage:
 * import { booksService } from '@/services/books';
 * const { data, error } = await booksService.getBooksByShelf(shelfId);
 */

import {
  supabase,
  TABLES,
  handleSupabaseError,
  escapeLikePattern,
  ilikeFilter,
} from './supabase';
import { bookDedupeKey, isbndbService } from './isbndb';
import { normalizeAuthorName, normalizeBookTitle } from '@/utils/bookText';
import { getAiSpinePublicUrl } from './aiSpines';
import { moderationService } from './moderation';
import type {
  Book,
  CommunityBookSpine,
  SpineOption,
  CreateBookInput,
  UpdateBookInput,
  ApiResponse,
  PaginatedResponse,
} from '@/types';

/** A global books row as returned by the search helpers below. */
export interface ExistingBookRow {
  id: string;
  title: string;
  author: string;
  image_url: string | null;
  cover_image_url: string | null;
  uploaded_by_user_id: string | null;
  created_at: string;
}

/**
 * How many candidate book rows the alternate-spine picker will scan. Rows are
 * deduplicated by image URL afterwards, so this bounds the request without
 * meaningfully reducing the choices offered.
 */
const ALTERNATIVE_SPINE_SCAN_LIMIT = 100;

/**
 * Transform a joined bookshelf_items + books row into the combined Book type.
 */
function toBook(row: any): Book {
  const book = row.book || {};
  return {
    id: row.id,                                   // bookshelf_items.id
    book_id: row.book_id || book.id,              // books.id
    title: book.title ?? row.title ?? 'Untitled',
    author: book.author ?? row.author ?? 'Unknown Author',
    image_url: book.image_url ?? row.image_url ?? null,
    ai_spine_url: getAiSpinePublicUrl(book.ai_spine_path ?? row.ai_spine_path),
    cover_image_url: book.cover_image_url ?? row.cover_image_url ?? null,
    isbn: book.isbn ?? row.isbn ?? null,
    uploaded_by_user_id: book.uploaded_by_user_id ?? row.uploaded_by_user_id ?? '',
    is_community: book.is_community ?? row.is_community ?? false,
    shelf_id: row.shelf_id,
    position: row.position,
    review: row.review ?? null,
    rating: row.rating ?? null,
    is_stacked: row.is_stacked ?? false,
    stack_id: row.stack_id ?? null,
    stack_position: row.stack_position ?? 0,
    use_ai_spine: row.use_ai_spine ?? false,
    use_placeholder_spine: row.use_placeholder_spine ?? false,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

/**
 * Books Service Class
 * Provides methods for managing books on bookshelves
 */
class BooksService {
  /**
   * Get all books on a specific shelf
   * Joins bookshelf_items with books for complete data
   *
   * @param shelfId - Bookshelf ID
   * @returns Array of books on the shelf
   */
  async getBooksByShelf(shelfId: string): Promise<ApiResponse<Book[]>> {
    try {
      const books: Book[] = [];
      let cursor: string | undefined;
      for (;;) {
        let query = supabase.from(TABLES.BOOKSHELF_ITEMS)
          .select('*, book:books(*)').eq('shelf_id', shelfId)
          .order('id', { ascending: true }).limit(500);
        if (cursor) query = query.gt('id', cursor);
        const { data, error } = await query;
        if (error) throw error;
        const page = data || [];
        books.push(...page.map(toBook));
        if (page.length < 500) break;
        cursor = page[page.length - 1].id;
      }
      books.sort((a,b) => a.position - b.position || a.id.localeCompare(b.id));
      return { data: books, error: null };
    } catch (error) {
      return {
        data: null,
        error: { message: handleSupabaseError(error) },
      };
    }
  }

  /**
   * Get a single book by its bookshelf_item ID
   *
   * @param id - BookshelfItem ID
   * @returns Book details (combined view)
   */
  async getBookById(id: string): Promise<ApiResponse<Book>> {
    try {
      const { data, error } = await supabase
        .from(TABLES.BOOKSHELF_ITEMS)
        .select(`
          *,
          book:books(*)
        `)
        .eq('id', id)
        .single();

      if (error) throw error;

      return { data: toBook(data), error: null };
    } catch (error) {
      return {
        data: null,
        error: { message: handleSupabaseError(error) },
      };
    }
  }

  /**
   * Create a new book on a shelf.
   *
   * If `input.book_id` is provided, references the existing global book.
   * Otherwise, creates a new global book record first — reusing a spine image
   * already uploaded for the same book when the caller has none of its own
   * (see `findExistingSpineImage`).
   *
   * @param input - Book details including title, author, shelf_id
   * @returns Created book (combined view)
   */
  async createBook(input: CreateBookInput): Promise<ApiResponse<Book>> {
    try {
      const { data: session } = await supabase.auth.getSession();
      if (!session.session?.user) {
        throw new Error('Not authenticated');
      }

      const title = normalizeBookTitle(input.title);
      const author = normalizeAuthorName(input.author);
      let imageUrl = input.image_url || null;
      let inheritedSpine = false;
      if (!input.book_id && !imageUrl) {
        imageUrl = await this.findExistingSpineImage({ title, author, isbn: input.isbn });
        inheritedSpine = imageUrl !== null;
      }
      const { data: item, error } = await supabase.rpc('create_book_on_shelf', {
        p_input: { ...input, title, author, image_url: imageUrl,
          is_community: inheritedSpine ? false : (input.is_community ?? true) },
      });
      if (error) throw error;
      return { data: toBook(item), error: null };
    } catch (error) {
      return {
        data: null,
        error: { message: handleSupabaseError(error) },
      };
    }
  }

  /**
   * Check whether a global book is already on a shelf.
   * Used to confirm with the user before adding a duplicate.
   *
   * @param bookId - Global book ID
   * @param shelfId - Bookshelf ID
   * @returns true if the book already has an item on the shelf
   */
  async isBookOnShelf(bookId: string, shelfId: string): Promise<boolean> {
    try {
      const { data, error } = await supabase
        .from(TABLES.BOOKSHELF_ITEMS)
        .select('id')
        .eq('book_id', bookId)
        .eq('shelf_id', shelfId)
        .limit(1);

      if (error) throw error;
      return (data?.length ?? 0) > 0;
    } catch {
      // If the check fails, assume no duplicate and let the insert proceed
      return false;
    }
  }

  /**
   * Update an existing book.
   * Routes fields to the correct table:
   *   - title, author, image_url, isbn → books table (global)
   *   - review, rating, position, shelf_id, stack fields → bookshelf_items table (per-user)
   *
   * When the edit changes the title or author, the cover image is looked up
   * again — see `refetchCoverAfterRename`.
   *
   * @param id - BookshelfItem ID
   * @param updates - Fields to update
   * @returns Updated book (combined view)
   */
  async updateBook(
    id: string,
    updates: UpdateBookInput
  ): Promise<ApiResponse<Book>> {
    try {
      // Separate updates for each table
      const bookUpdates: Record<string, any> = {};
      const itemUpdates: Record<string, any> = {};

      // Global book fields. Title/author are re-cased on the way in for the
      // same reason as createBook — an all-caps edit shouldn't stick.
      if (updates.title !== undefined) bookUpdates.title = normalizeBookTitle(updates.title);
      if (updates.author !== undefined) bookUpdates.author = normalizeAuthorName(updates.author);
      if (updates.image_url !== undefined) bookUpdates.image_url = updates.image_url;
      if (updates.cover_image_url !== undefined) bookUpdates.cover_image_url = updates.cover_image_url;
      if (updates.isbn !== undefined) bookUpdates.isbn = updates.isbn;

      // Per-user bookshelf_item fields
      if (updates.review !== undefined) itemUpdates.review = updates.review;
      if (updates.rating !== undefined) itemUpdates.rating = updates.rating;
      if (updates.position !== undefined) itemUpdates.position = updates.position;
      if (updates.shelf_id !== undefined) itemUpdates.shelf_id = updates.shelf_id;
      if (updates.is_stacked !== undefined) itemUpdates.is_stacked = updates.is_stacked;
      if (updates.stack_id !== undefined) itemUpdates.stack_id = updates.stack_id;
      if (updates.stack_position !== undefined) itemUpdates.stack_position = updates.stack_position;
      if (updates.use_ai_spine !== undefined) itemUpdates.use_ai_spine = updates.use_ai_spine;
      // A newly scanned or uploaded photo is the spine the user now wants,
      // even if they had picked the AI spine before.
      else if (updates.image_url) itemUpdates.use_ai_spine = false;
      if (updates.use_placeholder_spine !== undefined) {
        itemUpdates.use_placeholder_spine = updates.use_placeholder_spine;
      } else if (updates.image_url) {
        // Likewise for a placeholder the user had picked before.
        itemUpdates.use_placeholder_spine = false;
      }

      // If we have global book updates, get the book_id and update the books table
      if (Object.keys(bookUpdates).length > 0) {
        // First get the book_id from the bookshelf_item, along with the text
        // the cover was last searched with so a rename can be detected.
        const { data: itemRow, error: fetchError } = await supabase
          .from(TABLES.BOOKSHELF_ITEMS)
          .select('book_id, book:books(title, author)')
          .eq('id', id)
          .single();

        if (fetchError) throw fetchError;

        const previousBook = (itemRow as unknown as {
          book_id: string;
          book: { title: string; author: string } | null;
        }).book;

        bookUpdates.updated_at = new Date().toISOString();
        // `select()` reports what was actually written: the books table's RLS
        // policy only lets the uploader update a shared row, and a blocked
        // update returns no error, just no rows.
        const { data: updatedBooks, error: bookError } = await supabase
          .from(TABLES.BOOKS)
          .update(bookUpdates)
          .eq('id', itemRow.book_id)
          .select('title, author');

        if (bookError) throw bookError;

        const updatedBook = updatedBooks?.[0];
        if (!updatedBook) throw new Error('Only the uploader can edit this shared book.');
        if (updatedBook) {
          await this.refetchCoverAfterRename(
            itemRow.book_id,
            previousBook,
            updatedBook
          );
        }
      }

      // If we have per-user updates, update the bookshelf_items table
      if (Object.keys(itemUpdates).length > 0) {
        itemUpdates.updated_at = new Date().toISOString();
        const { error: itemError } = await supabase
          .from(TABLES.BOOKSHELF_ITEMS)
          .update(itemUpdates)
          .eq('id', id);

        if (itemError) throw itemError;
      }

      // Re-fetch the combined record to return
      return this.getBookById(id);
    } catch (error) {
      return {
        data: null,
        error: { message: handleSupabaseError(error) },
      };
    }
  }

  /**
   * Look the cover image up again after an edit changed the book's title or
   * author.
   *
   * A book shows no cover when nothing in the ISBNdb catalogue matched the
   * title/author it was stored with — a typo in either is the usual cause,
   * and correcting it is exactly the moment the search is worth re-running.
   * The same edit can also mean an existing cover was found for the wrong
   * book, so the re-fetch is allowed to overwrite it; a re-fetch that finds
   * nothing leaves whatever is stored alone.
   *
   * Only title/author edits get here — a review, rating, spine image or
   * shelf move changes nothing the cover search reads, and must not spend a
   * request against the shared ISBNdb quota.
   *
   * Failures are swallowed: the edit itself has already been saved, and the
   * cover is retried whenever the book is opened or prefetched.
   */
  private async refetchCoverAfterRename(
    bookId: string,
    previous: { title: string; author: string } | null,
    current: { title: string; author: string }
  ): Promise<void> {
    // Compare the way the cover search does: case and surrounding whitespace
    // don't change which book ISBNdb returns, so re-casing "the hobbit" is
    // not a reason to spend an API request.
    const previousKey = previous
      ? bookDedupeKey(previous.title || '', previous.author || '')
      : null;
    const currentKey = bookDedupeKey(current.title || '', current.author || '');
    if (previousKey === currentKey) return;

    try {
      await isbndbService.refetchCoverForBook({
        book_id: bookId,
        title: current.title,
        author: current.author,
      });
    } catch {
      // Cover lookups are best-effort; the edit is already saved.
    }
  }

  /**
   * Delete a book from a user's shelf (removes the bookshelf_item).
   * The global book record is preserved so other users still have access.
   *
   * @param id - BookshelfItem ID to delete
   */
  async deleteBook(id: string): Promise<ApiResponse<null>> {
    try {
      const { error } = await supabase.rpc('mutate_bookshelf_item', {
        p_item_id: id, p_action: 'delete',
      });

      if (error) throw error;

      return { data: null, error: null };
    } catch (error) {
      return {
        data: null,
        error: { message: handleSupabaseError(error) },
      };
    }
  }

  /**
   * Move a book to a different shelf
   *
   * @param bookId - BookshelfItem ID
   * @param newShelfId - Target shelf ID
   * @param newPosition - Optional position on new shelf
   */
  async moveBookToShelf(
    bookId: string,
    newShelfId: string,
    newPosition?: number
  ): Promise<ApiResponse<Book>> {
    try {
      const { data, error } = await supabase.rpc('mutate_bookshelf_item', { p_item_id: bookId, p_action: 'move', p_target_id: newShelfId, p_position: newPosition });
      if (error) throw error;
      return { data: toBook(data), error: null };
    } catch (error) {
      return {
        data: null,
        error: { message: handleSupabaseError(error) },
      };
    }
  }

  /**
   * Reorder books within a shelf
   *
   * @param shelfId - Shelf ID
   * @param orderedIds - Array of bookshelf_item IDs in new order
   */
  async reorderBooks(
    shelfId: string,
    orderedIds: string[]
  ): Promise<ApiResponse<null>> {
    try {
      if (orderedIds.length === 0) {
        return { data: null, error: null };
      }

      // A single set-based UPDATE. Reordering used to fire one HTTP request
      // per book with `await Promise.all(updates)` discarding every result:
      // a 200-book shelf opened 200 connections at once, and any that failed
      // (rate limit, dropped connection) left the shelf permanently out of
      // order with no error shown.
      const { error } = await supabase.rpc('reorder_bookshelf_items', {
        p_shelf_id: shelfId,
        p_item_ids: orderedIds,
      });

      if (error) throw error;

      return { data: null, error: null };
    } catch (error) {
      return {
        data: null,
        error: { message: handleSupabaseError(error) },
      };
    }
  }

  /**
   * Get community book spines (paginated)
   * Queries the global books table for community-shared books.
   *
   * @param page - Page number (0-indexed)
   * @param pageSize - Number of items per page
   * @param searchQuery - Optional search filter
   * @returns Paginated list of community books
   */
  async getCommunityBooks(
    page: number = 0,
    pageSize: number = 20,
    searchQuery?: string
  ): Promise<ApiResponse<PaginatedResponse<CommunityBookSpine>>> {
    try {
      let query = supabase
        .from(TABLES.BOOKS)
        .select(
          `
          id,
          title,
          author,
          image_url,
          uploaded_by_user_id,
          created_at,
          users!uploaded_by_user_id(name)
        `
        )
        .eq('is_community', true);

      if (searchQuery) {
        query = query.or(
          [ilikeFilter('title', searchQuery), ilikeFilter('author', searchQuery)].join(',')
        );
      }

      // Fetch one row past the page to learn whether another page exists.
      // `{ count: 'exact' }` made every page request also run a COUNT(*) over
      // the entire community corpus — a full scan that grows with the user
      // base while answering a question this one extra row answers exactly.
      const from = page * pageSize;
      const to = from + pageSize;
      query = query.range(from, to).order('created_at', { ascending: false });

      const [{ data, error }, blockedIds] = await Promise.all([
        query,
        moderationService.getBlockedUserIds(),
      ]);

      if (error) throw error;

      const rows = data || [];
      const hasMore = rows.length > pageSize;
      // Blocked users' uploads are dropped after paging, so a page can come
      // back a little short; hasMore still reflects the unfiltered corpus.
      const blocked = new Set(blockedIds);

      const communityBooks: CommunityBookSpine[] = rows
        .slice(0, pageSize)
        .filter((book: any) => !book.uploaded_by_user_id || !blocked.has(book.uploaded_by_user_id))
        .map((book: any) => ({
          id: book.id,
          title: book.title,
          author: book.author,
          image_url: book.image_url,
          uploaded_by_user_id: book.uploaded_by_user_id ?? '',
          uploader_name: book.users?.name || null,
          times_added: 0,
          created_at: book.created_at,
        }));

      return {
        data: {
          data: communityBooks,
          // Total is no longer queried; callers use `hasMore` for paging.
          count: from + communityBooks.length,
          page,
          pageSize,
          hasMore,
        },
        error: null,
      };
    } catch (error) {
      return {
        data: null,
        error: { message: handleSupabaseError(error) },
      };
    }
  }

  /**
   * Free-text search over the global books table (title or author).
   *
   * Centralised so the search surfaces don't hand-build PostgREST `or`
   * filters out of raw user input — a query containing a comma or a
   * parenthesis silently changed which filters ran.
   *
   * @param searchQuery - Raw, user-supplied search text
   * @param limit - Maximum rows to return
   */
  async searchBooks(
    searchQuery: string,
    limit: number = 40
  ): Promise<ApiResponse<ExistingBookRow[]>> {
    try {
      const trimmed = searchQuery.trim();
      if (!trimmed) return { data: [], error: null };

      const { data, error } = await supabase
        .from(TABLES.BOOKS)
        .select('id, title, author, image_url, cover_image_url, uploaded_by_user_id, created_at')
        .or([ilikeFilter('title', trimmed), ilikeFilter('author', trimmed)].join(','))
        .limit(limit);

      if (error) throw error;

      return { data: (data || []) as ExistingBookRow[], error: null };
    } catch (error) {
      return {
        data: null,
        error: { message: handleSupabaseError(error) },
      };
    }
  }

  /**
   * Look up which of the given title/author pairs already exist in the books
   * table with a spine image, in one request.
   *
   * The search screens used to run this as a separate query per API result —
   * up to 20 round trips per search, on every search, from every user. One
   * `in (...)` over the titles answers all of them.
   *
   * @returns Map keyed by `bookDedupeKey(title, author)`
   */
  async findExistingBooksWithSpines(
    items: { title: string; author: string }[]
  ): Promise<Map<string, ExistingBookRow>> {
    const byKey = new Map<string, ExistingBookRow>();

    const titles = [...new Set(items.map((item) => item.title).filter(Boolean))];
    if (titles.length === 0) return byKey;

    try {
      const { data, error } = await supabase
        .from(TABLES.BOOKS)
        .select('id, title, author, image_url, cover_image_url, uploaded_by_user_id, created_at')
        .in('title', titles)
        .not('image_url', 'is', null);

      if (error || !data) return byKey;

      for (const row of data as ExistingBookRow[]) {
        const key = bookDedupeKey(row.title || '', row.author || '');
        // Keep the first match per book, mirroring the previous `.limit(1)`.
        if (!byKey.has(key)) byKey.set(key, row);
      }
    } catch {
      // A failed lookup just means no spine images are attached.
    }

    return byKey;
  }

  /**
   * Add a community book to user's shelf.
   * References the same global book record (no duplication of spine images).
   *
   * @param communityBook - Community book to add
   * @param shelfId - Target shelf ID
   * @returns Created book on user's shelf
   */
  async addCommunityBookToShelf(
    communityBook: CommunityBookSpine,
    shelfId: string
  ): Promise<ApiResponse<Book>> {
    try {
      // Reference the existing global book by its id
      return this.createBook({
        title: communityBook.title,
        author: communityBook.author,
        image_url: communityBook.image_url || undefined,
        shelf_id: shelfId,
        is_community: false,
        book_id: communityBook.id, // reuse the same global book record
      });
    } catch (error) {
      return {
        data: null,
        error: { message: handleSupabaseError(error) },
      };
    }
  }

  /**
   * Update book review and rating (per-user data on bookshelf_items)
   *
   * @param id - BookshelfItem ID
   * @param review - User's review text
   * @param rating - User's rating (1-5)
   */
  async updateBookReview(
    id: string,
    review: string | null,
    rating: number | null
  ): Promise<ApiResponse<Book>> {
    return this.updateBook(id, { review, rating });
  }

  /**
   * Find a spine image that has already been uploaded for a book, so a copy
   * added without one doesn't land on the shelf as a blank placeholder.
   *
   * Matched on ISBN when one is known, otherwise on a case-insensitive
   * title/author pair (as the shelf scan does) — rows added before titles were
   * normalized are stored as the spine shouted them ("THE HOBBIT"), and an
   * exact match would miss those and their spine images.
   *
   * Both a title and an author are required when there's no ISBN: two books
   * can share a title, and putting the wrong book's spine on a shelf is worse
   * than the placeholder the user would otherwise have got.
   *
   * @returns The most recently uploaded spine image reference, or null
   */
  async findExistingSpineImage(book: {
    title: string;
    author: string;
    isbn?: string | null;
  }): Promise<string | null> {
    try {
      let query = supabase
        .from(TABLES.BOOKS)
        .select('image_url')
        .not('image_url', 'is', null)
        .order('created_at', { ascending: false })
        .limit(1);

      if (book.isbn) {
        query = query.eq('isbn', book.isbn);
      } else if (book.title.trim() && book.author.trim()) {
        query = query
          .ilike('title', escapeLikePattern(book.title))
          .ilike('author', escapeLikePattern(book.author));
      } else {
        return null;
      }

      const { data, error } = await query.maybeSingle();
      if (error) return null;

      return (data as { image_url: string | null } | null)?.image_url ?? null;
    } catch {
      // Best-effort: the book is still added, just with a placeholder spine.
      return null;
    }
  }

  /**
   * Find alternate spine images for the same book.
   * Matches on ISBN when available, otherwise exact title/author pairs.
   *
   * @param book - Current book
   * @returns Other global book rows that can provide a spine image
   */
  async getAlternativeSpines(
    book: Pick<Book, 'book_id' | 'title' | 'author' | 'isbn' | 'image_url'>
  ): Promise<ApiResponse<CommunityBookSpine[]>> {
    const result = await this.getCommunitySpines(book);
    if (!result.data) return result;
    return {
      data: result.data.filter((item) => item.image_url !== book.image_url),
      error: null,
    };
  }

  /**
   * Every distinct real spine photo uploaded for a book, newest first,
   * including the one the book currently uses.
   */
  private async getCommunitySpines(
    book: Pick<Book, 'title' | 'author' | 'isbn'>
  ): Promise<ApiResponse<CommunityBookSpine[]>> {
    try {
      // Bounded: a popular title accumulates a books row per user who added
      // it, and this query has no user filter at all — without a limit the
      // spine picker downloads every copy in the system. The rows are then
      // deduplicated by image URL, so the distinct spines a user can choose
      // between are far fewer than the rows scanned.
      let query = supabase
        .from(TABLES.BOOKS)
        .select(`
          id,
          title,
          author,
          image_url,
          uploaded_by_user_id,
          created_at,
          users!uploaded_by_user_id(name)
        `)
        .not('image_url', 'is', null)
        .order('created_at', { ascending: false })
        .limit(ALTERNATIVE_SPINE_SCAN_LIMIT);

      if (book.isbn) {
        query = query.eq('isbn', book.isbn);
      } else {
        query = query.eq('title', book.title).eq('author', book.author);
      }

      // Photos from users this person has blocked never appear in their
      // picker (App Review Guideline 1.2).
      const [{ data, error }, blockedIds] = await Promise.all([
        query,
        moderationService.getBlockedUserIds(),
      ]);

      if (error) throw error;

      const blocked = new Set(blockedIds);
      const seenUrls = new Set<string>();
      const alternatives: CommunityBookSpine[] = [];

      for (const row of data || []) {
        if (!row.image_url || seenUrls.has(row.image_url)) {
          continue;
        }
        if (row.uploaded_by_user_id && blocked.has(row.uploaded_by_user_id)) {
          continue;
        }

        seenUrls.add(row.image_url);
        alternatives.push({
          id: row.id,
          title: row.title,
          author: row.author,
          image_url: row.image_url,
          uploaded_by_user_id: row.uploaded_by_user_id ?? '',
          uploader_name: row.users?.name || null,
          times_added: 0,
          created_at: row.created_at,
        });
      }

      return { data: alternatives, error: null };
    } catch (error) {
      return {
        data: null,
        error: { message: handleSupabaseError(error) },
      };
    }
  }

  /**
   * The choices for a book's spine picker: real spine photos first (newest
   * first), then the book's AI-generated spine when it has one. This is the
   * only place the two are listed together — AI spines stay out of every
   * community query.
   */
  async getSpineOptions(
    book: Pick<Book, 'title' | 'author' | 'isbn' | 'ai_spine_url'>
  ): Promise<ApiResponse<SpineOption[]>> {
    const result = await this.getCommunitySpines(book);
    if (!result.data) return { data: null, error: result.error };

    const options: SpineOption[] = result.data.map((spine) => ({
      key: `community:${spine.id}`,
      kind: 'community',
      image_url: spine.image_url as string,
      community: spine,
    }));
    if (book.ai_spine_url) {
      options.push({ key: 'ai', kind: 'ai', image_url: book.ai_spine_url });
    }
    return { data: options, error: null };
  }

  /**
   * Apply a spine picker choice to a user's bookshelf item.
   *
   * The AI spine and the cloth placeholder are per-item preferences
   * (`use_ai_spine`, `use_placeholder_spine`); neither touches the book row,
   * so the photo stays available to everyone else. Choosing a photo clears
   * both preferences.
   */
  async selectSpine(itemId: string, option: SpineOption): Promise<ApiResponse<Book>> {
    if (option.kind === 'community' && option.community) {
      return this.setBookSpineFromCommunity(itemId, option.community);
    }
    try {
      // The AI spine, the placeholder, or the photo the book row already carries.
      const { data, error } = await supabase
        .from(TABLES.BOOKSHELF_ITEMS)
        .update({
          use_ai_spine: option.kind === 'ai',
          use_placeholder_spine: option.kind === 'placeholder',
          updated_at: new Date().toISOString(),
        })
        .eq('id', itemId)
        .select('id');
      if (error) throw error;
      if (!data || data.length === 0) {
        throw new Error('Could not update the book spine. Please try again.');
      }
      return this.getBookById(itemId);
    } catch (error) {
      return {
        data: null,
        error: { message: handleSupabaseError(error) },
      };
    }
  }

  /**
   * Apply a community spine image to a user's bookshelf item.
   *
   * The books table's RLS policy only lets the original uploader update a
   * row, so writing the community image_url onto a shared book silently
   * updates zero rows (no error, no change on the shelf). Instead:
   *   - if the user owns the underlying book row, update its image in place
   *   - otherwise re-point the bookshelf_item at the community book row that
   *     already carries the selected spine (items are always user-owned)
   *
   * @param itemId - BookshelfItem ID on the user's shelf
   * @param option - Community spine option (a books row with an image)
   * @returns Updated book (combined view)
   */
  async setBookSpineFromCommunity(
    itemId: string,
    option: Pick<CommunityBookSpine, 'id' | 'image_url'>
  ): Promise<ApiResponse<Book>> {
    try {
      const { data: session } = await supabase.auth.getSession();
      const userId = session.session?.user?.id;
      if (!userId) throw new Error('Not authenticated');
      if (!option.image_url) throw new Error('The selected spine has no image');

      const { data, error: itemError } = await supabase
        .from(TABLES.BOOKSHELF_ITEMS)
        .select('book_id, book:books(uploaded_by_user_id)')
        .eq('id', itemId)
        .single();

      if (itemError) throw itemError;
      const itemRow = data as unknown as {
        book_id: string;
        book: { uploaded_by_user_id: string } | null;
      };

      // Own book row: update the image in place so any edits the user made
      // to their copy (title, ISBN, review target) are preserved.
      if (itemRow.book?.uploaded_by_user_id === userId && itemRow.book_id !== option.id) {
        const { data: updatedBooks, error: bookError } = await supabase
          .from(TABLES.BOOKS)
          .update({
            image_url: option.image_url,
            updated_at: new Date().toISOString(),
          })
          .eq('id', itemRow.book_id)
          .select('id');

        if (!bookError && updatedBooks && updatedBooks.length > 0) {
          const { error: flagError } = await supabase
            .from(TABLES.BOOKSHELF_ITEMS)
            .update({
              use_ai_spine: false,
              use_placeholder_spine: false,
              updated_at: new Date().toISOString(),
            })
            .eq('id', itemId);
          if (flagError) throw flagError;
          return this.getBookById(itemId);
        }
        // RLS blocked the update — fall through to re-pointing the item.
      }

      const { data: updatedItems, error: updateError } = await supabase
        .from(TABLES.BOOKSHELF_ITEMS)
        .update({
          book_id: option.id,
          use_ai_spine: false,
          use_placeholder_spine: false,
          updated_at: new Date().toISOString(),
        })
        .eq('id', itemId)
        .select('id');

      if (updateError) throw updateError;
      if (!updatedItems || updatedItems.length === 0) {
        throw new Error('Could not update the book spine. Please try again.');
      }

      return this.getBookById(itemId);
    } catch (error) {
      return {
        data: null,
        error: { message: handleSupabaseError(error) },
      };
    }
  }

  /**
   * Stack a book on top of another book
   *
   * @param bookId - BookshelfItem ID of the book to stack
   * @param targetBookId - BookshelfItem ID of the target book
   * @returns Updated book
   */
  async stackBookOnTop(
    bookId: string,
    targetBookId: string
  ): Promise<ApiResponse<Book>> {
    try {
      const { data, error } = await supabase.rpc('mutate_bookshelf_item', { p_item_id: bookId, p_action: 'stack', p_target_id: targetBookId });
      if (error) throw error;
      return { data: toBook(data), error: null };
    } catch (error) {
      return {
        data: null,
        error: { message: handleSupabaseError(error) },
      };
    }
  }

  /**
   * Remove a book from its stack
   *
   * @param bookId - BookshelfItem ID to unstack
   * @returns Updated book
   */
  async unstackBook(bookId: string): Promise<ApiResponse<Book>> {
    try {
      const { data, error } = await supabase.rpc('mutate_bookshelf_item', { p_item_id: bookId, p_action: 'unstack' });
      if (error) throw error;
      return { data: toBook(data), error: null };
    } catch (error) {
      return {
        data: null,
        error: { message: handleSupabaseError(error) },
      };
    }
  }
}

// Export a singleton instance
export const booksService = new BooksService();

export default booksService;
