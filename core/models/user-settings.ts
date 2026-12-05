import { Currency } from './account';

/** How amounts are written (Settings → Number format): 1,234.56 / 1 234,56 / 1.234,56. */
export type NumberFormat = 'en-US' | 'uk-UA' | 'de-DE';
export const NUMBER_FORMATS: readonly NumberFormat[] = ['en-US', 'uk-UA', 'de-DE'];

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
}
