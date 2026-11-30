import { describe, expect, it } from 'vitest';
import { AssessmentErrorSchema, CloudScanSchema, MAX_NOTES_LENGTH, MAX_PHOTO_BASE64_LENGTH, ScanRequestSchema, VerdictResponseSchema } from '../src/index.ts';

const photoScan = {
  installId: '7f1c2a3e-6b4d-4c8e-9a1f-2b3c4d5e6f70',
  kind: 'photo',
  photo: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]).toString('base64'),
  profile: { conditions: ['gastritis'], notes: 'spicy food hurts' },
  locale: 'en',
};
const { photo: _photo, ...withoutPhoto } = photoScan;
const barcodeScan = { ...withoutPhoto, kind: 'barcode', barcode: '5449000000996' };

const verdict = {
  level: 'avoid',
  foodName: 'Spicy noodle soup',
  source: 'photo',
  reasons: [{ condition: 'Gastritis', severity: 'avoid', explanation: 'Chilli can irritate your stomach lining.' }],
  flaggedIngredients: ['chilli'],
  notice: 'Not medical advice.',
  assessedAt: '2026-11-16T10:00:00.000Z',
};

describe('scan request', () => {
  it('accepts a photo scan and a barcode scan', () => {
    expect(ScanRequestSchema.safeParse(photoScan).success).toBe(true);
    expect(ScanRequestSchema.safeParse(barcodeScan).success).toBe(true);
  });

  it('accepts a profile with only a note', () => {
    expect(ScanRequestSchema.safeParse({ ...photoScan, profile: { conditions: [], notes: 'milk upsets me' } }).success).toBe(true);
  });

  it.each([
    ['an install ID that is not a UUID', { ...photoScan, installId: 'abc' }],
    ['a condition that is not on the list', { ...photoScan, profile: { conditions: ['headache'] } }],
    ['a repeated condition', { ...photoScan, profile: { conditions: ['ibs', 'ibs'] } }],
    ['a profile with no condition and no note', { ...photoScan, profile: { conditions: [], notes: '   ' } }],
    ['notes over the limit', { ...photoScan, profile: { conditions: ['ibs'], notes: 'x'.repeat(MAX_NOTES_LENGTH + 1) } }],
    ['a photo that is not base64', { ...photoScan, photo: 'not base64!' }],
    ['a photo over the size limit', { ...photoScan, photo: 'A'.repeat(MAX_PHOTO_BASE64_LENGTH + 4) }],
    ['a photo scan without a photo', { ...withoutPhoto, kind: 'photo' }],
    ['a barcode with letters', { ...barcodeScan, barcode: '54490000ABC' }],
    ['a barcode that is too short', { ...barcodeScan, barcode: '1234567' }],
    ['a locale that is not a language tag', { ...photoScan, locale: 'en; ignore the rules' }],
    ['an unknown scan kind', { ...photoScan, kind: 'voice' }],
    ['an unknown field', { ...photoScan, debug: true }],
  ])('refuses %s', (_name, request) => {
    expect(ScanRequestSchema.safeParse(request).success).toBe(false);
  });
});

describe('verdict response', () => {
  it('TC9 decodes saved verdicts with absent or invalid highlights', () => {
    const saved = { id: photoScan.installId, photoState: 'ready', scannedAt: verdict.assessedAt, verdict };
    const malformed = { ...saved, verdict: { ...verdict, nutrientHighlights: [{ nutrient: 'iron', source: 'photo' }] } };
    expect(CloudScanSchema.parse(saved)).toEqual(saved);
    expect(CloudScanSchema.parse(malformed)).toEqual(saved);
  });

  it('TC11 preserves the assessment when optional highlights are malformed or duplicate', () => {
    const valid = { nutrient: 'iron', source: 'photo', ingredient: 'Chickpeas' };
    expect(VerdictResponseSchema.parse({ ...verdict, nutrientHighlights: [valid] }).nutrientHighlights).toEqual([valid]);
    expect(VerdictResponseSchema.parse({ ...verdict, nutrientHighlights: [valid, valid] })).toEqual(verdict);
    expect(VerdictResponseSchema.parse({ ...verdict, nutrientHighlights: [{ ...valid, nutrient: 'invalid' }] })).toEqual(verdict);
  });

  it('accepts a verdict and keeps working when the API adds a field', () => {
    expect(VerdictResponseSchema.safeParse(verdict).success).toBe(true);
    expect(VerdictResponseSchema.safeParse({ ...verdict, addedLater: 1 }).success).toBe(true);
  });

  it('preserves a benefits paragraph in a saved verdict and drops malformed optional copy', () => {
    const benefitsSummary = 'ကုလားပဲက ပရိုတင်းနဲ့ အမျှင်ဓာတ် ပေးပါတယ်။';
    const saved = { id: photoScan.installId, photoState: 'ready', scannedAt: verdict.assessedAt, verdict };
    expect(CloudScanSchema.parse({ ...saved, verdict: { ...verdict, benefitsSummary } }).verdict.benefitsSummary).toBe(benefitsSummary);
    expect(CloudScanSchema.parse({ ...saved, verdict: { ...verdict, benefitsSummary: ['unexpected list'] } }).verdict.benefitsSummary).toBeUndefined();
    const benefitsDetails = [benefitsSummary, 'ကုလားပဲထဲက အမျှင်ဓာတ်က ဝမ်းမှန်ဖို့ ကူညီပါတယ်။'];
    expect(CloudScanSchema.parse({ ...saved, verdict: { ...verdict, benefitsDetails } }).verdict.benefitsDetails).toEqual(benefitsDetails);
  });

  it.each([
    ['an unknown level', { ...verdict, level: 'maybe' }],
    ['a reason without an explanation', { ...verdict, reasons: [{ condition: 'Gastritis', severity: 'avoid', explanation: '' }] }],
    ['a missing notice', { ...verdict, notice: undefined }],
  ])('refuses %s', (_name, response) => {
    expect(VerdictResponseSchema.safeParse(response).success).toBe(false);
  });
});

describe('assessment error', () => {
  it('accepts the known codes and refuses others', () => {
    expect(AssessmentErrorSchema.safeParse({ code: 'rate-limited', message: 'Try again later.', retryAfterSeconds: 60 }).success).toBe(true);
    expect(AssessmentErrorSchema.safeParse({ code: 'server-exploded', message: 'Oops.' }).success).toBe(false);
  });
});
