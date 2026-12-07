import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  limit,
  serverTimestamp,
  writeBatch,
  increment,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { handleFirestoreError, OperationType } from '../lib/firestore-errors';
import {
  createDefaultNotificationSettings,
  CustomReminderRecord,
  DEFAULT_FINANCIAL_CONFIG,
  DEFAULT_PRIVACY_SETTINGS,
  FIELD_LIMITS,
  FoodLogRecord,
  GoalRecord,
  HealthLogRecord,
  HealthRoutineRecord,
  InventoryItemRecord,
  JournalEntryRecord,
  MealPhotoRecord,
  NotificationHistoryRecord,
  NotificationSettingsRecord,
  PrivacySettings,
  PushSubscriptionRecord,
  RecurringItemRecord,
  SavingsGoalRecord,
  ThemePreference,
  TransactionRecord,
  UserProfile,
} from '../types/lifetrack';
import {
  assertNonNegativeNumber,
  assertPositiveNumber,
  assertValidIsoDate,
  getTodayIso,
  isValidMealPhotoDataUrl,
  sanitizeBoundedText,
} from '../lib/validation';

function newDocId(prefix: string): string {
  const rand = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
    : `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${rand}`;
}

export async function fetchUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    const raw = snap.data() as UserProfile;
    return {
      ...raw,
      weeklySpendingLimit:
        typeof raw.weeklySpendingLimit === 'number'
          ? raw.weeklySpendingLimit
          : DEFAULT_FINANCIAL_CONFIG.weeklySpendingLimit,
      dailySpendingLimit:
        typeof raw.dailySpendingLimit === 'number'
          ? raw.dailySpendingLimit
          : DEFAULT_FINANCIAL_CONFIG.dailySpendingLimit,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function createInitialUserProfile(params: {
  uid: string;
  email: string;
  displayName: string;
  financialConfig: typeof DEFAULT_FINANCIAL_CONFIG;
  privacySettings: PrivacySettings;
  themePreference: ThemePreference;
  createDefaultRecurring: boolean;
}): Promise<UserProfile> {
  const { uid, email, displayName, financialConfig, privacySettings, themePreference, createDefaultRecurring } = params;
  const userRef = doc(db, 'users', uid);

  const profilePayload = {
    uid,
    displayName: sanitizeBoundedText(displayName || 'LIFETRACK User', FIELD_LIMITS.TITLE_MAX),
    email: sanitizeBoundedText(email, 200),
    currency: sanitizeBoundedText(financialConfig.currency || 'GH₵', 12),
    weeklyIncome: assertNonNegativeNumber(financialConfig.weeklyIncome, 'Weekly income'),
    paymentDay: financialConfig.paymentDay,
    weeklySavingsTarget: assertNonNegativeNumber(financialConfig.weeklySavingsTarget, 'Weekly savings target'),
    weeklySpendingLimit: assertNonNegativeNumber(
      financialConfig.weeklySpendingLimit ?? DEFAULT_FINANCIAL_CONFIG.weeklySpendingLimit,
      'Weekly spending limit'
    ),
    dailySpendingLimit: assertNonNegativeNumber(
      financialConfig.dailySpendingLimit ?? DEFAULT_FINANCIAL_CONFIG.dailySpendingLimit,
      'Daily spending limit'
    ),
    startingLocation: sanitizeBoundedText(financialConfig.startingLocation || 'Ghana', 120),
    startingBalance: Number.isFinite(financialConfig.startingBalance) ? financialConfig.startingBalance : 0,
    onboardingCompleted: true,
    privacySettings,
    themePreference,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    const batch = writeBatch(db);
    batch.set(userRef, profilePayload);

    if (createDefaultRecurring) {
      if (profilePayload.weeklyIncome > 0) {
        const incomeId = newDocId('rec');
        batch.set(doc(db, 'users', uid, 'recurring_items', incomeId), {
          userId: uid,
          title: 'Weekly Income Schedule',
          kind: 'income',
          amount: profilePayload.weeklyIncome,
          frequency: 'weekly',
          dueDay: profilePayload.paymentDay,
          totalOwed: 0,
          remainingBalance: 0,
          category: 'Salary / Income',
          active: true,
          lastPaidDate: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }

    await batch.commit();
    return {
      ...profilePayload,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}`);
  }
}

export async function updateUserFinancialSettings(
  uid: string,
  updates: Partial<
    Pick<
      UserProfile,
      | 'displayName'
      | 'currency'
      | 'weeklyIncome'
      | 'paymentDay'
      | 'weeklySavingsTarget'
      | 'weeklySpendingLimit'
      | 'dailySpendingLimit'
      | 'startingLocation'
      | 'startingBalance'
      | 'onboardingCompleted'
    >
  >
): Promise<void> {
  const path = `users/${uid}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (updates.displayName !== undefined) payload.displayName = sanitizeBoundedText(updates.displayName, 120);
    if (updates.currency !== undefined) payload.currency = sanitizeBoundedText(updates.currency, 12);
    if (updates.weeklyIncome !== undefined) payload.weeklyIncome = assertNonNegativeNumber(updates.weeklyIncome, 'Weekly income');
    if (updates.paymentDay !== undefined) payload.paymentDay = updates.paymentDay;
    if (updates.weeklySavingsTarget !== undefined) payload.weeklySavingsTarget = assertNonNegativeNumber(updates.weeklySavingsTarget, 'Weekly savings target');
    if (updates.weeklySpendingLimit !== undefined) payload.weeklySpendingLimit = assertNonNegativeNumber(updates.weeklySpendingLimit, 'Weekly spending limit');
    if (updates.dailySpendingLimit !== undefined) payload.dailySpendingLimit = assertNonNegativeNumber(updates.dailySpendingLimit, 'Daily spending limit');
    if (updates.startingLocation !== undefined) payload.startingLocation = sanitizeBoundedText(updates.startingLocation, 120);
    if (updates.startingBalance !== undefined) payload.startingBalance = Number.isFinite(updates.startingBalance) ? updates.startingBalance : 0;
    if (updates.onboardingCompleted !== undefined) payload.onboardingCompleted = Boolean(updates.onboardingCompleted);

    await updateDoc(doc(db, 'users', uid), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateUserPrivacySettings(uid: string, privacySettings: PrivacySettings): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      privacySettings: {
        ...privacySettings,
        aiAllowedModules: privacySettings.aiAllowedModules.slice(0, 10),
      },
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function updateUserThemePreference(uid: string, themePreference: ThemePreference): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      themePreference,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

// --- Generic bounded subcollection reader ---
async function listUserSubcollection<T>(
  uid: string,
  subcollection: string,
  orderField = 'createdAt',
  maxRows = 200
): Promise<T[]> {
  const path = `users/${uid}/${subcollection}`;
  try {
    const q = query(
      collection(db, 'users', uid, subcollection),
      where('userId', '==', uid),
      orderBy(orderField, 'desc'),
      limit(maxRows)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Record<string, unknown>) }) as T);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

// --- 1. FINANCE ---
export const listTransactions = (uid: string) =>
  listUserSubcollection<TransactionRecord>(uid, 'transactions', 'date', 250);

export async function createTransaction(
  uid: string,
  input: Omit<TransactionRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = newDocId('tx');
  const path = `users/${uid}/transactions/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'transactions', id), {
      userId: uid,
      type: input.type,
      amount: assertPositiveNumber(input.amount, 'Amount'),
      category: sanitizeBoundedText(input.category, FIELD_LIMITS.CATEGORY_MAX),
      description: sanitizeBoundedText(input.description, FIELD_LIMITS.DESCRIPTION_MAX),
      date: assertValidIsoDate(input.date, 'Transaction date'),
      paymentMethod: sanitizeBoundedText(input.paymentMethod || 'Mobile Money', FIELD_LIMITS.CATEGORY_MAX),
      recurringRuleId: input.recurringRuleId ? sanitizeBoundedText(input.recurringRuleId, 128) : '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateTransaction(
  uid: string,
  id: string,
  input: Partial<Omit<TransactionRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  const path = `users/${uid}/transactions/${id}`;
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (input.type !== undefined) payload.type = input.type;
    if (input.amount !== undefined) payload.amount = assertPositiveNumber(input.amount, 'Amount');
    if (input.category !== undefined) payload.category = sanitizeBoundedText(input.category, FIELD_LIMITS.CATEGORY_MAX);
    if (input.description !== undefined) payload.description = sanitizeBoundedText(input.description, FIELD_LIMITS.DESCRIPTION_MAX);
    if (input.date !== undefined) payload.date = assertValidIsoDate(input.date, 'Transaction date');
    if (input.paymentMethod !== undefined) payload.paymentMethod = sanitizeBoundedText(input.paymentMethod, FIELD_LIMITS.CATEGORY_MAX);
    await updateDoc(doc(db, 'users', uid, 'transactions', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteTransaction(uid: string, id: string): Promise<void> {
  const path = `users/${uid}/transactions/${id}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'transactions', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export const listSavingsGoals = (uid: string) =>
  listUserSubcollection<SavingsGoalRecord>(uid, 'savings_goals', 'createdAt', 100);

export async function createSavingsGoal(
  uid: string,
  input: Omit<SavingsGoalRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = newDocId('sav');
  const path = `users/${uid}/savings_goals/${id}`;
  try {
    await setDoc(doc(db, 'users', uid, 'savings_goals', id), {
      userId: uid,
      title: sanitizeBoundedText(input.title, FIELD_LIMITS.TITLE_MAX),
      targetAmount: assertPositiveNumber(input.targetAmount, 'Target amount'),
      currentAmount: assertNonNegativeNumber(input.currentAmount, 'Current amount'),
      deadline: input.deadline ? assertValidIsoDate(input.deadline, 'Deadline') : '',
      status: input.status,
      notes: sanitizeBoundedText(input.notes || '', FIELD_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function contributeToSavingsGoal(
  uid: string,
  goal: SavingsGoalRecord,
  contributionAmount: number
): Promise<void> {
  const amt = assertPositiveNumber(contributionAmount, 'Contribution');
  const newCurrent = Math.round((goal.currentAmount + amt) * 100) / 100;
  const newStatus = newCurrent >= goal.targetAmount ? 'completed' : 'active';
  const txId = newDocId('tx');

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', uid, 'savings_goals', goal.id), {
      currentAmount: newCurrent,
      status: newStatus,
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', uid, 'transactions', txId), {
      userId: uid,
      type: 'savings',
      amount: amt,
      category: 'Savings Contribution',
      description: `Savings transfer: ${goal.title}`,
      date: getTodayIso(),
      paymentMethod: 'Account Transfer',
      recurringRuleId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/savings_goals/${goal.id}`);
  }
}

export async function reopenSavingsGoal(uid: string, goalId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'savings_goals', goalId), {
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/savings_goals/${goalId}`);
  }
}

export async function deleteSavingsGoal(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'savings_goals', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/savings_goals/${id}`);
  }
}

export const listRecurringItems = (uid: string) =>
  listUserSubcollection<RecurringItemRecord>(uid, 'recurring_items', 'createdAt', 100);

export async function createRecurringItem(
  uid: string,
  input: Omit<RecurringItemRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = newDocId('rec');
  try {
    await setDoc(doc(db, 'users', uid, 'recurring_items', id), {
      userId: uid,
      title: sanitizeBoundedText(input.title, FIELD_LIMITS.TITLE_MAX),
      kind: input.kind,
      amount: assertPositiveNumber(input.amount, 'Amount'),
      frequency: input.frequency,
      dueDay: sanitizeBoundedText(input.dueDay, 40),
      totalOwed: assertNonNegativeNumber(input.totalOwed, 'Total owed'),
      remainingBalance: assertNonNegativeNumber(input.remainingBalance, 'Remaining balance'),
      category: sanitizeBoundedText(input.category, FIELD_LIMITS.CATEGORY_MAX),
      active: Boolean(input.active),
      lastPaidDate: input.lastPaidDate ? assertValidIsoDate(input.lastPaidDate, 'Last paid date') : '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/recurring_items/${id}`);
  }
}

export async function recordRecurringPayment(
  uid: string,
  item: RecurringItemRecord,
  customAmount?: number
): Promise<void> {
  const amount = assertPositiveNumber(customAmount ?? item.amount, 'Payment amount');
  const today = getTodayIso();
  const txId = newDocId('tx');
  const nextRemaining =
    item.kind === 'debt_instalment' && item.remainingBalance > 0
      ? Math.max(0, Math.round((item.remainingBalance - amount) * 100) / 100)
      : item.remainingBalance;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', uid, 'transactions', txId), {
      userId: uid,
      type: item.kind === 'income' ? 'income' : 'expense',
      amount,
      category: item.category,
      description: `${item.title}${item.kind === 'debt_instalment' ? ' (Instalment)' : ''}`,
      date: today,
      paymentMethod: 'Mobile Money',
      recurringRuleId: item.id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', uid, 'recurring_items', item.id), {
      remainingBalance: nextRemaining,
      lastPaidDate: today,
      active: item.kind === 'debt_instalment' && item.totalOwed > 0 && nextRemaining === 0 ? false : item.active,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/recurring_items/${item.id}`);
  }
}

export async function toggleRecurringActive(uid: string, item: RecurringItemRecord): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'recurring_items', item.id), {
      active: !item.active,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/recurring_items/${item.id}`);
  }
}

export async function deleteRecurringItem(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'recurring_items', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/recurring_items/${id}`);
  }
}

// --- 2. FOOD TRACKER ---
export const listFoodLogs = (uid: string) =>
  listUserSubcollection<FoodLogRecord>(uid, 'food_logs', 'date', 250);

export async function fetchMealPhoto(uid: string, photoId: string): Promise<MealPhotoRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'meal_photos', photoId));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<MealPhotoRecord, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}/meal_photos/${photoId}`);
  }
}

export async function createFoodLog(
  uid: string,
  input: Omit<FoodLogRecord, 'id' | 'userId' | 'hasPhoto' | 'photoId' | 'createdAt' | 'updatedAt'>,
  photoDataUrl?: string,
  alsoRecordExpense?: boolean
): Promise<string> {
  const foodId = newDocId('food');
  const hasPhoto = Boolean(photoDataUrl && isValidMealPhotoDataUrl(photoDataUrl));
  const photoId = hasPhoto ? newDocId('photo') : '';
  const cost = assertNonNegativeNumber(input.cost, 'Meal cost');
  const date = assertValidIsoDate(input.date, 'Meal date');

  try {
    const batch = writeBatch(db);
    const payload: Record<string, unknown> = {
      userId: uid,
      mealType: input.mealType,
      items: sanitizeBoundedText(input.items, FIELD_LIMITS.ITEMS_MAX),
      category: sanitizeBoundedText(input.category, FIELD_LIMITS.CATEGORY_MAX),
      cost,
      isNutritionEstimated: Boolean(input.isNutritionEstimated),
      date,
      time: sanitizeBoundedText(input.time || '', 10),
      notes: sanitizeBoundedText(input.notes || '', FIELD_LIMITS.NOTES_MAX),
      hasPhoto,
      photoId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (input.estimatedCalories !== undefined) payload.estimatedCalories = assertNonNegativeNumber(input.estimatedCalories, 'Calories', 20000);
    if (input.proteinG !== undefined) payload.proteinG = assertNonNegativeNumber(input.proteinG, 'Protein', 2000);
    if (input.carbsG !== undefined) payload.carbsG = assertNonNegativeNumber(input.carbsG, 'Carbs', 2000);
    if (input.fatG !== undefined) payload.fatG = assertNonNegativeNumber(input.fatG, 'Fat', 2000);

    batch.set(doc(db, 'users', uid, 'food_logs', foodId), payload);

    if (hasPhoto && photoDataUrl) {
      batch.set(doc(db, 'users', uid, 'meal_photos', photoId), {
        userId: uid,
        foodLogId: foodId,
        dataUrl: photoDataUrl,
        createdAt: serverTimestamp(),
      });
    }

    if (alsoRecordExpense && cost > 0) {
      const txId = newDocId('tx');
      batch.set(doc(db, 'users', uid, 'transactions', txId), {
        userId: uid,
        type: 'expense',
        amount: cost,
        category: 'Food & Drinks',
        description: `${input.mealType}: ${sanitizeBoundedText(input.items, 180)}`,
        date,
        paymentMethod: 'Cash / MoMo',
        recurringRuleId: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
    return foodId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/food_logs/${foodId}`);
  }
}

export async function deleteFoodLog(uid: string, food: FoodLogRecord): Promise<void> {
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'users', uid, 'food_logs', food.id));
    if (food.hasPhoto && food.photoId) {
      batch.delete(doc(db, 'users', uid, 'meal_photos', food.photoId));
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/food_logs/${food.id}`);
  }
}

// --- 3. HEALTH & ACTIVITY ---
export const listHealthLogs = (uid: string) =>
  listUserSubcollection<HealthLogRecord>(uid, 'health_logs', 'date', 180);

export const listHealthRoutines = (uid: string) =>
  listUserSubcollection<HealthRoutineRecord>(uid, 'health_routines', 'createdAt', 100);

export async function upsertDailyHealthLog(
  uid: string,
  existingId: string | null,
  input: Omit<HealthLogRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = existingId || newDocId('hlth');
  const payload = {
    userId: uid,
    date: assertValidIsoDate(input.date, 'Health log date'),
    waterMl: assertNonNegativeNumber(input.waterMl, 'Water (ml)', 25000),
    sleepHours: assertNonNegativeNumber(input.sleepHours, 'Sleep hours', 24),
    sleepQuality: input.sleepQuality,
    exerciseMinutes: assertNonNegativeNumber(input.exerciseMinutes, 'Exercise minutes', 1440),
    exerciseType: sanitizeBoundedText(input.exerciseType || '', 100),
    steps: assertNonNegativeNumber(input.steps, 'Steps', 200000),
    habitsCompleted: input.habitsCompleted.slice(0, FIELD_LIMITS.ARRAY_MAX).map((h) => sanitizeBoundedText(h, 80)),
    medicineTaken: input.medicineTaken.slice(0, FIELD_LIMITS.ARRAY_MAX).map((m) => sanitizeBoundedText(m, 80)),
    source: input.source,
    notes: sanitizeBoundedText(input.notes || '', FIELD_LIMITS.LONG_NOTES_MAX),
  };

  try {
    if (existingId) {
      await updateDoc(doc(db, 'users', uid, 'health_logs', existingId), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(doc(db, 'users', uid, 'health_logs', id), {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return id;
  } catch (err) {
    handleFirestoreError(err, existingId ? OperationType.UPDATE : OperationType.CREATE, `users/${uid}/health_logs/${id}`);
  }
}

export async function addWaterIncrement(uid: string, logId: string, deltaMl: number): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'health_logs', logId), {
      waterMl: increment(deltaMl),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/health_logs/${logId}`);
  }
}

export async function createHealthRoutine(
  uid: string,
  input: Omit<HealthRoutineRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = newDocId('rtn');
  try {
    await setDoc(doc(db, 'users', uid, 'health_routines', id), {
      userId: uid,
      title: sanitizeBoundedText(input.title, FIELD_LIMITS.TITLE_MAX),
      kind: input.kind,
      scheduleTime: sanitizeBoundedText(input.scheduleTime || '08:00', 10),
      dosageOrTarget: sanitizeBoundedText(input.dosageOrTarget || '', 80),
      reminderEnabled: Boolean(input.reminderEnabled),
      active: Boolean(input.active),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/health_routines/${id}`);
  }
}

export async function deleteHealthRoutine(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'health_routines', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/health_routines/${id}`);
  }
}

export async function deleteHealthLog(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'health_logs', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/health_logs/${id}`);
  }
}

// --- 4. PERSONAL INVENTORY ---
export const listInventoryItems = (uid: string) =>
  listUserSubcollection<InventoryItemRecord>(uid, 'inventory_items', 'purchaseDate', 200);

export async function createInventoryItem(
  uid: string,
  input: Omit<InventoryItemRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = newDocId('inv');
  try {
    await setDoc(doc(db, 'users', uid, 'inventory_items', id), {
      userId: uid,
      name: sanitizeBoundedText(input.name, FIELD_LIMITS.TITLE_MAX),
      category: sanitizeBoundedText(input.category, FIELD_LIMITS.CATEGORY_MAX),
      purchaseDate: assertValidIsoDate(input.purchaseDate, 'Purchase date'),
      purchasePrice: assertNonNegativeNumber(input.purchasePrice, 'Purchase price'),
      vendor: sanitizeBoundedText(input.vendor || '', 120),
      warrantyExpiry: input.warrantyExpiry ? assertValidIsoDate(input.warrantyExpiry, 'Warranty expiry') : '',
      maintenanceIntervalDays: assertNonNegativeNumber(input.maintenanceIntervalDays ?? 0, 'Maintenance interval', 3650),
      nextMaintenanceDate: input.nextMaintenanceDate ? assertValidIsoDate(input.nextMaintenanceDate, 'Next maintenance date') : '',
      serialNumber: sanitizeBoundedText(input.serialNumber || '', 100),
      condition: input.condition,
      notes: sanitizeBoundedText(input.notes || '', FIELD_LIMITS.LONG_NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/inventory_items/${id}`);
  }
}

export async function updateInventoryItem(
  uid: string,
  id: string,
  input: Partial<Omit<InventoryItemRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>>
): Promise<void> {
  try {
    const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (input.name !== undefined) payload.name = sanitizeBoundedText(input.name, FIELD_LIMITS.TITLE_MAX);
    if (input.category !== undefined) payload.category = sanitizeBoundedText(input.category, FIELD_LIMITS.CATEGORY_MAX);
    if (input.purchaseDate !== undefined) payload.purchaseDate = assertValidIsoDate(input.purchaseDate, 'Purchase date');
    if (input.purchasePrice !== undefined) payload.purchasePrice = assertNonNegativeNumber(input.purchasePrice, 'Purchase price');
    if (input.vendor !== undefined) payload.vendor = sanitizeBoundedText(input.vendor, 120);
    if (input.warrantyExpiry !== undefined) payload.warrantyExpiry = input.warrantyExpiry ? assertValidIsoDate(input.warrantyExpiry, 'Warranty expiry') : '';
    if (input.nextMaintenanceDate !== undefined) payload.nextMaintenanceDate = input.nextMaintenanceDate ? assertValidIsoDate(input.nextMaintenanceDate, 'Next maintenance date') : '';
    if (input.condition !== undefined) payload.condition = input.condition;
    if (input.notes !== undefined) payload.notes = sanitizeBoundedText(input.notes, FIELD_LIMITS.LONG_NOTES_MAX);
    await updateDoc(doc(db, 'users', uid, 'inventory_items', id), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/inventory_items/${id}`);
  }
}

export async function deleteInventoryItem(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'inventory_items', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/inventory_items/${id}`);
  }
}

// --- 5. LOCATION & DAILY JOURNAL ---
export const listJournalEntries = (uid: string) =>
  listUserSubcollection<JournalEntryRecord>(uid, 'journal_entries', 'date', 200);

export async function createJournalEntry(
  uid: string,
  input: Omit<JournalEntryRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = newDocId('jrn');
  try {
    const payload: Record<string, unknown> = {
      userId: uid,
      date: assertValidIsoDate(input.date, 'Entry date'),
      title: sanitizeBoundedText(input.title, FIELD_LIMITS.JOURNAL_TITLE_MAX),
      notes: sanitizeBoundedText(input.notes, FIELD_LIMITS.JOURNAL_NOTES_MAX),
      activities: sanitizeBoundedText(input.activities || '', 500),
      mood: input.mood,
      placeName: sanitizeBoundedText(input.placeName || '', 160),
      locationCapturedWithConsent: Boolean(input.locationCapturedWithConsent),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (
      input.locationCapturedWithConsent &&
      typeof input.latitude === 'number' &&
      typeof input.longitude === 'number'
    ) {
      payload.latitude = input.latitude;
      payload.longitude = input.longitude;
    }

    await setDoc(doc(db, 'users', uid, 'journal_entries', id), payload);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/journal_entries/${id}`);
  }
}

export async function deleteJournalEntry(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'journal_entries', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/journal_entries/${id}`);
  }
}

// --- 6. GOALS & PLANNING ---
export const listGoals = (uid: string) =>
  listUserSubcollection<GoalRecord>(uid, 'goals', 'dueDate', 150);

export async function createGoal(
  uid: string,
  input: Omit<GoalRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = newDocId('gol');
  try {
    await setDoc(doc(db, 'users', uid, 'goals', id), {
      userId: uid,
      title: sanitizeBoundedText(input.title, FIELD_LIMITS.GOAL_TITLE_MAX),
      timeframe: input.timeframe,
      category: sanitizeBoundedText(input.category, FIELD_LIMITS.CATEGORY_MAX),
      targetValue: assertPositiveNumber(input.targetValue, 'Target value'),
      currentValue: assertNonNegativeNumber(input.currentValue, 'Current value'),
      unit: sanitizeBoundedText(input.unit || 'units', 30),
      dueDate: assertValidIsoDate(input.dueDate, 'Due date'),
      reminderTime: sanitizeBoundedText(input.reminderTime || '', 10),
      reminderEnabled: Boolean(input.reminderEnabled),
      status: input.status,
      notes: sanitizeBoundedText(input.notes || '', FIELD_LIMITS.NOTES_MAX),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/goals/${id}`);
  }
}

export async function updateGoalProgress(
  uid: string,
  goal: GoalRecord,
  nextValue: number
): Promise<void> {
  const clamped = assertNonNegativeNumber(nextValue, 'Current progress');
  const nextStatus = clamped >= goal.targetValue ? 'completed' : 'active';
  try {
    await updateDoc(doc(db, 'users', uid, 'goals', goal.id), {
      currentValue: clamped,
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/goals/${goal.id}`);
  }
}

export async function reopenGoal(uid: string, goalId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'goals', goalId), {
      status: 'active',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/goals/${goalId}`);
  }
}

export async function deleteGoal(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'goals', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/goals/${id}`);
  }
}

// --- 7. PUSH NOTIFICATIONS, REMINDERS & DELIVERY HISTORY ---
export async function getNotificationSettings(uid: string): Promise<NotificationSettingsRecord> {
  const path = `users/${uid}/notification_settings/config`;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'notification_settings', 'config'));
    if (!snap.exists()) {
      return createDefaultNotificationSettings(uid);
    }
    return { id: snap.id, ...(snap.data() as Omit<NotificationSettingsRecord, 'id'>) };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function saveNotificationSettings(
  uid: string,
  settings: Omit<NotificationSettingsRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<NotificationSettingsRecord> {
  const path = `users/${uid}/notification_settings/config`;
  const ref = doc(db, 'users', uid, 'notification_settings', 'config');
  try {
    const existing = await getDoc(ref);
    const payload = {
      userId: uid,
      enabled: Boolean(settings.enabled),
      timezone: sanitizeBoundedText(settings.timezone || 'Africa/Accra', 80),
      dailySummaryTime: /^\d{2}:\d{2}$/.test(settings.dailySummaryTime) ? settings.dailySummaryTime : '07:00',
      permissionStatus: settings.permissionStatus,
      onboardingDismissed: Boolean(settings.onboardingDismissed),
      categories: {
        morningSummary: Boolean(settings.categories.morningSummary),
        meal: Boolean(settings.categories.meal),
        water: Boolean(settings.categories.water),
        expense: Boolean(settings.categories.expense),
        savings: Boolean(settings.categories.savings),
        goal: Boolean(settings.categories.goal),
      },
      categoryTimes: {
        mealBreakfast: settings.categoryTimes.mealBreakfast || '08:30',
        mealLunch: settings.categoryTimes.mealLunch || '13:00',
        mealDinner: settings.categoryTimes.mealDinner || '19:00',
        waterMorning: settings.categoryTimes.waterMorning || '10:30',
        waterAfternoon: settings.categoryTimes.waterAfternoon || '15:30',
        expenseTime: settings.categoryTimes.expenseTime || '20:30',
        savingsTime: settings.categoryTimes.savingsTime || '18:00',
        goalTime: settings.categoryTimes.goalTime || '19:30',
      },
    };
    if (existing.exists()) {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return { id: 'config', ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

function stableEndpointDocId(endpoint: string): string {
  let hash = 0;
  for (let i = 0; i < endpoint.length; i += 1) {
    hash = (hash * 31 + endpoint.charCodeAt(i)) >>> 0;
  }
  return `sub_${hash.toString(36)}`;
}

export async function listPushSubscriptions(uid: string): Promise<PushSubscriptionRecord[]> {
  try {
    const q = query(
      collection(db, 'users', uid, 'push_subscriptions'),
      where('userId', '==', uid),
      limit(20)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PushSubscriptionRecord, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, `users/${uid}/push_subscriptions`);
  }
}

export async function upsertPushSubscription(
  uid: string,
  sub: {
    endpoint: string;
    p256dh: string;
    auth: string;
    timezone: string;
    userAgent?: string;
    active: boolean;
    expired: boolean;
  }
): Promise<PushSubscriptionRecord> {
  const id = stableEndpointDocId(sub.endpoint);
  const path = `users/${uid}/push_subscriptions/${id}`;
  const ref = doc(db, 'users', uid, 'push_subscriptions', id);
  try {
    const existing = await getDoc(ref);
    const payload = {
      userId: uid,
      endpoint: sanitizeBoundedText(sub.endpoint, 2048),
      p256dh: sanitizeBoundedText(sub.p256dh, 512),
      auth: sanitizeBoundedText(sub.auth, 256),
      timezone: sanitizeBoundedText(sub.timezone || 'Africa/Accra', 80),
      userAgent: sanitizeBoundedText(sub.userAgent || '', 300),
      active: Boolean(sub.active),
      expired: Boolean(sub.expired),
    };
    if (existing.exists()) {
      await updateDoc(ref, { ...payload, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return { id, ...payload };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function markPushSubscriptionsExpired(uid: string, expiredEndpoints: string[]): Promise<void> {
  if (expiredEndpoints.length === 0) return;
  try {
    const subs = await listPushSubscriptions(uid);
    for (const s of subs) {
      if (expiredEndpoints.includes(s.endpoint) && !s.expired) {
        await updateDoc(doc(db, 'users', uid, 'push_subscriptions', s.id), {
          active: false,
          expired: true,
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/push_subscriptions`);
  }
}

export async function listCustomReminders(uid: string): Promise<CustomReminderRecord[]> {
  return listUserSubcollection<CustomReminderRecord>(uid, 'custom_reminders', 'time', 50);
}

export async function createCustomReminder(
  uid: string,
  input: Omit<CustomReminderRecord, 'id' | 'userId' | 'createdAt' | 'updatedAt'>
): Promise<string> {
  const id = newDocId('rem');
  try {
    await setDoc(doc(db, 'users', uid, 'custom_reminders', id), {
      userId: uid,
      title: sanitizeBoundedText(input.title, FIELD_LIMITS.TITLE_MAX),
      message: sanitizeBoundedText(input.message, FIELD_LIMITS.DESCRIPTION_MAX),
      time: /^\d{2}:\d{2}$/.test(input.time) ? input.time : '09:00',
      daysOfWeek: input.daysOfWeek.slice(0, 7).map((d) => sanitizeBoundedText(d, 16)),
      category: sanitizeBoundedText(input.category || 'Custom', FIELD_LIMITS.CATEGORY_MAX),
      active: Boolean(input.active),
      lastSentDate: input.lastSentDate ? sanitizeBoundedText(input.lastSentDate, 10) : '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `users/${uid}/custom_reminders/${id}`);
  }
}

export async function toggleCustomReminder(uid: string, id: string, active: boolean): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid, 'custom_reminders', id), {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}/custom_reminders/${id}`);
  }
}

export async function deleteCustomReminder(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'custom_reminders', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/custom_reminders/${id}`);
  }
}

export async function listNotificationHistory(uid: string): Promise<NotificationHistoryRecord[]> {
  return listUserSubcollection<NotificationHistoryRecord>(uid, 'notification_history', 'sentAtIso', 200);
}

export async function saveNotificationHistoryEntry(
  uid: string,
  entry: Omit<NotificationHistoryRecord, 'userId' | 'createdAt'>
): Promise<void> {
  const safeId = entry.id.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 120) || newDocId('nlog');
  const path = `users/${uid}/notification_history/${safeId}`;
  const ref = doc(db, 'users', uid, 'notification_history', safeId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) return; // Avoid duplicates in history
    await setDoc(ref, {
      userId: uid,
      title: sanitizeBoundedText(entry.title, 160),
      body: sanitizeBoundedText(entry.body, 500),
      category: sanitizeBoundedText(entry.category || 'General', 60),
      channel: entry.channel,
      status: entry.status,
      dedupKey: sanitizeBoundedText(entry.dedupKey, 180),
      localDate: /^\d{4}-\d{2}-\d{2}$/.test(entry.localDate) ? entry.localDate : getTodayIso(),
      sentAtIso: sanitizeBoundedText(entry.sentAtIso || new Date().toISOString(), 40),
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function deleteNotificationHistoryEntry(uid: string, id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'users', uid, 'notification_history', id));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}/notification_history/${id}`);
  }
}

const USER_SUBCOLLECTIONS = [
  'transactions',
  'savings_goals',
  'recurring_items',
  'food_logs',
  'meal_photos',
  'health_logs',
  'health_routines',
  'inventory_items',
  'journal_entries',
  'goals',
  'push_subscriptions',
  'notification_settings',
  'custom_reminders',
  'notification_history',
] as const;

export async function deleteAllUserData(uid: string): Promise<void> {
  for (const sub of USER_SUBCOLLECTIONS) {
    const path = `users/${uid}/${sub}`;
    try {
      while (true) {
        const q = query(
          collection(db, 'users', uid, sub),
          where('userId', '==', uid),
          limit(200)
        );
        const snap = await getDocs(q);
        if (snap.empty) break;
        const batch = writeBatch(db);
        snap.docs.forEach((d) => batch.delete(d.ref));
        await batch.commit();
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, path);
    }
  }

  try {
    await deleteDoc(doc(db, 'users', uid));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `users/${uid}`);
  }
}

export { DEFAULT_PRIVACY_SETTINGS };
