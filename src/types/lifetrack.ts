export type PaymentDay =
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday'
  | 'Sunday';

export type ThemePreference = 'light' | 'dark' | 'system';

export type ModuleId =
  | 'overview'
  | 'finance'
  | 'food'
  | 'health'
  | 'inventory'
  | 'journal'
  | 'goals'
  | 'assistant'
  | 'notifications'
  | 'settings';

export interface PrivacySettings {
  trackFinance: boolean;
  trackFood: boolean;
  trackHealth: boolean;
  trackInventory: boolean;
  trackJournal: boolean;
  locationTrackingEnabled: boolean;
  aiAssistantEnabled: boolean;
  aiAllowedModules: string[];
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  currency: string;
  weeklyIncome: number;
  paymentDay: PaymentDay;
  weeklySavingsTarget: number;
  weeklySpendingLimit: number;
  dailySpendingLimit: number;
  startingLocation: string;
  startingBalance: number;
  onboardingCompleted: boolean;
  privacySettings: PrivacySettings;
  themePreference: ThemePreference;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TransactionType = 'income' | 'expense' | 'savings';

export interface TransactionRecord {
  id: string;
  userId: string;
  type: TransactionType;
  amount: number;
  category: string;
  description: string;
  date: string;
  paymentMethod: string;
  recurringRuleId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type GoalStatus = 'active' | 'completed' | 'paused';

export interface SavingsGoalRecord {
  id: string;
  userId: string;
  title: string;
  targetAmount: number;
  currentAmount: number;
  deadline?: string;
  status: GoalStatus;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type RecurringKind = 'bill' | 'income' | 'debt_instalment';
export type RecurringFrequency = 'daily' | 'weekly' | 'monthly';

export interface RecurringItemRecord {
  id: string;
  userId: string;
  title: string;
  kind: RecurringKind;
  amount: number;
  frequency: RecurringFrequency;
  dueDay: string;
  totalOwed: number;
  remainingBalance: number;
  category: string;
  active: boolean;
  lastPaidDate?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack' | 'drink';

export interface FoodLogRecord {
  id: string;
  userId: string;
  mealType: MealType;
  items: string;
  category: string;
  cost: number;
  estimatedCalories?: number;
  proteinG?: number;
  carbsG?: number;
  fatG?: number;
  isNutritionEstimated: boolean;
  date: string;
  time: string;
  notes?: string;
  hasPhoto: boolean;
  photoId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MealPhotoRecord {
  id: string;
  userId: string;
  foodLogId: string;
  dataUrl: string;
  createdAt?: unknown;
}

export type SleepQuality = 'poor' | 'fair' | 'good' | 'excellent';

export interface HealthLogRecord {
  id: string;
  userId: string;
  date: string;
  waterMl: number;
  sleepHours: number;
  sleepQuality: SleepQuality;
  exerciseMinutes: number;
  exerciseType?: string;
  steps: number;
  habitsCompleted: string[];
  medicineTaken: string[];
  source: 'manual' | 'imported_csv';
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface HealthRoutineRecord {
  id: string;
  userId: string;
  title: string;
  kind: 'habit' | 'medicine';
  scheduleTime: string;
  dosageOrTarget?: string;
  reminderEnabled: boolean;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type ItemCondition = 'new' | 'good' | 'fair' | 'needs_repair';

export interface InventoryItemRecord {
  id: string;
  userId: string;
  name: string;
  category: string;
  purchaseDate: string;
  purchasePrice: number;
  vendor?: string;
  warrantyExpiry?: string;
  maintenanceIntervalDays?: number;
  nextMaintenanceDate?: string;
  serialNumber?: string;
  condition: ItemCondition;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type JournalMood = 'energized' | 'calm' | 'focused' | 'tired' | 'stressed' | 'neutral';

export interface JournalEntryRecord {
  id: string;
  userId: string;
  date: string;
  title: string;
  notes: string;
  activities?: string;
  mood: JournalMood;
  placeName?: string;
  latitude?: number;
  longitude?: number;
  locationCapturedWithConsent: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type GoalTimeframe = 'daily' | 'weekly' | 'monthly';

export interface GoalRecord {
  id: string;
  userId: string;
  title: string;
  timeframe: GoalTimeframe;
  category: string;
  targetValue: number;
  currentValue: number;
  unit: string;
  dueDate: string;
  reminderTime?: string;
  reminderEnabled: boolean;
  status: GoalStatus;
  notes?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type NotificationPermissionState = 'default' | 'granted' | 'denied' | 'unsupported';

export type NotificationCategoryKey =
  | 'morningSummary'
  | 'meal'
  | 'water'
  | 'expense'
  | 'savings'
  | 'goal';

export interface NotificationCategoryToggles {
  morningSummary: boolean;
  meal: boolean;
  water: boolean;
  expense: boolean;
  savings: boolean;
  goal: boolean;
}

export interface NotificationCategoryTimes {
  mealBreakfast: string;
  mealLunch: string;
  mealDinner: string;
  waterMorning: string;
  waterAfternoon: string;
  expenseTime: string;
  savingsTime: string;
  goalTime: string;
}

export interface NotificationSettingsRecord {
  id?: string;
  userId: string;
  enabled: boolean;
  timezone: string;
  dailySummaryTime: string;
  permissionStatus: NotificationPermissionState;
  onboardingDismissed: boolean;
  categories: NotificationCategoryToggles;
  categoryTimes: NotificationCategoryTimes;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PushSubscriptionRecord {
  id: string;
  userId: string;
  endpoint: string;
  p256dh: string;
  auth: string;
  timezone: string;
  userAgent?: string;
  active: boolean;
  expired: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomReminderRecord {
  id: string;
  userId: string;
  title: string;
  message: string;
  time: string;
  daysOfWeek: string[];
  category: string;
  active: boolean;
  lastSentDate?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type NotificationChannel = 'scheduled' | 'test' | 'custom';
export type NotificationDeliveryStatus = 'sent' | 'failed' | 'expired';

export interface NotificationHistoryRecord {
  id: string;
  userId: string;
  title: string;
  body: string;
  category: string;
  channel: NotificationChannel;
  status: NotificationDeliveryStatus;
  dedupKey: string;
  localDate: string;
  sentAtIso: string;
  createdAt?: unknown;
}

export function getBrowserTimezone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Accra';
  } catch {
    return 'Africa/Accra';
  }
}

export function createDefaultNotificationSettings(userId: string): NotificationSettingsRecord {
  return {
    userId,
    enabled: false,
    timezone: getBrowserTimezone(),
    dailySummaryTime: '07:00',
    permissionStatus:
      typeof Notification !== 'undefined' ? (Notification.permission as NotificationPermissionState) : 'unsupported',
    onboardingDismissed: false,
    categories: {
      morningSummary: true,
      meal: true,
      water: true,
      expense: true,
      savings: true,
      goal: true,
    },
    categoryTimes: {
      mealBreakfast: '08:30',
      mealLunch: '13:00',
      mealDinner: '19:00',
      waterMorning: '10:30',
      waterAfternoon: '15:30',
      expenseTime: '20:30',
      savingsTime: '18:00',
      goalTime: '19:30',
    },
  };
}

export const DEFAULT_FINANCIAL_CONFIG = {
  currency: 'GH₵',
  weeklyIncome: 520,
  paymentDay: 'Saturday' as PaymentDay,
  weeklySavingsTarget: 300,
  weeklySpendingLimit: 120,
  dailySpendingLimit: 30,
  startingLocation: 'Ghana',
  startingBalance: 0,
};

export const DEFAULT_PRIVACY_SETTINGS: PrivacySettings = {
  trackFinance: true,
  trackFood: true,
  trackHealth: true,
  trackInventory: true,
  trackJournal: true,
  locationTrackingEnabled: false,
  aiAssistantEnabled: true,
  aiAllowedModules: ['finance', 'food', 'health', 'inventory', 'journal', 'goals'],
};

export const FIELD_LIMITS = {
  ID_MAX: 128,
  TITLE_MAX: 120,
  GOAL_TITLE_MAX: 140,
  JOURNAL_TITLE_MAX: 160,
  DESCRIPTION_MAX: 240,
  ITEMS_MAX: 300,
  CATEGORY_MAX: 60,
  NOTES_MAX: 400,
  LONG_NOTES_MAX: 500,
  JOURNAL_NOTES_MAX: 4000,
  ARRAY_MAX: 20,
  PHOTO_DATAURL_MAX: 220000,
} as const;
