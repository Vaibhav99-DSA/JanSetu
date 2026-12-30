import { TALUKAS } from '../src/core/csvSeed';
import type {
  DraftComplaint,
  GrievanceCategory,
  SupportedLanguage,
  UrgencyLevel,
} from '../src/core/types';

export function classifyGeminiError(err: unknown): {
  reason: string;
  retryable: boolean;
} {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (/\b403\b|free tier is not available|permission_denied/i.test(msg)) {
    return { reason: 'billing_or_project_unavailable', retryable: false };
  }
  if (/\b401\b|api key not valid|unauthenticated/i.test(msg)) {
    return { reason: 'invalid_credentials', retryable: false };
  }
  if (/\b429\b|quota|resource_exhausted|rate limit/i.test(msg)) {
    return { reason: 'quota_exceeded', retryable: false };
  }
  if (/\b(408|500|502|503|504)\b|unavailable|internal/i.test(msg)) {
    return { reason: 'transient_upstream_error', retryable: true };
  }
  if (/timeout|timed out|enotfound|econnrefused|fetch failed|network/i.test(msg)) {
    return { reason: 'network_or_timeout', retryable: true };
  }
  return { reason: 'invalid_model_output', retryable: false };
}

const KEYWORD_CATEGORY_RULES: Array<{ match: RegExp; categoryId: string }> = [
  { match: /water|pipe|leak|burst|पाणी|पानी|पाईप|पाइप|नल/i, categoryId: 'CAT-01' },
  { match: /street\s*light|lamp|bulb|led|pole|दिवा|बल्ब|खांब|स्ट्रीट/i, categoryId: 'CAT-01' },
  { match: /garbage|trash|waste|bin|कचरा|कूड़ा|सफाई/i, categoryId: 'CAT-04' },
  { match: /pothole|road|asphalt|खड्डे|गड्ढे|रस्ता|सड़क/i, categoryId: 'CAT-08' },
  { match: /drain|sewage|gutter|manhole|नाली|सांडपाणी|चेंबर/i, categoryId: 'CAT-05' },
  { match: /bribe|corrupt|रिश्वत|लाच/i, categoryId: 'CAT-16' },
  { match: /power|electric|transformer|outage|बिजली|वीज/i, categoryId: 'CAT-07' },
];

export function runFallbackIntakeAnalysis(params: {
  text?: string;
  preferredLanguage?: SupportedLanguage;
  categories: GrievanceCategory[];
  citizenName?: string;
  citizenContact?: string;
  fallbackReason: string;
}): { draft: DraftComplaint; model: string; latencyMs: number } {
  const start = Date.now();
  const raw = (params.text ?? '').trim();
  const lower = raw.toLowerCase();

  let matchedCat: GrievanceCategory | undefined;
  for (const rule of KEYWORD_CATEGORY_RULES) {
    if (rule.match.test(raw)) {
      matchedCat = params.categories.find((c) => c.category_id === rule.categoryId);
      if (matchedCat) break;
    }
  }

  const validTaluka = TALUKAS.find((t) => lower.includes(t.toLowerCase()));
  const categoryUnknown = !matchedCat;
  const talukaUnknown = !validTaluka;

  const urgency: UrgencyLevel = /urgent|critical|burst|danger|emergency|तुरंत|तातडीचे/i.test(raw)
    ? 'high'
    : 'medium';

  const missingDetails: string[] = [];
  if (categoryUnknown) missingDetails.push('Issue type (please select from list)');
  if (talukaUnknown) missingDetails.push('Taluka / area (please select from list)');

  const language: SupportedLanguage = /[\u0900-\u097F]/.test(raw)
    ? params.preferredLanguage === 'mr'
      ? 'mr'
      : 'hi'
    : params.preferredLanguage ?? 'en';

  const draft: DraftComplaint = {
    draft_id: `DRF-${Date.now().toString(36).toUpperCase()}`,
    language,
    raw_text: raw || 'Voice/text complaint (fallback intake)',
    input_mode: 'text',
    category_id: matchedCat?.category_id ?? '',
    category_name: matchedCat?.category_name ?? 'Unconfirmed — Officer Review',
    subcategory: matchedCat?.subcategory ?? 'Needs Classification',
    description: raw,
    taluka: validTaluka ?? '',
    locality: 'Unspecified landmark',
    urgency,
    sentiment: urgency === 'high' ? 'urgent' : 'calm',
    confidence: categoryUnknown || talukaUnknown ? 0.45 : 0.68,
    missing_details: missingDetails,
    ai_summary: raw.slice(0, 140) || 'Fallback rule-based intake summary.',
    citizen_name: params.citizenName?.trim() || undefined,
    citizen_contact: params.citizenContact?.trim() || undefined,
    category_unknown: categoryUnknown || undefined,
    taluka_unknown: talukaUnknown || undefined,
    analysis_provider: 'fallback',
    analysis_status: categoryUnknown || talukaUnknown ? 'needs_review' : 'completed',
    fallback_reason: params.fallbackReason,
    analyzed_at: new Date().toISOString(),
  };

  return { draft, model: 'deterministic-fallback', latencyMs: Date.now() - start };
}
