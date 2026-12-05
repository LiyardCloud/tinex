/**
 * One statement import (IM1): every transaction it added carries `importId` = this id, so the whole import
 * can be undone at once. Collection `importBatches` (new in v2; `main` never reads it).
 */
export type ImportBank = 'monobank' | 'privat';

export interface ImportBatch {
  id: string;
  userId: string;
  accountId: string;
  bank: ImportBank;
  fileName: string;
  /** Transactions added by this import. */
  count: number;
  /** Rows of the statement left out (already imported or unticked). */
  skipped: number;
  /** First and last operation date of the statement. */
  from: Date;
  to: Date;
  createdAt: Date;
}

export type CreateImportBatchInput = Omit<ImportBatch, 'id' | 'userId' | 'createdAt'>;
