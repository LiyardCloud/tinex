import {
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  serverTimestamp,
  Timestamp,
} from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { FIREBASE_COLLECTIONS } from '@/shared/config/constants';
import {
  DATE_FORMATS,
  notificationPrefs,
  NUMBER_FORMATS,
  type DateFormat,
  type NumberFormat,
  UserSettings,
  CreateUserSettingsInput,
  UpdateUserSettingsInput,
} from '../models/user-settings';

class UserSettingsRepository {
  private collectionName = FIREBASE_COLLECTIONS.USER_SETTINGS;

  /**
   * Get user settings by user ID
   * Returns null if settings don't exist yet
   */
  async get(userId: string): Promise<UserSettings | null> {
    try {
      const docRef = doc(db, this.collectionName, userId);
      const docSnap = await getDoc(docRef);

      if (!docSnap.exists()) {
        return null;
      }

      const data = docSnap.data();
      const createdAt = data.createdAt instanceof Timestamp ? data.createdAt.toDate() : new Date();
      const updatedAt = data.updatedAt instanceof Timestamp ? data.updatedAt.toDate() : new Date();
      return {
        id: docSnap.id,
        userId: data.userId,
        baseCurrency: data.baseCurrency,
        activeAnalyticsPresetId: data.activeAnalyticsPresetId,
        seenVersion: data.seenVersion,
        numberFormat: NUMBER_FORMATS.includes(data.numberFormat) ? (data.numberFormat as NumberFormat) : undefined,
        dateFormat: DATE_FORMATS.includes(data.dateFormat) ? (data.dateFormat as DateFormat) : undefined,
        notifications: data.notifications ? notificationPrefs(data.notifications) : undefined,
        createdAt,
        updatedAt,
      };
    } catch (error) {
      console.error('Error getting user settings:', error);
      throw error;
    }
  }

  /**
   * Get user settings or create default if doesn't exist
   */
  async getOrCreate(userId: string): Promise<UserSettings> {
    const settings = await this.get(userId);

    if (settings) {
      return settings;
    }

    // Create default settings
    return await this.create(userId, { baseCurrency: 'USD' });
  }

  /**
   * Create user settings
   */
  async create(
    userId: string,
    input: CreateUserSettingsInput
  ): Promise<UserSettings> {
    try {
      const docRef = doc(db, this.collectionName, userId);

      const serverNow = serverTimestamp();
      const data = {
        userId,
        baseCurrency: input.baseCurrency,
        createdAt: serverNow,
        updatedAt: serverNow,
      };

      await setDoc(docRef, data);

      // Return created settings with current timestamp
      const now = new Date();
      return {
        id: userId,
        userId,
        baseCurrency: input.baseCurrency,
        createdAt: now,
        updatedAt: now,
      };
    } catch (error) {
      console.error('Error creating user settings:', error);
      throw error;
    }
  }

  /**
   * Update user settings
   */
  async update(
    userId: string,
    input: UpdateUserSettingsInput
  ): Promise<void> {
    try {
      const docRef = doc(db, this.collectionName, userId);

      const data: Record<string, unknown> = {
        updatedAt: serverTimestamp(),
      };

      if (input.baseCurrency !== undefined) {
        data.baseCurrency = input.baseCurrency;
      }

      if (input.activeAnalyticsPresetId !== undefined) {
        data.activeAnalyticsPresetId = input.activeAnalyticsPresetId;
      }

      if (input.seenVersion !== undefined) {
        data.seenVersion = input.seenVersion;
      }

      if (input.numberFormat !== undefined) {
        data.numberFormat = input.numberFormat;
      }

      if (input.dateFormat !== undefined) {
        data.dateFormat = input.dateFormat;
      }

      if (input.notifications !== undefined) {
        data.notifications = notificationPrefs(input.notifications);
      }

      await updateDoc(docRef, data);
    } catch (error) {
      console.error('Error updating user settings:', error);
      throw error;
    }
  }

  /**
   * Delete user settings
   */
  async delete(userId: string): Promise<void> {
    try {
      const docRef = doc(db, this.collectionName, userId);
      await deleteDoc(docRef);
    } catch (error) {
      console.error('Error deleting user settings:', error);
      throw error;
    }
  }
}

// Export singleton instance
export const userSettingsRepository = new UserSettingsRepository();
