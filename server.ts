import express from 'express';
import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT || 3000);

// Free-Tier survival model routing (override via env vars if needed)
const MODEL_LITE = process.env.MODEL_LITE?.trim() || 'gemini-3.5-flash-lite';
const MODEL_DEEP = process.env.MODEL_DEEP?.trim() || 'gemini-helium';

app.use(express.json({ limit: '10mb' }));

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function parseJsonSafely<T = any>(raw?: string): T | null {
  if (!raw) return null;
  const cleaned = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

type GeminiStatusState = {
  ok: boolean;
  code?: 'NOT_CONFIGURED' | 'RATE_LIMITED' | 'UPSTREAM_ERROR';
  status?: number;
  reason?: string;
  retryAfter?: string;
  checkedAt?: string;
};

const modelHealth = new Map<string, GeminiStatusState>();

function getModelHealth(model: string): GeminiStatusState {
  return modelHealth.get(model) || { ok: true };
}

function recordModelSuccess(model: string) {
  modelHealth.set(model, {
    ok: true,
    checkedAt: new Date().toISOString(),
  });
}

function classifyGeminiError(
  err: any,
  model: string
): {
  httpStatus: number;
  code: 'RATE_LIMITED' | 'UPSTREAM_ERROR';
  reason: string;
  retryAfter?: string;
} {
  const rawMessage = String(err?.message || err || 'Unknown upstream error');
  const statusFromErr = Number(err?.status || err?.statusCode || err?.error?.code || 0);
  const isRateLimited =
    statusFromErr === 429 ||
    /\b429\b|rate\s*limit|quota|resource_exhausted|too many requests/i.test(rawMessage);
  const retryMatch = rawMessage.match(/retry in\s+([0-9a-z\s.]+?)(?:\s+or\b|[.,]|$)/i);
  const retryAfter = retryMatch ? retryMatch[1].trim() : undefined;

  if (isRateLimited) {
    const cleanReason = retryAfter
      ? `HTTP 429: Free Tier quota exceeded for ${model} (retry in ${retryAfter})`
      : `HTTP 429: Rate limit / quota exceeded for ${model}`;
    return { httpStatus: 429, code: 'RATE_LIMITED', reason: cleanReason, retryAfter };
  }

  const isUnavailable = statusFromErr === 503 || /\b503\b|unavailable|overloaded/i.test(rawMessage);
  if (isUnavailable) {
    return {
      httpStatus: 503,
      code: 'UPSTREAM_ERROR',
      reason: `HTTP 503: ${model} temporarily unavailable`,
    };
  }

  return {
    httpStatus: statusFromErr >= 400 && statusFromErr < 600 ? statusFromErr : 502,
    code: 'UPSTREAM_ERROR',
    reason: rawMessage.slice(0, 260),
  };
}

function recordModelError(model: string, err: any) {
  const info = classifyGeminiError(err, model);
  modelHealth.set(model, {
    ok: false,
    code: info.code,
    status: info.httpStatus,
    reason: info.reason,
    retryAfter: info.retryAfter,
    checkedAt: new Date().toISOString(),
  });
  return info;
}

function thinkingConfigFor(model: string): { thinking_level: 'minimal' | 'low' } {
  if (/flash-lite/i.test(model)) {
    return { thinking_level: 'minimal' };
  }
  return { thinking_level: 'low' };
}

async function runInteractionWithFallback(params: {
  ai: GoogleGenAI;
  label: string;
  preferredModel: string;
  fallbackModel?: string;
  input: any;
  system_instruction: string;
  response_format?: any;
}) {
  const { ai, label, preferredModel, fallbackModel, input, system_instruction, response_format } =
    params;

  try {
    const interaction = await ai.interactions.create({
      model: preferredModel,
      input,
      system_instruction,
      store: false,
      generation_config: thinkingConfigFor(preferredModel),
      ...(response_format ? { response_format } : {}),
    });
    recordModelSuccess(preferredModel);
    return {
      interaction,
      modelUsed: preferredModel,
      fallbackFrom: undefined as string | undefined,
    };
  } catch (primaryErr: any) {
    const primaryInfo = recordModelError(preferredModel, primaryErr);
    console.warn(
      `[${label}] ${preferredModel} failed (${primaryInfo.httpStatus} ${primaryInfo.code}): ${primaryInfo.reason}`
    );

    const canFallback =
      fallbackModel &&
      fallbackModel !== preferredModel &&
      (primaryInfo.httpStatus === 429 ||
        primaryInfo.httpStatus === 503 ||
        primaryInfo.httpStatus === 502 ||
        /timeout|abort|network|unavailable/i.test(primaryInfo.reason));

    if (!canFallback) {
      throw Object.assign(new Error(primaryInfo.reason), { info: primaryInfo, modelTried: preferredModel });
    }

    console.warn(`[${label}] auto-falling back from ${preferredModel} → ${fallbackModel}`);
    try {
      const interaction = await ai.interactions.create({
        model: fallbackModel,
        input,
        system_instruction,
        store: false,
        generation_config: thinkingConfigFor(fallbackModel),
        ...(response_format ? { response_format } : {}),
      });
      recordModelSuccess(fallbackModel);
      return {
        interaction,
        modelUsed: fallbackModel,
        fallbackFrom: preferredModel,
      };
    } catch (fallbackErr: any) {
      const fallbackInfo = recordModelError(fallbackModel, fallbackErr);
      console.warn(
        `[${label}] fallback ${fallbackModel} also failed (${fallbackInfo.httpStatus} ${fallbackInfo.code}): ${fallbackInfo.reason}`
      );
      throw Object.assign(new Error(fallbackInfo.reason), {
        info: fallbackInfo,
        modelTried: fallbackModel,
      });
    }
  }
}

const ALLOWED_HELP_TABS = new Set([
  'home',
  'check',
  'report',
  'cases',
  'nearby',
  'map',
  'awareness',
  'procedure',
  'about',
]);

app.get('/api/health', (_req, res) => {
  const ai = getGeminiClient();
  const configured = Boolean(ai);
  const lite = getModelHealth(MODEL_LITE);
  const deep = getModelHealth(MODEL_DEEP);
  const liteHealthy = configured && lite.ok;
  return res.json({
    ok: true,
    model: MODEL_LITE,
    modelLite: MODEL_LITE,
    modelDeep: MODEL_DEEP,
    gemini: liteHealthy ? 'live' : 'fallback',
    translation: liteHealthy ? 'live' : 'fallback',
    liteStatus: !configured ? 'NOT_CONFIGURED' : lite.ok ? 'live' : lite.code || 'UPSTREAM_ERROR',
    deepStatus: !configured ? 'NOT_CONFIGURED' : deep.ok ? 'live' : deep.code || 'UPSTREAM_ERROR',
    code: !configured ? 'NOT_CONFIGURED' : lite.ok ? undefined : lite.code,
    status: !configured ? 503 : lite.ok ? 200 : lite.status,
    reason: !configured
      ? 'GEMINI_API_KEY is not configured'
      : lite.ok
      ? undefined
      : lite.reason,
    retryAfter: lite.retryAfter,
    checkedAt: lite.checkedAt || deep.checkedAt,
    timestamp: new Date().toISOString(),
  });
});

app.post('/api/check', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({ error: 'GEMINI_NOT_CONFIGURED', code: 'NOT_CONFIGURED' });
  }

  try {
    const { mode, text, context, imageBase64, imageMimeType, deepCheck } = (req.body || {}) as {
      mode?: 'text' | 'url' | 'screenshot' | 'qr';
      text?: string;
      context?: string;
      imageBase64?: string;
      imageMimeType?: string;
      deepCheck?: boolean;
    };

    const safeMode =
      mode === 'url' || mode === 'screenshot' || mode === 'qr' ? mode : 'text';
    const hasImage = Boolean(imageBase64 && imageMimeType);
    if (!text?.trim() && !hasImage) {
      return res.status(400).json({ error: 'EMPTY_INPUT', code: 'BAD_REQUEST' });
    }

    // Free-Tier routing: MODEL_DEEP ONLY for screenshot vision or explicit Deep check
    const useDeep = hasImage || Boolean(deepCheck);
    const preferredModel = useDeep ? MODEL_DEEP : MODEL_LITE;
    const fallbackModel = useDeep ? MODEL_LITE : undefined;

    const systemInstruction = `You are JagrikONE's calm, citizen-first cyber safety scam checker.
Analyze suspicious text messages, URLs, QR payloads, or screenshots.
Rules:
- Never output a numeric risk score (like "87/100").
- Use ONLY one verdict: "LIKELY_SAFE", "SUSPICIOUS", "LIKELY_SCAM", or "UNCERTAIN".
- If signals are mixed, ALWAYS prefer "SUSPICIOUS" over "LIKELY_SAFE".
- Never call any person or phone number a "scammer" or "fraudster"; talk about patterns and signals.
- Never ask for OTP, PIN, CVV, or passwords.
- Give plain-language reasons and 2-3 calm, ordered next steps.
- If mode is "url", explain you analyzed URL signals statically without opening the link.`;

    const promptText = `Mode: ${safeMode}
Content: ${(typeof text === 'string' ? text : '').slice(0, 3000)}
User context: ${(typeof context === 'string' && context ? context : 'None').slice(0, 500)}
Analyze for common Indian cyber scam patterns (fake electricity cut-off SMS, fake bank KYC, digital arrest, task/job scams, QR receive-money tricks, fake customer care, prize/lottery, investment schemes, loan app harassment).`;

    const input: any = hasImage
      ? [
          { type: 'image', mime_type: imageMimeType, data: imageBase64 },
          { type: 'text', text: promptText },
        ]
      : promptText;

    const { interaction, modelUsed, fallbackFrom } = await runInteractionWithFallback({
      ai,
      label: '/api/check',
      preferredModel,
      fallbackModel,
      input,
      system_instruction: systemInstruction,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            verdict: {
              type: 'string',
              enum: ['LIKELY_SAFE', 'SUSPICIOUS', 'LIKELY_SCAM', 'UNCERTAIN'],
            },
            verdictLabel: { type: 'string' },
            summary: { type: 'string' },
            reasons: { type: 'array', items: { type: 'string' } },
            communityMatch: { type: 'string' },
            whatToDo: { type: 'array', items: { type: 'string' } },
            suggestedCategory: { type: 'string' },
            suggestedContactMethod: { type: 'string' },
          },
          required: ['verdict', 'verdictLabel', 'summary', 'reasons', 'whatToDo'],
        },
      },
    });

    const parsed = parseJsonSafely(interaction.output_text);
    if (!parsed) {
      return res.status(502).json({ error: 'INVALID_MODEL_OUTPUT', modelUsed });
    }
    return res.json({
      ...parsed,
      source: 'gemini',
      modelUsed,
      ...(fallbackFrom ? { fallbackFrom } : {}),
    });
  } catch (err: any) {
    const info = err?.info || classifyGeminiError(err, MODEL_LITE);
    return res.status(info.httpStatus).json({
      error: info.reason,
      code: info.code,
      model: err?.modelTried || MODEL_LITE,
    });
  }
});

app.post('/api/incident-classify', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({ error: 'GEMINI_NOT_CONFIGURED', code: 'NOT_CONFIGURED' });
  }

  try {
    const { description, contactMethod } = (req.body || {}) as {
      description?: string;
      contactMethod?: string;
    };
    const safeDesc = typeof description === 'string' ? description.trim().slice(0, 2000) : '';
    if (!safeDesc) {
      return res.status(400).json({ error: 'EMPTY_DESCRIPTION', code: 'BAD_REQUEST' });
    }

    const { interaction, modelUsed } = await runInteractionWithFallback({
      ai,
      label: '/api/incident-classify',
      preferredModel: MODEL_LITE,
      input: `Incident description: ${safeDesc}
Contact method: ${(typeof contactMethod === 'string' ? contactMethod : 'Unknown').slice(0, 100)}
Classify the likely scam category and write a concise, neutral 1-sentence case title.`,
      system_instruction:
        'You classify Indian cyber-safety incident descriptions into one of the exact categories: Fake bank KYC, Digital arrest, Task & job scams, Fake electricity-bill SMS, Prize & lottery, Fake customer-care numbers, QR-code payment tricks, Investment schemes, Loan-app harassment, Other / Unsure. Stay neutral and factual.',
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            category: { type: 'string' },
            suggestedTitle: { type: 'string' },
            summary: { type: 'string' },
          },
          required: ['category', 'suggestedTitle', 'summary'],
        },
      },
    });

    const parsed = parseJsonSafely(interaction.output_text);
    if (!parsed) {
      return res.status(502).json({ error: 'INVALID_MODEL_OUTPUT', modelUsed });
    }
    return res.json({ ...parsed, modelUsed });
  } catch (err: any) {
    const info = err?.info || classifyGeminiError(err, MODEL_LITE);
    return res.status(info.httpStatus).json({
      error: info.reason,
      code: info.code,
      model: MODEL_LITE,
    });
  }
});

app.post('/api/help-chat', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: 'GEMINI_NOT_CONFIGURED',
      code: 'NOT_CONFIGURED',
      model: MODEL_LITE,
    });
  }

  try {
    const { question, history, kbContext, replyLanguage } = (req.body || {}) as {
      question?: string;
      history?: Array<{ role?: string; text?: string }>;
      kbContext?: string;
      replyLanguage?: string;
    };
    const safeQ = typeof question === 'string' ? question.trim().slice(0, 1200) : '';
    if (!safeQ) {
      return res.status(400).json({ error: 'EMPTY_QUESTION', code: 'BAD_REQUEST' });
    }
    const langName =
      typeof replyLanguage === 'string' && replyLanguage.trim()
        ? replyLanguage.trim().slice(0, 40)
        : 'English';

    // Keep last 6 turns for lean free-tier token usage while preserving follow-ups
    const safeHistory = Array.isArray(history)
      ? history
          .filter(
            (m) =>
              m &&
              (m.role === 'user' || m.role === 'assistant') &&
              typeof m.text === 'string' &&
              m.text.trim().length > 0
          )
          .slice(-6)
          .map((m) => ({
            role: m.role === 'assistant' ? 'Assistant' : 'Citizen',
            text: String(m.text).trim().slice(0, 500),
          }))
      : [];

    const historyBlock =
      safeHistory.length > 0
        ? safeHistory.map((m) => `${m.role}: ${m.text}`).join('\n')
        : '(First message in this conversation)';

    const groundingBlock =
      typeof kbContext === 'string' && kbContext.trim()
        ? kbContext.trim().slice(0, 3500)
        : 'No specific KB excerpt matched; use general cyber-safety best practices and JagrikONE navigation guidance.';

    const { interaction, modelUsed } = await runInteractionWithFallback({
      ai,
      label: '/api/help-chat',
      preferredModel: MODEL_LITE,
      input: `Preferred reply language: ${langName}

Conversation history (oldest to newest):
${historyBlock}

Grounding facts from JagrikONE guides & app tabs:
${groundingBlock}

Current citizen question:
${safeQ}`,
      system_instruction: `You are JagrikONE's warm, genuinely helpful, plain-language cyber-safety assistant.
Style & tone:
- Speak naturally and conversationally—like a calm, knowledgeable friend helping someone stay safe. NEVER parrot or copy-paste the grounding excerpts verbatim.
- Answer ANY general cyber-safety, scam-prevention, reporting-process, or JagrikONE navigation question thoughtfully using the grounding facts and tab list for accuracy and deep-link actions.
- Handle follow-ups ("what about after that?", "explain it simpler") using the conversation history.
- Keep replies concise, easy to scan (short paragraphs or 2–4 crisp bullets), and end with one clear next step.
- Reply natively in ${langName}.
- Keep these exact official/brand terms untranslated: 1930, NCRP, Chakshu, TRAI, RBI, SEBI, Sanchar Saathi, JagrikONE.

JagrikONE tabs for suggestedActions (use ONLY these exact tab ids):
- home (Recent reports feed)
- check (Scam Checker for SMS, links, screenshots, QR codes)
- report (Incident Reporting Assistant & complaint builder)
- cases (My Cases & 6-stage follow-up ladder)
- nearby (Nearby Scams & 24h accumulation feed)
- map (500m GPS Threat Map)
- awareness (Awareness Library, 7 Golden Rules, quiz & course)
- procedure (How JagrikONE works, 6-stage ladder & privacy)
- about (About JagrikONE & Team Heisenbug)

Hard safety rules:
- NEVER give legal or financial advice, or guarantee investigation outcomes.
- NEVER invent fake phone numbers, fake government portals, fake URLs, or legal judgments.
- NEVER ask for OTP, PIN, CVV, passwords, or card numbers.
- If money was lost or credentials were exposed, calmly urge calling 1930 immediately and contacting the bank/UPI app.
- Only set isUnknown to true if you genuinely cannot answer safely without inventing facts.`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            answer: { type: 'string' },
            sourceLabel: { type: 'string' },
            suggestedActions: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  label: { type: 'string' },
                  tab: {
                    type: 'string',
                    enum: [
                      'home',
                      'check',
                      'report',
                      'cases',
                      'nearby',
                      'map',
                      'awareness',
                      'procedure',
                      'about',
                    ],
                  },
                },
                required: ['label', 'tab'],
              },
            },
            isUnknown: { type: 'boolean' },
          },
          required: ['answer', 'isUnknown'],
        },
      },
    });

    const rawText = (interaction.output_text || '').trim();
    const parsed = parseJsonSafely<{
      answer?: string;
      sourceLabel?: string;
      suggestedActions?: Array<{ label?: string; tab?: string }>;
      isUnknown?: boolean;
    }>(rawText);

    if (parsed?.answer && typeof parsed.answer === 'string' && parsed.answer.trim()) {
      const cleanActions = Array.isArray(parsed.suggestedActions)
        ? parsed.suggestedActions
            .filter(
              (a) =>
                a &&
                typeof a.label === 'string' &&
                a.label.trim().length > 0 &&
                typeof a.tab === 'string' &&
                ALLOWED_HELP_TABS.has(a.tab)
            )
            .slice(0, 3)
            .map((a) => ({
              label: a.label!.trim().slice(0, 36),
              tab: a.tab!.trim(),
            }))
        : [];

      return res.json({
        answer: parsed.answer.trim(),
        sourceLabel:
          typeof parsed.sourceLabel === 'string' && parsed.sourceLabel.trim()
            ? parsed.sourceLabel.trim().slice(0, 120)
            : `JagrikONE AI · ${modelUsed}`,
        suggestedActions: cleanActions,
        isUnknown: Boolean(parsed.isUnknown),
        source: 'gemini',
        modelUsed,
      });
    }

    // Safe plain-text fallback if model returned prose instead of strict JSON
    if (rawText) {
      console.warn(`[help-chat] non-JSON response from ${modelUsed}; serving plain text`);
      return res.json({
        answer: rawText,
        sourceLabel: `JagrikONE AI · ${modelUsed}`,
        suggestedActions: [],
        isUnknown: false,
        source: 'gemini',
        modelUsed,
      });
    }

    return res.status(502).json({
      error: 'EMPTY_MODEL_OUTPUT',
      code: 'UPSTREAM_ERROR',
      model: modelUsed,
    });
  } catch (err: any) {
    const info = err?.info || classifyGeminiError(err, MODEL_LITE);
    return res.status(info.httpStatus).json({
      error: info.reason,
      code: info.code,
      status: info.httpStatus,
      retryAfter: info.retryAfter,
      model: err?.modelTried || MODEL_LITE,
    });
  }
});

app.post('/api/translate', async (req, res) => {
  const ai = getGeminiClient();
  if (!ai) {
    return res.status(503).json({
      error: 'GEMINI_NOT_CONFIGURED',
      code: 'NOT_CONFIGURED',
      model: MODEL_LITE,
    });
  }

  try {
    const { text, items, sourceLang, targetLang } = (req.body || {}) as {
      text?: string;
      items?: string[];
      sourceLang?: string;
      targetLang?: string;
    };

    const lang = typeof sourceLang === 'string' ? sourceLang.trim().slice(0, 20) : 'auto';
    const target =
      typeof targetLang === 'string' && targetLang.trim()
        ? targetLang.trim().slice(0, 40)
        : 'English';

    const translateSystemInstruction = `You are JagrikONE's official translator.
Translate accurately, naturally, and neutrally into ${target}.
CRITICAL RULES:
- Preserve these exact fixed terms untranslated and unmodified: 1930, NCRP, Chakshu, TRAI, RBI, SEBI, Sanchar Saathi, JagrikONE.
- Preserve ALL URLs, phone numbers, UPI IDs, reference numbers, dates, and rupee amounts (with the ₹ symbol) exactly as written.
- Do NOT invent details, accuse individuals, or add advice.`;

    // Batched translation mode (Free-Tier survival: N strings → 1 Gemini request)
    if (Array.isArray(items) && items.length > 0) {
      const cleanItems = items
        .slice(0, 20)
        .map((s) => (typeof s === 'string' ? s.trim().slice(0, 1200) : ''));

      if (cleanItems.every((s) => !s)) {
        return res.status(400).json({ error: 'EMPTY_ITEMS', code: 'BAD_REQUEST' });
      }

      const { interaction, modelUsed } = await runInteractionWithFallback({
        ai,
        label: '/api/translate[batch]',
        preferredModel: MODEL_LITE,
        input: `Source language hint: ${lang}
Target language: ${target}

Translate each string in the JSON array below into ${target}, returning a JSON object with a "translations" array of the EXACT same length and order:
${JSON.stringify(cleanItems)}`,
        system_instruction: `${translateSystemInstruction}\n- Return exactly ${cleanItems.length} translated strings in the exact same order.`,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              translations: { type: 'array', items: { type: 'string' } },
              detectedLanguage: { type: 'string' },
            },
            required: ['translations'],
          },
        },
      });

      const parsed = parseJsonSafely<{
        translations?: string[];
        detectedLanguage?: string;
      }>(interaction.output_text);

      if (
        !parsed ||
        !Array.isArray(parsed.translations) ||
        parsed.translations.length !== cleanItems.length
      ) {
        return res.status(502).json({ error: 'INVALID_BATCH_OUTPUT', modelUsed });
      }

      return res.json({
        translations: parsed.translations.map((t, i) =>
          typeof t === 'string' && t.trim() ? t.trim() : cleanItems[i]
        ),
        detectedLanguage: parsed.detectedLanguage || lang,
        source: 'gemini',
        modelUsed,
      });
    }

    // Single-string translation mode (used by Translate to English gate)
    const trimmed = typeof text === 'string' ? text.trim().slice(0, 3000) : '';
    if (!trimmed) {
      return res.status(400).json({ error: 'EMPTY_TEXT', code: 'BAD_REQUEST' });
    }

    const { interaction, modelUsed } = await runInteractionWithFallback({
      ai,
      label: '/api/translate',
      preferredModel: MODEL_LITE,
      input: `Source language hint: ${lang}\nTarget language: ${target}\n\nText to translate into clear, accurate ${target}:\n${trimmed}`,
      system_instruction: `${translateSystemInstruction}\n- Output only the clean factual translation in ${target}.`,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            translatedText: { type: 'string' },
            detectedLanguage: { type: 'string' },
            preservedTerms: { type: 'array', items: { type: 'string' } },
          },
          required: ['translatedText'],
        },
      },
    });

    const parsed = parseJsonSafely<{
      translatedText?: string;
      detectedLanguage?: string;
      preservedTerms?: string[];
    }>(interaction.output_text);
    if (!parsed?.translatedText) {
      return res.status(502).json({ error: 'INVALID_MODEL_OUTPUT', modelUsed });
    }
    return res.json({
      translatedText: parsed.translatedText,
      detectedLanguage: parsed.detectedLanguage || lang,
      preservedTerms: Array.isArray(parsed.preservedTerms) ? parsed.preservedTerms : [],
      source: 'gemini',
      modelUsed,
    });
  } catch (err: any) {
    const info = err?.info || classifyGeminiError(err, MODEL_LITE);
    return res.status(info.httpStatus).json({
      error: info.reason,
      code: info.code,
      status: info.httpStatus,
      retryAfter: info.retryAfter,
      model: MODEL_LITE,
    });
  }
});

async function startServer() {
  if (process.env.NODE_ENV === 'production') {
    app.use(express.static(path.resolve(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(__dirname, 'dist', 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `JagrikONE server listening on http://localhost:${PORT} (MODEL_LITE=${MODEL_LITE}, MODEL_DEEP=${MODEL_DEEP})`
    );
  });
}

startServer();
