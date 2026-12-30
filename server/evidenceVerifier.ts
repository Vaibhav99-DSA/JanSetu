import crypto from 'crypto';
import jpeg from 'jpeg-js';
import zlib from 'zlib';
import type { EvidenceAssessment, EvidenceItem, EvidencePhase } from '../src/core/types';
import { sha256Hex } from './auth';

const MAX_IMAGE_BYTES = 10 * 1024 * 1024; // 10 MB

export type SupportedImageMime = 'image/jpeg' | 'image/png' | 'image/webp';

function matchesMagicBytes(buf: Buffer, mime: SupportedImageMime): boolean {
  if (mime === 'image/jpeg') {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === 'image/png') {
    return (
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  // WebP: RIFF....WEBP
  return (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  );
}

export function parseAndValidateImage(dataUrl: string):
  | { ok: true; buffer: Buffer; mimeType: SupportedImageMime }
  | { ok: false; error: string } {
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/i.exec(
    (dataUrl ?? '').trim(),
  );
  if (!match) {
    return {
      ok: false,
      error: 'Unsupported image format. Only base64-encoded JPEG, PNG, and WebP images are allowed.',
    };
  }
  const mimeType = match[1].toLowerCase() as SupportedImageMime;
  const buffer = Buffer.from(match[2], 'base64');

  if (buffer.length === 0) {
    return { ok: false, error: 'Image payload is empty.' };
  }
  if (buffer.length > MAX_IMAGE_BYTES) {
    return { ok: false, error: 'Image exceeds the 10 MB maximum decoded size limit.' };
  }
  if (!matchesMagicBytes(buffer, mimeType)) {
    return {
      ok: false,
      error: `Image signature does not match declared MIME type (${mimeType}).`,
    };
  }

  return { ok: true, buffer, mimeType };
}

function readU16(buf: Buffer, off: number, le: boolean): number {
  return le ? buf.readUInt16LE(off) : buf.readUInt16BE(off);
}
function readU32(buf: Buffer, off: number, le: boolean): number {
  return le ? buf.readUInt32LE(off) : buf.readUInt32BE(off);
}
function readRational(buf: Buffer, off: number, le: boolean): number | null {
  if (off + 8 > buf.length) return null;
  const num = readU32(buf, off, le);
  const den = readU32(buf, off + 4, le);
  if (den === 0) return null;
  return num / den;
}

export function extractJpegExifMetadata(buf: Buffer): {
  status: 'verified' | 'missing' | 'invalid';
  timestamp: string | null;
  gps: { lat: number; lng: number } | null;
} {
  if (buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) {
    return { status: 'missing', timestamp: null, gps: null };
  }
  let offset = 2;
  while (offset + 4 < buf.length) {
    if (buf[offset] !== 0xff) break;
    const marker = buf[offset + 1];
    if (marker === 0xda || marker === 0xd9) break;
    const segLen = buf.readUInt16BE(offset + 2);
    if (segLen < 2 || offset + 2 + segLen > buf.length) {
      return { status: 'invalid', timestamp: null, gps: null };
    }
    if (marker === 0xe1 && segLen >= 16 && buf.subarray(offset + 4, offset + 10).toString('ascii') === 'Exif\0\0') {
      const tiff = buf.subarray(offset + 10, offset + 2 + segLen);
      const segText = tiff.toString('latin1');
      const dateMatch = /(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(segText);
      const timestamp = dateMatch
        ? `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}T${dateMatch[4]}:${dateMatch[5]}:${dateMatch[6]}Z`
        : null;

      let gps: { lat: number; lng: number } | null = null;
      if (tiff.length >= 8) {
        const endian = tiff.subarray(0, 2).toString('ascii');
        if (endian === 'II' || endian === 'MM') {
          const le = endian === 'II';
          const ifd0Off = readU32(tiff, 4, le);
          if (ifd0Off + 2 <= tiff.length) {
            const count = readU16(tiff, ifd0Off, le);
            let gpsIfdOff: number | null = null;
            for (let i = 0; i < count; i++) {
              const entry = ifd0Off + 2 + i * 12;
              if (entry + 12 > tiff.length) break;
              if (readU16(tiff, entry, le) === 0x8825) {
                gpsIfdOff = readU32(tiff, entry + 8, le);
                break;
              }
            }
            if (gpsIfdOff !== null && gpsIfdOff + 2 <= tiff.length) {
              const gCount = readU16(tiff, gpsIfdOff, le);
              let latRef = 'N';
              let lngRef = 'E';
              let latVal: number | null = null;
              let lngVal: number | null = null;
              for (let i = 0; i < gCount; i++) {
                const entry = gpsIfdOff + 2 + i * 12;
                if (entry + 12 > tiff.length) break;
                const tag = readU16(tiff, entry, le);
                if (tag === 1) latRef = String.fromCharCode(tiff[entry + 8]).toUpperCase();
                if (tag === 3) lngRef = String.fromCharCode(tiff[entry + 8]).toUpperCase();
                if (tag === 2 || tag === 4) {
                  const valOff = readU32(tiff, entry + 8, le);
                  const d = readRational(tiff, valOff, le);
                  const m = readRational(tiff, valOff + 8, le);
                  const s = readRational(tiff, valOff + 16, le);
                  if (d !== null && m !== null && s !== null) {
                    const dec = d + m / 60 + s / 3600;
                    if (tag === 2) latVal = dec;
                    if (tag === 4) lngVal = dec;
                  }
                }
              }
              if (latVal !== null && lngVal !== null) {
                const lat = latRef === 'S' ? -latVal : latVal;
                const lng = lngRef === 'W' ? -lngVal : lngVal;
                if (lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
                  gps = { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
                }
              }
            }
          }
        }
      }
      return { status: timestamp || gps ? 'verified' : 'missing', timestamp, gps };
    }
    offset += 2 + segLen;
  }
  return { status: 'missing', timestamp: null, gps: null };
}

export const PHASH_HAMMING_THRESHOLD = 10;

export function hammingDistanceHex(a: string, b: string): number {
  if (!a || !b || a.length !== b.length) return 64;
  let dist = 0;
  for (let i = 0; i < a.length; i++) {
    let x = parseInt(a[i], 16) ^ parseInt(b[i], 16);
    while (x > 0) {
      dist += x & 1;
      x >>= 1;
    }
  }
  return dist;
}

/**
 * Pure-JS 2D DCT-II perceptual hash (pHash) on a grayscale pixel matrix.
 * Downsamples to 32x32, computes 2D DCT, takes top-left 8x8 low-frequency
 * coefficients, and thresholds against the median to produce a 64-bit hex hash.
 */
export function computeDctPhash(grayPixels: Uint8Array, width: number, height: number): string {
  const N = 32;
  const matrix: number[][] = Array.from({ length: N }, () => new Array<number>(N).fill(0));
  for (let y = 0; y < N; y++) {
    const sy = Math.min(height - 1, Math.floor((y * height) / N));
    for (let x = 0; x < N; x++) {
      const sx = Math.min(width - 1, Math.floor((x * width) / N));
      matrix[y][x] = grayPixels[sy * width + sx] ?? 0;
    }
  }

  // 2D DCT-II for top-left 8x8 low-frequency block
  const dctVals: number[] = [];
  const factor = Math.PI / (2 * N);
  for (let u = 0; u < 8; u++) {
    for (let v = 0; v < 8; v++) {
      let sum = 0;
      for (let y = 0; y < N; y++) {
        const cy = Math.cos((2 * y + 1) * u * factor);
        for (let x = 0; x < N; x++) {
          sum += matrix[y][x] * cy * Math.cos((2 * x + 1) * v * factor);
        }
      }
      dctVals.push(sum);
    }
  }

  // Exclude DC term (index 0) when computing median
  const ac = dctVals.slice(1).sort((a, b) => a - b);
  const median = ac[Math.floor(ac.length / 2)] ?? 0;

  let hex = '';
  for (let i = 0; i < 64; i += 4) {
    let nibble = 0;
    for (let b = 0; b < 4; b++) {
      if (dctVals[i + b] > median) nibble |= 1 << (3 - b);
    }
    hex += nibble.toString(16);
  }
  return hex;
}

const MAX_DIMENSION = 4096;

/**
 * Pure-JS 8-bit PNG decoder (using Node built-in zlib) that extracts grayscale pixels
 * with strict dimension/decompression-bomb limits. Returns null for unsupported/malformed PNGs.
 */
export function decodePngToGrayscale(buf: Buffer): {
  gray: Uint8Array;
  width: number;
  height: number;
} | null {
  try {
    if (buf.length < 33) return null;
    let offset = 8; // Skip PNG signature
    let width = 0;
    let height = 0;
    let bitDepth = 0;
    let colorType = 0;
    const idatChunks: Buffer[] = [];

    while (offset + 12 <= buf.length) {
      const len = buf.readUInt32BE(offset);
      const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
      if (offset + 12 + len > buf.length) return null;
      const data = buf.subarray(offset + 8, offset + 8 + len);

      if (type === 'IHDR' && len >= 13) {
        width = data.readUInt32BE(0);
        height = data.readUInt32BE(4);
        bitDepth = data[8];
        colorType = data[9];
        if (width === 0 || height === 0 || width > MAX_DIMENSION || height > MAX_DIMENSION) {
          return null;
        }
        if (width * height > 16_777_216) return null; // 16MP limit
        if (bitDepth !== 8 || ![0, 2, 6].includes(colorType)) return null;
      } else if (type === 'IDAT') {
        idatChunks.push(data);
      } else if (type === 'IEND') {
        break;
      }
      offset += 12 + len;
    }

    if (!width || !height || idatChunks.length === 0) return null;
    const channels = colorType === 0 ? 1 : colorType === 2 ? 3 : 4;
    const raw = zlib.inflateSync(Buffer.concat(idatChunks), { maxOutputLength: width * height * channels + height + 64 });
    const stride = width * channels;
    if (raw.length < height * (stride + 1)) return null;

    const gray = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
      const rowStart = y * (stride + 1) + 1; // +1 skips filter byte
      for (let x = 0; x < width; x++) {
        const px = rowStart + x * channels;
        if (channels === 1) {
          gray[y * width + x] = raw[px];
        } else {
          gray[y * width + x] = Math.round(0.299 * raw[px] + 0.587 * raw[px + 1] + 0.114 * raw[px + 2]);
        }
      }
    }
    return { gray, width, height };
  } catch {
    return null;
  }
}

export function decodeJpegToGrayscale(buf: Buffer): {
  gray: Uint8Array;
  width: number;
  height: number;
} | null {
  try {
    const decoded = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true });
    if (
      !decoded ||
      decoded.width <= 0 ||
      decoded.height <= 0 ||
      decoded.width > MAX_DIMENSION ||
      decoded.height > MAX_DIMENSION ||
      decoded.width * decoded.height > 16_777_216
    ) {
      return null;
    }
    const { width, height, data } = decoded;
    const gray = new Uint8Array(width * height);
    for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
      gray[i] = Math.round(0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2]);
    }
    return { gray, width, height };
  } catch {
    return null;
  }
}

export function computeBlockSignature(buf: Buffer): string {
  // 16-bucket byte-distribution signature for lightweight similarity screening
  const buckets = new Array<number>(16).fill(0);
  const step = Math.max(1, Math.floor(buf.length / 512));
  for (let i = 0; i < buf.length; i += step) {
    buckets[buf[i] >> 4] += 1;
  }
  const total = buckets.reduce((a, b) => a + b, 0) || 1;
  return buckets.map((c) => Math.min(15, Math.floor((c / total) * 16)).toString(16)).join('');
}

export function assessEvidence(params: {
  ticketRef: string;
  phase: EvidencePhase;
  imageDataUrl: string;
  exifTimestamp?: string | null;
  exifGps?: { lat: number; lng: number } | null;
  existingEvidence: EvidenceItem[];
}): { ok: true; item: EvidenceItem } | { ok: false; status: number; error: string } {
  const parsed = parseAndValidateImage(params.imageDataUrl);
  if (!parsed.ok) {
    return { ok: false, status: 400, error: parsed.error };
  }

  const hash = sha256Hex(parsed.buffer.toString('base64'));
  const decodedPixels =
    parsed.mimeType === 'image/png'
      ? decodePngToGrayscale(parsed.buffer)
      : parsed.mimeType === 'image/jpeg'
        ? decodeJpegToGrayscale(parsed.buffer)
        : null;
  const hashAlgorithm: 'dct_phash_v1' | 'structural_v1' = decodedPixels ? 'dct_phash_v1' : 'structural_v1';
  const perceptualHash = decodedPixels
    ? computeDctPhash(decodedPixels.gray, decodedPixels.width, decodedPixels.height)
    : computeBlockSignature(parsed.buffer);
  const serverExif =
    parsed.mimeType === 'image/jpeg'
      ? extractJpegExifMetadata(parsed.buffer)
      : { status: 'missing' as const, timestamp: null, gps: null };

  const effectiveTimestamp = serverExif.timestamp ?? params.exifTimestamp ?? null;
  const effectiveGps = serverExif.gps ?? params.exifGps ?? null;
  const exifStatus: 'verified' | 'missing' | 'invalid' =
    serverExif.status !== 'missing'
      ? serverExif.status
      : effectiveTimestamp || effectiveGps
        ? 'missing'
        : 'missing';

  const crossTicketMatch = params.existingEvidence.find(
    (e) => e.sha256 === hash && e.ticket_ref !== params.ticketRef,
  );
  const sameTicketMatch = params.existingEvidence.find(
    (e) => e.sha256 === hash && e.ticket_ref === params.ticketRef,
  );
  const similarMatch = !crossTicketMatch
    ? params.existingEvidence.find(
        (e) =>
          e.perceptual_hash &&
          (e.hash_algorithm ?? 'structural_v1') === hashAlgorithm &&
          e.ticket_ref !== params.ticketRef &&
          hammingDistanceHex(e.perceptual_hash, perceptualHash) <= PHASH_HAMMING_THRESHOLD,
      )
    : undefined;

  let assessment: EvidenceAssessment = 'uncertain';
  let reason = 'Requires human officer review to confirm field work.';
  let similarityWarning: string | undefined;

  if (crossTicketMatch) {
    assessment = 'suspicious';
    reason = `Exact image hash matches evidence on another grievance (${crossTicketMatch.ticket_ref}). Routed for human review; not conclusive proof of fraud.`;
    similarityWarning = `Exact SHA-256 match with ${crossTicketMatch.ticket_ref}`;
  } else if (similarMatch) {
    assessment = 'uncertain';
    reason = `Structural byte-distribution signature is similar to evidence on ${similarMatch.ticket_ref}. Flagged for human review; not proof of reuse.`;
    similarityWarning = `Structural similarity signal with ${similarMatch.ticket_ref}`;
  } else if (sameTicketMatch) {
    assessment = 'uncertain';
    reason = `Image matches previously uploaded evidence (${sameTicketMatch.evidence_id}) on this same grievance.`;
  } else if (!effectiveTimestamp && !effectiveGps) {
    assessment = 'insufficient';
    reason = 'EXIF timestamp and GPS metadata are missing. Additional evidence or human review requested (missing metadata is not proof of manipulation).';
  } else {
    assessment = 'matched';
    reason = 'Valid image with metadata present. Pending human officer verification (AI assessment alone does not prove repair).';
  }

  const item: EvidenceItem = {
    evidence_id: `EVD-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`,
    ticket_ref: params.ticketRef,
    phase: params.phase,
    sha256: hash,
    perceptual_hash: perceptualHash,
    hash_algorithm: hashAlgorithm,
    similarity_warning: similarityWarning,
    mime_type: parsed.mimeType,
    image_data_url: params.imageDataUrl,
    exif_timestamp: effectiveTimestamp,
    exif_gps: effectiveGps,
    exif_status: exifStatus,
    assessment,
    assessment_reason: reason,
    human_decision: null,
    reviewed_by: null,
    reviewed_at: null,
    created_at: new Date().toISOString(),
  };

  return { ok: true, item };
}
