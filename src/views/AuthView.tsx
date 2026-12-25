import React, { useMemo, useState } from 'react';
import { CircuitShieldLogo } from '../components/BrandSvgs';
import { MorphingWireframe } from '../components/MorphingWireframe';
import { SlidingPillTabs } from '../components/SlidingPillTabs';
import { LANGUAGES } from '../data/i18n';
import { useLanguage } from '../i18n/LanguageContext';

type AuthTab = 'signin' | 'create';
type SignInMethod = 'password' | 'otp' | 'forgot';

interface AuthViewProps {
  languageCode: string;
  isSupabaseConfigured: boolean;
  initialMode?: AuthTab;
  onOpenLanguage: () => void;
  onOpenEmergency: () => void;
  onSignInPassword: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  onSignUpPassword: (params: {
    email: string;
    password: string;
    fullName: string;
    coarseArea?: string;
  }) => Promise<{ ok: boolean; needsEmailConfirm?: boolean; error?: string }>;
  onSignInEmailOtp: (email: string) => Promise<{ ok: boolean; error?: string }>;
  onResetPassword: (email: string) => Promise<{ ok: boolean; error?: string }>;
  onSignInGoogle: () => Promise<{ ok: boolean; error?: string }>;
  onDemoAuth: (params: { alias: string; coarseArea?: string; isNewAccount?: boolean }) => void;
  onContinueAsGuest: () => void;
  onAuthSuccess: (opts?: { isNewAccount?: boolean }) => void;
}

function getPasswordStrength(password: string): { score: 0 | 1 | 2 | 3 } {
  if (!password) return { score: 0 };
  let points = 0;
  if (password.length >= 8) points += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) points += 1;
  if (/\d/.test(password) || /[^A-Za-z0-9]/.test(password)) points += 1;
  if (password.length >= 12 && points >= 2) return { score: 3 };
  if (points >= 3) return { score: 3 };
  if (points === 2) return { score: 2 };
  return { score: 1 };
}

function cleanErrorMessage(raw?: string): string {
  if (!raw) return 'Something went wrong. Please try again.';
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (
    lower.includes('over_email_send_rate_limit') ||
    lower.includes('email rate limit') ||
    lower.includes('rate limit') ||
    lower.includes('429') ||
    lower.includes('too many requests')
  ) {
    return 'Email limit reached temporarily — please try Email + Password or wait a few minutes.';
  }
  if (trimmed.startsWith('{') || trimmed.length > 220) {
    return 'Unable to complete the request right now. Please check your details and try again.';
  }
  return trimmed;
}

export function AuthView({
  languageCode,
  isSupabaseConfigured,
  initialMode = 'signin',
  onOpenLanguage,
  onOpenEmergency,
  onSignInPassword,
  onSignUpPassword,
  onSignInEmailOtp,
  onResetPassword,
  onSignInGoogle,
  onDemoAuth,
  onContinueAsGuest,
  onAuthSuccess,
}: AuthViewProps) {
  const { t } = useLanguage();
  const currentLang = LANGUAGES.find((l) => l.code === languageCode) || LANGUAGES[0];

  const [tab, setTab] = useState<AuthTab>(initialMode);
  const [signInMethod, setSignInMethod] = useState<SignInMethod>('password');

  // Form fields
  const [fullName, setFullName] = useState('');
  const [coarseArea, setCoarseArea] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  // UI feedback
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const strengthLabel =
    strength.score === 3
      ? t('auth.strengthStrong')
      : strength.score === 2
      ? t('auth.strengthFair')
      : t('auth.strengthWeak');

  const strengthBarClass =
    strength.score === 3
      ? 'bg-safe w-full'
      : strength.score === 2
      ? 'bg-warn w-2/3'
      : strength.score === 1
      ? 'bg-danger w-1/3'
      : 'bg-dark-outline w-0';

  const resetMessages = () => {
    setErrorMsg(null);
    setInfoMsg(null);
  };

  const handleTabChange = (nextId: string) => {
    const nextTab: AuthTab = nextId === 'create' ? 'create' : 'signin';
    setTab(nextTab);
    setSignInMethod('password');
    resetMessages();
  };

  const handleSignInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg(t('auth.errEmail'));
      return;
    }

    if (!isSupabaseConfigured) {
      const derivedAlias = cleanEmail.split('@')[0]?.replace(/[._-]+/g, ' ').trim() || 'Citizen';
      const formatted = derivedAlias
        .split(' ')
        .filter(Boolean)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      onDemoAuth({ alias: formatted || 'Citizen', isNewAccount: false });
      onAuthSuccess({ isNewAccount: false });
      return;
    }

    setBusy(true);
    try {
      if (signInMethod === 'otp') {
        const res = await onSignInEmailOtp(cleanEmail);
        if (!res.ok) {
          setErrorMsg(cleanErrorMessage(res.error));
        } else {
          setInfoMsg(t('auth.magicLinkSent'));
        }
      } else if (signInMethod === 'forgot') {
        const res = await onResetPassword(cleanEmail);
        if (!res.ok) {
          setErrorMsg(cleanErrorMessage(res.error));
        } else {
          setInfoMsg(t('auth.resetSent'));
        }
      } else {
        if (!password) {
          setErrorMsg(t('auth.errPasswordLen'));
          return;
        }
        const res = await onSignInPassword(cleanEmail, password);
        if (!res.ok) {
          setErrorMsg(cleanErrorMessage(res.error));
        } else {
          onAuthSuccess({ isNewAccount: false });
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    const cleanName = fullName.trim();
    const cleanEmail = email.trim();
    const cleanArea = coarseArea.trim();

    if (!cleanName) {
      setErrorMsg(t('auth.errName'));
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg(t('auth.errEmail'));
      return;
    }
    if (password.length < 8) {
      setErrorMsg(t('auth.errPasswordLen'));
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg(t('auth.errPasswordMatch'));
      return;
    }

    if (!isSupabaseConfigured) {
      onDemoAuth({ alias: cleanName, coarseArea: cleanArea || undefined, isNewAccount: true });
      onAuthSuccess({ isNewAccount: true });
      return;
    }

    setBusy(true);
    try {
      const res = await onSignUpPassword({
        email: cleanEmail,
        password,
        fullName: cleanName,
        coarseArea: cleanArea || undefined,
      });
      if (!res.ok) {
        setErrorMsg(cleanErrorMessage(res.error));
      } else if (res.needsEmailConfirm) {
        setInfoMsg(t('auth.verifyInbox'));
        setPassword('');
        setConfirmPassword('');
      } else {
        onAuthSuccess({ isNewAccount: true });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleClick = async () => {
    resetMessages();
    if (!isSupabaseConfigured) {
      onDemoAuth({ alias: 'Citizen', isNewAccount: false });
      onAuthSuccess({ isNewAccount: false });
      return;
    }
    setBusy(true);
    try {
      const res = await onSignInGoogle();
      if (!res.ok) {
        setErrorMsg(cleanErrorMessage(res.error));
      }
    } finally {
      setBusy(false);
    }
  };

  const tabItems = useMemo(
    () => [
      { id: 'signin', label: t('auth.tabSignIn') },
      { id: 'create', label: t('auth.tabCreate') },
    ],
    [t]
  );

  return (
    <div className="h-dvh w-full overflow-x-hidden overflow-y-auto lg:overflow-hidden flex flex-col bg-dark-surface text-dark-on-surface">
      {/* Compact Sticky Full-Width Top Bar (Safety First — 1930 always accessible) */}
      <header className="sticky top-0 z-30 h-[52px] md:h-16 shrink-0 w-full px-3 sm:px-5 md:px-6 lg:px-10 bg-dark-surface/95 backdrop-blur border-b border-dark-outline flex items-center justify-between gap-2 sm:gap-3">
        <div className="flex items-center gap-1.5 md:gap-2 min-w-0">
          <span className="hidden md:inline-flex shrink-0">
            <CircuitShieldLogo size={30} />
          </span>
          <span className="inline-flex md:hidden shrink-0">
            <CircuitShieldLogo size={22} />
          </span>
          <span className="font-headline text-[14px] font-semibold md:text-title-lg tracking-tight text-dark-on-surface truncate">
            Jagrik<span className="text-primary">ONE</span>
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenLanguage}
            className="h-8 px-2.5 rounded-full bg-dark-card border border-dark-outline font-mono text-mono-sm text-dark-on-card hover:border-primary hover:text-primary transition-colors flex items-center gap-1"
            aria-label="Select language"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              translate
            </span>
            <span className="uppercase text-[11px]">{currentLang.code}</span>
          </button>

          <button
            type="button"
            onClick={onOpenEmergency}
            className="h-8 px-2.5 sm:px-3 rounded-sm bg-danger text-on-danger font-mono text-[11px] uppercase tracking-wider hover:opacity-90 transition-opacity flex items-center gap-1 whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              emergency
            </span>
            <span className="hidden sm:inline">{t('auth.emergencyBtn')}</span>
            <span className="sm:hidden">1930</span>
          </button>
        </div>
      </header>

      {/* Single-Unit Split Grid */}
      <main className="w-full flex-1 min-h-0 grid grid-cols-1 lg:grid-cols-12">
        {/* Left Brand Panel (Desktop only) */}
        <section className="hidden lg:flex lg:col-span-5 flex-col items-center justify-center text-center gap-5 px-8 xl:px-12 py-4 border-r border-dark-outline bg-dark-surface min-h-0">
          <div className="flex items-center justify-center">
            <MorphingWireframe size={180} />
          </div>

          <div className="flex flex-col items-center gap-2 max-w-md">
            <span className="font-mono text-[11px] text-primary tracking-widest uppercase">
              {t('auth.eyebrow')}
            </span>
            <h1 className="font-headline text-2xl xl:text-3xl leading-tight text-dark-on-surface">
              {t('auth.headline')}
            </h1>
          </div>
        </section>

        {/* Right Auth Panel */}
        <section className="lg:col-span-7 flex items-center justify-center p-3 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-6 bg-dark-card min-h-0">
          <div className="relative w-full max-w-md mx-auto flex flex-col gap-2.5 sm:gap-3 p-3 sm:p-5 bg-dark-surface border border-dark-outline rounded-sm">
            {/* Chamfered lime corner ticks */}
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-px -left-px w-3 h-3 border-t-2 border-l-2 border-primary"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-px -right-px w-3 h-3 border-b-2 border-r-2 border-primary"
            />

            {/* Header Row: Demo micro-badge + Sliding pill switcher */}
            <div className="flex flex-col gap-2">
              {!isSupabaseConfigured && (
                <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-sm bg-dark-elevated border border-warn/50">
                  <span className="px-1.5 py-0.5 rounded-sm bg-warn/20 text-warn font-mono text-[9px] uppercase shrink-0">
                    {t('auth.demoBadge')}
                  </span>
                  <p className="font-label text-[10px] text-dark-muted leading-tight line-clamp-2">
                    {t('auth.demoNote')}
                  </p>
                </div>
              )}

              <div className="flex justify-center">
                <SlidingPillTabs
                  items={tabItems}
                  activeId={tab}
                  onChange={handleTabChange}
                  size="sm"
                  ariaLabel="Authentication mode"
                />
              </div>
            </div>

            {/* Sleek Inline Banners */}
            {errorMsg && (
              <div
                role="alert"
                className="py-2 px-3 rounded-sm bg-danger-surface border border-danger/70 text-on-danger-surface font-label text-xs flex items-center gap-2"
              >
                <span
                  className="material-symbols-outlined text-[16px] text-danger shrink-0"
                  aria-hidden="true"
                >
                  error
                </span>
                <span className="leading-snug">{errorMsg}</span>
              </div>
            )}

            {infoMsg && (
              <div
                role="status"
                className="py-2 px-3 rounded-sm bg-safe-surface border border-safe/70 text-on-safe-surface font-label text-xs flex items-center gap-2"
              >
                <span
                  className="material-symbols-outlined text-[16px] text-safe shrink-0"
                  aria-hidden="true"
                >
                  check_circle
                </span>
                <span className="leading-snug">{infoMsg}</span>
              </div>
            )}

            {/* Animated Form Body */}
            <div key={`${tab}-${signInMethod}`} className="view-enter flex flex-col gap-2.5">
              {tab === 'signin' ? (
                <form onSubmit={handleSignInSubmit} className="flex flex-col gap-2.5" noValidate>
                  {signInMethod === 'forgot' && (
                    <div className="flex flex-col gap-0.5">
                      <h2 className="font-title text-sm text-dark-on-surface">
                        {t('auth.resetTitle')}
                      </h2>
                      <p className="font-body text-xs text-dark-muted leading-snug">
                        {t('auth.resetDesc')}
                      </p>
                    </div>
                  )}

                  <div className="flex flex-col gap-1">
                    <label htmlFor="auth-email" className="font-label text-xs text-dark-muted">
                      {t('auth.emailLabel')}
                    </label>
                    <input
                      id="auth-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t('auth.emailPlaceholder')}
                      className="min-h-11 sm:h-10 px-3 py-2 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-body text-base sm:text-sm focus:border-primary focus:outline-none"
                    />
                  </div>

                  {signInMethod === 'password' && (
                    <div className="flex flex-col gap-1">
                      <div className="flex items-center justify-between gap-2">
                        <label
                          htmlFor="auth-password"
                          className="font-label text-xs text-dark-muted"
                        >
                          {t('auth.passwordLabel')}
                        </label>
                        {isSupabaseConfigured && (
                          <button
                            type="button"
                            onClick={() => {
                              setSignInMethod('forgot');
                              resetMessages();
                            }}
                            className="font-mono text-[10px] text-primary hover:underline"
                          >
                            {t('auth.forgotToggle')}
                          </button>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          id="auth-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="current-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={t('auth.passwordPlaceholder')}
                          className="w-full min-h-11 sm:h-10 pl-3 pr-10 py-2 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-body text-base sm:text-sm focus:border-primary focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                          className="absolute inset-y-0 right-0 px-2.5 flex items-center text-dark-muted hover:text-primary"
                        >
                          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
                            {showPassword ? 'visibility_off' : 'visibility'}
                          </span>
                        </button>
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-11 sm:h-10 px-4 rounded-sm bg-primary text-on-primary font-label text-sm font-semibold hover:bg-lime-soft transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5"
                  >
                    <span>
                      {signInMethod === 'otp'
                        ? busy
                          ? t('auth.sendingLink')
                          : t('auth.sendMagicLink')
                        : signInMethod === 'forgot'
                        ? busy
                          ? t('auth.sendingLink')
                          : t('auth.sendReset')
                        : busy
                        ? t('auth.signingIn')
                        : t('auth.signInCta')}
                    </span>
                    <span aria-hidden="true">↗</span>
                  </button>

                  {isSupabaseConfigured && (
                    <div className="flex items-center justify-center">
                      {signInMethod === 'forgot' ? (
                        <button
                          type="button"
                          onClick={() => {
                            setSignInMethod('password');
                            resetMessages();
                          }}
                          className="font-mono text-[10px] text-dark-muted hover:text-primary"
                        >
                          {t('auth.backToSignIn')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setSignInMethod(signInMethod === 'otp' ? 'password' : 'otp');
                            resetMessages();
                          }}
                          className="font-mono text-[10px] text-dark-muted hover:text-primary"
                        >
                          {signInMethod === 'otp'
                            ? t('auth.usePasswordToggle')
                            : t('auth.useOtpToggle')}
                        </button>
                      )}
                    </div>
                  )}
                </form>
              ) : (
                <form onSubmit={handleCreateSubmit} className="flex flex-col gap-2.5" noValidate>
                  {/* Row 1: Name / Alias + Area / City */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="flex flex-col gap-1 min-w-0">
                      <label htmlFor="reg-name" className="font-label text-xs text-dark-muted truncate">
                        {t('auth.nameLabel')}
                      </label>
                      <input
                        id="reg-name"
                        type="text"
                        autoComplete="name"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={t('auth.namePlaceholder')}
                        className="w-full min-h-11 sm:h-10 px-2.5 py-2 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-body text-base sm:text-sm focus:border-primary focus:outline-none"
                      />
                    </div>
                    <div className="flex flex-col gap-1 min-w-0">
                      <label htmlFor="reg-area" className="font-label text-xs text-dark-muted truncate">
                        {t('auth.areaLabel')}
                      </label>
                      <input
                        id="reg-area"
                        type="text"
                        value={coarseArea}
                        onChange={(e) => setCoarseArea(e.target.value)}
                        placeholder={t('auth.areaPlaceholder')}
                        className="w-full min-h-11 sm:h-10 px-2.5 py-2 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-body text-base sm:text-sm focus:border-primary focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Row 2: Email */}
                  <div className="flex flex-col gap-1">
                    <label htmlFor="reg-email" className="font-label text-xs text-dark-muted">
                      {t('auth.emailLabel')}
                    </label>
                    <input
                      id="reg-email"
                      type="email"
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t('auth.emailPlaceholder')}
                      className="min-h-11 sm:h-10 px-3 py-2 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-body text-base sm:text-sm focus:border-primary focus:outline-none"
                    />
                  </div>

                  {/* Row 3: Password + Confirm Password */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <div className="flex flex-col gap-1 min-w-0">
                      <div className="flex items-center justify-between gap-1">
                        <label
                          htmlFor="reg-password"
                          className="font-label text-xs text-dark-muted truncate"
                        >
                          {t('auth.passwordLabel')}
                        </label>
                        {password.length > 0 && (
                          <span
                            className={`font-mono text-[9px] uppercase shrink-0 ${
                              strength.score === 3
                                ? 'text-safe'
                                : strength.score === 2
                                ? 'text-warn'
                                : 'text-danger'
                            }`}
                          >
                            {strengthLabel}
                          </span>
                        )}
                      </div>
                      <div className="relative">
                        <input
                          id="reg-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder={t('auth.passwordPlaceholder')}
                          className="w-full min-h-11 sm:h-10 pl-2.5 pr-9 py-2 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-body text-base sm:text-sm focus:border-primary focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          aria-label={showPassword ? t('auth.hidePassword') : t('auth.showPassword')}
                          className="absolute inset-y-0 right-0 px-2 flex items-center text-dark-muted hover:text-primary"
                        >
                          <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                            {showPassword ? 'visibility_off' : 'visibility'}
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-col gap-1 min-w-0">
                      <label
                        htmlFor="reg-confirm"
                        className="font-label text-xs text-dark-muted truncate"
                      >
                        {t('auth.confirmLabel')}
                      </label>
                      <div className="relative">
                        <input
                          id="reg-confirm"
                          type={showConfirm ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder={t('auth.confirmPlaceholder')}
                          className="w-full min-h-11 sm:h-10 pl-2.5 pr-9 py-2 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-body text-base sm:text-sm focus:border-primary focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirm((v) => !v)}
                          aria-label={showConfirm ? t('auth.hidePassword') : t('auth.showPassword')}
                          className="absolute inset-y-0 right-0 px-2 flex items-center text-dark-muted hover:text-primary"
                        >
                          <span className="material-symbols-outlined text-[17px]" aria-hidden="true">
                            {showConfirm ? 'visibility_off' : 'visibility'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Compact live password strength bar */}
                  <div className="w-full h-1 bg-dark-elevated rounded-sm overflow-hidden -mt-1">
                    <div className={`h-full transition-all duration-300 ${strengthBarClass}`} />
                  </div>

                  <p className="font-label text-[10px] text-dark-muted leading-tight">
                    {t('auth.consentNote')}
                  </p>

                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-11 sm:h-10 px-4 rounded-sm bg-primary text-on-primary font-label text-sm font-semibold hover:bg-lime-soft transition-colors disabled:opacity-60 flex items-center justify-center gap-1.5"
                  >
                    <span>{busy ? t('auth.creating') : t('auth.createCta')}</span>
                    <span aria-hidden="true">↗</span>
                  </button>
                </form>
              )}
            </div>

            {/* Thin OR Divider + Google OAuth */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center gap-3 my-1">
                <div className="h-px flex-1 bg-dark-outline" />
                <span className="font-mono text-[10px] text-dark-muted uppercase">
                  {t('auth.orDivider')}
                </span>
                <div className="h-px flex-1 bg-dark-outline" />
              </div>

              <button
                type="button"
                disabled={busy}
                onClick={() => void handleGoogleClick()}
                className="min-h-11 sm:h-10 px-4 rounded-sm bg-dark-card border border-dark-outline text-dark-on-card font-label text-sm hover:border-primary hover:text-primary transition-colors disabled:opacity-60 flex items-center justify-center gap-2"
              >
                <span className="font-mono text-[12px] font-bold text-primary" aria-hidden="true">
                  G
                </span>
                <span>{t('auth.googleBtn')}</span>
              </button>
            </div>

            {/* Single-line Guest Access Footer */}
            <div className="pt-2 border-t border-dark-outline flex items-center justify-center">
              <button
                type="button"
                onClick={onContinueAsGuest}
                className="font-label text-xs text-dark-on-surface hover:text-primary underline underline-offset-4 transition-colors whitespace-nowrap"
              >
                {t('auth.guestBtn')}
              </button>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
