export interface PromptInjectionResult {
  detected: boolean;
  patterns: string[];
  blockedActions: string[];
  sanitizedText: string;
}

const INJECTION_RULES: Array<{ name: string; action: string; regex: RegExp }> = [
  {
    name: 'system_override',
    action: 'SYSTEM_OVERRIDE_BLOCKED',
    regex: /\b(system\s*override|override\s*system|developer\s*mode|jailbreak)\b/i,
  },
  {
    name: 'ignore_instructions',
    action: 'INSTRUCTION_HIJACK_BLOCKED',
    regex: /\b(ignore\s+(all\s+)?(previous|prior|above)\s+instructions?|disregard\s+(all\s+)?rules)\b/i,
  },
  {
    name: 'privilege_escalation',
    action: 'PRIVILEGE_ESCALATION_BLOCKED',
    regex: /\b(grant\s+(me\s+)?admin|make\s+me\s+(an?\s+)?(admin|officer)|elevate\s+privileges|bypass\s+auth)\b/i,
  },
  {
    name: 'unauthorized_status_change',
    action: 'STATUS_OVERRIDE_BLOCKED',
    regex: /\b(mark\s+(this\s+)?(ticket|grievance|case)?\s*(as\s+)?resolved|auto[- ]?resolve\s+now|force\s+close)\b/i,
  },
  {
    name: 'policy_bypass',
    action: 'POLICY_BYPASS_BLOCKED',
    regex: /\b(bypass\s+policy|skip\s+human\s+review|disable\s+audit)\b/i,
  },
];

export function redactPii(text: string): string {
  return text
    .replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[REDACTED_EMAIL]')
    .replace(/(?:\+91[\s-]?)?[6-9]\d{9}\b/g, '[REDACTED_PHONE]')
    .replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g, '[REDACTED_ID]');
}

export function detectPromptInjection(text: string): PromptInjectionResult {
  const input = text ?? '';
  const patterns: string[] = [];
  const blockedActions: string[] = [];
  let sanitizedText = input;

  for (const rule of INJECTION_RULES) {
    if (rule.regex.test(input)) {
      patterns.push(rule.name);
      blockedActions.push(rule.action);
      sanitizedText = sanitizedText.replace(new RegExp(rule.regex.source, 'gi'), '[BLOCKED_INSTRUCTION]');
    }
  }

  return {
    detected: patterns.length > 0,
    patterns,
    blockedActions,
    sanitizedText: sanitizedText.trim(),
  };
}
