import assert from 'node:assert/strict';
import test from 'node:test';
import { SEED_CATEGORIES } from '../src/core/csvSeed';
import { classifyGeminiError, runFallbackIntakeAnalysis } from './fallbackAnalyzer';

test('Fallback: classifies Gemini 403, 401, 429, 5xx, and timeout errors', () => {
  assert.equal(classifyGeminiError(new Error('403 The Gemini API free tier is not available')).reason, 'billing_or_project_unavailable');
  assert.equal(classifyGeminiError(new Error('403 The Gemini API free tier is not available')).retryable, false);
  assert.equal(classifyGeminiError(new Error('401 API key not valid')).reason, 'invalid_credentials');
  assert.equal(classifyGeminiError(new Error('429 RESOURCE_EXHAUSTED')).reason, 'quota_exceeded');
  assert.equal(classifyGeminiError(new Error('503 Service Unavailable')).retryable, true);
  assert.equal(classifyGeminiError(new Error('Request timed out')).reason, 'network_or_timeout');
});

test('Fallback: extracts category, taluka, urgency, and provider transparency', () => {
  const res = runFallbackIntakeAnalysis({
    text: 'Urgent water pipe burst in Nanded Ward 4',
    categories: SEED_CATEGORIES,
    fallbackReason: 'billing_or_project_unavailable',
  });
  assert.equal(res.draft.category_id, 'CAT-01');
  assert.equal(res.draft.taluka, 'Nanded');
  assert.equal(res.draft.urgency, 'high');
  assert.equal(res.draft.analysis_provider, 'fallback');
  assert.equal(res.draft.fallback_reason, 'billing_or_project_unavailable');
  assert.equal(res.draft.analysis_status, 'completed');
});

test('Fallback: unknown complaint marks needs_review and missing_details', () => {
  const res = runFallbackIntakeAnalysis({
    text: 'Something strange happened somewhere',
    categories: SEED_CATEGORIES,
    fallbackReason: 'quota_exceeded',
  });
  assert.equal(res.draft.category_id, '');
  assert.equal(res.draft.analysis_status, 'needs_review');
  assert.ok(res.draft.missing_details.length >= 2);
});
