import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp, getApps, getApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import { GoogleGenAI, Type } from '@google/genai';
import firebaseConfig from './firebase-applet-config.json' with { type: 'json' };
import {
  deactivateUserSubscription,
  deleteUserPushData,
  getUserPushStatusAndHistory,
  getVapidConfig,
  runPushSchedulerTick,
  sendTestNotificationForUser,
  startPushSchedulerLoop,
  syncUserPushState,
} from './src/server/pushScheduler.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Initialize Firebase Admin for ID token verification only (requires no IAM role)
const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication token is empty.' });
    return;
  }

  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.user = decoded;
    next();
  } catch (err) {
    console.error('Token verification failed:', err);
    res.status(401).json({ error: 'Invalid or expired authentication session.' });
  }
};

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.post('/api/ai/analyze', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { question, history, userContext } = req.body ?? {};
      if (typeof question !== 'string' || !question.trim() || question.length > 2000) {
        res.status(400).json({ error: 'Please provide a valid question (1–2000 characters).' });
        return;
      }

      const serializedContext = JSON.stringify(userContext ?? {});
      if (serializedContext.length > 180000) {
        res.status(400).json({ error: 'Context payload too large. Try narrowing the date range.' });
        return;
      }

      const ai = getGeminiClient();

      const safeHistory = Array.isArray(history)
        ? history
            .slice(-8)
            .filter(
              (m: unknown): m is { role: 'user' | 'assistant'; content: string } =>
                typeof m === 'object' &&
                m !== null &&
                ((m as { role?: string }).role === 'user' ||
                  (m as { role?: string }).role === 'assistant') &&
                typeof (m as { content?: string }).content === 'string'
            )
            .map((m) => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content.slice(0, 1200)}`)
            .join('\n')
        : '';

      const systemInstruction = `You are the LIFETRACK Personal Life Analyst.
You analyze the user's real, recorded personal data across the modules they explicitly permitted.

STRICT RULES:
1. NEVER invent, assume, or fabricate records, totals, meals, transactions, or dates that are not in the provided USER_DATA_JSON.
2. ALWAYS clearly separate your response into distinct sections:
   - **Recorded Facts**: Exact numbers, counts, dates, categories, and balances directly observed in USER_DATA_JSON. If a module has 0 entries or is disabled/excluded by the user's privacy settings, explicitly state that no recorded entries exist for it.
   - **Patterns & Observations**: Trends computed strictly from the recorded entries (e.g., top spending categories, meal frequency, sleep/hydration consistency, instalment progress).
   - **Estimates & Recommendations**: Clearly labeled projections, nutritional or budget estimates, and practical next steps tailored to their configured currency and targets.
3. Respect the user's configured currency symbol (e.g. GH₵), weekly income, payment day, weekly savings target, and recurring obligations.
4. Keep formatting crisp, structured, and easy to scan with bullet points and exact figures.`;

      const prompt = `USER_DATA_JSON:
${serializedContext}

${safeHistory ? `RECENT_CONVERSATION:\n${safeHistory}\n\n` : ''}USER_QUESTION:
${question.trim()}`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction,
        },
      });

      const answer = response.text?.trim();
      if (!answer) {
        res.status(502).json({ error: 'Assistant returned an empty response. Please try again.' });
        return;
      }

      res.json({
        answer,
        analyzedAt: new Date().toISOString(),
        model: 'gemini-4-hydrogen',
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          error: 'AI Assistant is not configured yet. Please add GEMINI_API_KEY in Settings > Secrets.',
        });
        return;
      }
      console.error('AI analyze error:', err);
      res.status(500).json({
        error: 'Unable to analyze your records right now. Please verify your Gemini API configuration and try again.',
      });
    }
  });

  app.post('/api/ai/estimate-nutrition', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const { items, mealType, notes } = req.body ?? {};
      if (typeof items !== 'string' || !items.trim() || items.length > 300) {
        res.status(400).json({ error: 'Please describe the food or drink items first.' });
        return;
      }

      const ai = getGeminiClient();

      const prompt = `Estimate reasonable nutritional values for this ${typeof mealType === 'string' ? mealType : 'meal'} (commonly eaten in Ghana/West Africa or globally depending on dish name):
Items: ${items.trim()}
${typeof notes === 'string' && notes.trim() ? `Notes/portion: ${notes.trim().slice(0, 200)}` : ''}
Return rounded non-negative integer estimates for calories, proteinG, carbsG, fatG, and a brief 1-sentence assumption note explaining portion assumptions.`;

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              estimatedCalories: { type: Type.INTEGER },
              proteinG: { type: Type.INTEGER },
              carbsG: { type: Type.INTEGER },
              fatG: { type: Type.INTEGER },
              assumptionNote: { type: Type.STRING },
            },
            required: ['estimatedCalories', 'proteinG', 'carbsG', 'fatG', 'assumptionNote'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        estimatedCalories: Math.max(0, Math.round(Number(parsed.estimatedCalories) || 0)),
        proteinG: Math.max(0, Math.round(Number(parsed.proteinG) || 0)),
        carbsG: Math.max(0, Math.round(Number(parsed.carbsG) || 0)),
        fatG: Math.max(0, Math.round(Number(parsed.fatG) || 0)),
        assumptionNote: String(parsed.assumptionNote || 'Approximate single serving estimate.'),
        isEstimate: true,
      });
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          error: 'GEMINI_API_KEY is missing in Settings > Secrets.',
        });
        return;
      }
      console.error('Nutrition estimate error:', err);
      res.status(500).json({ error: 'Could not estimate nutrition right now.' });
    }
  });

  // --- Web Push & Scheduled Daily Notifications API ---
  app.get('/api/push/vapid-public-key', (_req, res) => {
    try {
      const { publicKey } = getVapidConfig();
      res.json({ publicKey });
    } catch (err) {
      console.error('VAPID public key error:', err);
      res.status(500).json({ error: 'Unable to load Web Push public key.' });
    }
  });

  app.post('/api/push/sync', requireAuth, (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const { subscription, settings, customReminders, summarySnapshot } = req.body ?? {};
      const state = syncUserPushState(uid, {
        subscription,
        settings,
        customReminders,
        summarySnapshot,
      });
      res.json({
        ok: true,
        activeSubscriptions: state.subscriptions.filter((s) => s.active && !s.expired).length,
        expiredSubscriptions: state.subscriptions.filter((s) => s.expired),
      });
    } catch (err) {
      console.error('Push sync error:', err);
      res.status(400).json({ error: 'Unable to sync push notification preferences.' });
    }
  });

  app.post('/api/push/unsubscribe', requireAuth, (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const endpoint = typeof req.body?.endpoint === 'string' ? req.body.endpoint : undefined;
      deactivateUserSubscription(uid, endpoint);
      res.json({ ok: true });
    } catch (err) {
      console.error('Push unsubscribe error:', err);
      res.status(500).json({ error: 'Unable to deactivate push subscription.' });
    }
  });

  app.post('/api/push/delete-account', requireAuth, (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      deleteUserPushData(uid);
      res.json({ ok: true });
    } catch (err) {
      console.error('Push account purge error:', err);
      res.status(500).json({ error: 'Unable to purge notification data for this account.' });
    }
  });

  app.get('/api/push/history', requireAuth, (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const data = getUserPushStatusAndHistory(uid);
      res.json(data);
    } catch (err) {
      console.error('Push history error:', err);
      res.status(500).json({ error: 'Unable to load push delivery history.' });
    }
  });

  app.post('/api/push/test', requireAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const result = await sendTestNotificationForUser(uid);
      if (!result.ok) {
        res.status(400).json({
          ...result,
          error: result.reason || 'Test notification could not be delivered.',
        });
        return;
      }
      res.json(result);
    } catch (err) {
      console.error('Push test error:', err);
      res.status(500).json({ error: 'Failed to send test push notification.' });
    }
  });

  app.post('/api/push/cron-tick', async (req: Request, res: Response) => {
    const expectedSecret = process.env.CRON_SECRET?.trim();
    if (expectedSecret) {
      const provided = req.headers['x-cron-secret'] || req.headers.authorization?.replace(/^Bearer\s+/i, '');
      if (provided !== expectedSecret) {
        res.status(403).json({ error: 'Invalid cron secret.' });
        return;
      }
    }
    try {
      const result = await runPushSchedulerTick();
      res.json({ ok: true, ...result });
    } catch (err) {
      console.error('Manual cron-tick failed:', err);
      res.status(500).json({ error: 'Scheduler tick failed.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`LIFETRACK server running on http://0.0.0.0:${PORT}`);
    startPushSchedulerLoop();
  });
}

startServer().catch((err) => {
  console.error('Failed to start LIFETRACK server:', err);
  process.exit(1);
});
