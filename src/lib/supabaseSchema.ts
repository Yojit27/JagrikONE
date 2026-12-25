/**
 * JagrikONE — Supabase Postgres + PostGIS + pgvector Schema Types
 *
 * RLS & Security View Intent (documented for production Postgres deployment):
 * - profiles: Row-Level Security (auth.uid() = id). Public leaderboards read from a
 *   sanitized view `public_profiles_opt_in` (only alias, level, badges when opt_in_public = true).
 * - cases & case_events & evidence: Strict RLS (auth.uid() = user_id). Evidence files live in a
 *   private Storage bucket with signed URLs and server-side EXIF/PII redaction previews.
 * - community_reports: Public reads go strictly through `public_community_reports_view` which strips
 *   reporter_id and exact coords. Reports appear immediately from report #1 in a 24-hour accumulation
 *   bundle (`window_started_at` -> `dispatch_at`) before directed routing to the matched authority.
 * - number_reports: Never exposes individual reporter rows or labels any number a "scammer".
 *   Counts are aggregated neutrally inside active 24-hour accumulation windows.
 * - patterns: PostGIS `geography(Point, 4326)` snapped to coarse pincode/area centroid (~2km jitter).
 * - authority_routes: Read-only public config table; maintained by editorial team with last_verified.
 * - awareness_articles & kb_chunks: Public read; pgvector `embedding vector(768)` used for RAG lookup.
 * - alerts: Public read filtered by coarse area/pincode.
 * - family_links: Mutual consent required (`status = 'accepted'`).
 */

export type SeverityLevel = 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';

export type VerdictType = 'LIKELY_SAFE' | 'SUSPICIOUS' | 'LIKELY_SCAM' | 'UNCERTAIN';

export type CaseStatus =
  | 'Awaiting citizen action'
  | 'Submitted'
  | 'Acknowledgement recorded'
  | 'Response received'
  | 'Escalation available'
  | 'Resolved / Closed';

export type VerificationLevel =
  | 'Unverified community report'
  | 'Accumulating 24h bundle'
  | 'Dispatched to authority'
  | 'Officially confirmed incident';

export type DispatchStatus = 'accumulating' | 'dispatched';

export type ContactMethod =
  | 'Phone call'
  | 'SMS'
  | 'WhatsApp'
  | 'Email'
  | 'Social media'
  | 'Website / QR';

export type ScamCategory =
  | 'Fake bank KYC'
  | 'Digital arrest'
  | 'Task & job scams'
  | 'Fake electricity-bill SMS'
  | 'Prize & lottery'
  | 'Fake customer-care numbers'
  | 'QR-code payment tricks'
  | 'Investment schemes'
  | 'Loan-app harassment'
  | 'Other / Unsure';

export type NavTab =
  | 'home'
  | 'check'
  | 'report'
  | 'cases'
  | 'nearby'
  | 'map'
  | 'awareness'
  | 'procedure'
  | 'help'
  | 'about'
  | 'profile';

export interface Profile {
  id: string;
  alias: string;
  coarseArea: string;
  pincode: string;
  languageCode: string;
  theme?: 'dark' | 'light';
  onboardingCompleted?: boolean;
  seniorMode: boolean;
  voiceInputEnabled: boolean;
  points: number;
  dailyCounts: Record<string, Record<string, number>>; // date -> action -> count
  stats: {
    checksCompleted: number;
    reportsPrepared: number;
    evidenceUploaded: number;
    corroborationsMade: number;
    quizzesPassed: number;
    courseLessonsCompleted: number;
    sharesCompleted: number;
    followUpsRecorded: number;
    familyAlertsSent: number;
  };
  notifications: {
    localAlerts: boolean;
    ladderReminders: boolean;
    quietHours: boolean;
  };
  privacy: {
    optInCommunityShare: boolean;
    optInPublicBadge: boolean;
  };
  authMethod: 'guest' | 'phone_otp' | 'email' | 'google';
}

export interface FamilyLink {
  id: string;
  name: string;
  relation: string;
  channel: string;
  status: 'accepted' | 'pending';
  addedAt: string;
}

export interface EvidenceItem {
  id: string;
  caseId: string;
  label: string;
  type: 'screenshot' | 'receipt' | 'call_log' | 'message_text';
  redactedPreview: boolean;
  blurSensitive?: boolean;
  sizeBytes?: number;
  uploadedAt: string;
  dataUrl?: string;
  note?: string;
}

export interface PublicBlurredEvidencePreview {
  id: string;
  label: string;
  uploadedAt: string;
  dataUrl: string;
}

export interface CaseEvent {
  id: string;
  caseId: string;
  dayLabel: string;
  title: string;
  detail: string;
  timestamp: string;
  type: 'status' | 'evidence' | 'reminder' | 'response' | 'escalation' | 'resolved';
}

export interface EscalationStageState {
  stageNumber: 1 | 2 | 3 | 4 | 5 | 6;
  status: 'completed' | 'active' | 'upcoming' | 'paused' | 'hidden';
  publicAccountabilityChoice?: 'pending' | 'approved' | 'edited' | 'declined';
  publicAccountabilityDraft?: string;
}

export interface CyberCase {
  id: string;
  title: string;
  category: ScamCategory;
  contactMethod: ContactMethod;
  summary: string;
  severity: SeverityLevel;
  severityReason: string;
  status: CaseStatus;
  moneyLost: boolean;
  lossRange: string;
  affectedBank?: string;
  whenHappened: string;
  sharedCredentials: boolean;
  vulnerableAffected: boolean;
  recommendedRouteId: string;
  acknowledgementNumber?: string;
  filedAt: string; // ISO date
  daysElapsedOverride?: number; // For illustrative demo timeline clarity
  isIllustrativeDemo?: boolean;
  shareToCommunity: boolean;
  responseNote?: string;
  events: CaseEvent[];
  evidence: EvidenceItem[];
  stages: EscalationStageState[];
  draftText: string;
  originalDescription?: string;
  originalLanguage?: string;
  translationConfirmed?: boolean;
  coarseArea?: string;
  city?: string;
  pincode?: string;
  lat?: number;
  lng?: number;
}

export interface CommunityReport {
  id: string;
  scamType: ScamCategory;
  contactMethod: ContactMethod;
  whatWasAsked: string;
  lossRange: string;
  coarseArea: string;
  city?: string;
  pincode: string;
  lat?: number;
  lng?: number;
  windowLabel: string;
  independentReports: number;
  accumulatedReports: number;
  windowStartedAt: string; // ISO timestamp
  dispatchAt: string; // ISO timestamp = windowStartedAt + 24h
  dispatchStatus: DispatchStatus;
  dispatchedAt?: string; // ISO timestamp when window closed
  targetAuthority: string;
  reportedIdentifier?: string;
  numberOrHandle?: string; // Neutral reported identifier (caller IDs can be spoofed)
  verification: VerificationLevel;
  redactedSummary?: string;
  severity?: SeverityLevel;
  severityReason?: string;
  routedAuthority?: string;
  evidenceCount?: number;
  blurredEvidencePreviews?: PublicBlurredEvidencePreview[];
  isIllustrative?: boolean;
  userSupported?: boolean;
  createdAt: string;
}

export interface NumberReport {
  id: string;
  maskedIdentifier: string;
  independentCount: number;
  windowDays: number;
  associatedCategory: ScamCategory;
}

export interface ThreatCluster {
  id: string;
  label: string;
  coarseArea: string;
  pincode: string;
  lat: number;
  lng: number;
  svgX: number; // Fallback dark SVG map coordinates (0-1000)
  svgY: number; // Fallback dark SVG map coordinates (0-620)
  category: ScamCategory;
  independentReports: number;
  velocityWoW: string;
  similarityScoreLabel: 'High script overlap' | 'Moderate overlap' | 'Emerging signal';
  verification: VerificationLevel;
  summary: string;
  confidenceInputs: {
    independentReports: string;
    descriptionSimilarity: string;
    recency: string;
    supportingEvidence: string;
    authorityConfirmation: string;
  };
  layers: Array<'density' | 'velocity' | 'similarity'>;
  isIllustrative?: boolean;
}

export interface AuthorityRoute {
  id: string;
  scenario: string;
  matchCategories: ScamCategory[];
  requiresMoneyLoss?: boolean;
  primaryAuthority: string;
  secondaryAuthority?: string;
  portalLabel: string;
  portalUrl: string;
  helpline?: string;
  guidance: string;
  grievancePageUrl: string;
  lastVerified: string;
}

export interface AwarenessArticle {
  id: string;
  category: ScamCategory;
  title: string;
  howItWorks: string;
  redFlags: string[];
  whatToDo: string[];
  whereToReport: string;
  lastReviewed: string;
  sourceLabel: string;
  sourceUrl: string;
}

export interface KbChunk {
  id: string;
  title: string;
  keywords: string[];
  answer: string;
  sourceLabel: string;
  sourceTab: NavTab;
  actions?: Array<{ label: string; tab: NavTab; preset?: string }>;
}

export interface SafetyAlert {
  id: string;
  title: string;
  area: string;
  category: ScamCategory;
  verification: VerificationLevel;
  summary: string;
  issuedLabel: string;
  isIllustrative?: boolean;
}

export interface CheckResult {
  verdict: VerdictType;
  verdictLabel: string;
  summary: string;
  reasons: string[];
  communityMatch: string | null;
  whatToDo: string[];
  suggestedCategory: ScamCategory;
  suggestedContactMethod: ContactMethod;
  source: 'gemini' | 'offline-fallback';
  modelUsed?: string;
  fallbackUsed?: boolean;
  rawInput: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  sourceLabel?: string;
  sourceTab?: NavTab;
  actions?: Array<{ label: string; tab: NavTab; preset?: string }>;
  isEmergencyRedirect?: boolean;
  isSecretWarning?: boolean;
  isUnknown?: boolean;
  aiSource?: 'live-ai' | 'gemini-helium' | 'kb-fallback' | 'local-shortcut';
  modelUsed?: string;
  fallbackReason?: string;
}

export interface DisputeRecord {
  id: string;
  reportId: string;
  identifier: string;
  reason: string;
  contact: string;
  submittedAt: string;
}

export interface UnansweredLog {
  id: string;
  question: string;
  timestamp: string;
}
