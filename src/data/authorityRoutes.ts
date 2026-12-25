import type { AuthorityRoute } from '../lib/supabaseSchema';

/**
 * Configurable Authority Routing Rules Table
 * NOTE: Maintained centrally here — NOT hard-coded inside UI components.
 * Editorial owners should update `lastVerified` and URLs whenever official
 * portals or nodal directories change. Always verify against official sources.
 */
export const AUTHORITY_ROUTES_META = {
  lastVerified: '2026-11-15',
  maintenanceNote:
    'Routes, numbers, and portal links are illustrative civic-tech guidance and must be verified against official government websites before submission.',
};

export const AUTHORITY_ROUTES: AuthorityRoute[] = [
  {
    id: 'ncrp-1930-financial',
    scenario: 'Online financial fraud (UPI, card, net banking)',
    matchCategories: ['Fake bank KYC', 'QR-code payment tricks', 'Fake electricity-bill SMS'],
    requiresMoneyLoss: true,
    primaryAuthority: '1930 + NCRP',
    secondaryAuthority: 'Inform your bank / UPI app immediately',
    portalLabel: 'Open NCRP Portal (cybercrime.gov.in)',
    portalUrl: 'https://cybercrime.gov.in',
    helpline: '1930',
    guidance:
      'Call 1930 within the golden hour first to attempt freezing the fund trail, then register the complaint on NCRP and notify your bank fraud desk.',
    grievancePageUrl: 'https://cybercrime.gov.in/Webform/Helpline.aspx',
    lastVerified: '2026-11-15',
  },
  {
    id: 'chakshu-dot',
    scenario: 'Suspicious call / SMS / WhatsApp (no money lost)',
    matchCategories: ['Fake electricity-bill SMS', 'Fake bank KYC', 'Fake customer-care numbers', 'Prize & lottery', 'Digital arrest'],
    requiresMoneyLoss: false,
    primaryAuthority: 'Chakshu (Sanchar Saathi, DoT)',
    secondaryAuthority: 'Optional NCRP report if threats or impersonation occurred',
    portalLabel: 'Open Chakshu (Sanchar Saathi)',
    portalUrl: 'https://sancharsaathi.gov.in/sfc/',
    guidance:
      'Use Chakshu to flag suspected fraudulent communication before money is lost so telecom authorities can evaluate the number or link.',
    grievancePageUrl: 'https://sancharsaathi.gov.in',
    lastVerified: '2026-11-15',
  },
  {
    id: 'trai-dnd',
    scenario: 'Unwanted promotional calls / spam messages',
    matchCategories: ['Other / Unsure'],
    requiresMoneyLoss: false,
    primaryAuthority: 'TRAI DND route',
    secondaryAuthority: 'Your telecom operator DND desk',
    portalLabel: 'Open TRAI DND Info',
    portalUrl: 'https://www.trai.gov.in/faqcategory/unsolicited-commercial-communicationsucc',
    guidance:
      'Report persistent unsolicited commercial calls or SMS using the TRAI DND app or by sending an SMS complaint to 1909 through your telecom provider.',
    grievancePageUrl: 'https://www.trai.gov.in',
    lastVerified: '2026-11-15',
  },
  {
    id: 'rbi-ombudsman',
    scenario: 'Bank / payment provider dispute or unresolved charge',
    matchCategories: ['Fake bank KYC', 'Loan-app harassment'],
    primaryAuthority: 'Bank first, then RBI Integrated Ombudsman',
    secondaryAuthority: '1930 + NCRP if unauthorized fraud occurred',
    portalLabel: 'Open RBI CMS Portal (cms.rbi.org.in)',
    portalUrl: 'https://cms.rbi.org.in',
    guidance:
      'File a written complaint with your bank nodal officer first. If unresolved after 30 days or rejected, escalate to the RBI Integrated Ombudsman.',
    grievancePageUrl: 'https://cms.rbi.org.in',
    lastVerified: '2026-11-15',
  },
  {
    id: 'sebi-ncrp',
    scenario: 'Investment, trading, or stock-market fraud',
    matchCategories: ['Investment schemes', 'Task & job scams'],
    primaryAuthority: 'SEBI + NCRP (if money lost)',
    secondaryAuthority: '1930 immediately for recent transfers',
    portalLabel: 'Open SEBI SCORES Portal',
    portalUrl: 'https://scores.sebi.gov.in',
    helpline: '1930',
    guidance:
      'Verify whether the entity is SEBI-registered. Report unregistered investment schemes to SEBI and report any financial loss on 1930 / NCRP.',
    grievancePageUrl: 'https://scores.sebi.gov.in',
    lastVerified: '2026-11-15',
  },
  {
    id: 'social-ncrp',
    scenario: 'Hacked or impersonated social media / messaging account',
    matchCategories: ['Digital arrest', 'Prize & lottery'],
    primaryAuthority: 'Platform reporting + NCRP',
    secondaryAuthority: 'Chakshu if phone numbers were involved',
    portalLabel: 'Open NCRP Portal',
    portalUrl: 'https://cybercrime.gov.in',
    guidance:
      'Use the platform’s in-app impersonation/recovery flow, warn trusted contacts through another channel, and file a report on NCRP.',
    grievancePageUrl: 'https://cybercrime.gov.in/Webform/Crime_AuthoLogin.aspx',
    lastVerified: '2026-11-15',
  },
  {
    id: 'sanchar-saathi-sim',
    scenario: 'Lost phone or suspected SIM misuse',
    matchCategories: ['Other / Unsure'],
    primaryAuthority: 'Sanchar Saathi blocking / verify',
    secondaryAuthority: 'Local police / telecom operator if needed',
    portalLabel: 'Open Sanchar Saathi Portal',
    portalUrl: 'https://sancharsaathi.gov.in',
    guidance:
      'Check mobile connections issued in your name via TAFCOP and request IMEI blocking for a lost/stolen handset through CEIR on Sanchar Saathi.',
    grievancePageUrl: 'https://sancharsaathi.gov.in',
    lastVerified: '2026-11-15',
  },
];

export function selectAuthorityRoute(params: {
  category: string;
  moneyLost: boolean;
  contactMethod: string;
  description: string;
}): AuthorityRoute {
  const text = params.description.toLowerCase();
  if (params.moneyLost) {
    if (params.category === 'Investment schemes' || /stock|trading|sebi|ipo|crypto/.test(text)) {
      return AUTHORITY_ROUTES.find((r) => r.id === 'sebi-ncrp')!;
    }
    return AUTHORITY_ROUTES.find((r) => r.id === 'ncrp-1930-financial')!;
  }
  if (/lost phone|stolen phone|sim misuse|new sim|tafcop|imei/.test(text)) {
    return AUTHORITY_ROUTES.find((r) => r.id === 'sanchar-saathi-sim')!;
  }
  if (/bank dispute|ombudsman|loan app|chargeback/.test(text) || params.category === 'Loan-app harassment') {
    return AUTHORITY_ROUTES.find((r) => r.id === 'rbi-ombudsman')!;
  }
  if (/investment|trading|stock|telegram.*tip|guaranteed return/.test(text) || params.category === 'Investment schemes') {
    return AUTHORITY_ROUTES.find((r) => r.id === 'sebi-ncrp')!;
  }
  if (/hacked|impersonat|instagram|facebook account/.test(text)) {
    return AUTHORITY_ROUTES.find((r) => r.id === 'social-ncrp')!;
  }
  if (/promotional|spam marketing|dnd|credit card offer/.test(text)) {
    return AUTHORITY_ROUTES.find((r) => r.id === 'trai-dnd')!;
  }
  return AUTHORITY_ROUTES.find((r) => r.id === 'chakshu-dot')!;
}
