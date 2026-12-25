import React, { useState } from 'react';
import type { NavTab } from '../lib/supabaseSchema';
import type { CourseProgress } from '../store/useJagrikStore';
import {
  AWARENESS_ARTICLES,
  QUICK_QUIZ_QUESTIONS,
  SCAM_OF_THE_WEEK,
} from '../data/awarenessData';
import { SAFETY_ALERTS } from '../data/seedData';
import { useLanguage } from '../i18n/LanguageContext';
import { AutoTranslate } from '../components/AutoTranslate';

interface VideoLesson {
  id: string;
  code: string;
  title: string;
  source: string;
  url: string;
  summary: string;
  takeaway: string;
}

const VIDEO_COURSE_LESSONS: VideoLesson[] = [
  {
    id: 'lesson-01',
    code: 'MODULE 01',
    title: 'Spotting Scams & Safe Digital Habits',
    source: 'CyberDost I4C (Ministry of Home Affairs)',
    url: 'https://www.youtube.com/@cyberdosti4c',
    summary: 'Learn everyday digital hygiene and how fraudsters target citizens online.',
    takeaway: 'Pause before tapping urgent links or unknown numbers — verify on the official app first.',
  },
  {
    id: 'lesson-02',
    code: 'MODULE 02',
    title: 'Avoiding UPI, OTP & QR Code Tricks',
    source: 'Reserve Bank of India (RBI Kehta Hai)',
    url: 'https://www.youtube.com/results?search_query=RBI+Kehta+Hai+UPI+OTP+QR+fraud+safety',
    summary: 'Why you never enter a UPI PIN or scan a QR code to receive money.',
    takeaway: 'UPI PIN and QR scans are only for sending money — never to receive a refund or payment.',
  },
  {
    id: 'lesson-03',
    code: 'MODULE 03',
    title: 'Understanding "Digital Arrest" Scams',
    source: 'CyberDost I4C Official Awareness',
    url: 'https://www.youtube.com/results?search_query=CyberDost+I4C+digital+arrest+scam+awareness',
    summary: 'Real police and agencies never arrest or interrogate anyone over video calls.',
    takeaway: 'No real police, CBI, or court conducts arrests or demands deposits over a video call.',
  },
  {
    id: 'lesson-04',
    code: 'MODULE 04',
    title: 'Reporting Suspicious Calls via Chakshu',
    source: 'Department of Telecommunications (Sanchar Saathi)',
    url: 'https://www.youtube.com/@DoT_India',
    summary: 'How to report fake calls, SMS, and WhatsApp numbers before anyone loses money.',
    takeaway: 'Use Chakshu on Sanchar Saathi when no money was lost to flag suspicious calls or messages.',
  },
  {
    id: 'lesson-05',
    code: 'MODULE 05',
    title: 'UPI Payment Safety & Golden-Hour Action',
    source: 'NPCI Official',
    url: 'https://www.youtube.com/@NPCI_Official',
    summary: 'Verifying recipients, avoiding screen-sharing apps, and acting fast with 1930.',
    takeaway: 'Never install screen-sharing apps for support — if money moves, dial 1930 immediately.',
  },
];

interface AwarenessViewProps {
  initialSection?: string;
  courseProgress: CourseProgress;
  onWatchCourseLesson: (lessonId: string) => void;
  onToggleCourseLesson: (lessonId: string) => void;
  onSelectTab: (tab: NavTab) => void;
  onAwardQuizPass: () => void;
  onAwardShare: () => void;
  showToast: (msg: string) => void;
}

export function AwarenessView({
  initialSection,
  courseProgress,
  onWatchCourseLesson,
  onToggleCourseLesson,
  onSelectTab,
  onAwardQuizPass,
  onAwardShare,
  showToast,
}: AwarenessViewProps) {
  const { t } = useLanguage();
  const [takeawayChecks, setTakeawayChecks] = useState<Record<string, boolean>>({});
  const completedCount = courseProgress.completedIds.length;
  const coursePct = Math.round((completedCount / VIDEO_COURSE_LESSONS.length) * 100);
  const graduateEarned = completedCount >= VIDEO_COURSE_LESSONS.length;
  const [catFilter, setCatFilter] = useState('ALL');
  const [quizOpen, setQuizOpen] = useState(initialSection === 'quiz');
  const [mobileTab, setMobileTab] = useState<'course' | 'scripts' | 'quiz' | 'rules'>(
    initialSection === 'quiz' ? 'quiz' : 'course'
  );
  const [expandedScriptId, setExpandedScriptId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [submittedQuiz, setSubmittedQuiz] = useState(false);

  const filteredArticles =
    catFilter === 'ALL'
      ? AWARENESS_ARTICLES
      : AWARENESS_ARTICLES.filter((a) => a.category === catFilter);

  const correctCount = QUICK_QUIZ_QUESTIONS.reduce(
    (acc, q) => (answers[q.id] === q.correctIndex ? acc + 1 : acc),
    0
  );
  const quizPct = Math.round((correctCount / QUICK_QUIZ_QUESTIONS.length) * 100);

  const handleSubmitQuiz = () => {
    if (Object.keys(answers).length < QUICK_QUIZ_QUESTIONS.length) {
      showToast('Answer all 5 quick scenarios to see your result.');
      return;
    }
    setSubmittedQuiz(true);
    if (quizPct >= 80) {
      onAwardQuizPass();
    }
  };

  const handleShareWeekly = () => {
    navigator.clipboard?.writeText(SCAM_OF_THE_WEEK.shareText).catch(() => {});
    onAwardShare();
    showToast('Scam of the week warning copied for WhatsApp / family groups.');
  };

  return (
    <div className="view-enter flex flex-col divide-y divide-dark-outline">
      {/* Header */}
      <section className="px-3.5 py-3 sm:px-6 sm:py-5 md:px-8 md:py-7 lg:px-10 lg:py-8 flex flex-col md:flex-row md:items-end justify-between gap-2.5 sm:gap-3 md:gap-4 lg:gap-5">
        <div className="flex flex-col gap-1 sm:gap-gutter-xs max-w-2xl">
          <span className="font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-primary uppercase">
            {t('aw.eyebrow')}
          </span>
          <h1 className="font-headline text-[20px] leading-[1.18] sm:text-[28px] md:text-[34px] lg:text-[42px] md:leading-[1.12] tracking-[-0.02em] font-semibold text-dark-on-surface">
            {t('aw.title')}
          </h1>
          <p className="font-body text-[12.5px] sm:text-[13.5px] md:text-[14.5px] lg:text-[15px] leading-[1.45] md:leading-[1.55] text-dark-muted">
            {t('aw.sub')}
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setQuizOpen((v) => !v);
            setMobileTab('quiz');
          }}
          className="hidden md:inline-flex items-center justify-center h-9 md:h-11 px-4 md:px-6 rounded-sm bg-primary text-on-primary font-label text-[12.5px] md:text-[14px] font-semibold hover:bg-lime-soft whitespace-nowrap w-fit"
        >
          {quizOpen ? t('aw.hideQuiz') : t('aw.startQuiz')}
        </button>
      </section>

      {/* Mobile-only 1-row sub-tab bar */}
      <div className="md:hidden sticky top-[52px] sm:top-14 z-20 px-3 py-2 bg-dark-card/95 backdrop-blur border-b border-dark-outline">
        <div
          role="tablist"
          aria-label="Awareness sections"
          className="grid grid-cols-4 gap-1 p-1 rounded-full bg-dark-surface border border-dark-outline"
        >
          {(
            [
              ['course', 'Course'],
              ['scripts', 'Scripts'],
              ['quiz', 'Quiz'],
              ['rules', 'Rules'],
            ] as const
          ).map(([id, label]) => {
            const active = mobileTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setMobileTab(id);
                  if (id === 'quiz') setQuizOpen(true);
                }}
                className={`h-8 px-1 rounded-full font-mono text-[11px] font-medium transition-colors truncate ${
                  active
                    ? 'bg-primary text-on-primary font-semibold'
                    : 'text-dark-muted hover:text-dark-on-surface'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive Quick Quiz */}
      {(quizOpen || mobileTab === 'quiz') && (
        <section
          className={`${
            mobileTab === 'quiz'
              ? quizOpen
                ? 'flex'
                : 'flex md:hidden'
              : 'hidden md:flex'
          } p-3 sm:p-4 md:p-5 lg:p-6 lg:p-gutter-xl bg-dark-card flex-col gap-3 sm:gap-gutter-md`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-primary uppercase">
                Would you spot this? · Pass at 80%+
              </span>
              <h2 className="font-headline text-[15px] sm:text-[18px] md:text-[22px] lg:text-[26px] leading-[1.25] font-semibold text-dark-on-card">
                2-minute Cyber Safety Quiz
              </h2>
            </div>
            {submittedQuiz && (
              <span
                className={`px-3 py-1 rounded-sm font-mono text-mono-sm ${
                  quizPct >= 80 ? 'bg-safe text-on-safe' : 'bg-warn text-on-primary'
                }`}
              >
                Score: {correctCount} / {QUICK_QUIZ_QUESTIONS.length} ({quizPct}%)
              </span>
            )}
          </div>

          <div className="flex flex-col gap-gutter-md">
            {QUICK_QUIZ_QUESTIONS.map((q, qi) => (
              <div
                key={q.id}
                className="p-gutter-md rounded-sm bg-dark-surface border border-dark-outline flex flex-col gap-2"
              >
                <p className="font-title text-title-md text-dark-on-surface">
                  {qi + 1}. {q.prompt}
                </p>
                <div className="flex flex-col gap-1.5">
                  {q.options.map((opt, oi) => {
                    const picked = answers[q.id] === oi;
                    const isRight = q.correctIndex === oi;
                    let cls =
                      'bg-dark-card border-dark-outline text-dark-on-card hover:border-primary';
                    if (submittedQuiz && isRight) {
                      cls = 'bg-safe-surface border-safe text-on-safe-surface';
                    } else if (submittedQuiz && picked && !isRight) {
                      cls = 'bg-danger-surface border-danger text-on-danger-surface';
                    } else if (picked) {
                      cls = 'bg-dark-elevated border-primary text-primary';
                    }
                    return (
                      <button
                        key={opt}
                        type="button"
                        disabled={submittedQuiz}
                        onClick={() => setAnswers((p) => ({ ...p, [q.id]: oi }))}
                        className={`p-3 rounded-sm border text-left font-body text-body-md transition-colors ${cls}`}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
                {submittedQuiz && (
                  <p className="font-label text-label-sm text-primary pt-1">
                    Why: {q.explanation}
                  </p>
                )}
              </div>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {!submittedQuiz ? (
              <button
                type="button"
                onClick={handleSubmitQuiz}
                className="min-h-11 px-6 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft"
              >
                Check answers
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setAnswers({});
                  setSubmittedQuiz(false);
                }}
                className="min-h-11 px-5 rounded-sm bg-dark-elevated border border-dark-outline text-dark-on-elevated font-label text-label-md hover:border-primary"
              >
                Retake quiz
              </button>
            )}
          </div>
        </section>
      )}

      {/* Curated YouTube Cyber Safety Video Course */}
      <section
        className={`${
          mobileTab === 'course' ? 'flex' : 'hidden md:flex'
        } px-3.5 py-3 sm:px-6 sm:py-5 md:px-8 md:py-7 lg:px-10 lg:py-8 bg-dark-surface flex-col gap-2.5 sm:gap-3 md:gap-4 lg:gap-5`}
      >
        <div className="p-3 sm:p-4 md:p-5 lg:p-6 rounded-sm bg-dark-card border border-dark-outline flex flex-col gap-2 sm:gap-3 md:gap-4">
          <div className="flex flex-wrap items-start justify-between gap-2 sm:gap-3 md:gap-4">
            <div className="flex flex-col gap-1 max-w-3xl">
              <span className="font-mono text-[10px] md:text-[11.5px] tracking-[0.05em] text-primary uppercase">
                {t('aw.courseEyebrow')}
              </span>
              <h2 className="font-headline text-[15px] sm:text-[18px] md:text-[22px] lg:text-[26px] leading-[1.25] font-semibold text-dark-on-surface">
                {t('aw.courseTitle')}
              </h2>
              <p className="font-body text-[12.5px] sm:text-[13.5px] md:text-[14.5px] lg:text-[15px] leading-[1.45] md:leading-[1.55] text-dark-muted">
                Watch official awareness lessons on YouTube, confirm the key takeaway, and mark each module complete (+10 Jagrik Points each, +50 bonus when all 5 are finished).
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-sm font-mono text-mono-sm uppercase border ${
                  graduateEarned
                    ? 'bg-safe border-safe text-on-safe'
                    : 'bg-dark-elevated border-dark-outline text-dark-muted'
                }`}
              >
                <span className="material-symbols-outlined text-label-md" aria-hidden="true">
                  {graduateEarned ? 'workspace_premium' : 'lock'}
                </span>
                <span>{graduateEarned ? 'EARNED!' : 'LOCKED'}</span>
              </span>
              <button
                type="button"
                onClick={() => onSelectTab('profile')}
                className="font-mono text-mono-sm text-primary hover:underline whitespace-nowrap"
              >
                CG Badge
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1.5 pt-1">
            <div className="flex items-center justify-between font-mono text-mono-sm tabular-nums">
              <span className="text-dark-on-card">
                {completedCount} / {VIDEO_COURSE_LESSONS.length} lessons completed
              </span>
              <span className="text-primary">{coursePct}%</span>
            </div>
            <div className="w-full h-[2px] bg-dark-outline overflow-hidden">
              <div
                className={`h-full transition-[width] duration-500 ${
                  graduateEarned ? 'bg-safe' : 'bg-primary'
                }`}
                style={{ width: `${coursePct}%` }}
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-md">
          {VIDEO_COURSE_LESSONS.map((lesson) => {
            const watched = courseProgress.watchedIds.includes(lesson.id);
            const completed = courseProgress.completedIds.includes(lesson.id);
            const takeawayChecked = Boolean(takeawayChecks[lesson.id]) || completed;
            return (
              <article
                key={lesson.id}
                className={`p-3 sm:p-gutter-lg rounded-sm border flex flex-col justify-between gap-2.5 sm:gap-gutter-md transition-colors duration-200 ${
                  completed
                    ? 'border-safe bg-safe-surface/35'
                    : 'border-dark-outline bg-dark-card hover:border-primary/50'
                }`}
              >
                <div className="flex flex-col gap-gutter-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-mono-sm text-primary uppercase">
                      {lesson.code}
                    </span>
                    <div className="flex items-center gap-1.5">
                      {watched && !completed && (
                        <span className="px-2 py-0.5 rounded-sm bg-dark-elevated border border-primary/40 font-mono text-[10px] text-primary uppercase">
                          Opened
                        </span>
                      )}
                      {completed && (
                        <span className="px-2 py-0.5 rounded-sm bg-safe font-mono text-[10px] text-on-safe uppercase">
                          {t('aw.completed')}
                        </span>
                      )}
                    </div>
                  </div>

                  <h3 className="font-title text-title-lg text-dark-on-card">
                    <AutoTranslate text={lesson.title} />
                  </h3>
                  <span className="font-mono text-[11px] text-dark-muted">{lesson.source}</span>
                  <p className="font-body text-body-md text-dark-muted pt-1">
                    <AutoTranslate text={lesson.summary} />
                  </p>
                </div>

                <div className="flex flex-col gap-2.5 pt-gutter-sm border-t border-dark-outline">
                  <button
                    type="button"
                    disabled={completed}
                    onClick={() =>
                      setTakeawayChecks((prev) => ({
                        ...prev,
                        [lesson.id]: !prev[lesson.id],
                      }))
                    }
                    className="flex items-start gap-2 text-left rounded-sm p-2 bg-dark-surface/70 border border-dark-outline hover:border-primary/50 disabled:cursor-default transition-colors"
                  >
                    <span
                      className={`material-symbols-outlined text-title-md shrink-0 mt-0.5 ${
                        takeawayChecked ? 'text-safe' : 'text-dark-muted'
                      }`}
                      aria-hidden="true"
                    >
                      {takeawayChecked ? 'check_box' : 'check_box_outline_blank'}
                    </span>
                    <span className="font-label text-label-sm text-dark-on-surface">
                      <strong className="font-mono text-[10px] text-primary uppercase mr-1">
                        Takeaway:
                      </strong>
                      {lesson.takeaway}
                    </span>
                  </button>

                  <div className="grid grid-cols-2 sm:flex sm:flex-row sm:flex-wrap gap-2">
                    <a
                      href={lesson.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onWatchCourseLesson(lesson.id)}
                      className="group w-full sm:flex-1 sm:min-w-[150px] min-h-9 sm:min-h-10 px-2.5 sm:px-3 rounded-sm bg-dark-elevated border border-primary/50 text-primary font-label text-[12px] sm:text-label-sm hover:bg-primary hover:text-on-primary transition-colors inline-flex items-center justify-center gap-1 whitespace-nowrap"
                    >
                      <span className="sm:hidden">Watch</span>
                      <span className="hidden sm:inline">{t('aw.watchYoutube')}</span>
                      <span
                        className="material-symbols-outlined text-[15px] sm:text-title-md cta-arrow"
                        aria-hidden="true"
                      >
                        north_east
                      </span>
                    </a>

                    <button
                      type="button"
                      onClick={() => {
                        if (!completed && !takeawayChecked) {
                          showToast('Check the quick 1-line takeaway box above first.');
                          return;
                        }
                        onToggleCourseLesson(lesson.id);
                      }}
                      className={`w-full sm:flex-1 sm:min-w-[150px] min-h-9 sm:min-h-10 px-2.5 sm:px-3 rounded-sm font-label text-[12px] sm:text-label-sm transition-colors inline-flex items-center justify-center gap-1 whitespace-nowrap ${
                        completed
                          ? 'bg-safe text-on-safe hover:opacity-90'
                          : takeawayChecked
                          ? 'bg-primary text-on-primary hover:bg-lime-soft'
                          : 'bg-dark-surface border border-dark-outline text-dark-muted hover:border-primary hover:text-dark-on-surface'
                      }`}
                    >
                      <span className="material-symbols-outlined text-[15px] sm:text-title-md" aria-hidden="true">
                        {completed ? 'check_circle' : 'task_alt'}
                      </span>
                      <span className="sm:hidden">{completed ? 'Done' : 'Done'}</span>
                      <span className="hidden sm:inline">
                        {completed ? t('aw.completed') : t('aw.markComplete')}
                      </span>
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Scam of the Week + 7 Golden Rules */}
      <div
        className={`${
          mobileTab === 'rules' ? 'grid' : 'hidden md:grid'
        } grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-dark-outline`}
      >
        <article className="lg:col-span-5 p-gutter-lg lg:p-gutter-xl bg-dark-card flex flex-col justify-between gap-gutter-md">
          <div className="flex flex-col gap-gutter-sm">
            <span className="font-mono text-mono-sm text-primary uppercase">
              {t('aw.scamOfWeek')}
            </span>
            <h2 className="font-headline text-headline-md text-dark-on-card">
              {t('aw.scamOfWeekTitle')}
            </h2>
            <p className="font-body text-body-md text-dark-muted">{t('aw.scamOfWeekSummary')}</p>
            <span className="font-mono text-[11px] text-dark-muted">
              {SCAM_OF_THE_WEEK.sourceNote}
            </span>
          </div>
          <button
            type="button"
            onClick={handleShareWeekly}
            className="min-h-11 px-4 rounded-sm bg-primary text-on-primary font-label text-label-md hover:bg-lime-soft inline-flex items-center justify-center gap-2"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              share
            </span>
            <span>{t('aw.copyWarning')}</span>
          </button>
        </article>

        <article className="lg:col-span-7 p-gutter-lg lg:p-gutter-xl bg-dark-surface flex flex-col gap-gutter-md">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-headline text-headline-md text-dark-on-surface">
              {t('aw.goldenRules')}
            </h2>
            <span className="font-mono text-mono-sm text-primary uppercase">Memorize &amp; Share</span>
          </div>
          <ol className="grid grid-cols-1 sm:grid-cols-2 gap-gutter-sm">
            {(
              [
                'aw.rule1',
                'aw.rule2',
                'aw.rule3',
                'aw.rule4',
                'aw.rule5',
                'aw.rule6',
                'aw.rule7',
              ] as const
            ).map((ruleKey, i) => (
              <li
                key={ruleKey}
                className="p-gutter-sm rounded-sm bg-dark-card border border-dark-outline flex items-start gap-2.5"
              >
                <span className="font-mono text-mono-sm text-primary shrink-0">0{i + 1}</span>
                <span className="font-body text-body-md text-dark-on-card">{t(ruleKey)}</span>
              </li>
            ))}
          </ol>
        </article>
      </div>

      {/* Latest Alerts */}
      <section
        className={`${
          mobileTab === 'rules' ? 'flex' : 'hidden md:flex'
        } p-3.5 sm:p-gutter-lg lg:p-gutter-xl bg-dark-card flex-col gap-3 sm:gap-gutter-md`}
      >
        <h2 className="font-title text-title-lg text-dark-on-card">
          {t('aw.latestAlerts')}
        </h2>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-sm">
          {SAFETY_ALERTS.map((al) => (
            <article
              key={al.id}
              className="p-gutter-md rounded-sm bg-dark-surface border border-dark-outline flex flex-col gap-2"
            >
              <span className="font-mono text-[11px] text-primary">{al.verification}</span>
              <h3 className="font-title text-title-md text-dark-on-surface">
                <AutoTranslate text={al.title} />
              </h3>
              <p className="font-body text-body-md text-dark-muted">
                <AutoTranslate text={al.summary} />
              </p>
              <span className="font-mono text-[11px] text-dark-muted mt-auto">
                {al.area} · {al.issuedLabel}
              </span>
            </article>
          ))}
        </div>
      </section>

      {/* Filterable 9-Category Scam Script Library */}
      <section
        className={`${
          mobileTab === 'scripts' ? 'flex' : 'hidden md:flex'
        } px-3.5 sm:px-8 lg:px-10 py-3.5 sm:py-5 lg:py-8 flex-col gap-3 sm:gap-gutter-md`}
      >
        <div className="flex flex-wrap items-center justify-between gap-gutter-sm">
          <h2 className="font-headline text-headline-md text-dark-on-surface">
            Scam Script Library (9 categories)
          </h2>
          <select
            aria-label="Filter library category"
            value={catFilter}
            onChange={(e) => setCatFilter(e.target.value)}
            className="w-full sm:w-auto min-h-11 sm:min-h-10 px-3 rounded-sm bg-dark-card text-dark-on-card border border-dark-outline font-body text-base md:text-body-md"
          >
            <option value="ALL">All 9 categories</option>
            {AWARENESS_ARTICLES.map((a) => (
              <option key={a.id} value={a.category}>
                {a.category}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-2 md:gap-gutter-md">
          {filteredArticles.map((art) => {
            const isExpanded = expandedScriptId === art.id;
            return (
              <article
                key={art.id}
                className="rounded-sm bg-dark-card border border-dark-outline flex flex-col justify-between md:p-gutter-lg md:gap-gutter-md overflow-hidden"
              >
                {/* Mobile 1-line compact accordion header */}
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => setExpandedScriptId(isExpanded ? null : art.id)}
                  className="md:hidden w-full px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:bg-dark-elevated/40 transition-colors"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="font-title text-[13px] font-semibold text-dark-on-card truncate">
                      {art.title}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="px-1.5 py-0.5 rounded-sm bg-dark-elevated border border-dark-outline font-mono text-[9.5px] text-primary uppercase max-w-[92px] truncate">
                      {art.category}
                    </span>
                    <span
                      className={`material-symbols-outlined text-[18px] text-dark-muted transition-transform duration-200 ${
                        isExpanded ? 'rotate-180 text-primary' : ''
                      }`}
                      aria-hidden="true"
                    >
                      expand_more
                    </span>
                  </div>
                </button>

                {/* Body: collapsible on < md, always visible on md+ */}
                <div
                  className={`${
                    isExpanded ? 'flex border-t border-dark-outline px-3 py-3' : 'hidden'
                  } md:flex md:border-t-0 md:p-0 flex-col justify-between gap-3 md:gap-gutter-md flex-1`}
                >
                  <div className="flex flex-col gap-gutter-xs">
                    <span className="hidden md:inline font-mono text-mono-sm text-primary uppercase">
                      {art.category}
                    </span>
                    <h3 className="hidden md:block font-title text-title-lg text-dark-on-card">
                      {art.title}
                    </h3>
                    <p className="font-body text-[12.5px] md:text-body-md text-dark-muted">
                      {art.howItWorks}
                    </p>

                    <div className="pt-2">
                      <span className="font-mono text-[11px] text-danger uppercase">Red flags</span>
                      <ul className="list-disc list-inside font-label text-label-sm text-dark-on-card/90 mt-1 space-y-0.5">
                        {art.redFlags.map((f) => (
                          <li key={f}>{f}</li>
                        ))}
                      </ul>
                    </div>

                    <div className="pt-2">
                      <span className="font-mono text-[11px] text-safe uppercase">What to do</span>
                      <ul className="list-disc list-inside font-label text-label-sm text-dark-muted mt-1 space-y-0.5">
                        {art.whatToDo.map((w) => (
                          <li key={w}>{w}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 pt-gutter-sm border-t border-dark-outline">
                    <span className="font-mono text-[11px] text-dark-muted">
                      Report: {art.whereToReport}
                    </span>
                    <span className="font-mono text-[10px] text-dark-muted">
                      Reviewed {art.lastReviewed} ·{' '}
                      <a
                        href={art.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-primary hover:underline"
                      >
                        {art.sourceLabel}
                      </a>
                    </span>
                    <div className="flex gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => onSelectTab('check')}
                        className="flex-1 min-h-9 px-3 rounded-sm bg-dark-elevated border border-dark-outline text-dark-on-elevated font-label text-label-sm hover:border-primary"
                      >
                        Check a message
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectTab('help')}
                        className="flex-1 min-h-9 px-3 rounded-sm bg-dark-elevated border border-dark-outline text-primary font-label text-label-sm hover:border-primary"
                      >
                        Ask assistant
                      </button>
                    </div>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* For Families & Groups */}
      <section
        className={`${
          mobileTab === 'rules' ? 'grid' : 'hidden md:grid'
        } p-3.5 sm:p-gutter-lg lg:p-gutter-xl bg-dark-card grid-cols-1 md:grid-cols-2 gap-4 sm:gap-gutter-lg`}
      >
        <div className="flex flex-col gap-2">
          <span className="font-mono text-mono-sm text-primary uppercase">
            For Families &amp; Groups
          </span>
          <h2 className="font-headline text-headline-md text-dark-on-card">
            Protect seniors, societies &amp; colleges together
          </h2>
          <p className="font-body text-body-md text-dark-muted">
            Enable Senior Mode in Profile for larger text and one giant help button, or print this clean society/college awareness poster summary.
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            <button
              type="button"
              onClick={() => onSelectTab('profile')}
              className="min-h-10 px-4 rounded-sm bg-primary text-on-primary font-label text-label-sm"
            >
              Manage Family Circle
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="no-print min-h-10 px-4 rounded-sm bg-dark-elevated border border-dark-outline text-dark-on-elevated font-label text-label-sm hover:border-primary"
            >
              Print Poster Preview
            </button>
          </div>
        </div>
        <div className="p-gutter-lg rounded-sm bg-dark-surface border border-primary/40 flex flex-col gap-2">
          <span className="font-mono text-mono-sm text-primary uppercase">
            Printable Poster Preview
          </span>
          <h3 className="font-headline text-headline-md text-dark-on-surface">
            Before you click or pay — PAUSE.
          </h3>
          <p className="font-body text-body-md text-dark-muted">
            1. Never share OTP, PIN, or CVV. · 2. No police arrest on video call. · 3. Electricity cut-off SMS links are fake. · 4. Lost money? Dial <strong className="text-danger">1930</strong> immediately.
          </p>
        </div>
      </section>
    </div>
  );
}
