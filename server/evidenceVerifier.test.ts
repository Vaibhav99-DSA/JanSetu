import assert from 'node:assert/strict';
import test from 'node:test';
import jpeg from 'jpeg-js';
import type { EvidenceItem } from '../src/core/types';
import { assessEvidence, computeBlockSignature, computeDctPhash, extractJpegExifMetadata, hammingDistanceHex, parseAndValidateImage } from './evidenceVerifier';

const VALID_JPEG = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString('base64')}`;
const VALID_PNG = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]).toString('base64')}`;
const VALID_WEBP = `data:image/webp;base64,${Buffer.from('RIFF\x00\x00\x00\x00WEBP', 'ascii').toString('base64')}`;

test('Extension 04: accepts valid JPEG, PNG, and WebP', () => {
  assert.equal(parseAndValidateImage(VALID_JPEG).ok, true);
  assert.equal(parseAndValidateImage(VALID_PNG).ok, true);
  assert.equal(parseAndValidateImage(VALID_WEBP).ok, true);
});

test('Extension 04: rejects unsupported MIME, MIME spoofing, and oversized images', () => {
  assert.equal(parseAndValidateImage('data:image/gif;base64,R0lGODlh').ok, false);
  // Spoofed PNG header with JPEG MIME
  const spoofed = `data:image/jpeg;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47]).toString('base64')}`;
  assert.equal(parseAndValidateImage(spoofed).ok, false);
  // Oversized (>10MB)
  const big = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(10 * 1024 * 1024 + 10)]).toString('base64')}`;
  assert.equal(parseAndValidateImage(big).ok, false);
});

test('Extension 04: detects reuse across grievances and handles missing EXIF without fraud accusation', () => {
  const existing: EvidenceItem[] = [];

  const first = assessEvidence({
    ticketRef: 'GRV-2026-5001',
    phase: 'before',
    imageDataUrl: VALID_JPEG,
    existingEvidence: existing,
  });
  assert.equal(first.ok, true);
  if (!first.ok) return;
  assert.equal(first.item.assessment, 'insufficient');
  existing.push(first.item);

  // Reuse on different grievance -> suspicious
  const reused = assessEvidence({
    ticketRef: 'GRV-2026-5002',
    phase: 'after',
    imageDataUrl: VALID_JPEG,
    existingEvidence: existing,
  });
  assert.equal(reused.ok, true);
  if (reused.ok) {
    assert.equal(reused.item.assessment, 'suspicious');
    assert.equal(reused.item.human_decision, null);
    assert.ok(reused.item.similarity_warning);
  }
});

test('Extension 04 Phase 3: server-side EXIF extraction & block signature', () => {
  const noExif = extractJpegExifMetadata(Buffer.from([0xff, 0xd8, 0xff, 0xd9]));
  assert.equal(noExif.status, 'missing');

  const sig = computeBlockSignature(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]));
  assert.equal(sig.length, 16);

  // 2D DCT pHash & Hamming distance on synthetic grayscale gradient
  const grad = new Uint8Array(32 * 32);
  for (let i = 0; i < grad.length; i++) grad[i] = i % 256;
  const h1 = computeDctPhash(grad, 32, 32);
  assert.equal(h1.length, 16);
  assert.equal(hammingDistanceHex(h1, h1), 0);

  // Real JPEG encoding -> decodeJpegToGrayscale -> dct_phash_v1 via assessEvidence
  const w = 16;
  const h = 16;
  const rgba = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const v = (i * 16) % 256;
    rgba[i * 4] = v;
    rgba[i * 4 + 1] = v;
    rgba[i * 4 + 2] = v;
    rgba[i * 4 + 3] = 255;
  }
  const encoded = jpeg.encode({ data: rgba, width: w, height: h }, 80);
  const realJpgUrl = `data:image/jpeg;base64,${Buffer.from(encoded.data).toString('base64')}`;
  const ev = assessEvidence({
    ticketRef: 'GRV-2026-6001',
    phase: 'before',
    imageDataUrl: realJpgUrl,
    existingEvidence: [],
  });
  assert.equal(ev.ok, true);
  if (ev.ok) {
    assert.equal(ev.item.hash_algorithm, 'dct_phash_v1');
    assert.equal(ev.item.perceptual_hash?.length, 16);
  }
});
