import type { AwarenessArticle, KbChunk } from '../lib/supabaseSchema';

export const SEVEN_GOLDEN_RULES = [
  'Never share OTP, PIN, CVV, or passwords with anyone on a call or link.',
  'Police, courts, and banks NEVER arrest or interrogate citizens over video calls.',
  'Pause when a message creates urgency, fear, or a "tonight/within 1 hour" deadline.',
  'Never install remote-access apps (like AnyDesk or TeamViewer) or share your screen.',
  'Do not tap unexpected links or scan QR codes sent to "receive" money.',
  'Hang up immediately and call back using the official number printed on your card or official website.',
  'If money is lost, dial 1930 immediately and alert your bank or UPI app.',
];

export const SCAM_OF_THE_WEEK = {
  title: 'Fake electricity cut-off SMS',
  summary:
    'Messages claiming power will be disconnected tonight unless you pay through an unknown link or call a personal mobile number are fake. Always verify bills inside your official electricity board app.',
  shareText:
    'Cyber Safety Alert (via JagrikONE): Beware of SMS claiming your electricity will be cut tonight unless you click a link or call a mobile number. Do NOT pay or install apps. Always verify inside your official electricity app. If money is lost, dial 1930 immediately.',
  sourceNote: 'Illustrative weekly awareness advisory',
};

export const AWARENESS_ARTICLES: AwarenessArticle[] = [
  {
    id: 'art-kyc',
    category: 'Fake bank KYC',
    title: 'Fake bank KYC suspension SMS & calls',
    howItWorks:
      'Callers or messages claim your bank account or SIM will be blocked today unless you update KYC through a lookalike link or share an OTP.',
    redFlags: [
      'Threatens immediate account freeze within hours',
      'Uses shortened or misspelled domains (e.g., bank-kyc-update.xyz)',
      'Asks for OTP, debit card CVV, or net banking password',
    ],
    whatToDo: [
      'Do not click the link or read out any OTP.',
      'Close the message and open your official banking app directly.',
      'Report suspicious calls/SMS without loss on Chakshu.',
    ],
    whereToReport: 'Chakshu (no loss) · 1930 + NCRP (money lost)',
    lastReviewed: '2026-11-10',
    sourceLabel: 'NCRP Cyber Safety Advisory',
    sourceUrl: 'https://cybercrime.gov.in',
  },
  {
    id: 'art-digital-arrest',
    category: 'Digital arrest',
    title: 'Digital arrest video-call threats',
    howItWorks:
      'Impersonators posing as police, CBI, customs, or regulators claim a parcel or SIM in your name is linked to crime and keep you isolated on a video call.',
    redFlags: [
      'Demands you stay on video call and not tell family',
      'Shows fake arrest warrants or uniformed backgrounds',
      'Asks for a "security deposit" or "verification transfer"',
    ],
    whatToDo: [
      'Remember: No Indian law enforcement agency conducts "digital arrests".',
      'Disconnect the call and immediately tell a trusted family member.',
      'Verify independently via local police or dial 1930 if money was moved.',
    ],
    whereToReport: '1930 + NCRP · Local cyber cell',
    lastReviewed: '2026-11-12',
    sourceLabel: 'Chakshu / Sanchar Saathi',
    sourceUrl: 'https://sancharsaathi.gov.in/sfc/',
  },
  {
    id: 'art-electricity',
    category: 'Fake electricity-bill SMS',
    title: 'Fake electricity cut-off SMS',
    howItWorks:
      'An SMS sent from a regular mobile number warns that electricity will be cut tonight due to unpaid bills, instructing you to call back or tap a link.',
    redFlags: [
      'Sent from a personal 10-digit mobile number instead of an official sender ID',
      'No customer account number or official utility name mentioned',
      'Pressures you to pay a small "₹10 verification fee" or download an APK',
    ],
    whatToDo: [
      'Check your official electricity board app or last printed bill.',
      'Never install an APK file sent on WhatsApp.',
      'Flag the number on Chakshu.',
    ],
    whereToReport: 'Chakshu · 1930 + NCRP if money lost',
    lastReviewed: '2026-11-14',
    sourceLabel: 'Sanchar Saathi Advisory',
    sourceUrl: 'https://sancharsaathi.gov.in/sfc/',
  },
  {
    id: 'art-task-job',
    category: 'Task & job scams',
    title: 'Part-time "like & review" task and job scams',
    howItWorks:
      'Targets receive small payouts for liking videos or rating hotels, then are moved to Telegram groups demanding prepaid deposits for larger commissions.',
    redFlags: [
      'Unsolicited high pay for simple daily phone tasks',
      'Requests upfront "recharge" or prepaid tasks to unlock earnings',
      'Screenshots of fake earnings inside crowded chat groups',
    ],
    whatToDo: [
      'Stop sending money immediately—do not try to "recover" trapped deposits by paying more.',
      'Save payment receipts and group invite links.',
      'File on 1930 + NCRP if you transferred money.',
    ],
    whereToReport: '1930 + NCRP · SEBI if framed as trading',
    lastReviewed: '2026-11-08',
    sourceLabel: 'NCRP Portal',
    sourceUrl: 'https://cybercrime.gov.in',
  },
  {
    id: 'art-prize',
    category: 'Prize & lottery',
    title: 'Prize, cashback & lottery claims',
    howItWorks:
      'Claims you won a lucky draw, car, or government subsidy, but asks for a processing fee, GST, or courier charge beforehand.',
    redFlags: [
      'You never entered the contest or lottery',
      'Asks for upfront tax/fee before releasing prize money',
      'Rushes you to claim before the offer expires today',
    ],
    whatToDo: [
      'Legitimate prizes do not ask for advance UPI transfers.',
      'Block the sender and do not share ID documents.',
      'Report suspicious communication on Chakshu.',
    ],
    whereToReport: 'Chakshu · 1930 + NCRP if paid',
    lastReviewed: '2026-11-02',
    sourceLabel: 'JagrikONE Illustrative Library',
    sourceUrl: 'https://cybercrime.gov.in',
  },
  {
    id: 'art-care',
    category: 'Fake customer-care numbers',
    title: 'Fake customer-care numbers in search results',
    howItWorks:
      'Fraudulent helpline numbers placed in online listings or social replies divert callers seeking refunds, asking them to install screen-share apps.',
    redFlags: [
      'Number found in comments or unofficial blog posts instead of the brand website',
      'Agent asks you to download AnyDesk/RustDesk or enter UPI PIN for a "refund"',
      'Interrupts you from checking the official app',
    ],
    whatToDo: [
      'Only call helplines listed inside the official app or back of your card.',
      'Uninstall any remote-access app immediately if downloaded.',
      'Alert your bank and call 1930 if any PIN/OTP was entered.',
    ],
    whereToReport: 'Chakshu · 1930 + NCRP',
    lastReviewed: '2026-11-05',
    sourceLabel: 'RBI Consumer Awareness',
    sourceUrl: 'https://cms.rbi.org.in',
  },
  {
    id: 'art-qr',
    category: 'QR-code payment tricks',
    title: 'QR-code "scan to receive money" tricks',
    howItWorks:
      'While selling items online or seeking refunds, buyers send a QR code claiming scanning and entering your UPI PIN will credit money to you.',
    redFlags: [
      'Claiming you must enter your UPI PIN to receive money',
      'Buyer rushes the transaction saying a driver is waiting',
      'QR code opens a "Pay" screen instead of a receipt',
    ],
    whatToDo: [
      'Golden rule: You NEVER need a QR code or UPI PIN to receive money.',
      'Cancel the prompt immediately and stop engaging.',
      'If entered and debited, call 1930 immediately.',
    ],
    whereToReport: '1930 + NCRP · Bank/UPI app dispute',
    lastReviewed: '2026-11-09',
    sourceLabel: 'RBI / NPCI Awareness',
    sourceUrl: 'https://cms.rbi.org.in',
  },
  {
    id: 'art-investment',
    category: 'Investment schemes',
    title: 'Fake trading apps & guaranteed-return groups',
    howItWorks:
      'Messaging groups impersonating known analysts show fabricated profit dashboards and lure people into transferring funds to personal/mule accounts.',
    redFlags: [
      'Promises guaranteed high returns or "institutional IPO allotment"',
      'Asks you to transfer investment funds to random company or individual UPI IDs',
      'Blocks withdrawals unless you pay a "tax/unlock fee"',
    ],
    whatToDo: [
      'Check broker registration directly on SEBI’s official website.',
      'Do not pay extra fees to unlock withdrawals.',
      'Report to SEBI SCORES and NCRP / 1930.',
    ],
    whereToReport: 'SEBI SCORES · 1930 + NCRP',
    lastReviewed: '2026-11-11',
    sourceLabel: 'SEBI SCORES Portal',
    sourceUrl: 'https://scores.sebi.gov.in',
  },
  {
    id: 'art-loan',
    category: 'Loan-app harassment',
    title: 'Predatory instant loan-app harassment',
    howItWorks:
      'Unverified APK loan apps demand contacts/gallery permissions, disburse tiny sums with extreme fees, and threaten callers/contacts for repayment.',
    redFlags: [
      'Distributed as an APK file outside official app stores',
      'Demands full access to phone contacts and photo gallery',
      'Threatens to message friends or family',
    ],
    whatToDo: [
      'Revoke app permissions and save threatening message screenshots.',
      'Verify lender registration under RBI regulated entities list.',
      'Report harassment on NCRP and dispute regulated lenders via RBI Ombudsman.',
    ],
    whereToReport: 'NCRP · RBI Integrated Ombudsman',
    lastReviewed: '2026-11-06',
    sourceLabel: 'RBI Integrated Ombudsman',
    sourceUrl: 'https://cms.rbi.org.in',
  },
];

export interface QuizQuestion {
  id: string;
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

export const QUICK_QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: 'q1',
    prompt:
      'An SMS from a personal 10-digit number says: "Power will be cut at 9:30 PM tonight. Call 98XXXX or click pay-bill-now.xyz". What should you do?',
    options: [
      'Tap the link quickly to avoid losing electricity',
      'Check your official electricity board app directly and ignore the link',
      'Send a ₹10 test payment first',
    ],
    correctIndex: 1,
    explanation:
      'Official utilities do not demand urgent payments via personal mobile numbers or shortened unknown links. Always verify in your official app.',
  },
  {
    id: 'q2',
    prompt:
      'A caller on WhatsApp video wearing a uniform says a parcel in your name has illegal items and tells you not to hang up or tell your family.',
    options: [
      'Transfer a refundable verification deposit to clear your name',
      'Stay on the video call until they issue a receipt',
      'Hang up immediately and talk to family—no authority conducts "digital arrests"',
    ],
    correctIndex: 2,
    explanation:
      'Digital arrest calls rely on isolation and fear. Real police and courts never interrogate or arrest people over video calls.',
  },
  {
    id: 'q3',
    prompt: 'A buyer on a classifieds app sends a QR code saying: "Scan and enter your UPI PIN to receive ₹4,500."',
    options: [
      'Scan it because it is only a small amount',
      'Refuse—you NEVER enter a UPI PIN or scan a QR code to receive money',
      'Share the OTP instead of the PIN',
    ],
    correctIndex: 1,
    explanation:
      'Entering a UPI PIN only authorises sending money OUT of your account, never receiving it.',
  },
  {
    id: 'q4',
    prompt: 'Someone transferred ₹12,000 from your bank account after a fake KYC link 20 minutes ago. What is the first step?',
    options: [
      'Wait 3 days to see if it reverses automatically',
      'Post your bank account number on social media asking for help',
      'Call 1930 immediately and alert your bank/UPI app to freeze the transaction',
    ],
    correctIndex: 2,
    explanation:
      'The first hour ("golden hour") is critical. Dial 1930 immediately and notify your bank so they can attempt to freeze the funds.',
  },
  {
    id: 'q5',
    prompt: 'Where should you report a suspicious SMS or call when NO money was lost?',
    options: [
      'Chakshu (Sanchar Saathi, DoT)',
      'Share your card CVV with the caller to test them',
      'Install a screen-share app to let them inspect it',
    ],
    correctIndex: 0,
    explanation:
      'Chakshu (Sanchar Saathi) is specifically designed for reporting suspected fraudulent calls, SMS, or WhatsApp messages before loss occurs.',
  },
];

export const KB_CHUNKS: KbChunk[] = [
  {
    id: 'kb-report-sms',
    title: 'Reporting suspicious SMS or calls',
    keywords: ['sms', 'message', 'fake sms', 'report', 'chakshu', 'call', 'where do i report'],
    answer:
      'If NO money was lost, report the suspicious call, SMS, or WhatsApp message on Chakshu (Sanchar Saathi, DoT). If money was lost, call 1930 immediately and file on NCRP. You can also check the message in JagrikONE first.',
    sourceLabel: 'Authority Routing Rules (verified 2026-11-15)',
    sourceTab: 'report',
    actions: [
      { label: 'Open Report (SMS)', tab: 'report', preset: 'SMS' },
      { label: 'Open Checker', tab: 'check' },
      { label: 'Show Nearby Scams', tab: 'nearby' },
    ],
  },
  {
    id: 'kb-digital-arrest',
    title: 'Digital arrest explained simply',
    keywords: ['digital arrest', 'police', 'cbi', 'customs', 'video call', 'parcel', 'explain', '60'],
    answer:
      'Here is a calm, plain-language explanation: Scammers call on video pretending to be police, CBI, or customs. They claim a parcel or phone number in your name is in trouble and tell you not to hang up or call family. Remember one simple rule: real police and courts NEVER arrest anyone on a video call and NEVER ask for money to "clear your name." If you get such a call, hang up peacefully, take a deep breath, and tell a family member.',
    sourceLabel: 'Awareness Library — Digital arrest',
    sourceTab: 'awareness',
    actions: [
      { label: 'Read full guide', tab: 'awareness' },
      { label: 'Take a 2-min quiz', tab: 'awareness', preset: 'quiz' },
    ],
  },
  {
    id: 'kb-golden-rules',
    title: 'The 7 Golden Rules',
    keywords: ['golden rules', 'rules', 'safe', 'otp', 'pin', 'prevent', 'tips', 'stay safe'],
    answer:
      '1) Never share OTP, PIN, CVV, or passwords. 2) No agency arrests over video calls. 3) Pause when pressured by urgency. 4) Never install remote-access/screen-share apps. 5) Do not tap unexpected links or scan QR codes to receive money. 6) Hang up and call the official number on your card/website. 7) Dial 1930 immediately if money is lost.',
    sourceLabel: '7 Golden Rules — Awareness Hub',
    sourceTab: 'awareness',
    actions: [{ label: 'Open Awareness Hub', tab: 'awareness' }],
  },
  {
    id: 'kb-electricity',
    title: 'Fake electricity bill cut-off SMS',
    keywords: ['electricity', 'power', 'bill', 'cut', 'disconnect', 'tonight', 'light'],
    answer:
      'Messages claiming your electricity will be cut tonight unless you pay through a short link or call a 10-digit mobile number are a common scam campaign. Ignore the link and check your balance inside your official electricity board app.',
    sourceLabel: 'Scam of the Week — Electricity SMS',
    sourceTab: 'awareness',
    actions: [
      { label: 'Check the message', tab: 'check' },
      { label: 'See Nearby Scams', tab: 'nearby' },
    ],
  },
  {
    id: 'kb-qr-upi',
    title: 'QR code & UPI PIN rules',
    keywords: ['qr', 'upi', 'receive money', 'refund', 'scan'],
    answer:
      'You NEVER need to scan a QR code or enter your UPI PIN to receive money or get a refund. Entering a UPI PIN only authorises sending money out of your account.',
    sourceLabel: 'Awareness Library — QR tricks',
    sourceTab: 'awareness',
    actions: [{ label: 'Check a QR code', tab: 'check', preset: 'qr' }],
  },
  {
    id: 'kb-escalation',
    title: '6-stage follow-up ladder',
    keywords: ['ladder', 'stage', 'follow up', 'reminder', 'rti', 'escalation', 'legal aid', 'track', 'case'],
    answer:
      'JagrikONE organizes complaint follow-up into 6 calm stages: 01 Initial report, 02 Gentle reminder (3–4 days), 03 Senior officer escalation (1 week), 04 Public accountability preview (2 weeks, with your approval), 05 Optional RTI Act 2005 draft (3 weeks, with honest limits), and 06 Legal aid & exportable file (1 month). Platform timelines are guidance, not statutory deadlines.',
    sourceLabel: 'My Cases — Procedure & Ladder',
    sourceTab: 'cases',
    actions: [
      { label: 'Open My Cases', tab: 'cases' },
      { label: 'View Procedure', tab: 'procedure' },
    ],
  },
  {
    id: 'kb-rbi-sebi',
    title: 'Bank disputes, RBI, and SEBI routes',
    keywords: ['rbi', 'sebi', 'investment', 'trading', 'bank dispute', 'ombudsman', 'trai', 'dnd'],
    answer:
      'For bank/payment disputes, contact your bank first and then the RBI Integrated Ombudsman (after 30 days/rejection). For investment/trading fraud, verify registration with SEBI and report on SEBI SCORES (plus NCRP/1930 if money was lost). For promotional spam calls, use the TRAI DND route.',
    sourceLabel: 'Authority Routing Rules (verified 2026-11-15)',
    sourceTab: 'report',
    actions: [{ label: 'Start Incident Assistant', tab: 'report' }],
  },
  {
    id: 'kb-privacy',
    title: 'How JagrikONE handles privacy & numbers',
    keywords: ['privacy', 'data', 'scammer', 'blacklist', 'phone number', 'redaction', 'independent'],
    answer:
      'JagrikONE is an independent civic-tech initiative by Team Heisenbug (not a government portal). We never ask for bank PINs, OTPs, or exact addresses. Every report appears immediately from report #1 as Anonymous Citizen inside a 24-hour accumulation bundle before directed routing—never labeled "scammer" or auto-blacklisted.',
    sourceLabel: 'Design Principles — Procedure',
    sourceTab: 'procedure',
    actions: [{ label: 'Read Our Procedure', tab: 'procedure' }],
  },
];
