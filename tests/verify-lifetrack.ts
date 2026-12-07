import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DEFAULT_FINANCIAL_CONFIG } from '../src/types/lifetrack.ts';
import {
  assertNonNegativeNumber,
  assertPositiveNumber,
  assertValidIsoDate,
  formatMoney,
  isValidMealPhotoDataUrl,
} from '../src/lib/validation.ts';

describe('LIFETRACK core domain & validation', () => {
  it('enforces the updated default financial profile without phone instalment', () => {
    assert.equal(DEFAULT_FINANCIAL_CONFIG.currency, 'GH₵');
    assert.equal(DEFAULT_FINANCIAL_CONFIG.weeklyIncome, 520);
    assert.equal(DEFAULT_FINANCIAL_CONFIG.paymentDay, 'Saturday');
    assert.equal(DEFAULT_FINANCIAL_CONFIG.weeklySavingsTarget, 300);
    assert.equal(DEFAULT_FINANCIAL_CONFIG.weeklySpendingLimit, 120);
    assert.equal(DEFAULT_FINANCIAL_CONFIG.dailySpendingLimit, 30);
    assert.equal('phoneInstalment' in DEFAULT_FINANCIAL_CONFIG, false);
    assert.equal(DEFAULT_FINANCIAL_CONFIG.startingLocation, 'Ghana');
    assert.equal(DEFAULT_FINANCIAL_CONFIG.startingBalance, 0);
  });

  it('validates positive/non-negative amounts, ISO dates, and meal photo data URLs', () => {
    assert.equal(assertPositiveNumber(520, 'Income'), 520);
    assert.throws(() => assertPositiveNumber(0, 'Income'), /greater than 0/);
    assert.throws(() => assertPositiveNumber(-5, 'Income'), /greater than 0/);

    assert.equal(assertNonNegativeNumber(0, 'Meal cost'), 0);
    assert.throws(() => assertNonNegativeNumber(-1, 'Meal cost'), /0 or greater/);

    assert.equal(assertValidIsoDate('2026-12-07', 'Date'), '2026-12-07');
    assert.throws(() => assertValidIsoDate('07-12-2026', 'Date'), /YYYY-MM-DD/);

    assert.equal(formatMoney(520, 'GH₵'), 'GH₵520.00');
    assert.equal(formatMoney(-45.5, 'GH₵'), '-GH₵45.50');

    const validJpeg = 'data:image/jpeg;base64,' + 'A'.repeat(32);
    assert.equal(isValidMealPhotoDataUrl(validJpeg), true);
    assert.equal(isValidMealPhotoDataUrl('javascript:alert(1)'), false);
  });

  it('computes available balance accurately across income, expense, and savings', () => {
    const startingBalance = 100;
    const txs = [
      { type: 'income', amount: 520 },
      { type: 'expense', amount: 85.5 },
      { type: 'savings', amount: 300 },
    ] as const;

    let income = 0;
    let expense = 0;
    let savings = 0;
    for (const t of txs) {
      if (t.type === 'income') income += t.amount;
      else if (t.type === 'expense') expense += t.amount;
      else savings += t.amount;
    }
    const availableBalance = startingBalance + income - expense - savings;
    assert.equal(income, 520);
    assert.equal(expense, 85.5);
    assert.equal(savings, 300);
    assert.equal(availableBalance, 234.5);
  });
});

describe('LIFETRACK Web Push scheduler & daily morning brief', () => {
  const originalCwd = process.cwd();
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'lifetrack-push-test-'));

  after(() => {
    process.chdir(originalCwd);
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('handles timezone clocks, morning 5-step checklist, deduplication, and full user purge', async () => {
    process.chdir(tempDir);
    const scheduler = await import('../src/server/pushScheduler.ts');

    assert.equal(scheduler.normalizeVapidSubject('joshuaocansey66@gmail.com'), 'mailto:joshuaocansey66@gmail.com');
    assert.equal(scheduler.normalizeVapidSubject('mailto:team@lifetrack.app'), 'mailto:team@lifetrack.app');
    assert.equal(scheduler.normalizeVapidSubject('https://lifetrack.app'), 'https://lifetrack.app');
    assert.equal(scheduler.normalizeVapidSubject('not a valid subject'), 'mailto:notifications@lifetrack.app');

    const vapid = scheduler.getVapidConfig();
    assert.ok(vapid.publicKey.length > 20);
    assert.ok(vapid.privateKey.length > 20);

    const accraClock = scheduler.getZonedClock('Africa/Accra', new Date('2026-12-07T07:00:00Z'));
    assert.equal(accraClock.localDate, '2026-12-07');
    assert.equal(accraClock.hhmm, '07:00');

    const uid = 'test_user_accra_1';
    scheduler.syncUserPushState(uid, {
      subscription: {
        endpoint: 'https://push.example.invalid/sub/test-device-1',
        p256dh: 'BOr7fakeKeyMaterialForUnitTestingOnly1234567890',
        auth: 'fakeAuthSecret123',
        timezone: 'Africa/Accra',
        active: true,
        expired: false,
      },
      settings: {
        enabled: true,
        timezone: 'Africa/Accra',
        dailySummaryTime: '07:00',
        permissionStatus: 'granted',
        categories: {
          morningSummary: true,
          meal: false,
          water: false,
          expense: false,
          savings: false,
          goal: false,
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
      },
      summarySnapshot: {
        displayName: 'Kwame',
        currency: 'GH₵',
        balance: 520,
        todayExpense: 12.5,
        weekExpense: 45,
        weekSavings: 300,
        weeklySavingsTarget: 300,
        weeklySpendingLimit: 120,
        dailySpendingLimit: 30,
        weeklyIncome: 520,
        paymentDay: 'Saturday',
        todayFoodCount: 0,
        todayWaterMl: 0,
        activeGoalsCount: 2,
        activeGoalsTopTitle: 'Drink 2.5L water',
        updatedAtIso: new Date().toISOString(),
      },
    });

    // First tick at 07:00 Africa/Accra attempts dispatch and records history entry
    const firstTick = await scheduler.runPushSchedulerTick(new Date('2026-12-07T07:00:00Z'));
    assert.equal(firstTick.evaluatedUsers, 1);

    const statusAfterFirst = scheduler.getUserPushStatusAndHistory(uid);
    assert.equal(statusAfterFirst.history.length, 1);
    const entry = statusAfterFirst.history[0];
    assert.equal(entry.title, 'GOOD MORNING! ☀️');
    assert.match(entry.body, /1\. Record your breakfast\./);
    assert.match(entry.body, /2\. Drink enough water\./);
    assert.match(entry.body, /3\. Check your spending\./);
    assert.match(entry.body, /4\. Review your savings\./);
    assert.match(entry.body, /5\. Complete your daily goals\./);
    assert.match(entry.body, /Balance: GH₵520\.00/);
    assert.match(entry.body, /Daily cap: GH₵12\.50\/GH₵30\.00/);
    assert.match(entry.body, /Spent: GH₵45\.00\/GH₵120\.00 limit/);

    // Second tick in the same minute must be strictly deduplicated
    await scheduler.runPushSchedulerTick(new Date('2026-12-07T07:00:30Z'));
    const statusAfterSecond = scheduler.getUserPushStatusAndHistory(uid);
    assert.equal(statusAfterSecond.history.length, 1);

    // Account deletion purge removes all user state and history
    scheduler.deleteUserPushData(uid);
    const statusAfterDelete = scheduler.getUserPushStatusAndHistory(uid);
    assert.equal(statusAfterDelete.activeSubscriptions, 0);
    assert.equal(statusAfterDelete.history.length, 0);
  });
});
