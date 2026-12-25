export interface LanguageOption {
  code: string;
  shortLabel: string;
  nativeName: string;
  englishName: string;
  dir?: 'ltr' | 'rtl';
  tier: 'full' | 'preview';
}

export const LANGUAGES: LanguageOption[] = [
  { code: 'en', shortLabel: 'EN', nativeName: 'English', englishName: 'English', dir: 'ltr', tier: 'full' },
  { code: 'hi', shortLabel: 'HI', nativeName: 'हिंदी', englishName: 'Hindi', dir: 'ltr', tier: 'full' },
  { code: 'bn', shortLabel: 'BN', nativeName: 'বাংলা', englishName: 'Bengali', dir: 'ltr', tier: 'preview' },
  { code: 'mr', shortLabel: 'MR', nativeName: 'मराठी', englishName: 'Marathi', dir: 'ltr', tier: 'preview' },
  { code: 'te', shortLabel: 'TE', nativeName: 'తెలుగు', englishName: 'Telugu', dir: 'ltr', tier: 'preview' },
  { code: 'ta', shortLabel: 'TA', nativeName: 'தமிழ்', englishName: 'Tamil', dir: 'ltr', tier: 'preview' },
  { code: 'gu', shortLabel: 'GU', nativeName: 'ગુજરાતી', englishName: 'Gujarati', dir: 'ltr', tier: 'preview' },
  { code: 'kn', shortLabel: 'KN', nativeName: 'ಕನ್ನಡ', englishName: 'Kannada', dir: 'ltr', tier: 'preview' },
  { code: 'ml', shortLabel: 'ML', nativeName: 'മലയാളം', englishName: 'Malayalam', dir: 'ltr', tier: 'preview' },
  { code: 'pa', shortLabel: 'PA', nativeName: 'ਪੰਜਾਬੀ', englishName: 'Punjabi', dir: 'ltr', tier: 'preview' },
  { code: 'or', shortLabel: 'OR', nativeName: 'ଓଡ଼ିଆ', englishName: 'Odia', dir: 'ltr', tier: 'preview' },
  { code: 'ur', shortLabel: 'UR', nativeName: 'اردو', englishName: 'Urdu', dir: 'rtl', tier: 'preview' },
];

export interface TranslationStrings {
  nav: {
    home: string;
    check: string;
    report: string;
    cases: string;
    nearby: string;
    map: string;
    awareness: string;
    procedure: string;
    help: string;
    about: string;
    profile: string;
  };
  hero: {
    hello: string;
    lockBadge: string;
    replayIntro: string;
    headline: string;
    subtext: string;
    checkNow: string;
    ourProcedure: string;
    seniorButton: string;
    criticalBadge: string;
    lostMoneyTitle: string;
    lostMoneyDesc: string;
    openEmergency: string;
    mobileCritical: string;
    mobileLostMoney: string;
  };
  quickActions: {
    verify: string;
    escalate: string;
    track: string;
    checkTitle: string;
    checkSub: string;
    reportTitle: string;
    reportSub: string;
    casesTitle: string;
    casesSub: string;
  };
  common: {
    chooseLanguage: string;
    searchLanguage: string;
    previewNote: string;
    fixedTermsNote: string;
    emergency1930: string;
    scamOfWeek: string;
    scamsNearYou: string;
    corroborated: string;
    disclaimer: string;
  };
}

const EN: TranslationStrings = {
  nav: {
    home: 'Home',
    check: 'Check',
    report: 'Report',
    cases: 'My Cases',
    nearby: 'Nearby Scams',
    map: 'Threat Map',
    awareness: 'Awareness',
    procedure: 'Procedure',
    help: 'Help',
    about: 'About',
    profile: 'Profile',
  },
  hero: {
    hello: 'Hello,',
    lockBadge: 'CHECK · REPORT · FOLLOW UP',
    replayIntro: '000% · Replay intro',
    headline: 'Got a suspicious call, link or message?',
    subtext:
      'Paste a message, link, or screenshot. JagrikONE checks for scam patterns in plain language before you click or pay.',
    checkNow: 'Check it now',
    ourProcedure: 'Our procedure',
    seniorButton: "I think I'm being scammed — Help me",
    criticalBadge: 'Critical',
    lostMoneyTitle: 'Already lost money?',
    lostMoneyDesc:
      'Get emergency help immediately. Dial 1930 from your phone and freeze your bank transaction.',
    openEmergency: 'Open emergency guide',
    mobileCritical: 'Critical · Dial 1930',
    mobileLostMoney: 'Already lost money? Get help',
  },
  quickActions: {
    verify: '01 / VERIFY',
    escalate: '02 / ESCALATE',
    track: '03 / TRACK',
    checkTitle: 'Check',
    checkSub: 'Verify links, QR codes, SMS',
    reportTitle: 'Report',
    reportSub: 'Prepare your complaint',
    casesTitle: 'My cases',
    casesSub: 'Track follow-up stages',
  },
  common: {
    chooseLanguage: 'Choose language',
    searchLanguage: 'Search language...',
    previewNote:
      'Full live interface translations are active for English and हिंदी. Other languages show a preview label with core safety terms fixed.',
    fixedTermsNote: 'Fixed untranslated terms: 1930 · NCRP · Chakshu · TRAI · RBI · SEBI',
    emergency1930: '1930 Emergency',
    scamOfWeek: 'Scam of the week',
    scamsNearYou: 'Scams near you',
    corroborated: '24h Bundle',
    disclaimer:
      'JagrikONE is an independent civic-tech initiative by Team Heisenbug. It is not a government portal and is not affiliated with any authority. Routes, numbers and legal references are illustrative and must be verified against official sources before use. Nothing here is legal advice.',
  },
};

const HI: TranslationStrings = {
  nav: {
    home: 'होम',
    check: 'जाँचें',
    report: 'रिपोर्ट',
    cases: 'मेरे केस',
    nearby: 'आस-पास के स्कैम',
    map: 'थ्रेट मैप',
    awareness: 'जागरूकता',
    procedure: 'प्रक्रिया',
    help: 'मदद',
    about: 'परिचय',
    profile: 'प्रोफ़ाइल',
  },
  hero: {
    hello: 'नमस्ते,',
    lockBadge: 'जाँचें · रिपोर्ट · फॉलो-अप',
    replayIntro: '000% · परिचय देखें',
    headline: 'क्या कोई संदिग्ध कॉल, लिंक या संदेश मिला है?',
    subtext:
      'संदेश, लिंक या स्क्रीनशॉट पेस्ट करें। क्लिक या भुगतान करने से पहले JagrikONE सरल भाषा में स्कैम के संकेत जाँचता है।',
    checkNow: 'अभी जाँचें',
    ourProcedure: 'हमारी प्रक्रिया',
    seniorButton: 'मुझे लगता है मेरे साथ स्कैम हो रहा है — मदद करें',
    criticalBadge: 'गंभीर',
    lostMoneyTitle: 'क्या पहले ही पैसे कट गए हैं?',
    lostMoneyDesc:
      'तुरंत आपातकालीन सहायता लें। अपने फ़ोन से 1930 डायल करें और बैंक लेनदेन फ़्रीज़ कराएँ।',
    openEmergency: 'आपातकालीन गाइड खोलें',
    mobileCritical: 'गंभीर · 1930 डायल करें',
    mobileLostMoney: 'पैसे कट गए हैं? तुरंत मदद लें',
  },
  quickActions: {
    verify: '01 / सत्यापित करें',
    escalate: '02 / शिकायत करें',
    track: '03 / ट्रैक करें',
    checkTitle: 'जाँचें',
    checkSub: 'लिंक, QR कोड, SMS सत्यापित करें',
    reportTitle: 'रिपोर्ट',
    reportSub: 'अपनी शिकायत तैयार करें',
    casesTitle: 'मेरे केस',
    casesSub: 'फॉलो-अप चरण ट्रैक करें',
  },
  common: {
    chooseLanguage: 'भाषा चुनें',
    searchLanguage: 'भाषा खोजें...',
    previewNote:
      'English और हिंदी के लिए पूर्ण अनुवाद सक्रिय है। अन्य भाषाओं में पूर्वावलोकन लेबल के साथ मुख्य सुरक्षा शब्द स्थिर रहते हैं।',
    fixedTermsNote: 'स्थिर सुरक्षा शब्द: 1930 · NCRP · Chakshu · TRAI · RBI · SEBI',
    emergency1930: '1930 आपातकाल',
    scamOfWeek: 'सप्ताह का प्रमुख स्कैम',
    scamsNearYou: 'आपके आस-पास के स्कैम',
    corroborated: '24 घंटे का बंडल',
    disclaimer:
      'JagrikONE Team Heisenbug की एक स्वतंत्र सिविक-टेक पहल है। यह सरकारी पोर्टल नहीं है और किसी भी प्राधिकरण से संबद्ध नहीं है। मार्ग, नंबर और कानूनी संदर्भ उदाहरण स्वरूप हैं और उपयोग से पहले आधिकारिक स्रोतों से सत्यापित किए जाने चाहिए। यहाँ कुछ भी कानूनी सलाह नहीं है।',
  },
};

import { translateKey } from '../i18n/translations';

export function getStrings(langCode: string): TranslationStrings {
  return {
    nav: {
      home: translateKey(langCode, 'nav.home'),
      check: translateKey(langCode, 'nav.check'),
      report: translateKey(langCode, 'nav.report'),
      cases: translateKey(langCode, 'nav.cases'),
      nearby: translateKey(langCode, 'nav.nearby'),
      map: translateKey(langCode, 'nav.map'),
      awareness: translateKey(langCode, 'nav.awareness'),
      procedure: translateKey(langCode, 'nav.procedure'),
      help: translateKey(langCode, 'nav.help'),
      about: translateKey(langCode, 'nav.about'),
      profile: translateKey(langCode, 'nav.profile'),
    },
    hero: {
      hello: translateKey(langCode, 'common.hello'),
      lockBadge: translateKey(langCode, 'common.lockBadge'),
      replayIntro: EN.hero.replayIntro,
      headline: translateKey(langCode, 'hero.homeTitle'),
      subtext: translateKey(langCode, 'hero.homeSub'),
      checkNow: EN.hero.checkNow,
      ourProcedure: EN.hero.ourProcedure,
      seniorButton: EN.hero.seniorButton,
      criticalBadge: translateKey(langCode, 'hero.criticalBadge'),
      lostMoneyTitle: translateKey(langCode, 'hero.lostMoneyTitle'),
      lostMoneyDesc: translateKey(langCode, 'hero.lostMoneyDesc'),
      openEmergency: translateKey(langCode, 'hero.openEmergency'),
      mobileCritical: translateKey(langCode, 'hero.mobileCritical'),
      mobileLostMoney: translateKey(langCode, 'hero.mobileLostMoney'),
    },
    quickActions: EN.quickActions,
    common: {
      chooseLanguage: translateKey(langCode, 'common.chooseLanguage'),
      searchLanguage: translateKey(langCode, 'common.searchLanguage'),
      previewNote: translateKey(langCode, 'common.liveAllNote'),
      fixedTermsNote: translateKey(langCode, 'common.fixedTermsNote'),
      emergency1930: translateKey(langCode, 'common.emergency1930'),
      scamOfWeek: translateKey(langCode, 'aw.scamOfWeek'),
      scamsNearYou: translateKey(langCode, 'nearby.title'),
      corroborated: EN.common.corroborated,
      disclaimer: translateKey(langCode, 'common.disclaimer'),
    },
  };
}
