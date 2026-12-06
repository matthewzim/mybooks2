// A second copy of a book (its own books row, same title/author) must reuse
// the first copy's cover instead of ending up with the placeholder.
jest.mock('../services/supabase', () => ({
  supabase: { from: jest.fn(), rpc: jest.fn(), auth: { getSession: jest.fn() } },
  TABLES: { BOOKS: 'books' },
  isSupabaseConfigured: true,
  handleSupabaseError: (e) => e.message,
  escapeLikePattern: (s) => s,
  isMissingFunctionError: () => false,
}));
jest.mock('../services/bookApi', () => ({ bookApi: jest.fn() }));
jest.mock('../services/storage', () => ({
  getCoverImageUrl: jest.fn(),
  storageService: {
    downloadImageAsBase64: jest.fn(),
    uploadBookCoverBase64: jest.fn(),
    getStoragePath: (url) => url,
  },
}));
const { supabase } = require('../services/supabase');
const { bookApi } = require('../services/bookApi');
const { getCoverImageUrl, storageService } = require('../services/storage');
const { isbndbService } = require('../services/isbndb');

const SHARED = 'user-1/book-a/1.jpg?cv=3';
const JPEG = '/9j/' + 'A'.repeat(4000);

function mockBooksTable(existing) {
  supabase.from.mockImplementation(() => {
    let single = false;
    const q = {
      select: () => q, eq: () => q, neq: () => q, ilike: () => q, not: () => q, limit: () => q,
      maybeSingle: () => { single = true; return q; },
      then: (resolve) => Promise.resolve(
        single ? { data: existing, error: null } : { data: [{ cover_image_url: SHARED }], error: null }
      ).then(resolve),
    };
    return q;
  });
}

beforeEach(() => {
  jest.resetAllMocks();
  supabase.auth.getSession.mockResolvedValue({ data: { session: { user: { id: 'user-1' } } } });
  supabase.rpc.mockResolvedValue({ error: null });
});

test('owned duplicate copies the shared cover via a resolved URL, without ISBNdb', async () => {
  mockBooksTable({ cover_image_url: null, uploaded_by_user_id: 'user-1' });
  getCoverImageUrl.mockResolvedValue('https://cdn/signed/a.jpg');
  storageService.downloadImageAsBase64.mockResolvedValue(JPEG);
  storageService.uploadBookCoverBase64.mockResolvedValue({ data: 'user-1/book-b/2.jpg', error: null });

  const result = await isbndbService.fetchAndCacheCover({ book_id: 'book-b', title: 'Dune', author: 'Frank Herbert' });

  expect(getCoverImageUrl).toHaveBeenCalledWith(SHARED);
  expect(storageService.downloadImageAsBase64).toHaveBeenCalledWith('https://cdn/signed/a.jpg');
  expect(result.data).toBe('user-1/book-b/2.jpg?cv=3');
  expect(bookApi).not.toHaveBeenCalled();
});

test('owned duplicate still shows the shared cover when copying fails', async () => {
  mockBooksTable({ cover_image_url: null, uploaded_by_user_id: 'user-1' });
  getCoverImageUrl.mockResolvedValue('https://cdn/signed/a.jpg');
  storageService.downloadImageAsBase64.mockResolvedValue(null);

  const result = await isbndbService.fetchAndCacheCover({ book_id: 'book-b', title: 'Dune', author: 'Frank Herbert' });

  expect(result.data).toBe(SHARED);
  expect(bookApi).not.toHaveBeenCalled();
});

test("a copy on another uploader's record shows the shared cover", async () => {
  mockBooksTable({ cover_image_url: null, uploaded_by_user_id: 'someone-else' });

  const result = await isbndbService.fetchAndCacheCover({ book_id: 'book-c', title: 'Dune', author: 'Frank Herbert' });

  expect(result.data).toBe(SHARED);
  expect(storageService.uploadBookCoverBase64).not.toHaveBeenCalled();
  expect(bookApi).not.toHaveBeenCalled();
});

test('prefetch fetches a record shared by two copies only once', async () => {
  const spy = jest.spyOn(isbndbService, 'fetchAndCacheCover').mockResolvedValue({ data: SHARED, error: null });
  const onCached = jest.fn();
  const copy = { book_id: 'book-a', title: 'Dune', author: 'Frank Herbert', cover_image_url: null };
  await isbndbService.prefetchCovers([copy, { ...copy }], onCached);
  expect(spy).toHaveBeenCalledTimes(1);
  expect(onCached).toHaveBeenCalledWith('book-a', SHARED);
  spy.mockRestore();
});
