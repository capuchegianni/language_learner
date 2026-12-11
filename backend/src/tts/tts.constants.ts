export interface ResolvedTtsVoice {
  language: string;
  voice: string;
}

export const TTS_MAX_TEXT_LENGTH = 200;
export const TTS_CONNECTION_TIMEOUT_MS = 8000;
export const TTS_SYNTHESIS_TIMEOUT_MS = 8000;
export const TTS_CACHE_CONTROL_HEADER = 'public, max-age=31536000, immutable';

const DEFAULT_TTS_VOICE: ResolvedTtsVoice = {
  language: 'en-US',
  voice: 'en-US-AriaNeural',
};

/**
 * Verified Microsoft Edge Neural voices for all 26 supported languages
 * in LanguageContext.tsx plus common regional locale aliases.
 */
export const EDGE_NEURAL_VOICES: Record<string, ResolvedTtsVoice> = {
  // Primary 26 app locales
  'ar-sa': { language: 'ar-SA', voice: 'ar-SA-ZariyahNeural' },
  'zh-cn': { language: 'zh-CN', voice: 'zh-CN-XiaoxiaoNeural' },
  'cs-cz': { language: 'cs-CZ', voice: 'cs-CZ-VlastaNeural' },
  'da-dk': { language: 'da-DK', voice: 'da-DK-ChristelNeural' },
  'nl-nl': { language: 'nl-NL', voice: 'nl-NL-FennaNeural' },
  'en-us': { language: 'en-US', voice: 'en-US-AriaNeural' },
  'fr-fr': { language: 'fr-FR', voice: 'fr-FR-DeniseNeural' },
  'de-de': { language: 'de-DE', voice: 'de-DE-KatjaNeural' },
  'el-gr': { language: 'el-GR', voice: 'el-GR-AthinaNeural' },
  'hi-in': { language: 'hi-IN', voice: 'hi-IN-SwaraNeural' },
  'hu-hu': { language: 'hu-HU', voice: 'hu-HU-NoemiNeural' },
  'id-id': { language: 'id-ID', voice: 'id-ID-GadisNeural' },
  'it-it': { language: 'it-IT', voice: 'it-IT-ElsaNeural' },
  'ja-jp': { language: 'ja-JP', voice: 'ja-JP-NanamiNeural' },
  'ko-kr': { language: 'ko-KR', voice: 'ko-KR-SunHiNeural' },
  'fa-ir': { language: 'fa-IR', voice: 'fa-IR-DilaraNeural' },
  'pl-pl': { language: 'pl-PL', voice: 'pl-PL-ZofiaNeural' },
  'pt-pt': { language: 'pt-PT', voice: 'pt-PT-RaquelNeural' },
  'ro-ro': { language: 'ro-RO', voice: 'ro-RO-AlinaNeural' },
  'ru-ru': { language: 'ru-RU', voice: 'ru-RU-SvetlanaNeural' },
  'es-es': { language: 'es-ES', voice: 'es-ES-ElviraNeural' },
  'sv-se': { language: 'sv-SE', voice: 'sv-SE-SofieNeural' },
  'th-th': { language: 'th-TH', voice: 'th-TH-PremwadeeNeural' },
  'tr-tr': { language: 'tr-TR', voice: 'tr-TR-EmelNeural' },
  'uk-ua': { language: 'uk-UA', voice: 'uk-UA-PolinaNeural' },
  'vi-vn': { language: 'vi-VN', voice: 'vi-VN-HoaiMyNeural' },

  // Common regional aliases
  'en-gb': { language: 'en-GB', voice: 'en-GB-SoniaNeural' },
  'es-mx': { language: 'es-MX', voice: 'es-MX-DaliaNeural' },
  'fr-ca': { language: 'fr-CA', voice: 'fr-CA-SylvieNeural' },
  'pt-br': { language: 'pt-BR', voice: 'pt-BR-FranciscaNeural' },
  'zh-tw': { language: 'zh-TW', voice: 'zh-TW-HsiaoChenNeural' },
};

const PREFIX_FALLBACK_VOICES: Record<string, ResolvedTtsVoice> = {
  ar: EDGE_NEURAL_VOICES['ar-sa'],
  zh: EDGE_NEURAL_VOICES['zh-cn'],
  cs: EDGE_NEURAL_VOICES['cs-cz'],
  da: EDGE_NEURAL_VOICES['da-dk'],
  nl: EDGE_NEURAL_VOICES['nl-nl'],
  en: EDGE_NEURAL_VOICES['en-us'],
  fr: EDGE_NEURAL_VOICES['fr-fr'],
  de: EDGE_NEURAL_VOICES['de-de'],
  el: EDGE_NEURAL_VOICES['el-gr'],
  hi: EDGE_NEURAL_VOICES['hi-in'],
  hu: EDGE_NEURAL_VOICES['hu-hu'],
  id: EDGE_NEURAL_VOICES['id-id'],
  it: EDGE_NEURAL_VOICES['it-it'],
  ja: EDGE_NEURAL_VOICES['ja-jp'],
  ko: EDGE_NEURAL_VOICES['ko-kr'],
  fa: EDGE_NEURAL_VOICES['fa-ir'],
  pl: EDGE_NEURAL_VOICES['pl-pl'],
  pt: EDGE_NEURAL_VOICES['pt-pt'],
  ro: EDGE_NEURAL_VOICES['ro-ro'],
  ru: EDGE_NEURAL_VOICES['ru-ru'],
  es: EDGE_NEURAL_VOICES['es-es'],
  sv: EDGE_NEURAL_VOICES['sv-se'],
  th: EDGE_NEURAL_VOICES['th-th'],
  tr: EDGE_NEURAL_VOICES['tr-tr'],
  uk: EDGE_NEURAL_VOICES['uk-ua'],
  vi: EDGE_NEURAL_VOICES['vi-vn'],
};

export function resolveEdgeVoice(rawLang?: string): ResolvedTtsVoice {
  if (!rawLang) {
    return DEFAULT_TTS_VOICE;
  }

  const normalized = rawLang.trim().toLowerCase().replace(/_/g, '-');
  if (EDGE_NEURAL_VOICES[normalized]) {
    return EDGE_NEURAL_VOICES[normalized];
  }

  const prefix = normalized.split('-')[0];
  if (prefix && PREFIX_FALLBACK_VOICES[prefix]) {
    return PREFIX_FALLBACK_VOICES[prefix];
  }

  return DEFAULT_TTS_VOICE;
}
