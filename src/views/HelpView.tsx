import React, { useEffect, useState } from 'react';
import type { ChatMessage, NavTab } from '../lib/supabaseSchema';
import {
  askHelpAssistant,
  detectAndScrubSecrets,
  detectEmergencyTrigger,
} from '../services/ai';
import { VoiceFeedback, VoiceInputControl } from '../components/VoiceInputButton';
import { useVoiceInput } from '../hooks/useVoiceInput';
import { useLanguage } from '../i18n/LanguageContext';

interface HelpViewProps {
  languageCode: string;
  messages: ChatMessage[];
  onAddMessage: (msg: ChatMessage) => void;
  onClearHistory: () => void;
  onLogUnanswered: (q: string) => void;
  onOpenEmergency: () => void;
  onSelectTab: (tab: NavTab, preset?: string) => void;
}

export function HelpView({
  languageCode,
  messages,
  onAddMessage,
  onClearHistory,
  onLogUnanswered,
  onOpenEmergency,
  onSelectTab,
}: HelpViewProps) {
  const { t, lang } = useLanguage();
  const activeLang = lang || languageCode;
  const promptChips = [t('help.chip1'), t('help.chip2'), t('help.chip3'), t('help.chip4')];
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [serviceStatus, setServiceStatus] = useState<{
    mode: 'checking' | 'live' | 'fallback';
    model?: string;
    reason?: string;
  }>({ mode: 'checking' });

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setServiceStatus({
          mode: data.gemini === 'live' ? 'live' : 'fallback',
          model: typeof data.model === 'string' ? data.model : 'gemini-3.5-flash-lite',
          reason: typeof data.reason === 'string' ? data.reason : undefined,
        });
      })
      .catch(() => {
        if (active) {
          setServiceStatus({
            mode: 'fallback',
            reason: 'Unable to reach /api/health',
          });
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const voice = useVoiceInput({
    languageCode,
    currentText: input,
    onCommitText: setInput,
  });

  const sendQuestion = async (rawText: string) => {
    const trimmed = rawText.trim();
    if (!trimmed) return;
    setInput('');

    // HARD GUARDRAIL 1: Emergency 1930 redirect BEFORE any AI or chat reply
    if (detectEmergencyTrigger(trimmed)) {
      onOpenEmergency();
      onAddMessage({
        id: `m-${Date.now()}-u`,
        role: 'user',
        text: 'Emergency help requested (financial loss / exposed credentials).',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      });
      onAddMessage({
        id: `m-${Date.now()}-a`,
        role: 'assistant',
        text: 'I immediately opened the static red 1930 Emergency Panel for you. Call 1930 right away and contact your bank/UPI app. Do not wait for chat advice when money or credentials are involved.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        isEmergencyRedirect: true,
        actions: [{ label: 'Prepare Case in Report', tab: 'report' }],
      });
      return;
    }

    // HARD GUARDRAIL 2: Secret / OTP / PIN / card-number blocker & scrubber
    const { hasSecret, scrubbed } = detectAndScrubSecrets(trimmed);
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    onAddMessage({
      id: `m-${Date.now()}-u`,
      role: 'user',
      text: scrubbed,
      timestamp: nowTime,
    });

    if (hasSecret) {
      onAddMessage({
        id: `m-${Date.now()}-s`,
        role: 'assistant',
        text: 'Security warning: I blocked and removed what looked like an OTP, PIN, password, or card number. Please NEVER paste sensitive secrets into any chat or website. If you accidentally shared one with a caller, open Emergency 1930 now.',
        timestamp: nowTime,
        isSecretWarning: true,
        actions: [{ label: 'Check a message safely', tab: 'check' }],
      });
      return;
    }

    const recentHistory = messages
      .filter((m) => !m.isEmergencyRedirect && !m.isSecretWarning && m.text.trim().length > 0)
      .slice(-6)
      .map((m) => ({ role: m.role, text: m.text }));

    setLoading(true);
    const res = await askHelpAssistant(scrubbed, activeLang, recentHistory);
    setLoading(false);

    if (res.aiSource !== 'local-shortcut') {
      setServiceStatus({
        mode: res.aiSource === 'live-ai' || res.aiSource === 'gemini-helium' ? 'live' : 'fallback',
        model: res.modelUsed || serviceStatus.model || 'gemini-3.5-flash-lite',
        reason: res.aiSource === 'kb-fallback' ? res.fallbackReason : undefined,
      });
    }

    if (res.isUnknown) {
      onLogUnanswered(scrubbed);
    }

    onAddMessage({
      id: `m-${Date.now()}-a`,
      role: 'assistant',
      text: res.answer,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      sourceLabel: res.sourceLabel,
      sourceTab: res.sourceTab,
      actions: res.actions,
      isUnknown: res.isUnknown,
      aiSource: res.aiSource,
      modelUsed: res.modelUsed,
      fallbackReason: res.fallbackReason,
    });
  };

  return (
    <div className="view-enter flex flex-col divide-y divide-dark-outline">
      {/* Header */}
      <section className="px-3.5 py-2.5 sm:p-6 md:p-8 lg:p-10 flex flex-col md:flex-row md:items-end justify-between gap-2.5 sm:gap-3 md:gap-4 lg:gap-5">
        <div className="flex flex-col gap-0.5 sm:gap-gutter-xs max-w-2xl">
          <span className="font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-primary uppercase">
            {t('help.eyebrow')}
          </span>
          <h1 className="font-headline text-[20px] leading-[1.18] sm:text-[28px] md:text-[34px] lg:text-[42px] md:leading-[1.12] tracking-[-0.02em] font-semibold text-dark-on-surface">
            {t('help.title')}
          </h1>
          <p className="hidden sm:block font-body text-body-md text-dark-muted">
            Conversational cyber-safety help powered by {serviceStatus.model || 'gemini-3.5-flash-lite'}, grounded in our Awareness Library, 7 Golden Rules, and official routing docs. Ready to file a complaint? Switch to the <button type="button" onClick={() => onSelectTab('report')} className="text-primary underline">Incident Reporting Assistant</button>.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {serviceStatus.mode === 'live' && (
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 sm:px-3 sm:py-1.5 rounded-sm bg-dark-card border border-safe/40 font-mono text-[10px] sm:text-[11px] uppercase tracking-wider text-safe">
              <span className="w-1.5 h-1.5 rounded-full bg-safe" />
              AI · {serviceStatus.model || 'gemini-3.5-flash-lite'}
            </span>
          )}
          {serviceStatus.mode === 'fallback' && (
            <span
              title={serviceStatus.reason || 'Offline knowledge base fallback'}
              className="inline-flex items-center gap-1.5 px-2 py-0.5 sm:px-3 sm:py-1.5 rounded-sm bg-dark-card border border-warn/40 font-mono text-[10px] sm:text-[11px] uppercase tracking-wider text-warn"
            >
              <span className="w-1.5 h-1.5 rounded-full bg-warn" />
              OFFLINE KB FALLBACK
            </span>
          )}
          <button
            type="button"
            onClick={onClearHistory}
            className="h-9 md:h-11 px-3 md:px-5 rounded-sm bg-dark-card border border-dark-outline font-mono text-[10.5px] md:text-[11.5px] text-dark-muted hover:border-primary hover:text-primary w-fit"
          >
            {t('help.clearBtn')}
          </button>
        </div>
      </section>

      {/* Main Chat Container */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-dark-outline">
        <section className="lg:col-span-8 flex flex-col h-[calc(100dvh-168px)] min-h-[420px] lg:h-auto lg:min-h-[500px] bg-dark-surface">
          {/* Messages */}
          <div className="min-h-0 flex-1 p-3.5 sm:p-gutter-lg flex flex-col gap-3 sm:gap-gutter-md overflow-y-auto lg:max-h-[520px]">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col gap-1.5 max-w-2xl ${
                  m.role === 'user' ? 'self-end items-end' : 'self-start items-start'
                }`}
              >
                <div
                  className={`p-3 sm:p-4 md:p-5 rounded-sm border font-body text-[12.5px] sm:text-[13.5px] md:text-[14.5px] lg:text-[15px] leading-[1.45] md:leading-[1.55] ${
                    m.isEmergencyRedirect || m.isSecretWarning
                      ? 'bg-danger-surface border-danger text-on-danger-surface'
                      : m.role === 'user'
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-dark-card border-dark-outline text-dark-on-card'
                  }`}
                >
                  <p className="whitespace-pre-wrap">{m.text}</p>
                  {m.sourceLabel && (
                    <div className="mt-2 pt-2 border-t border-dark-outline/60 font-mono text-[11px] text-primary">
                      Source:{' '}
                      {m.sourceTab ? (
                        <button
                          type="button"
                          onClick={() => onSelectTab(m.sourceTab!)}
                          className="underline hover:opacity-80"
                        >
                          {m.sourceLabel}
                        </button>
                      ) : (
                        m.sourceLabel
                      )}
                    </div>
                  )}
                  {m.actions && m.actions.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {m.actions.map((act) => (
                        <button
                          key={act.label}
                          type="button"
                          onClick={() =>
                            act.tab === 'help'
                              ? sendQuestion(act.label)
                              : onSelectTab(act.tab, act.preset)
                          }
                          className="px-3 py-1 rounded-full bg-dark-elevated border border-primary/40 font-mono text-mono-sm text-primary hover:bg-primary hover:text-on-primary transition-colors"
                        >
                          [{act.label}]
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 px-0.5">
                  <span className="font-mono text-[10px] text-dark-muted">{m.timestamp}</span>
                  {m.role === 'assistant' &&
                    (m.aiSource === 'live-ai' || m.aiSource === 'gemini-helium') && (
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-safe">
                        <span className="w-1.5 h-1.5 rounded-full bg-safe" />
                        AI · {m.modelUsed || 'gemini-3.5-flash-lite'}
                      </span>
                    )}
                  {m.role === 'assistant' && m.aiSource === 'local-shortcut' && (
                    <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-primary">
                      <span className="w-1.5 h-1.5 rounded-full bg-primary" />
                      LOCAL · 0 quota
                    </span>
                  )}
                  {m.role === 'assistant' && m.aiSource === 'kb-fallback' && (
                    <span
                      title={m.fallbackReason || 'Offline knowledge base fallback'}
                      className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-wider text-warn"
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-warn" />
                      OFFLINE KB FALLBACK
                      {m.fallbackReason && (
                        <span className="normal-case tracking-normal text-dark-muted truncate max-w-[260px]">
                          ({m.fallbackReason})
                        </span>
                      )}
                    </span>
                  )}
                </div>
              </div>
            ))}
            {loading && (
              <div className="self-start p-gutter-md rounded-sm bg-dark-card border border-dark-outline font-mono text-mono-sm text-primary">
                {t('help.searching')}
              </div>
            )}
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendQuestion(input);
            }}
            className="shrink-0 p-3 sm:p-4 md:p-5 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-dark-card border-t border-dark-outline flex flex-col gap-2"
          >
            <div className="flex lg:flex-wrap gap-1.5 overflow-x-auto scrollbar-none pb-0.5 -mx-1 px-1">
              {promptChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => sendQuestion(chip)}
                  className="shrink-0 lg:shrink px-3 py-1.5 rounded-full bg-dark-elevated border border-dark-outline font-label text-label-sm text-dark-on-elevated hover:border-primary hover:text-primary transition-colors whitespace-nowrap"
                >
                  {chip}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={t('help.placeholder')}
                aria-label="Ask Help Assistant"
                className="flex-1 min-w-0 min-h-11 px-3.5 sm:px-4 rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-base md:text-body-md focus:border-primary focus:outline-none"
              />
              <VoiceInputControl voice={voice} />
              <button
                type="submit"
                disabled={loading}
                className="min-h-11 px-4 md:px-6 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft whitespace-nowrap shrink-0"
              >
                {t('help.send')}
              </button>
            </div>
            <VoiceFeedback voice={voice} />
          </form>
        </section>

        {/* Side Guardrails Info */}
        <aside className="lg:col-span-4 p-4 sm:p-gutter-lg bg-dark-card flex flex-col gap-gutter-md">
          <div className="p-gutter-md rounded-sm bg-danger-surface border border-danger text-on-danger-surface flex flex-col gap-2">
            <span className="font-mono text-mono-sm uppercase">Hard Guardrail · 1930</span>
            <p className="font-body text-body-md">
              Phrases like "I just transferred money" or "they have my OTP" immediately open the static red 1930 Emergency Panel before any reply.
            </p>
            <button
              type="button"
              onClick={onOpenEmergency}
              className="min-h-10 px-4 rounded-sm bg-danger text-on-danger font-label text-label-sm"
            >
              {t('help.openEmergency')}
            </button>
          </div>

          <div className="p-gutter-md rounded-sm bg-dark-surface border border-dark-outline flex flex-col gap-1.5">
            <span className="font-mono text-mono-sm text-primary uppercase">
              Secret Blocker Active
            </span>
            <p className="font-label text-label-sm text-dark-muted">
              Patterns resembling OTPs, PINs, card numbers, or passwords are automatically scrubbed and never stored in chat history.
            </p>
          </div>

          <div className="p-gutter-md rounded-sm bg-dark-surface border border-dark-outline flex flex-col gap-1.5">
            <span className="font-mono text-mono-sm text-dark-muted uppercase">
              Disclaimer
            </span>
            <p className="font-label text-label-sm text-dark-muted">
              This assistant provides general cyber-safety guidance only—nothing here is legal or financial advice.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
