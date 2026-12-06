// Query key factory — uid first so invalidateQueries({ queryKey: [uid] }) clears all user data
export const QUERY_KEYS = {
  all:                    (userId: string) => [userId] as const,
  transactions:           (userId: string) => [userId, 'transactions']           as const,
  accounts:               (userId: string) => [userId, 'accounts']               as const,
  categories:             (userId: string) => [userId, 'categories']             as const,
  tags:                   (userId: string) => [userId, 'tags']                   as const,
  userSettings:           (userId: string) => [userId, 'userSettings']           as const,
  scheduledTransactions:  (userId: string) => [userId, 'scheduledTransactions']  as const,
  budgets:                (userId: string) => [userId, 'budgets']                as const,
  wishlists:              (userId: string) => [userId, 'wishlists']              as const,
  wishlistItems:          (userId: string) => [userId, 'wishlistItems']          as const,
  importBatches:          (userId: string) => [userId, 'importBatches']          as const,
  /** Hashes of imported statement rows; one query per source (bank) under it. */
  importedTransactions:   (userId: string) => [userId, 'importedTransactions']   as const,
  /** Personal API tokens, read from the Tinex server (TNX-113), not from Firestore. */
  apiTokens:              (userId: string) => [userId, 'apiTokens']              as const,
  /** Apps connected through OAuth (TNX-115), read from the Tinex server. */
  connectedApps:          (userId: string) => [userId, 'connectedApps']          as const,
  bankRules:              (userId: string) => [userId, 'bankRules']              as const,
  bankPending:            (userId: string) => [userId, 'bankPending']            as const,
} as const;

/** Every entity with its own query (everything but `all`). */
export type EntityKey = Exclude<keyof typeof QUERY_KEYS, 'all'>;
