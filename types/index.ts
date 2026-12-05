/**
 * TypeScript type definitions for the TinyShelves app
 * These types match the Supabase database schema and are used throughout the app
 */

// ============================================
// Database Types (matching Supabase schema)
// ============================================

/**
 * User profile stored in Supabase
 * Linked to an anonymous Supabase auth user via id
 */
export interface User {
  id: string;
  name: string | null;
  public_username: string | null;
  avatar_url: string | null;
  is_premium: boolean;
  created_at: string;
  updated_at: string;
}

/**
 * Shelf display style
 * - 'bottom': shelf line only along the bottom of each row (no background)
 * - 'full': shelf line goes all the way around each row as a rectangle (with background)
 * - 'stack': no shelf — large spines laid flat in a vertical stack, scrolled up and down
 * - 'row': no shelf — large spines standing upright in one row, scrolled left and right
 */
export type ShelfStyle = 'bottom' | 'full' | 'stack' | 'row';

/** The two "no shelf" layouts */
export type ShelflessStyle = Extract<ShelfStyle, 'stack' | 'row'>;

/**
 * Bookshelf - a collection of books
 * Users can have multiple bookshelves
 */
export interface Bookshelf {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  cover_color: string;
  is_public: boolean;
  shelf_style: ShelfStyle;
  position: number;
  created_at: string;
  updated_at: string;
}

/**
 * DbBook - a global book record shared across all users.
 * Contains only the book's intrinsic data (title, author, spine image, etc.)
 */
export interface DbBook {
  id: string;
  title: string;
  author: string;
  image_url: string | null;
  cover_image_url: string | null;
  uploaded_by_user_id: string;
  is_community: boolean;
  isbn: string | null;
  created_at: string;
  updated_at: string;
}

/**
 * BookshelfItem - per-user placement of a book on a shelf.
 * Stores shelf position, review, rating, and stack state.
 */
export interface BookshelfItem {
  id: string;
  book_id: string;
  shelf_id: string;
  position: number;
  review: string | null;
  rating: number | null;
  is_stacked: boolean;
  stack_id: string | null;
  stack_position: number;
  created_at: string;
  updated_at: string;
}

/**
 * Book - combined view used throughout the UI.
 * Merges global book data with per-user bookshelf placement.
 * `id` is the bookshelf_items.id (unique per user-shelf placement).
 * `book_id` is the books.id (global, shared across users).
 */
export interface Book {
  id: string;           // bookshelf_items.id
  book_id: string;      // books.id (global book reference)
  title: string;
  author: string;
  /** A real spine photo (own upload or community). Never an AI spine. */
  image_url: string | null;
  /**
   * Public URL of the AI-generated spine for this book, if one exists. Shown
   * only when `image_url` is null — read it through `getSpineImageRef`.
   */
  ai_spine_url?: string | null;
  /** The owner picked the AI spine over the book's real spine photo. */
  use_ai_spine?: boolean;
  /**
   * The owner picked the cloth placeholder over every spine image the book
   * has (photo or AI). Read it through `getSpineImageRef`.
   */
  use_placeholder_spine?: boolean;
  cover_image_url: string | null;
  shelf_id: string;
  position: number;
  review: string | null;
  rating: number | null;
  uploaded_by_user_id: string;
  is_community: boolean;
  isbn: string | null;
  is_stacked: boolean;
  stack_id: string | null;
  stack_position: number;
  created_at: string;
  updated_at: string;
}

/**
 * Community book spine - available for all users to add to their shelves
 */
export interface CommunityBookSpine {
  id: string;
  title: string;
  author: string;
  image_url: string | null;
  uploaded_by_user_id: string;
  uploader_name: string | null;
  times_added: number;
  created_at: string;
}

/**
 * One choice in a book's spine picker: a real spine photo (community or the
 * user's own) or the book's AI-generated spine.
 */
export interface SpineOption {
  key: string;
  /** `placeholder` is the cloth spine drawn from the title, with no image. */
  kind: 'community' | 'ai' | 'placeholder';
  /**
   * Storage path or URL to draw; resolve with `useSpineImageUrl`. Null only
   * for the placeholder, which matches `getSpineImageRef` returning null.
   */
  image_url: string | null;
  /**
   * The books row carrying this photo. Absent for the AI spine, and for the
   * book's current photo when it isn't among the fetched community rows.
   */
  community?: CommunityBookSpine;
}

/**
 * Public user profile - used when viewing another user's profile
 */
export interface PublicUserProfile {
  id: string;
  name: string | null;
  bookshelves: (Bookshelf & { books: Book[] })[];
}

// ============================================
// Input Types (for creating/updating records)
// ============================================

export interface CreateUserInput {
  name?: string;
}

export interface UpdateUserInput {
  name?: string;
  public_username?: string | null;
  avatar_url?: string;
  is_premium?: boolean;
}

export interface CreateBookshelfInput {
  name: string;
  description?: string;
  cover_color?: string;
  /** Defaults to true (public) when omitted. */
  is_public?: boolean;
  shelf_style?: ShelfStyle;
}

export interface UpdateBookshelfInput {
  name?: string;
  description?: string;
  cover_color?: string;
  is_public?: boolean;
  shelf_style?: ShelfStyle;
  position?: number;
}

export interface CreateBookInput {
  title: string;
  author: string;
  image_url?: string;
  shelf_id: string;
  position?: number;
  review?: string;
  rating?: number;
  isbn?: string;
  is_community?: boolean;
  is_stacked?: boolean;
  stack_id?: string;
  stack_position?: number;
  /** Optionally reference an existing global book instead of creating a new one */
  book_id?: string;
}

export interface UpdateBookInput {
  title?: string;
  author?: string;
  image_url?: string;
  cover_image_url?: string | null;
  shelf_id?: string;
  position?: number;
  review?: string | null;
  rating?: number | null;
  isbn?: string;
  is_stacked?: boolean;
  stack_id?: string | null;
  stack_position?: number;
  use_ai_spine?: boolean;
  use_placeholder_spine?: boolean;
}

// ============================================
// Auth Types
// ============================================

export interface AuthState {
  user: User | null;
  session: Session | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  authError: string | null;
}

export interface Session {
  access_token: string;
  refresh_token: string;
  expires_at: number;
  user: {
    id: string;
  };
}

// Auth navigation types removed — anonymous auth requires no credentials

// ============================================
// Navigation Types (for Expo Router)
// ============================================

export type RootStackParamList = {
  '(tabs)': undefined;
  'bookshelf': { id: string };
  'bookshelf/[id]': { id: string };
  'book/[id]': { id: string; shelfId: string };
  'user/[id]': { id: string };
  'scan': { shelfId: string };
  'community': undefined;
  'payment': undefined;
};

// ============================================
// Component Props Types
// ============================================

export interface BookSpineProps {
  book: Book;
  onPress: (book: Book) => void;
  width?: number;
  height?: number;
}

export interface BookshelfPreviewProps {
  bookshelf: Bookshelf;
  books: Book[];
  onPress: (bookshelf: Bookshelf) => void;
  onDelete?: (bookshelf: Bookshelf) => void;
}

export interface BookshelfGridProps {
  books: Book[];
  onBookPress: (book: Book) => void;
  onAddBook: () => void;
  isLoading?: boolean;
}

export interface CommunityBookItemProps {
  book: CommunityBookSpine;
  onAddToShelf: (book: CommunityBookSpine) => void;
}

// ============================================
// API Response Types
// ============================================

export interface ApiResponse<T> {
  data: T | null;
  error: ApiError | null;
}

export interface ApiError {
  message: string;
  code?: string;
  details?: string;
}

export interface PaginatedResponse<T> {
  data: T[];
  count: number;
  page: number;
  pageSize: number;
  hasMore: boolean;
}

// ============================================
// Subscription Types (RevenueCat)
// ============================================

/**
 * Subscription status derived from RevenueCat entitlements.
 * The SDK manages products, offerings, and receipts;
 * these types are used for local Supabase tracking only.
 */
export interface UserSubscription {
  id: string;
  user_id: string;
  entitlement_id: string;
  status: 'active' | 'canceled' | 'expired';
  product_identifier: string;
  current_period_end: string;
  created_at: string;
}

// ============================================
// Widget Types (iOS Widget)
// ============================================

export interface WidgetBookshelf {
  id: string;
  name: string;
  cover_color: string;
  shelf_style: ShelfStyle;
  books: WidgetBook[];
}

export interface WidgetBook {
  id: string;
  title: string;
  author: string;
  image_url: string | null;
  resolved_image_url: string | null;
}

export interface WidgetData {
  bookshelves: WidgetBookshelf[];
  lastUpdated: string;
  /**
   * When the `resolved_image_url`s in this snapshot were signed. Widget spine
   * URLs are signed for 30 days, so a later sync reuses them instead of
   * re-signing the whole library on every library fetch.
   */
  resolvedAt?: string;
}

// ============================================
// Utility Types
// ============================================

export type LoadingState = 'idle' | 'loading' | 'success' | 'error';

export interface AsyncState<T> {
  data: T | null;
  isLoading: boolean;
  error: string | null;
}

// Color palette for bookshelf covers
export const BOOKSHELF_COLORS = [
  '#8B4513', // Saddle Brown (wood)
  '#A0522D', // Sienna
  '#D2691E', // Chocolate
  '#CD853F', // Peru
  '#DEB887', // Burlywood
  '#2F4F4F', // Dark Slate Gray
  '#4A4A4A', // Dark Gray
  '#1a1a2e', // Dark Navy
  '#16213e', // Navy Blue
  '#0f3460', // Deep Blue
  '#FFFFFF', // White
  '#2e2e2e', // Black (very dark grey so the shelf reads against its darker back panel)
] as const;

export type BookshelfColor = typeof BOOKSHELF_COLORS[number];
