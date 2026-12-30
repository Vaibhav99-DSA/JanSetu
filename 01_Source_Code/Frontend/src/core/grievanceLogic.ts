import type {
  GrievanceCategory,
  HistoricalGrievance,
  IncidentGroup,
  PolicyGateResult,
  RagEvidence,
  SlaPrediction,
  SlaRiskLevel,
  Ticket,
  TicketStatus,
} from './types';

export const CONFIDENCE_THRESHOLD = 0.75;
export const DUPLICATE_SIMILARITY_THRESHOLD = 0.42;
export const DUPLICATE_WINDOW_HOURS = 48;

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'near', 'from', 'that', 'this', 'have', 'has',
  'been', 'are', 'was', 'were', 'not', 'our', 'your', 'please', 'kindly',
  'since', 'days', 'day', 'very', 'into', 'onto', 'over', 'after', 'before',
  'ward', 'road', 'main', 'issue', 'complaint', 'report', 'local', 'area',
  'में', 'के', 'की', 'का', 'से', 'है', 'हैं', 'और', 'को', 'पर', 'नहीं',
  'रहा', 'रही', 'हो', 'गया', 'गई', 'कृपया', 'मेरा', 'मेरी', 'येथील',
  'मधील', 'आहे', 'आहेत', 'आणि', 'वरून', 'झाली', 'झाला', 'कृपया', 'माझे',
  'करा', 'करावे', 'पासून', 'गेल्या', 'नाही', 'ते', 'या', 'व',
]);

// Cross-lingual civic concept expansion so Marathi / Hindi / English queries match historical RAG records accurately
const CONCEPT_EXPANSION: Array<{ match: RegExp; tags: string[] }> = [
  {
    match: /street\s*light|lamp|bulb|led|pole|स्ट्रीट\s*लाईट|स्ट्रीट\s*लाइट|दिवा|बल्ब|खांब|अंधार|पोल/i,
    tags: ['streetlight', 'lighting', 'lamp', 'pole', 'electrical'],
  },
  {
    match: /pipe|leak|burst|water\s*line|पाईप|पाइप|फुटली|फट|लीक|लीकेज|पाणी\s*वाहत/i,
    tags: ['pipeline', 'water', 'leak', 'burst', 'supply'],
  },
  {
    match: /no\s*water|low\s*pressure|tap|dry|पाणी\s*आलेले\s*नाही|पाणी\s*नाही|पानी\s*नहीं|नल|प्रेशर/i,
    tags: ['water', 'pressure', 'tap', 'supply'],
  },
  {
    match: /garbage|trash|waste|bin|dustbin|कचरा|कूड़ा|कूड़ेदान|दुर्गंधी|बदबू|सफाई/i,
    tags: ['garbage', 'sanitation', 'waste', 'bin'],
  },
  {
    match: /pothole|asphalt|broken\s*road|खड्डे|गड्ढे|रस्ता\s*खराब|सड़क\s*टूट|डांबरीकरण/i,
    tags: ['pothole', 'road', 'asphalt', 'damaged'],
  },
  {
    match: /drain|sewage|gutter|manhole|choked|नाली|तुंब|चेंबर|मेनहोल|सांडपाणी|ओव्हरफ्लो|ओवरफ्लो/i,
    tags: ['drainage', 'drain', 'sewage', 'manhole', 'overflow'],
  },
  {
    match: /bribe|corrupt|extort|extra\s*fee|money\s*demand|रिश्वत|लाच|पैशांची\s*मागणी|पैसे\s*की\s*मांग|गोपनीय/i,
    tags: ['bribery', 'vigilance', 'corruption', 'confidential', 'sensitive'],
  },
  {
    match: /harass|stalk|unsafe|woman|women|child|abuse|molest|छेड़छाड़|त्रास|असुरक्षित|महिला|बच्चा|धमकी/i,
    tags: ['harassment', 'safety', 'women', 'confidential', 'sensitive'],
  },
  {
    match: /power|electric|transformer|outage|voltage|बिजली|वीज|ट्रान्सफॉर्मर|ट्रांसफार्मर|वोल्टेज/i,
    tags: ['electricity', 'power', 'transformer', 'outage'],
  },
  {
    match: /certificate|income|caste|e-seva|दाखला|प्रमाण\s*पत्र|आय|जात|जाति|उत्पन्न/i,
    tags: ['certificate', 'eseva', 'income', 'caste', 'delay'],
  },
  {
    match: /fogging|mosquito|medicine|phc|clinic|डेंगू|मच्छर|डास|औषध|दवा|रुग्णालय/i,
    tags: ['health', 'mosquito', 'medicine', 'phc'],
  },
];

export function parseCsv(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
      if (ch === '\r') i++;
      row.push(field);
      if (row.some((c) => c.trim().length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim().length > 0)) {
      rows.push(row);
    }
  }
  return rows;
}

export function tokenizeCivicText(text: string): string[] {
  const normalized = text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const rawTokens = normalized
    .split(' ')
    .filter((tok) => tok.length >= 2 && !STOP_WORDS.has(tok));

  const tags: string[] = [];
  for (const rule of CONCEPT_EXPANSION) {
    if (rule.match.test(text)) {
      tags.push(...rule.tags, ...rule.tags); // Boost canonical cross-lingual civic concept tags
    }
  }
  return [...rawTokens, ...tags];
}

export function computeTermVector(tokens: string[]): Map<string, number> {
  const vec = new Map<string, number>();
  for (const tok of tokens) {
    vec.set(tok, (vec.get(tok) ?? 0) + 1);
  }
  return vec;
}

export function cosineSimilarityMap(
  a: Map<string, number>,
  b: Map<string, number>,
): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (const [k, v] of a.entries()) {
    normA += v * v;
    const bv = b.get(k);
    if (bv) dot += v * bv;
  }
  for (const v of b.values()) {
    normB += v * v;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function cosineSimilarityArray(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function retrieveSimilarCases(params: {
  queryText: string;
  categoryId?: string;
  taluka?: string;
  history: HistoricalGrievance[];
  topK?: number;
}): RagEvidence[] {
  const { queryText, categoryId, taluka, history, topK = 4 } = params;
  const queryVec = computeTermVector(tokenizeCivicText(queryText));

  const scored = history.map((item) => {
    const itemVec = computeTermVector(
      tokenizeCivicText(`${item.complaint_text} ${item.resolution_summary} ${item.taluka}`),
    );
    let score = cosineSimilarityMap(queryVec, itemVec);
    if (categoryId && item.category_id === categoryId) {
      score += 0.22;
    }
    if (taluka && item.taluka.toLowerCase() === taluka.toLowerCase()) {
      score += 0.08;
    }
    const clamped = Math.min(0.98, Math.max(0, Number(score.toFixed(3))));
    return { item, similarity: clamped };
  });

  scored.sort((a, b) => b.similarity - a.similarity);

  return scored.slice(0, topK).map(({ item, similarity }) => ({
    case_id: item.case_id,
    category_id: item.category_id,
    taluka: item.taluka,
    similarity,
    resolution_hours: item.resolution_hours,
    resolution_summary: item.resolution_summary,
    complaint_excerpt: item.complaint_text.slice(0, 140),
    status: item.status,
    source: 'tfidf_vector',
  }));
}

export function maskCitizenIdentity(rawName: string | undefined, refSeed: string, hide: boolean): {
  displayName: string;
  maskedId: string;
} {
  if (!hide) {
    return {
      displayName: rawName?.trim() || 'Citizen Applicant',
      maskedId: `CIT-${refSeed.slice(-4).toUpperCase()}`,
    };
  }
  const hash = refSeed
    .split('')
    .reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) % 9000, 1000);
  const maskedId = `ANON-${hash}`;
  return {
    displayName: `Protected Identity (${maskedId})`,
    maskedId,
  };
}

export function evaluatePolicyGate(params: {
  category: GrievanceCategory;
  confidence: number;
  rawText: string;
  refSeed: string;
  citizenName?: string;
}): PolicyGateResult {
  const { category, confidence, rawText, refSeed, citizenName } = params;
  const reasons: string[] = [];

  const sensitiveTextFlag =
    /bribe|bribing|corrupt|extort|blackmail|commission|cut\s*money|under\s*table|rishwat|rishvat|ghus|ghoos|lach|laach|hafta|vasooli|vasuli|bhrashtachar|pais[ae]\s*(mang|maang|dene|de)|harass|abuse|threat|violence|assault|stalk|molest|child\s*labou?r|domestic\s*violence|dowry|dahej|hunda|chedchad|chhedchhad|chhedkhani|dhamki|marpit|mara\s*mari|balatkar|atyachar|ashleel|badtameezi|pichha|peecha|whistle\s*blow|रिश्वत|घूस|लाच|भ्रष्टाचार|हफ्ता|वसूली|छेड़छाड़|छेडछाड|धमकी|मारहाण|मारपीट|अत्याचार|दहेज|हुंडा|ब्लैकमेल|असुरक्षित|गोपनीय|नाव\s*गुप्त|नाम.*गुप्त|ओळख\s*गुप्त|पहचान\s*गुप्त/i.test(
      rawText,
    );

  const is_sensitive = Boolean(category.is_sensitive || sensitiveTextFlag);
  const identity_hidden = Boolean(
    category.identity_hidden ||
      /anonymous|identity|hide\s*(my\s*)?name|keep\s*(it\s*)?secret|do\s*not\s*reveal|confidential|gopya|gopniya|gupt|naam\s*gupt|naav\s*gupt|naam\s*chhupa|naav\s*lapva|नाम.*गुप्त|नाव.*गुप्त|ओळख.*गुप्त|पहचान.*गुप्त|गुप्त\s*ठेवा|गोपनीय/i.test(
        rawText,
      ),
  );
  const { maskedId } = maskCitizenIdentity(citizenName, refSeed, identity_hidden);

  if (category.is_sensitive) {
    reasons.push(`Master policy flags ${category.category_id} (${category.subcategory}) as Sensitive.`);
  } else if (sensitiveTextFlag) {
    reasons.push('Safety keyword scanner detected sensitive/confidential terms in complaint text.');
  }

  if (identity_hidden) {
    reasons.push(`Identity-Hiding enforced: citizen identity masked as ${maskedId}.`);
  }

  const meetsConfidence = confidence >= CONFIDENCE_THRESHOLD;
  if (!meetsConfidence) {
    reasons.push(
      `AI confidence ${(confidence * 100).toFixed(0)}% is below auto-action threshold ${(CONFIDENCE_THRESHOLD * 100).toFixed(0)}%.`,
    );
  }

  // HARD RULE: Sensitive cases must NEVER be auto-closed or auto-rejected
  if (is_sensitive) {
    reasons.push('Mandatory safeguard: sensitive grievances are strictly blocked from auto-closure and routed to Human Review.');
    return {
      allowed_auto_action: false,
      action: 'human_review_hold',
      is_sensitive: true,
      identity_hidden,
      masked_citizen_id: maskedId,
      confidence_threshold: CONFIDENCE_THRESHOLD,
      confidence_actual: confidence,
      reasons,
      policy_source: 'grievance_category_master.csv',
    };
  }

  if (!meetsConfidence) {
    return {
      allowed_auto_action: false,
      action: 'human_review_hold',
      is_sensitive: false,
      identity_hidden,
      masked_citizen_id: maskedId,
      confidence_threshold: CONFIDENCE_THRESHOLD,
      confidence_actual: confidence,
      reasons,
      policy_source: 'grievance_category_master.csv',
    };
  }

  if (category.auto_resolve_allowed) {
    reasons.push(
      `Routine category ${category.category_id} allows automated work-order dispatch at confidence ${(confidence * 100).toFixed(0)}%.`,
    );
    return {
      allowed_auto_action: true,
      action: 'auto_resolve',
      is_sensitive: false,
      identity_hidden,
      masked_citizen_id: maskedId,
      confidence_threshold: CONFIDENCE_THRESHOLD,
      confidence_actual: confidence,
      reasons,
      policy_source: 'grievance_category_master.csv',
    };
  }

  reasons.push(`Category ${category.category_id} requires field-team verification before closure; routed directly to assigned officer.`);
  return {
    allowed_auto_action: false,
    action: 'standard_route',
    is_sensitive: false,
    identity_hidden,
    masked_citizen_id: maskedId,
    confidence_threshold: CONFIDENCE_THRESHOLD,
    confidence_actual: confidence,
    reasons,
    policy_source: 'grievance_category_master.csv',
  };
}

export function detectDuplicateGroup(params: {
  text: string;
  categoryId: string;
  taluka: string;
  createdAtIso: string;
  existingTickets: Ticket[];
  existingGroups: IncidentGroup[];
  embedding?: number[];
  windowHours?: number;
  threshold?: number;
}): {
  matchedTicket?: Ticket;
  matchedGroup?: IncidentGroup;
  similarity: number;
  isDuplicate: boolean;
} {
  const {
    text,
    categoryId,
    taluka,
    createdAtIso,
    existingTickets,
    existingGroups,
    embedding,
    windowHours = DUPLICATE_WINDOW_HOURS,
    threshold = DUPLICATE_SIMILARITY_THRESHOLD,
  } = params;

  const queryVec = computeTermVector(tokenizeCivicText(text));
  const nowMs = Date.parse(createdAtIso);

  let bestTicket: Ticket | undefined;
  let bestScore = 0;

  for (const ticket of existingTickets) {
    if (ticket.status === 'resolved' || ticket.status === 'auto_resolved') continue;
    if (ticket.taluka.toLowerCase() !== taluka.toLowerCase()) continue;

    const ticketMs = Date.parse(ticket.created_at);
    const hoursDiff = Math.abs(nowMs - ticketMs) / 3600000;
    if (hoursDiff > windowHours) continue;

    const ticketVec = computeTermVector(
      tokenizeCivicText(`${ticket.raw_text} ${ticket.description} ${ticket.locality}`),
    );
    const lexicalScore = cosineSimilarityMap(queryVec, ticketVec);
    const categoryBonus = ticket.category_id === categoryId ? 0.18 : 0;

    let blended = lexicalScore + categoryBonus;
    if (embedding && ticket.embedding && embedding.length > 0 && ticket.embedding.length > 0) {
      const embedSim = cosineSimilarityArray(embedding, ticket.embedding);
      blended = embedSim * 0.6 + lexicalScore * 0.4 + categoryBonus;
    }

    if (blended > bestScore) {
      bestScore = blended;
      bestTicket = ticket;
    }
  }

  const rounded = Number(Math.min(0.99, bestScore).toFixed(3));
  if (bestTicket && rounded >= threshold) {
    const matchedGroup = bestTicket.root_incident_id
      ? existingGroups.find((g) => g.incident_id === bestTicket.root_incident_id)
      : undefined;
    return {
      matchedTicket: bestTicket,
      matchedGroup,
      similarity: rounded,
      isDuplicate: true,
    };
  }

  return {
    similarity: rounded,
    isDuplicate: false,
  };
}

export function predictSlaRisk(params: {
  category: GrievanceCategory;
  taluka: string;
  elapsedHours: number;
  history: HistoricalGrievance[];
  duplicateClusterSize?: number;
  isDisputed?: boolean;
}): SlaPrediction {
  const {
    category,
    taluka,
    elapsedHours,
    history,
    duplicateClusterSize = 1,
    isDisputed = false,
  } = params;

  const slaHours = category.sla_days * 24;
  const matching = history.filter(
    (h) => h.category_id === category.category_id && h.taluka.toLowerCase() === taluka.toLowerCase(),
  );
  const pool =
    matching.length >= 4
      ? matching
      : history.filter((h) => h.category_id === category.category_id);

  const durations = pool.map((h) => h.resolution_hours).sort((a, b) => a - b);
  const historical_avg_hours =
    durations.length > 0
      ? Math.round(durations.reduce((s, n) => s + n, 0) / durations.length)
      : Math.round(slaHours * 0.8);
  const p90Idx = Math.min(durations.length - 1, Math.floor(durations.length * 0.9));
  const historical_p90_hours =
    durations.length > 0 ? Math.round(durations[p90Idx]) : Math.round(slaHours * 1.25);

  // Escalate predicted duration if part of a surging duplicate incident or reopened dispute
  const surgeMultiplier = duplicateClusterSize >= 3 ? 1.35 : duplicateClusterSize === 2 ? 1.15 : 1;
  const disputeAdder = isDisputed ? 12 : 0;
  const predicted_total_hours = Math.round(
    Math.max(elapsedHours + 4, historical_avg_hours * surgeMultiplier + disputeAdder),
  );
  const remaining_hours = Math.round(slaHours - elapsedHours);

  let risk_level: SlaRiskLevel = 'nominal';
  let alert_message = `Tracking within ${category.sla_days}-day SLA target (hist. avg ${historical_avg_hours}h).`;

  if (
    elapsedHours >= slaHours * 0.85 ||
    predicted_total_hours > slaHours ||
    duplicateClusterSize >= 3 ||
    isDisputed
  ) {
    risk_level = 'breach_likely';
    if (duplicateClusterSize >= 3) {
      alert_message = `Pre-emptive alert: ${duplicateClusterSize} linked tickets in ${taluka} push predicted closure (${predicted_total_hours}h) past ${slaHours}h SLA.`;
    } else if (isDisputed) {
      alert_message = `Reopened dispute escalated; predicted resolution ${predicted_total_hours}h exceeds ${slaHours}h SLA.`;
    } else {
      alert_message = `Pre-emptive breach warning: elapsed ${elapsedHours}h with historical P90 ${historical_p90_hours}h vs ${slaHours}h SLA.`;
    }
  } else if (
    elapsedHours >= slaHours * 0.55 ||
    historical_p90_hours > slaHours * 1.05 ||
    duplicateClusterSize === 2
  ) {
    risk_level = 'at_risk';
    alert_message = `Monitor closely: historical P90 (${historical_p90_hours}h) approaches ${slaHours}h SLA deadline.`;
  }

  return {
    sla_days: category.sla_days,
    sla_hours: slaHours,
    elapsed_hours: Math.round(elapsedHours),
    historical_avg_hours,
    historical_p90_hours,
    remaining_hours,
    predicted_total_hours,
    risk_level,
    alert_message,
  };
}

export function transitionTicketStatus(params: {
  ticket: Ticket;
  action: 'resolve' | 'in_progress' | 'escalate' | 'confirm' | 'dispute' | 'reopen';
  actor: 'HUMAN_OFFICER' | 'CITIZEN' | 'AI_SYSTEM';
  reason?: string;
}): { ok: boolean; nextStatus: TicketStatus; error?: string; summary: string } {
  const { ticket, action, actor, reason } = params;

  // Hard Safety Rule: AI system may NEVER auto-close or auto-reject a sensitive ticket
  if (actor === 'AI_SYSTEM' && ticket.is_sensitive && action === 'resolve') {
    return {
      ok: false,
      nextStatus: ticket.status,
      error: 'Policy Violation: Sensitive grievances can never be auto-closed or auto-rejected by AI.',
      summary: 'Blocked automated closure attempt on sensitive ticket.',
    };
  }

  switch (action) {
    case 'confirm':
      if (ticket.status !== 'resolved' && ticket.status !== 'auto_resolved') {
        return {
          ok: false,
          nextStatus: ticket.status,
          error: 'Only dispatched or resolved tickets can be confirmed by the citizen.',
          summary: 'Invalid confirm transition.',
        };
      }
      return {
        ok: true,
        nextStatus: 'resolved',
        summary: 'Citizen confirmed the work is fixed.',
      };

    case 'dispute':
      if (ticket.status !== 'resolved' && ticket.status !== 'auto_resolved') {
        return {
          ok: false,
          nextStatus: ticket.status,
          error: 'Only dispatched or resolved tickets can be disputed.',
          summary: 'Invalid dispute transition.',
        };
      }
      if (!reason || reason.trim().length < 5) {
        return {
          ok: false,
          nextStatus: ticket.status,
          error: 'Please provide a brief reason (at least 5 characters) for disputing the resolution.',
          summary: 'Dispute reason missing.',
        };
      }
      return {
        ok: true,
        nextStatus: 'disputed',
        summary: `Citizen disputed resolution; ticket automatically reopened for human officer review: ${reason.trim()}`,
      };

    case 'resolve':
      if (actor === 'HUMAN_OFFICER' && (!reason || reason.trim().length < 3)) {
        return {
          ok: false,
          nextStatus: ticket.status,
          error: 'Please record a brief officer resolution note before closing.',
          summary: 'Missing resolution note.',
        };
      }
      return {
        ok: true,
        nextStatus: 'resolved',
        summary: `Ticket marked resolved by ${actor}.`,
      };

    case 'in_progress':
      return {
        ok: true,
        nextStatus: 'in_progress',
        summary: 'Officer accepted case and started field verification.',
      };

    case 'escalate':
      return {
        ok: true,
        nextStatus: 'escalated',
        summary: `Ticket escalated to senior department tier${reason ? `: ${reason}` : '.'}`,
      };

    case 'reopen':
      return {
        ok: true,
        nextStatus: 'human_review_hold',
        summary: 'Ticket reopened and returned to human review queue.',
      };
  }
}

export function matchCategoryFallback(
  text: string,
  categories: GrievanceCategory[],
): GrievanceCategory {
  const queryVec = computeTermVector(tokenizeCivicText(text));
  let best = categories[0];
  let bestScore = -1;

  for (const cat of categories) {
    const catVec = computeTermVector(
      tokenizeCivicText(`${cat.category_name} ${cat.subcategory} ${cat.description}`),
    );
    const score = cosineSimilarityMap(queryVec, catVec);
    if (score > bestScore) {
      bestScore = score;
      best = cat;
    }
  }
  return best;
}
