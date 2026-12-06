import { Currency } from './account';

/** How amounts are written (Settings → Number format): 1,234.56 / 1 234,56 / 1.234,56. */
export type NumberFormat = 'en-US' | 'uk-UA' | 'de-DE';
export const NUMBER_FORMATS: readonly NumberFormat[] = ['en-US', 'uk-UA', 'de-DE'];

/** How date fields write a day (Settings → Date format, TNX-126): 06.12.2026 / 12/06/2026 / 2026-12-06. */
export type DateFormat = 'dmy' | 'mdy' | 'ymd';
export const DATE_FORMATS: readonly DateFormat[] = ['dmy', 'mdy', 'ymd'];

/**
 * User Settings Model
 * Stores user preferences including base currency for conversions
 */
export interface UserSettings {
  id: string; // Document ID (same as userId)
  userId: string;
  baseCurrency: Currency; // Main currency for displaying totals and analytics
  activeAnalyticsPresetId?: string; // Currently selected analytics preset (null = All Categories)
  seenVersion?: string; // Last app version user has seen (for What's New popup)
  numberFormat?: NumberFormat; // Number format chosen in Settings (TNX-97); unset → the device default
  dateFormat?: DateFormat; // Date format of date fields (TNX-126); unset → DD.MM.YYYY
  createdAt: Date;
  updatedAt: Date;
}

/**
 * Input for creating user settings
 */
export interface CreateUserSettingsInput {
  baseCurrency: Currency;
}

/**
 * Input for updating user settings
 */
export interface UpdateUserSettingsInput {
  baseCurrency?: Currency;
  activeAnalyticsPresetId?: string | null;
  seenVersion?: string;
  numberFormat?: NumberFormat;
  dateFormat?: DateFormat;
}
