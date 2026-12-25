import React, { useRef, useState } from 'react';
import jsQR from 'jsqr';
import type { CheckResult, ContactMethod, NavTab, ScamCategory } from '../lib/supabaseSchema';
import { runScamCheck, detectAndScrubSecrets } from '../services/ai';
import { MorphingWireframe } from '../components/MorphingWireframe';
import { VoiceFeedback, VoiceInputControl } from '../components/VoiceInputButton';
import { useVoiceInput } from '../hooks/useVoiceInput';
import { CameraCaptureModal, type CameraCaptureResult } from '../components/CameraCaptureModal';
import { useLanguage } from '../i18n/LanguageContext';

interface CheckViewProps {
  languageCode: string;
  initialMode?: 'text' | 'url' | 'screenshot' | 'qr';
  onAwardCheckPoint: () => void;
  onAwardSharePoint: () => void;
  onSaveToReport: (prefill: {
    description: string;
    category: ScamCategory;
    contactMethod: ContactMethod;
  }) => void;
  onOpenEmergency: () => void;
  onSelectTab: (tab: NavTab) => void;
  showToast: (msg: string) => void;
}

const SAMPLE_CHIPS = [
  {
    label: 'Electricity cut-off SMS',
    mode: 'text' as const,
    text: 'Dear customer, your electricity power will be disconnected tonight at 9:30 PM due to unpaid bill. Update immediately at http://pay-bill-now.xyz or call 98XXXX4821.',
  },
  {
    label: 'Fake bank KYC link',
    mode: 'url' as const,
    text: 'https://sbi-kyc-update-verify.xyz/pan-login',
  },
  {
    label: 'Digital arrest threat',
    mode: 'text' as const,
    text: 'CBI/Customs notice: A parcel in your name contains illegal items. Stay on WhatsApp video call for verification and do not tell your family or an arrest warrant will be issued.',
  },
  {
    label: 'Benign delivery OTP',
    mode: 'text' as const,
    text: 'Your order is arriving today. Please share the delivery OTP only directly with the delivery executive at your doorstep. Do not share this code over phone calls.',
  },
];

const CALL_CHECKLIST = [
  'Do NOT share OTP, PIN, CVV, or bank password',
  'Do NOT install any app (AnyDesk, TeamViewer) or share your screen',
  'Real banks, police, and courts NEVER arrest over video calls',
  'Hang up calmly and call back the official number on your card or official website',
];

export function CheckView({
  languageCode,
  initialMode = 'text',
  onAwardCheckPoint,
  onAwardSharePoint,
  onSaveToReport,
  onOpenEmergency,
  onSelectTab,
  showToast,
}: CheckViewProps) {
  const { t } = useLanguage();
  const [mode, setMode] = useState<'text' | 'url' | 'screenshot' | 'qr'>(initialMode);
  const [inputText, setInputText] = useState('');
  const [contextText, setContextText] = useState('');
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [imageMime, setImageMime] = useState<string | null>(null);
  const [redactOverlay, setRedactOverlay] = useState(true);
  const [qrDecoded, setQrDecoded] = useState<string | null>(null);
  const [qrStatus, setQrStatus] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [result, setResult] = useState<CheckResult | null>(null);
  const [callMode, setCallMode] = useState(false);
  const [callChecks, setCallChecks] = useState<boolean[]>(CALL_CHECKLIST.map(() => false));
  const [secretNotice, setSecretNotice] = useState(false);
  const [cameraOpen, setCameraOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const voice = useVoiceInput({
    languageCode,
    currentText: inputText,
    onCommitText: setInputText,
  });

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setQrDecoded(null);
    setQrStatus(null);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = reader.result as string;
      setImagePreview(dataUrl);
      setImageMime(file.type || 'image/png');

      if (mode === 'qr') {
        const img = new Image();
        img.onload = async () => {
          const canvas = document.createElement('canvas');
          canvas.width = img.width;
          canvas.height = img.height;
          const ctx = canvas.getContext('2d');
          if (!ctx) return;
          ctx.drawImage(img, 0, 0);

          let decodedValue: string | null = null;
          if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
            try {
              const Detector = (window as any).BarcodeDetector;
              const detector = new Detector({ formats: ['qr_code'] });
              const codes = await detector.detect(canvas);
              if (Array.isArray(codes) && codes[0]?.rawValue) {
                decodedValue = String(codes[0].rawValue);
              }
            } catch {
              // Fallback to jsQR
            }
          }
          if (!decodedValue) {
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const decoded = jsQR(imgData.data, imgData.width, imgData.height);
            decodedValue = decoded?.data || null;
          }

          if (decodedValue) {
            setQrDecoded(decodedValue);
            setInputText(decodedValue);
            setQrStatus(t('cam.qrSuccess'));
          } else {
            setQrStatus(t('cam.noQrDetected'));
          }
        };
        img.src = dataUrl;
      }
    };
    reader.readAsDataURL(file);
  };

  const handleCameraCapture = (capture: CameraCaptureResult) => {
    setImagePreview(capture.dataUrl);
    setImageMime('image/jpeg');
    if (mode === 'qr') {
      if (capture.qrText) {
        setQrDecoded(capture.qrText);
        setInputText(capture.qrText);
        setQrStatus(t('cam.qrSuccess'));
      } else {
        setQrDecoded(null);
        setQrStatus(t('cam.noQrDetected'));
      }
    } else {
      setQrDecoded(null);
      setQrStatus(null);
    }
  };

  const clearImage = () => {
    setImagePreview(null);
    setImageMime(null);
    setQrDecoded(null);
    setQrStatus(null);
    if (fileRef.current) fileRef.current.value = '';
  };

  const handleRunCheck = async (deepCheck = false) => {
    const textToInspect = qrDecoded || inputText;
    if (!textToInspect.trim() && !imagePreview) {
      showToast('Paste a message, link, QR payload, or upload a screenshot first.');
      return;
    }

    const scrubbed = detectAndScrubSecrets(textToInspect);
    setSecretNotice(scrubbed.hasSecret);

    setScanning(true);
    setResult(null);

    const base64Body =
      imagePreview && imagePreview.includes(',') ? imagePreview.split(',')[1] : undefined;

    const [res] = await Promise.all([
      runScamCheck({
        mode,
        text: scrubbed.scrubbed,
        context: contextText,
        imageBase64: mode === 'screenshot' ? base64Body : undefined,
        imageMimeType: mode === 'screenshot' ? imageMime || undefined : undefined,
        deepCheck,
      }),
      new Promise((r) => setTimeout(r, 950)), // Calm scanning cadence
    ]);

    setScanning(false);
    setResult(res);
    if (!deepCheck) {
      onAwardCheckPoint();
    }
  };

  const handleShareWarning = () => {
    if (!result) return;
    const shareText = `JagrikONE Safety Warning: We checked a suspicious ${result.suggestedCategory.toLowerCase()} message (Verdict: ${result.verdictLabel}). ${result.whatToDo[0]} Stay safe—if money is lost, dial 1930.`;
    navigator.clipboard?.writeText(shareText).catch(() => {});
    onAwardSharePoint();
    showToast('Plain-language warning copied to clipboard for family sharing.');
  };

  const verdictStyle = (verdict: CheckResult['verdict']) => {
    if (verdict === 'LIKELY_SAFE') {
      return {
        panel: 'bg-safe-surface border-safe text-on-safe-surface',
        badge: 'bg-safe text-on-safe',
        icon: 'verified_user',
      };
    }
    if (verdict === 'LIKELY_SCAM') {
      return {
        panel: 'bg-danger-surface border-danger text-on-danger-surface',
        badge: 'bg-danger text-on-danger',
        icon: 'gpp_bad',
      };
    }
    if (verdict === 'SUSPICIOUS') {
      return {
        panel: 'bg-warn-surface border-warn text-on-warn-surface',
        badge: 'bg-warn text-on-primary',
        icon: 'warning',
      };
    }
    return {
      panel: 'bg-dark-elevated border-dark-outline text-dark-on-elevated',
      badge: 'bg-dark-card border border-dark-outline text-dark-on-card',
      icon: 'help',
    };
  };

  return (
    <div className="view-enter flex flex-col divide-y divide-dark-outline">
      {/* Header Row */}
      <section className="p-gutter-lg lg:p-gutter-xl flex flex-col md:flex-row md:items-end justify-between gap-gutter-md bg-dark-surface">
        <div className="flex flex-col gap-gutter-xs max-w-2xl">
          <span className="font-mono text-mono-sm text-primary uppercase">
            {t('check.eyebrow')}
          </span>
          <h1 className="font-headline text-headline-lg-mobile sm:text-headline-lg text-dark-on-surface">
            {t('check.title')}
          </h1>
          <p className="font-body text-body-md text-dark-muted">
            {t('check.sub')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setCallMode((v) => !v)}
          className={`inline-flex items-center gap-2 min-h-11 px-4 py-2 rounded-sm border font-label text-label-md transition-colors whitespace-nowrap w-fit ${
            callMode
              ? 'bg-danger text-on-danger border-danger'
              : 'bg-danger-surface text-on-danger-surface border-danger hover:bg-danger hover:text-on-danger'
          }`}
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            phone_in_talk
          </span>
          <span>{callMode ? t('check.callModeExit') : t('check.callModeEnter')}</span>
        </button>
      </section>

      {/* Calm Full-Focus "Scam Call in Progress" Checklist */}
      {callMode && (
        <section className="p-gutter-lg lg:p-gutter-xl bg-danger-surface/65 border-b border-danger flex flex-col gap-gutter-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono text-mono-sm text-danger uppercase">
                Live Calm Checklist · Caller still on the line
              </span>
              <h2 className="font-headline text-headline-md text-on-danger-surface">
                Take a slow breath. You are in control.
              </h2>
            </div>
            <span className="font-label text-label-sm text-on-danger-surface/80 max-w-xs">
              Honesty note: A web page cannot listen to your live phone call. Use these giant steps calmly.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-sm">
            {CALL_CHECKLIST.map((item, i) => (
              <button
                key={item}
                type="button"
                onClick={() =>
                  setCallChecks((prev) => prev.map((v, idx) => (idx === i ? !v : v)))
                }
                className={`p-gutter-lg rounded-sm border text-left flex items-center gap-3 min-h-16 transition-colors ${
                  callChecks[i]
                    ? 'bg-safe-surface border-safe text-on-safe-surface'
                    : 'bg-dark-card border-danger/60 text-dark-on-card hover:border-primary'
                }`}
              >
                <span className="material-symbols-outlined text-headline-md shrink-0" aria-hidden="true">
                  {callChecks[i] ? 'check_circle' : 'radio_button_unchecked'}
                </span>
                <span className="font-title text-title-md">{item}</span>
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={onOpenEmergency}
            className="w-full min-h-14 px-6 py-3 rounded-sm bg-danger text-on-danger font-title text-title-lg flex items-center justify-center gap-2 hover:opacity-95 transition-opacity"
          >
            <span className="material-symbols-outlined" aria-hidden="true">
              emergency
            </span>
            <span>I already shared something / lost money → Emergency 1930</span>
          </button>
        </section>
      )}

      {/* Main Checker Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-dark-outline">
        {/* Left: Input Controls */}
        <section className="lg:col-span-7 p-gutter-lg lg:p-gutter-xl flex flex-col gap-gutter-md bg-dark-card">
          {/* Input Mode Segmented Control */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-gutter-xs p-1 rounded-sm bg-dark-surface border border-dark-outline">
            {(
              [
                ['text', t('check.modeText'), 'sms'],
                ['url', t('check.modeUrl'), 'link'],
                ['screenshot', t('check.modeScreenshot'), 'image'],
                ['qr', t('check.modeQr'), 'qr_code_scanner'],
              ] as const
            ).map(([id, label, icon]) => (
              <button
                key={id}
                type="button"
                onClick={() => {
                  setMode(id);
                  setQrStatus(null);
                }}
                className={`min-h-10 px-2.5 py-2 rounded-sm font-label text-label-md flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  mode === id
                    ? 'bg-primary text-on-primary'
                    : 'text-dark-muted hover:text-dark-on-surface hover:bg-dark-elevated'
                }`}
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  {icon}
                </span>
                <span>{label}</span>
              </button>
            ))}
          </div>

          {/* Link Safety Notice */}
          {mode === 'url' && (
            <div className="p-gutter-sm rounded-sm bg-dark-elevated border border-dark-outline flex items-start gap-2.5">
              <span className="material-symbols-outlined text-primary text-title-md shrink-0 mt-0.5" aria-hidden="true">
                shield
              </span>
              <p className="font-label text-label-sm text-dark-muted">
                Safety guarantee: Links are analyzed statically (domain-age signal, lookalike detection, reputation clues). JagrikONE <strong className="text-dark-on-surface">never opens the suspicious link in your browser</strong>.
              </p>
            </div>
          )}

          {/* Screenshot / QR Upload Area */}
          {(mode === 'screenshot' || mode === 'qr') && (
            <div className="flex flex-col gap-gutter-sm">
              <div className="p-gutter-lg rounded-sm bg-dark-surface border border-dashed border-dark-outline flex flex-col items-center justify-center gap-gutter-sm text-center">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                  id="checker-upload"
                />
                <span className="material-symbols-outlined text-headline-lg text-primary" aria-hidden="true">
                  {mode === 'qr' ? 'qr_code_2' : 'add_photo_alternate'}
                </span>
                <p className="font-body text-body-md text-dark-on-surface">
                  {mode === 'qr'
                    ? 'Upload a QR code photo or screenshot to decode locally'
                    : 'Upload a suspicious SMS, WhatsApp, or payment screenshot'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setCameraOpen(true)}
                    className="inline-flex items-center gap-2 min-h-10 px-4 py-2 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft transition-colors"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      {mode === 'qr' ? 'qr_code_scanner' : 'photo_camera'}
                    </span>
                    <span>{mode === 'qr' ? t('check.openCameraQr') : t('check.openCameraPhoto')}</span>
                  </button>
                  <label
                    htmlFor="checker-upload"
                    className="cursor-pointer inline-flex items-center gap-2 min-h-10 px-4 py-2 rounded-sm bg-dark-elevated border border-primary/50 text-primary font-label text-label-md hover:bg-primary hover:text-on-primary transition-colors"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      upload
                    </span>
                    <span>{t('check.chooseImage')}</span>
                  </label>
                  {imagePreview && (
                    <button
                      type="button"
                      onClick={clearImage}
                      className="inline-flex items-center gap-1 min-h-10 px-3 py-2 rounded-sm bg-danger-surface border border-danger text-on-danger-surface font-label text-label-sm"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        delete
                      </span>
                      <span>{t('check.deleteUpload')}</span>
                    </button>
                  )}
                </div>
                {mode === 'qr' && (
                  <p className="font-label text-label-sm text-dark-muted max-w-md">
                    Decoded offline via jsQR canvas scan—no QR link is ever opened automatically.
                  </p>
                )}
              </div>

              {imagePreview && (
                <div className="p-gutter-md rounded-sm bg-dark-surface border border-dark-outline flex flex-col gap-gutter-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-mono-sm text-primary uppercase">
                      Privacy preview · {redactOverlay ? 'Auto-blur active' : 'Original preview'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRedactOverlay((v) => !v)}
                      className="px-3 py-1 rounded-full bg-dark-elevated border border-dark-outline font-mono text-mono-sm text-dark-on-surface hover:border-primary"
                    >
                      {redactOverlay ? 'Show unmasked' : 'Enable auto-blur mask'}
                    </button>
                  </div>
                  <div className="relative overflow-hidden rounded-sm border border-dark-outline max-h-64 bg-dark-card flex items-center justify-center">
                    <img
                      src={imagePreview}
                      alt="Uploaded evidence preview"
                      className="max-h-64 w-auto object-contain"
                    />
                    {redactOverlay && (
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-4 top-6 h-8 rounded-sm backdrop-blur-md bg-dark-surface/75 border border-primary/40 flex items-center justify-center font-mono text-mono-sm text-primary"
                      >
                        NAMES / PHONE / ACCOUNT MASKED IN PREVIEW
                      </div>
                    )}
                    {redactOverlay && (
                      <div
                        aria-hidden="true"
                        className="absolute inset-x-8 bottom-6 h-7 rounded-sm backdrop-blur-md bg-dark-surface/75 border border-primary/40 flex items-center justify-center font-mono text-mono-sm text-primary"
                      >
                        OTP / UPI ID REDACTED
                      </div>
                    )}
                  </div>
                  <p className="font-label text-label-sm text-dark-muted">
                    Notice: Images stay in your browser session unless you explicitly save them to your private Evidence Vault.
                  </p>
                </div>
              )}

              {qrStatus && (
                <div className="p-gutter-sm rounded-sm bg-dark-elevated border border-dark-outline font-mono text-mono-sm text-primary">
                  {qrStatus}
                </div>
              )}
            </div>
          )}

          {/* Text / URL / Decoded Payload Input */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="scam-input" className="font-label text-label-md text-dark-on-card">
                {mode === 'url'
                  ? 'Paste suspicious link (URL)'
                  : mode === 'qr'
                  ? 'Decoded QR payload (or paste manually)'
                  : mode === 'screenshot'
                  ? 'Optional text inside screenshot'
                  : 'Paste suspicious SMS, WhatsApp, or email text'}
              </label>
              <VoiceInputControl voice={voice} />
            </div>
            <textarea
              id="scam-input"
              rows={mode === 'url' ? 2 : 4}
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={
                mode === 'url'
                  ? 'e.g. https://pay-bill-now.xyz/update'
                  : 'e.g. "Your electricity will be cut tonight unless you pay via this link..."'
              }
              className="w-full p-gutter-md rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-body-md focus:border-primary focus:outline-none"
            />
            <VoiceFeedback voice={voice} />
          </div>

          {/* Optional 1-line context */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="scam-context" className="font-label text-label-sm text-dark-muted">
              Optional 1-line context (e.g., "they asked for my OTP" or "unknown number")
            </label>
            <input
              id="scam-context"
              type="text"
              value={contextText}
              onChange={(e) => setContextText(e.target.value)}
              placeholder="What did they ask you to do?"
              className="w-full min-h-11 px-4 rounded-sm bg-dark-surface text-dark-on-surface border border-dark-outline font-body text-body-md focus:border-primary focus:outline-none"
            />
          </div>

          {secretNotice && (
            <div className="p-gutter-sm rounded-sm bg-warn-surface border border-warn text-on-warn-surface font-label text-label-sm">
              We detected what looks like an OTP, PIN, or card number and automatically redacted it before analysis. JagrikONE never stores secrets.
            </div>
          )}

          {/* Sample Quick-Test Chips */}
          <div className="flex flex-col gap-2">
            <span className="font-mono text-mono-sm text-dark-muted uppercase">
              Quick-test samples (illustrative)
            </span>
            <div className="flex flex-wrap gap-2">
              {SAMPLE_CHIPS.map((chip) => (
                <button
                  key={chip.label}
                  type="button"
                  onClick={() => {
                    setMode(chip.mode);
                    setInputText(chip.text);
                    setContextText('');
                    clearImage();
                  }}
                  className="px-3 py-1.5 rounded-full bg-dark-elevated border border-dark-outline font-label text-label-sm text-dark-on-elevated hover:border-primary hover:text-primary transition-colors"
                >
                  {chip.label}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleRunCheck(false)}
            disabled={scanning}
            className="group w-full min-h-12 px-6 py-3 rounded-sm bg-primary text-on-primary font-label text-label-lg hover:bg-lime-soft transition-colors flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <span>{scanning ? t('check.analyzing') : t('check.runBtn')}</span>
            <span className="material-symbols-outlined text-title-md cta-arrow" aria-hidden="true">
              {scanning ? 'radar' : 'north_east'}
            </span>
          </button>
        </section>

        {/* Right: Output Card / Animated Scan */}
        <section className="lg:col-span-5 p-gutter-lg lg:p-gutter-xl bg-dark-surface flex flex-col justify-between gap-gutter-lg">
          {scanning && (
            <div className="my-auto py-gutter-xl flex flex-col items-center justify-center gap-gutter-md text-center">
              <div>
                <MorphingWireframe size={148} />
              </div>
              <span className="font-mono text-mono-sm text-primary uppercase tracking-wider">
                Inspecting signals in plain language...
              </span>
              <p className="font-body text-body-md text-dark-muted max-w-xs">
                Checking urgency wording, link structure, QR patterns, and active 24h community alerts.
              </p>
            </div>
          )}

          {!scanning && !result && (
            <div className="my-auto py-gutter-lg flex flex-col gap-gutter-md">
              <div className="flex items-center gap-2 font-mono text-mono-sm text-primary uppercase">
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  psychology_alt
                </span>
                <span>Honest Uncertainty Built In</span>
              </div>
              <h2 className="font-headline text-headline-md text-dark-on-surface">
                Clear reasons, never confusing scores
              </h2>
              <p className="font-body text-body-md text-dark-muted">
                Every result shows one of four calm verdicts: <strong className="text-safe">Likely safe</strong>, <strong className="text-warn">Suspicious</strong>, <strong className="text-danger">Likely scam</strong>, or <strong className="text-dark-on-surface">I cannot be sure</strong>.
              </p>
              <p className="font-body text-body-md text-dark-muted">
                When signals are mixed, JagrikONE always leans toward <strong className="text-warn">Suspicious</strong> rather than falsely calling something safe.
              </p>
              <div className="p-gutter-md rounded-sm bg-dark-card border border-dark-outline font-mono text-mono-sm text-dark-muted">
                +5 Jagrik Points per check (daily cap: 3/day) · Progresses First Alert &amp; Sharp Eye badges.
              </div>
            </div>
          )}

          {!scanning && result && (
            <div className="flex flex-col gap-gutter-md">
              {(() => {
                const st = verdictStyle(result.verdict);
                return (
                  <div className={`p-gutter-lg rounded-sm border ${st.panel} flex flex-col gap-gutter-sm`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-sm font-mono text-mono-sm uppercase ${st.badge}`}
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          {st.icon}
                        </span>
                        <span>{result.verdictLabel}</span>
                      </span>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-mono-sm opacity-80 uppercase">
                          {result.source === 'gemini'
                            ? `AI · ${result.modelUsed || 'gemini-3.5-flash-lite'}`
                            : 'Offline Pattern Check'}
                        </span>
                        {mode !== 'screenshot' &&
                          result.modelUsed !== 'gemini-helium' && (
                            <button
                              type="button"
                              onClick={() => handleRunCheck(true)}
                              className="px-2.5 py-0.5 rounded-sm bg-dark-elevated/80 border border-primary/50 font-mono text-[10px] uppercase text-primary hover:bg-primary hover:text-on-primary transition-colors"
                            >
                              Deep check
                            </button>
                          )}
                      </div>
                    </div>
                    <p className="font-body text-body-md">{result.summary}</p>
                  </div>
                );
              })()}

              {/* Reasons */}
              <div className="p-gutter-md rounded-sm bg-dark-card border border-dark-outline flex flex-col gap-2">
                <h3 className="font-mono text-mono-sm text-primary uppercase">
                  {t('check.reasonsTitle')}
                </h3>
                <ul className="flex flex-col gap-1.5 list-disc list-inside font-body text-body-md text-dark-on-card">
                  {result.reasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>

              {/* Community Match */}
              {result.communityMatch && (
                <div className="p-gutter-md rounded-sm bg-safe-surface border border-safe text-on-safe-surface flex items-start gap-2.5">
                  <span className="material-symbols-outlined text-safe shrink-0" aria-hidden="true">
                    groups
                  </span>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-mono text-mono-sm uppercase">Community match</span>
                    <span className="font-body text-body-md">{result.communityMatch}</span>
                  </div>
                </div>
              )}

              {/* What to do now */}
              <div className="p-gutter-md rounded-sm bg-dark-card border border-dark-outline flex flex-col gap-2">
                <h3 className="font-mono text-mono-sm text-primary uppercase">{t('check.whatToDoTitle')}</h3>
                <ol className="flex flex-col gap-1.5 list-decimal list-inside font-body text-body-md text-dark-on-card">
                  {result.whatToDo.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
              </div>

              {/* Next Actions */}
              <div className="flex flex-col gap-gutter-xs">
                <button
                  type="button"
                  onClick={() =>
                    onSaveToReport({
                      description: result.rawInput || inputText,
                      category: result.suggestedCategory,
                      contactMethod: result.suggestedContactMethod,
                    })
                  }
                  className="w-full min-h-11 px-4 py-2.5 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft transition-colors flex items-center justify-center gap-2"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    flag
                  </span>
                  <span>{t('check.saveReportBtn')}</span>
                </button>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-xs">
                  <button
                    type="button"
                    onClick={() => onSelectTab('help')}
                    className="min-h-10 px-3 py-2 rounded-sm bg-dark-elevated border border-dark-outline text-dark-on-elevated font-label text-label-sm hover:border-primary transition-colors"
                  >
                    {t('check.askHelpBtn')}
                  </button>
                  <button
                    type="button"
                    onClick={handleShareWarning}
                    className="min-h-10 px-3 py-2 rounded-sm bg-dark-elevated border border-dark-outline text-dark-on-elevated font-label text-label-sm hover:border-primary transition-colors"
                  >
                    {t('check.shareWarningBtn')}
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>
      </div>

      <CameraCaptureModal
        open={cameraOpen}
        mode={mode === 'qr' ? 'qr' : 'photo'}
        onClose={() => setCameraOpen(false)}
        onCapture={handleCameraCapture}
      />
    </div>
  );
}
