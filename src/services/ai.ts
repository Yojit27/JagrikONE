import type {
  CheckResult,
  ContactMethod,
  NavTab,
  ScamCategory,
  SeverityLevel,
} from '../lib/supabaseSchema';
import { KB_CHUNKS } from '../data/awarenessData';
import { checkDatabaseHealth } from './dataAdapter';

export async function fetchWithTimeout(
  url: string,
  options: RequestInit = {},
  timeoutMs = 10000
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    window.clearTimeout(timer);
  }
}

export type ServiceStatus = 'live' | 'fallback';

export interface ServiceHealthReport {
  database: ServiceStatus;
  databaseMode: 'supabase' | 'demo';
  geminiAI: ServiceStatus;
  translation: ServiceStatus;
  geolocation: ServiceStatus;
  camera: ServiceStatus;
  speechToText: ServiceStatus;
  reverseGeocoding: ServiceStatus;
  localStorage: ServiceStatus;
  checkedAt: string;
}

export async function checkServiceHealth(): Promise<ServiceHealthReport> {
  let geminiAI: ServiceStatus = 'fallback';
  let translation: ServiceStatus = 'fallback';
  let reverseGeocoding: ServiceStatus = 'fallback';

  try {
    const resp = await fetchWithTimeout('/api/health', { method: 'GET' }, 8000);
    if (resp.ok) {
      const data = await resp.json();
      geminiAI = data?.gemini === 'live' ? 'live' : 'fallback';
      translation = data?.translation === 'live' ? 'live' : 'fallback';
    }
  } catch {
    geminiAI = 'fallback';
    translation = 'fallback';
  }

  try {
    const geoResp = await fetchWithTimeout(
      'https://nominatim.openstreetmap.org/status.php?format=json',
      { method: 'GET', headers: { Accept: 'application/json' } },
      8000
    );
    reverseGeocoding = geoResp.ok ? 'live' : 'fallback';
  } catch {
    reverseGeocoding = 'fallback';
  }

  const geolocation: ServiceStatus =
    typeof navigator !== 'undefined' && 'geolocation' in navigator ? 'live' : 'fallback';

  const camera: ServiceStatus =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
      ? 'live'
      : 'fallback';

  const speechToText: ServiceStatus =
    typeof window !== 'undefined' &&
    Boolean((window as any).SpeechRecognition || (window as any).webkitSpeechRecognition)
      ? 'live'
      : 'fallback';

  let localStorageStatus: ServiceStatus = 'fallback';
  try {
    const testKey = '__j1_health__';
    window.localStorage.setItem(testKey, '1');
    window.localStorage.removeItem(testKey);
    localStorageStatus = 'live';
  } catch {
    localStorageStatus = 'fallback';
  }

  const dbHealth = await checkDatabaseHealth();

  return {
    database: dbHealth.status,
    databaseMode: dbHealth.mode,
    geminiAI,
    translation,
    geolocation,
    camera,
    speechToText,
    reverseGeocoding,
    localStorage: localStorageStatus,
    checkedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };
}

/**
 * Hard Guardrail 1: Emergency 1930 phrases (runs purely client-side, zero AI/network latency)
 */
const EMERGENCY_PATTERNS = [
  /just transferred/i,
  /transferred money/i,
  /money (got )?deducted/i,
  /money (was )?lost/i,
  /lost money/i,
  /debited/i,
  /sent money to scam/i,
  /they have my otp/i,
  /shared (my )?otp/i,
  /shared (my )?pin/i,
  /gave (my )?(otp|pin|password|cvv)/i,
  /installed anydesk/i,
  /installed teamviewer/i,
  /hacked my bank/i,
];

export function detectEmergencyTrigger(text: string): boolean {
  return EMERGENCY_PATTERNS.some((rx) => rx.test(text));
}

/**
 * Hard Guardrail 2: Secret / OTP / PIN / card-number scrubber
 */
export function detectAndScrubSecrets(text: string): {
  hasSecret: boolean;
  scrubbed: string;
} {
  let hasSecret = false;
  let scrubbed = text;

  // 12-19 digit card-like numbers
  if (/\b(?:\d[ -]*?){13,19}\b/.test(scrubbed)) {
    hasSecret = true;
    scrubbed = scrubbed.replace(/\b(?:\d[ -]*?){13,19}\b/g, '[REDACTED CARD]');
  }
  // Explicit OTP/PIN/CVV/password mentions with values
  if (/(?:otp|pin|cvv|password|passcode)\s*(?:is|:|=|-)?\s*\d{4,8}/i.test(scrubbed)) {
    hasSecret = true;
    scrubbed = scrubbed.replace(
      /(otp|pin|cvv|password|passcode)(\s*(?:is|:|=|-)?\s*)\d{4,8}/gi,
      '$1$2[REDACTED]'
    );
  }
  // Explicit password phrase
  if (/password\s*(?:is|:|=)\s*\S+/i.test(scrubbed)) {
    hasSecret = true;
    scrubbed = scrubbed.replace(/(password\s*(?:is|:|=)\s*)\S+/gi, '$1[REDACTED]');
  }

  return { hasSecret, scrubbed };
}

/**
 * Hard Guardrail 3: Auto-redact PII before displaying or publishing to All Reports (Anonymous Citizen)
 */
export function redactPiiForCommunity(text: string, userAlias?: string): {
  redacted: string;
  didRedact: boolean;
} {
  let didRedact = false;
  let redacted = text;

  const secretCheck = detectAndScrubSecrets(redacted);
  if (secretCheck.hasSecret) {
    didRedact = true;
    redacted = secretCheck.scrubbed.replace(/\[REDACTED\]/g, '[REDACTED OTP]');
  }

  // Strip explicit user alias / name parts (first & last name if >= 3 chars)
  if (userAlias && userAlias.trim().length >= 3) {
    const escapedFull = userAlias.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const fullRx = new RegExp(`\\b${escapedFull}\\b`, 'gi');
    if (fullRx.test(redacted)) {
      didRedact = true;
      redacted = redacted.replace(fullRx, '[REDACTED NAME]');
    }
    const parts = userAlias
      .trim()
      .split(/\s+/)
      .filter((p) => p.length >= 3);
    for (const part of parts) {
      const pRx = new RegExp(`\\b${part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi');
      if (pRx.test(redacted)) {
        didRedact = true;
        redacted = redacted.replace(pRx, '[REDACTED NAME]');
      }
    }
  }

  // Self-introduced names ("my name is X", "I am X")
  const introNameRx = /\b(my name is|i am)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?/g;
  if (introNameRx.test(redacted)) {
    didRedact = true;
    redacted = redacted.replace(introNameRx, '$1 [REDACTED NAME]');
  }

  // UPI handles (e.g., name@okaxis, 9876543210@ybl)
  const upiRx = /\b[a-zA-Z0-9._-]{2,}@[a-zA-Z]{2,}(?:\.[a-zA-Z]{2,})?\b/g;
  if (upiRx.test(redacted)) {
    didRedact = true;
    redacted = redacted.replace(upiRx, (match) =>
      match.includes('.com') || match.includes('.in') || match.includes('.org')
        ? '[REDACTED EMAIL]'
        : '[REDACTED UPI]'
    );
  }

  // Explicit OTP mentions without already redacted tag
  const bareOtpRx = /\b(otp|one[- ]time password|upi pin)\s*(?:is|was|:|=|-)?\s*\d{4,8}\b/gi;
  if (bareOtpRx.test(redacted)) {
    didRedact = true;
    redacted = redacted.replace(bareOtpRx, '[REDACTED OTP]');
  }

  // Bank account numbers (9-18 digits, possibly after "a/c" or "account")
  const acctRx = /\b(?:account|a\/c|acct)\s*(?:no\.?|number|#|:|-)?\s*\d{6,18}\b/gi;
  if (acctRx.test(redacted)) {
    didRedact = true;
    redacted = redacted.replace(acctRx, 'account [REDACTED ACCOUNT]');
  }

  // Standalone 10-16 digit numeric identifiers (account/phone numbers)
  const longDigitsRx = /(?:\+91[-\s]?)?\b\d{10,16}\b/g;
  if (longDigitsRx.test(redacted)) {
    didRedact = true;
    redacted = redacted.replace(longDigitsRx, '[REDACTED ACCOUNT]');
  }

  return { redacted, didRedact };
}

/**
 * Deterministic Severity Engine (explicit rules + plain-language reason, never bare numeric score)
 */
export function evaluateSeverity(params: {
  moneyLost: boolean;
  whenHappened: string;
  sharedCredentials: boolean;
  vulnerableAffected: boolean;
}): { severity: SeverityLevel; reason: string } {
  const isGoldenHour =
    params.whenHappened === 'Under 1 hour (Golden Hour)' || params.whenHappened === 'Today';

  if (params.moneyLost && isGoldenHour) {
    return {
      severity: 'CRITICAL',
      reason:
        'Money was lost recently (inside or close to the golden hour). Calling 1930 immediately offers the best chance to request a fund freeze.',
    };
  }
  if (params.moneyLost) {
    return {
      severity: 'CRITICAL',
      reason:
        'Financial loss reported. Immediate 1930 / NCRP documentation and bank fraud notification are strongly recommended.',
    };
  }
  if (params.sharedCredentials || params.vulnerableAffected) {
    return {
      severity: 'HIGH',
      reason: params.sharedCredentials
        ? 'An OTP, PIN, password, or remote-access app may have been exposed. Prepare same-day reporting and secure your accounts from a clean device.'
        : 'A senior citizen or vulnerable family member is affected. Prioritize calm same-day protective action and trusted family support.',
    };
  }
  if (params.whenHappened === 'Under 1 hour (Golden Hour)' || params.whenHappened === 'Today') {
    return {
      severity: 'MEDIUM',
      reason:
        'Recent suspicious contact without confirmed financial loss. Logging it on Chakshu helps authorities track active numbers or links.',
    };
  }
  return {
    severity: 'LOW',
    reason:
      'Suspicious attempt only with nothing shared and no money lost. Review preventive steps and optionally share a redacted alert with neighbours.',
  };
}

/**
 * Deterministic Scam Checker Fallback (works offline or without API key)
 */
export function analyzeScamFallback(params: {
  mode: 'text' | 'url' | 'screenshot' | 'qr';
  text: string;
  context?: string;
}): CheckResult {
  const combined = `${params.text} ${params.context || ''}`.toLowerCase();
  const reasons: string[] = [];
  let suggestedCategory: ScamCategory = 'Other / Unsure';
  let suggestedContactMethod: ContactMethod =
    params.mode === 'url' || params.mode === 'qr' ? 'Website / QR' : 'SMS';
  let communityMatch: string | null = null;
  let scoreSignals = 0;
  let safeSignals = 0;

  if (/electric|power|bill|disconnect|cut\s*off|tonight/.test(combined)) {
    reasons.push('Creates urgent fear of sudden service disconnection ("tonight" or "within hours").');
    suggestedCategory = 'Fake electricity-bill SMS';
    communityMatch = '18 people near Central Delhi reported a similar electricity-bill SMS (illustrative).';
    scoreSignals += 2;
  }
  if (/kyc|pan\s*card|account\s*(will\s*be\s*)?(blocked|suspend|freeze)|update\s*kyc/.test(combined)) {
    reasons.push('Claims your bank account or KYC will be blocked unless you act immediately.');
    suggestedCategory = 'Fake bank KYC';
    suggestedContactMethod = 'Phone call';
    communityMatch = communityMatch || '7 people in Bengaluru reported a similar fake bank KYC pattern (illustrative).';
    scoreSignals += 2;
  }
  if (/digital\s*arrest|cbi|customs|parcel|police|video\s*call|warrant|narcotics/.test(combined)) {
    reasons.push('Uses fear of arrest or law-enforcement impersonation to keep you isolated.');
    suggestedCategory = 'Digital arrest';
    suggestedContactMethod = 'WhatsApp';
    communityMatch = communityMatch || '5 independent reports describe similar parcel/video-call impersonation scripts (illustrative).';
    scoreSignals += 3;
  }
  if (/\.xyz|\.top|\.tk|\.click|bit\.ly|tinyurl|pay-bill|kyc-update|verify-now/.test(combined)) {
    reasons.push('Contains a shortened or lookalike domain analyzed statically (never opened in your browser).');
    scoreSignals += 2;
  }
  if (/qr|upi\s*pin|scan.*receive|refund.*pin/.test(combined) || params.mode === 'qr') {
    reasons.push('Checks whether a payment prompt asks to authorize an outgoing transfer instead of receiving funds.');
    if (/receive|refund|pin/.test(combined)) {
      suggestedCategory = 'QR-code payment tricks';
      scoreSignals += 3;
    }
  }
  if (/anydesk|teamviewer|rustdesk|apk|screen\s*share|otp|cvv|password/.test(combined)) {
    reasons.push('Mentions OTP, credentials, APK download, or remote screen-sharing access.');
    scoreSignals += 3;
  }
  if (/part[\s-]*time|hotel\s*review|like\s*video|telegram|daily\s*commission|recharge/.test(combined)) {
    reasons.push('Resembles a prepaid task/review job offer promising unusually easy payouts.');
    suggestedCategory = 'Task & job scams';
    suggestedContactMethod = 'WhatsApp';
    scoreSignals += 2;
  }
  if (/lottery|prize|won\s*₹|lucky\s*draw|processing\s*fee/.test(combined)) {
    reasons.push('Promises an unexpected prize or lottery requiring upfront processing fees.');
    suggestedCategory = 'Prize & lottery';
    scoreSignals += 2;
  }
  if (/guaranteed\s*return|ipo\s*allotment|double\s*money|trading\s*group/.test(combined)) {
    reasons.push('Promises guaranteed high investment returns outside verified regulated channels.');
    suggestedCategory = 'Investment schemes';
    scoreSignals += 2;
  }
  if (
    /do not share.*otp|never share|delivery otp|your order|arriving today/.test(combined) &&
    !/http|\.xyz|bit\.ly|pay-bill|kyc-update/.test(combined)
  ) {
    safeSignals += 2;
  }

  // Honest uncertainty & safe leaning rule: mixed signals ALWAYS lean toward SUSPICIOUS
  if (scoreSignals >= 3) {
    return {
      verdict: 'LIKELY_SCAM',
      verdictLabel: 'Likely scam',
      summary:
        'This input matches several high-risk scam patterns including urgency, unofficial links, or credential/impersonation pressure.',
      reasons: reasons.length > 0 ? reasons : ['Multiple high-risk indicators detected.'],
      communityMatch,
      whatToDo: [
        'Do NOT tap the link, scan the QR, call the listed mobile number, or share any OTP/PIN.',
        'Verify directly inside your official bank, utility, or courier app.',
        'If no money was lost, prepare a Chakshu report below. If money was lost, open Emergency 1930 immediately.',
      ],
      suggestedCategory,
      suggestedContactMethod,
      source: 'offline-fallback',
      rawInput: params.text,
    };
  }

  if (scoreSignals >= 1 || (scoreSignals > 0 && safeSignals > 0)) {
    return {
      verdict: 'SUSPICIOUS',
      verdictLabel: 'Suspicious',
      summary:
        'Some signs warrant caution. When signals are mixed or incomplete, JagrikONE leans toward Suspicious rather than falsely marking it safe.',
      reasons:
        reasons.length > 0
          ? reasons
          : ['Contains patterns that need independent verification before you act.'],
      communityMatch,
      whatToDo: [
        'Pause before replying, clicking, or making any payment.',
        'Verify independently through an official website or customer-care number on the back of your card.',
        'Ask a trusted family member or prepare a precautionary report.',
      ],
      suggestedCategory,
      suggestedContactMethod,
      source: 'offline-fallback',
      rawInput: params.text,
    };
  }

  if (safeSignals >= 2 && scoreSignals === 0) {
    return {
      verdict: 'LIKELY_SAFE',
      verdictLabel: 'Likely safe',
      summary:
        'No common urgency, lookalike link, or impersonation patterns were found. Still stay alert—only share a delivery OTP directly with the person handing over your package.',
      reasons: [
        'Contains an explicit reminder not to share sensitive codes improperly.',
        'No suspicious shortened domains or payment links detected.',
      ],
      communityMatch: null,
      whatToDo: [
        'Confirm you are actually expecting this order or service.',
        'Never read out an OTP to someone calling unexpectedly.',
      ],
      suggestedCategory: 'Other / Unsure',
      suggestedContactMethod: 'SMS',
      source: 'offline-fallback',
      rawInput: params.text,
    };
  }

  return {
    verdict: 'UNCERTAIN',
    verdictLabel: 'I cannot be sure',
    summary:
      'There is not enough context to verify whether this message or item is safe. Treat unexpected requests cautiously until confirmed through an official channel.',
    reasons: [
      'Short or ambiguous input without clear known scam signatures or verified safe markers.',
      params.mode === 'screenshot'
        ? 'Live screenshot vision checks work best when connected to our server analysis.'
        : 'Add one line of context (e.g., "they asked for my OTP") for a clearer check.',
    ],
    communityMatch: null,
    whatToDo: [
      'Do not share OTP, PIN, or payment details.',
      'Check directly inside the official app or website rather than replying.',
      'If unsure, ask the Help Assistant or a trusted family member.',
    ],
    suggestedCategory: 'Other / Unsure',
    suggestedContactMethod,
    source: 'offline-fallback',
    rawInput: params.text,
  };
}

export async function runScamCheck(params: {
  mode: 'text' | 'url' | 'screenshot' | 'qr';
  text: string;
  context?: string;
  imageBase64?: string;
  imageMimeType?: string;
  deepCheck?: boolean;
}): Promise<CheckResult> {
  // Always scrub secrets BEFORE sending ANY text to Gemini
  const scrubbedText = detectAndScrubSecrets(params.text || '').scrubbed;
  const scrubbedContext = params.context
    ? detectAndScrubSecrets(params.context).scrubbed
    : undefined;

  try {
    const resp = await fetchWithTimeout(
      '/api/check',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...params,
          text: scrubbedText,
          context: scrubbedContext,
        }),
      },
      params.deepCheck || params.imageBase64 ? 20000 : 12000
    );
    if (resp.ok) {
      const data = await resp.json();
      return {
        verdict: data.verdict,
        verdictLabel: data.verdictLabel || 'Suspicious',
        summary: data.summary,
        reasons: Array.isArray(data.reasons) ? data.reasons : [],
        communityMatch: data.communityMatch || null,
        whatToDo: Array.isArray(data.whatToDo) ? data.whatToDo : [],
        suggestedCategory: (data.suggestedCategory as ScamCategory) || 'Other / Unsure',
        suggestedContactMethod: (data.suggestedContactMethod as ContactMethod) || 'SMS',
        source: 'gemini',
        modelUsed: typeof data.modelUsed === 'string' ? data.modelUsed : undefined,
        fallbackUsed: Boolean(data.fallbackFrom),
        rawInput: scrubbedText,
      };
    }
    let errText = '';
    try {
      const errData = (await resp.json()) as { error?: string; code?: string };
      errText = errData?.error || errData?.code || '';
    } catch {
      // ignore non-JSON body
    }
    console.warn(`[check fallback] HTTP ${resp.status}${errText ? `: ${errText}` : ''}`);
  } catch (err: any) {
    console.warn('[check fallback]', err?.message || err);
  }
  return {
    ...analyzeScamFallback({ ...params, text: scrubbedText, context: scrubbedContext }),
    modelUsed: 'local-heuristic',
  };
}

export async function classifyIncident(description: string, contactMethod: string): Promise<{
  category: ScamCategory;
  suggestedTitle: string;
  summary: string;
}> {
  const safeDescription = detectAndScrubSecrets(description || '').scrubbed;
  try {
    const resp = await fetchWithTimeout(
      '/api/incident-classify',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ description: safeDescription, contactMethod }),
      },
      10000
    );
    if (resp.ok) {
      return await resp.json();
    }
    console.warn(`[classify fallback] HTTP ${resp.status}`);
  } catch (err: any) {
    console.warn('[classify fallback]', err?.message || err);
  }
  const fallback = analyzeScamFallback({ mode: 'text', text: safeDescription });
  return {
    category: fallback.suggestedCategory,
    suggestedTitle: `${fallback.suggestedCategory} — ${contactMethod}`,
    summary: safeDescription.slice(0, 220),
  };
}

const VALID_HELP_TABS = new Set<NavTab>([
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

export interface HelpChatHistoryItem {
  role: 'user' | 'assistant';
  text: string;
}

/**
 * Zero-AI instant navigation shortcuts (0ms, 0 API quota).
 * Matches short, unambiguous app navigation commands only so real questions still go to Gemini.
 */
function detectHelpShortcut(question: string): {
  answer: string;
  sourceLabel: string;
  sourceTab: NavTab;
  actions: Array<{ label: string; tab: NavTab; preset?: string }>;
} | null {
  const clean = question.toLowerCase().trim().replace(/[.!?]+$/g, '');
  if (!clean || clean.split(/\s+/).length > 5) return null;

  if (/^(open |go to |show )?(report|file (a )?report|new report|report scam)$/.test(clean)) {
    return {
      answer: 'Tap below to open the Incident Reporting Assistant. It helps you classify the scam, prepare your draft, and route it to the right official portal.',
      sourceLabel: 'Instant navigation shortcut',
      sourceTab: 'report',
      actions: [{ label: 'Open Report', tab: 'report' }],
    };
  }
  if (/^(open |go to |show )?(map|threat map|500m map|gps map)$/.test(clean)) {
    return {
      answer: 'Tap below to open the 500m GPS Threat Map showing nearby community scam patterns in your area.',
      sourceLabel: 'Instant navigation shortcut',
      sourceTab: 'map',
      actions: [{ label: 'Open Threat Map', tab: 'map' }, { label: 'Nearby Scams', tab: 'nearby' }],
    };
  }
  if (/^(open |go to |show )?(my cases|cases|track case|case tracker)$/.test(clean)) {
    return {
      answer: 'Tap below to view My Cases and track follow-ups across the 6-stage escalation ladder.',
      sourceLabel: 'Instant navigation shortcut',
      sourceTab: 'cases',
      actions: [{ label: 'Open My Cases', tab: 'cases' }, { label: 'View Procedure', tab: 'procedure' }],
    };
  }
  if (/^(open |go to |show )?(check|check link|check sms|scam checker|check message|check qr)$/.test(clean)) {
    return {
      answer: 'Tap below to open the Scam Checker. Links are inspected statically and are never opened in your browser.',
      sourceLabel: 'Instant navigation shortcut',
      sourceTab: 'check',
      actions: [
        { label: 'Open Scam Checker', tab: 'check' },
        { label: 'Check QR Code', tab: 'check', preset: 'qr' },
      ],
    };
  }
  if (/^(open |go to |show )?(nearby|nearby scams|alerts near me)$/.test(clean)) {
    return {
      answer: 'Tap below to browse Nearby Scams and 24-hour accumulation bundles reported around you.',
      sourceLabel: 'Instant navigation shortcut',
      sourceTab: 'nearby',
      actions: [{ label: 'Open Nearby Scams', tab: 'nearby' }, { label: 'Open Threat Map', tab: 'map' }],
    };
  }
  if (/^(open |go to |show )?(awareness|guides|golden rules|quiz)$/.test(clean)) {
    return {
      answer: 'Tap below to explore the Awareness Library, 7 Golden Rules, and quick cyber-safety quiz.',
      sourceLabel: 'Instant navigation shortcut',
      sourceTab: 'awareness',
      actions: [{ label: 'Open Awareness', tab: 'awareness' }],
    };
  }
  if (/^(open |go to |show )?(procedure|how it works|escalation ladder)$/.test(clean)) {
    return {
      answer: 'Tap below to inspect how JagrikONE works, including our privacy rules and interactive 6-stage escalation ladder.',
      sourceLabel: 'Instant navigation shortcut',
      sourceTab: 'procedure',
      actions: [{ label: 'Open Procedure', tab: 'procedure' }],
    };
  }
  return null;
}

export async function askHelpAssistant(
  question: string,
  replyLanguageCode = 'en',
  history: HelpChatHistoryItem[] = []
): Promise<{
  answer: string;
  sourceLabel?: string;
  sourceTab?: NavTab;
  actions?: Array<{ label: string; tab: NavTab; preset?: string }>;
  isUnknown: boolean;
  aiSource: 'live-ai' | 'gemini-helium' | 'kb-fallback' | 'local-shortcut';
  modelUsed?: string;
  fallbackReason?: string;
}> {
  // 0ms, 0-quota check for obvious navigation shortcuts (only when question is short & clear)
  const shortcut = detectHelpShortcut(question);
  if (shortcut) {
    return {
      ...shortcut,
      isUnknown: false,
      aiSource: 'local-shortcut',
      modelUsed: 'local-shortcut',
    };
  }

  // Always scrub secrets BEFORE sending ANY text to Gemini
  const scrubbedQuestion = detectAndScrubSecrets(question || '').scrubbed;
  const q = scrubbedQuestion.toLowerCase();
  const scored = KB_CHUNKS.map((chunk) => ({
    chunk,
    score: chunk.keywords.reduce((acc, kw) => (q.includes(kw) ? acc + 1 : acc), 0),
  }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);

  const top = scored[0]?.chunk;
  const langName = getLanguageLabel(replyLanguageCode).name || 'English';

  const contextChunks =
    scored.length > 0 ? scored.slice(0, 3).map((s) => s.chunk) : KB_CHUNKS.slice(0, 4);
  const kbContext = contextChunks
    .map(
      (c) =>
        `${c.title}\n${c.answer}\n(Source: ${c.sourceLabel}${c.sourceTab ? `, tab: ${c.sourceTab}` : ''})`
    )
    .join('\n\n');

  // Scrub secrets from the last 6 conversation turns before sending to server
  const safeHistory = history
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && m.text.trim().length > 0)
    .slice(-6)
    .map((m) => ({
      role: m.role,
      text: detectAndScrubSecrets(m.text).scrubbed.slice(0, 500),
    }));

  let fallbackReason = 'Unable to reach /api/help-chat';

  try {
    const resp = await fetchWithTimeout(
      '/api/help-chat',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: scrubbedQuestion,
          history: safeHistory,
          kbContext,
          replyLanguage: langName,
        }),
      },
      15000
    );

    if (resp.ok) {
      const data = (await resp.json()) as {
        answer?: string;
        sourceLabel?: string;
        modelUsed?: string;
        suggestedActions?: Array<{ label?: string; tab?: string }>;
        isUnknown?: boolean;
      };
      if (data?.answer && typeof data.answer === 'string' && data.answer.trim()) {
        const modelUsed =
          typeof data.modelUsed === 'string' && data.modelUsed.trim()
            ? data.modelUsed.trim()
            : 'gemini-3.5-flash-lite';
        const geminiActions: Array<{ label: string; tab: NavTab; preset?: string }> = Array.isArray(
          data.suggestedActions
        )
          ? data.suggestedActions
              .filter(
                (a) =>
                  a &&
                  typeof a.label === 'string' &&
                  a.label.trim().length > 0 &&
                  typeof a.tab === 'string' &&
                  VALID_HELP_TABS.has(a.tab as NavTab)
              )
              .slice(0, 3)
              .map((a) => ({
                label: a.label!.trim(),
                tab: a.tab as NavTab,
              }))
          : [];

        const fallbackActions = top?.actions || [
          { label: 'Open Checker', tab: 'check' as NavTab },
          { label: 'Open Report', tab: 'report' as NavTab },
          { label: 'Browse Awareness', tab: 'awareness' as NavTab },
        ];

        return {
          answer: data.answer.trim(),
          sourceLabel: data.sourceLabel || top?.sourceLabel || `JagrikONE AI · ${modelUsed}`,
          sourceTab: top?.sourceTab,
          actions: geminiActions.length > 0 ? geminiActions : fallbackActions,
          isUnknown: Boolean(data.isUnknown),
          aiSource: 'live-ai',
          modelUsed,
        };
      }
      fallbackReason = 'Empty answer received from AI';
      console.warn('[help-chat fallback]', fallbackReason, data);
    } else {
      let serverMsg = '';
      let serverCode = '';
      try {
        const errData = (await resp.json()) as { error?: string; code?: string };
        serverMsg = errData?.error || '';
        serverCode = errData?.code || '';
      } catch {
        // Non-JSON error body
      }
      if (resp.status === 429 || serverCode === 'RATE_LIMITED') {
        fallbackReason = serverMsg || 'HTTP 429: Free Tier quota exceeded';
      } else if (resp.status === 503 || serverCode === 'NOT_CONFIGURED') {
        fallbackReason = serverMsg || 'HTTP 503: AI temporarily unavailable';
      } else {
        fallbackReason = `HTTP ${resp.status}${serverMsg ? `: ${serverMsg.slice(0, 140)}` : ''}`;
      }
      console.warn('[help-chat fallback]', fallbackReason);
    }
  } catch (err: any) {
    fallbackReason =
      err?.name === 'AbortError'
        ? 'Request timed out (15s)'
        : err?.message
        ? String(err.message).slice(0, 140)
        : 'Network error contacting /api/help-chat';
    console.warn('[help-chat fallback]', fallbackReason, err);
  }

  // Honest offline KB fallback only when live AI actually failed or is unavailable
  if (top) {
    return {
      answer: top.answer,
      sourceLabel: top.sourceLabel,
      sourceTab: top.sourceTab,
      actions: top.actions,
      isUnknown: false,
      aiSource: 'kb-fallback',
      fallbackReason,
    };
  }

  return {
    answer:
      'I could not reach the live AI assistant right now, and I do not have an exact offline guide entry for that question. I have logged this question locally so we can improve our guides. Meanwhile, you can check a suspicious message in the Scam Checker, prepare a report, or browse the Awareness Library.',
    sourceLabel: 'Outside verified KB (question logged locally)',
    actions: [
      { label: 'Open Checker', tab: 'check' },
      { label: 'Open Report', tab: 'report' },
      { label: 'Browse Awareness', tab: 'awareness' },
    ],
    isUnknown: true,
    aiSource: 'kb-fallback',
    fallbackReason,
  };
}

export const LANGUAGE_LABELS: Record<string, { code: string; name: string; native: string }> = {
  en: { code: 'en', name: 'English', native: 'English' },
  hi: { code: 'hi', name: 'Hindi', native: 'हिंदी' },
  bn: { code: 'bn', name: 'Bengali', native: 'বাংলা' },
  mr: { code: 'mr', name: 'Marathi', native: 'मराठी' },
  te: { code: 'te', name: 'Telugu', native: 'తెలుగు' },
  ta: { code: 'ta', name: 'Tamil', native: 'தமிழ்' },
  gu: { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી' },
  kn: { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ' },
  ml: { code: 'ml', name: 'Malayalam', native: 'മലയാളം' },
  pa: { code: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ' },
  or: { code: 'or', name: 'Odia', native: 'ଓଡ଼ିଆ' },
  ur: { code: 'ur', name: 'Urdu', native: 'اردو' },
};

export function getLanguageLabel(code?: string): { code: string; name: string; native: string } {
  const key = (code || 'hi').toLowerCase().slice(0, 2);
  return LANGUAGE_LABELS[key] || { code: key || 'hi', name: 'Non-English', native: key.toUpperCase() || 'AUTO' };
}

/**
 * Detects non-Latin / non-English script characters while ignoring standard punctuation,
 * smart quotes, dashes, bullets, ellipsis, and the Indian Rupee symbol (₹ / U+20B9).
 */
export function detectNonEnglishScript(text: string): boolean {
  if (!text) return false;
  return /[^\u0000-\u007F\u2000-\u206F\u20B9]/.test(text);
}

/**
 * Best-effort script hint when user pasted/typed non-Latin text while UI language was EN.
 */
export function detectScriptLanguageCode(text: string, fallbackCode = 'hi'): string {
  if (/[\u0980-\u09FF]/.test(text)) return 'bn';
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta';
  if (/[\u0C00-\u0C7F]/.test(text)) return 'te';
  if (/[\u0C80-\u0CFF]/.test(text)) return 'kn';
  if (/[\u0D00-\u0D7F]/.test(text)) return 'ml';
  if (/[\u0A80-\u0AFF]/.test(text)) return 'gu';
  if (/[\u0A00-\u0A7F]/.test(text)) return 'pa';
  if (/[\u0B00-\u0B7F]/.test(text)) return 'or';
  if (/[\u0600-\u06FF]/.test(text)) return 'ur';
  if (/[\u0900-\u097F]/.test(text)) return fallbackCode === 'mr' ? 'mr' : 'hi';
  return fallbackCode && fallbackCode !== 'en' ? fallbackCode : 'hi';
}

const OFFLINE_TRANSLATION_REPLACEMENTS: Array<[RegExp, string]> = [
  [/बिजली\s*(का\s*)?बिल/g, 'electricity bill'],
  [/बिजली\s*काट/g, 'electricity disconnection'],
  [/बैंक\s*(खाता|अकाउंट)/g, 'bank account'],
  [/केवाईसी|के\.वाई\.सी\.?/g, 'KYC'],
  [/डिजिटल\s*अरेस्ट/g, 'digital arrest'],
  [/कस्टमर\s*केयर/g, 'customer care'],
  [/पैसे\s*(कट\s*गए|चले\s*गए|ट्रांसफर)/g, 'money was deducted/transferred'],
  [/पैसे\s*मांगे/g, 'asked for money'],
  [/ओटीपी|ओ\.टी\.पी\.?/g, 'OTP'],
  [/लिंक\s*(भेजा|आया)/g, 'link was sent'],
  [/कॉल\s*(आया|आई|किया)/g, 'call was received'],
  [/मैसेज\s*(आया|भेजा)/g, 'message was received'],
  [/व्हाट्सएप|व्हाट्सऐप/g, 'WhatsApp'],
  [/धोखाधड़ी|ठगी|स्कैम/g, 'scam/fraud'],
  [/ब्लॉक\s*(हो\s*जाएगा|कर\s*देंगे)/g, 'will be blocked'],
  [/पुलिस/g, 'police'],
  [/नौकरी|जॉब/g, 'job'],
  [/लॉटरी|इनाम/g, 'lottery/prize'],
  [/क्यूआर\s*कोड/g, 'QR code'],
  [/मुझे/g, 'to me'],
  [/मेरा|मेरे|मेरी/g, 'my'],
  [/आज/g, 'today'],
  [/कल/g, 'yesterday'],
  [/रुपये|रुपए|रु\./g, '₹'],
  // Preserve Bengali/Marathi/Tamil common phrases lightly if offline
  [/বিদ্যুৎ\s*বিল/g, 'electricity bill'],
  [/ব্যাংক/g, 'bank'],
  [/টাকা/g, 'money'],
  [/पैसे\s*कापले/g, 'money was deducted'],
  [/वीजबिल/g, 'electricity bill'],
  [/பணம்/g, 'money'],
  [/வங்கி/g, 'bank'],
  [/மின்சார\s*கட்டணம்/g, 'electricity bill'],
];

const FIXED_PROTECTED_TERMS = ['1930', 'NCRP', 'Chakshu', 'TRAI', 'RBI', 'SEBI', 'Sanchar Saathi'];

function offlineTranslateFallback(text: string, sourceLang: string): string {
  // Temporarily mask protected terms, URLs, phones, and ₹ amounts
  const tokens: string[] = [];
  let working = text;

  const maskPattern = (rx: RegExp) => {
    working = working.replace(rx, (match) => {
      const idx = tokens.length;
      tokens.push(match);
      return `__J1TOK_${idx}__`;
    });
  };

  maskPattern(/https?:\/\/\S+/gi);
  maskPattern(/\b(?:1930|NCRP|Chakshu|TRAI|RBI|SEBI|Sanchar\s+Saathi)\b/gi);
  maskPattern(/₹\s?[\d,]+(?:\.\d+)?/g);
  maskPattern(/(?:\+91[-\s]?)?\b\d{10,12}\b/g);

  let replacedCount = 0;
  for (const [rx, replacement] of OFFLINE_TRANSLATION_REPLACEMENTS) {
    const next = working.replace(rx, replacement);
    if (next !== working) {
      replacedCount += 1;
      working = next;
    }
  }

  // Restore exact masked terms
  working = working.replace(/__J1TOK_(\d+)__/g, (_, i) => tokens[Number(i)] || '');

  // Ensure key terms present in original survive untouched
  const missingFixed = FIXED_PROTECTED_TERMS.filter(
    (term) =>
      new RegExp(`\\b${term}\\b`, 'i').test(text) &&
      !new RegExp(`\\b${term}\\b`, 'i').test(working)
  );

  const langInfo = getLanguageLabel(sourceLang);
  const cleaned = working.replace(/\s+/g, ' ').trim();

  if (replacedCount === 0) {
    return `[Translated draft from ${langInfo.name} — please review/edit into clear English before confirming]: ${cleaned}${
      missingFixed.length ? ` (${missingFixed.join(', ')})` : ''
    }`;
  }

  return `${cleaned}${missingFixed.length ? ` (${missingFixed.join(', ')})` : ''}`;
}

export async function translateToEnglish(
  text: string,
  sourceLang: string
): Promise<{
  translatedText: string;
  source: 'gemini' | 'offline-fallback';
}> {
  const trimmed = detectAndScrubSecrets((text || '').trim()).scrubbed;
  if (!trimmed) {
    return { translatedText: '', source: 'offline-fallback' };
  }

  try {
    const resp = await fetchWithTimeout(
      '/api/translate',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: trimmed, sourceLang }),
      },
      12000
    );
    if (resp.ok) {
      const data = await resp.json();
      if (data?.translatedText && typeof data.translatedText === 'string') {
        return {
          translatedText: data.translatedText.trim(),
          source: 'gemini',
        };
      }
    } else {
      console.warn(`[translate-en fallback] HTTP ${resp.status}`);
    }
  } catch (err: any) {
    console.warn('[translate-en fallback]', err?.message || err);
  }

  return {
    translatedText: offlineTranslateFallback(trimmed, sourceLang),
    source: 'offline-fallback',
  };
}
