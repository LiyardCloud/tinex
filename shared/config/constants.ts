/**
 * Application-wide constants
 */

export const APP_NAME = 'TineX';
export const APP_DESCRIPTION = 'Personal Finance Manager';

export const ROUTES = {
  HOME: '/',
  DASHBOARD: '/',
  TRANSACTIONS: '/transactions',
  BUDGETS: '/budgets',
  CATEGORIES: '/categories',
  SETTINGS: '/settings',
  AUTH: '/auth',
} as const;

export const FIREBASE_COLLECTIONS = {
  USERS: 'users',
  USER_SETTINGS: 'userSettings',
  TRANSACTIONS: 'transactions',
  CATEGORIES: 'categories',
  BUDGETS: 'budgets',
  IMPORT_SOURCES: 'importSources',
  IMPORT_JOBS: 'importJobs',
  IMPORTED_TRANSACTIONS: 'importedTransactions',
  IMPORT_BATCHES: 'importBatches',
  ACCOUNTS: 'accounts',
  TAGS: 'tags',
  WISHLISTS: 'wishlists',
  WISHLIST_ITEMS: 'wishlistItems',
  ANALYTICS_PRESETS: 'analyticsPresets',
  CHAT_MESSAGES: 'chatMessages',
  SCHEDULED_TRANSACTIONS: 'scheduledTransactions',
  /** Personal API tokens (TNX-113): written and read by the Tinex server only; firestore.rules give clients no access. */
  API_TOKENS: 'apiTokens',
  /** OAuth for the Claude connector (TNX-115): server-only, like API_TOKENS. Registered clients (RFC 7591). */
  OAUTH_CLIENTS: 'oauthClients',
  /** Authorization requests waiting for the person's consent on /connect (10 minutes). */
  OAUTH_REQUESTS: 'oauthRequests',
  /** One-time authorization codes, by SHA-256 hash (5 minutes). */
  OAUTH_CODES: 'oauthCodes',
  /** Connected apps: one per person and client; Disconnect deletes it with its tokens. */
  OAUTH_GRANTS: 'oauthGrants',
  /** Access and refresh tokens, by SHA-256 hash. */
  OAUTH_TOKENS: 'oauthTokens',
  /** Web push subscriptions (TNX-128): one per device, by SHA-256 of the endpoint; server-only, like API_TOKENS. */
  PUSH_SUBSCRIPTIONS: 'pushSubscriptions',
  /** Notifications already sent (TNX-129): one document per user and key; server-only, like PUSH_SUBSCRIPTIONS. */
  NOTIFICATION_LOG: 'notificationLog',
  /** Bank notifications forwarded by the iPhone Shortcut (TNX-131): raw text + what it became; server-only. */
  BANK_NOTIFICATIONS: 'bankNotifications',
  /** «source + card → account» rules for bank notifications (TNX-131); server-only. */
  BANK_NOTIFICATION_RULES: 'bankNotificationRules',
} as const;

export const DATE_FORMATS = {
  DISPLAY: 'MMM dd, yyyy',
  INPUT: 'yyyy-MM-dd',
  FULL: 'MMMM dd, yyyy',
  SHORT: 'MM/dd/yyyy',
} as const;

export const CURRENCY_SYMBOLS: Record<string, string> = {
  USD: '$',
  EUR: '€',
  GBP: '£',
  JPY: '¥',
  INR: '₹',
  UAH: '₴',
  SGD: 'S$',
  PLN: 'zł',
} as const;

export const DEFAULT_CURRENCY = 'USD';

export const PAGINATION = {
  DEFAULT_PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 100,
} as const;

export const FILE_UPLOAD = {
  MAX_SIZE: 10 * 1024 * 1024, // 10MB
  ACCEPTED_FORMATS: {
    CSV: ['.csv', 'text/csv'],
    PDF: ['.pdf', 'application/pdf'],
  },
} as const;

export const BUDGET_PERIODS = ['week', 'month'] as const;

export const TRANSACTION_TYPES = ['income', 'expense', 'transfer'] as const;
