import { MAX_PHOTO_BYTES } from '@food-scanner/contracts';
import { describe, expect, it } from 'vitest';
import { NOT_MEDICAL_ADVICE_NOTICE, createAssessFood } from '../src/assessment/assess-food.ts';
import type { VerdictDraft } from '../src/assessment/verdict.ts';
import { FIXED_NOW, NUTELLA, USAGE, barcodeScan, draft, fakeJudge, fakeProducts, jpegBase64, photoScan } from './helpers.ts';

const judgeReturning = (overrides: Partial<VerdictDraft> = {}) => fakeJudge({ ok: true, draft: draft(overrides), usage: USAGE });
const assessWith = (judge: ReturnType<typeof fakeJudge>, products = fakeProducts()) => createAssessFood({ judge, products, now: () => FIXED_NOW });
const seen = (name: string) => ({ name, evidence: 'seen' as const });
const photoWith = (ingredients: NonNullable<VerdictDraft['photoDetails']>['ingredients']) => ({
  portionGrams: null, calories: null, protein: null, fat: null, carbs: null, ingredients,
});

describe('checking the scan request', () => {
  it.each([
    ['TC8 a photo over 1.5 MB', photoScan({ photo: jpegBase64(MAX_PHOTO_BYTES) })],
    ['TC8 data that is not a JPEG', photoScan({ photo: Buffer.from('GIF89a not a jpeg at all').toString('base64') })],
    ['TC8 a request that does not match the schema', photoScan({ profile: { conditions: ['headache'] } })],
    ['TC8 a body that is not an object', 'photo please'],
  ])('%s is refused as invalid-request and Claude is not called', async (_name, body) => {
    const judge = judgeReturning();

    const outcome = await assessWith(judge)(body);

    expect(outcome).toMatchObject({ kind: 'refused', error: { code: 'invalid-request' } });
    expect(judge.calls).toHaveLength(0);
  });

  it('refuses a barcode that is not 8 to 14 digits without looking it up', async () => {
    const judge = judgeReturning();
    const products = fakeProducts();

    const outcome = await assessWith(judge, products)(barcodeScan('12AB'));

    expect(outcome).toMatchObject({ kind: 'refused', error: { code: 'invalid-request' } });
    expect(products.barcodes).toHaveLength(0);
    expect(judge.calls).toHaveLength(0);
  });
});

describe('judging a photo', () => {
  it('TC1 identifies iron, protein and fiber from visible chickpeas without guessing amounts', async () => {
    const judge = judgeReturning({ foodName: 'ကုလားပဲ', photoDetails: photoWith([seen('ကုလားပဲ')]) });
    const outcome = await assessWith(judge)(photoScan({ locale: 'my-MM' }));
    expect(outcome).toMatchObject({ kind: 'verdict', response: { level: 'safe' } });
    expect(outcome.kind === 'verdict' && outcome.response.nutrientHighlights).toEqual([
      { nutrient: 'iron', source: 'photo', ingredient: 'ကုလားပဲ' },
      { nutrient: 'protein', source: 'photo', ingredient: 'ကုလားပဲ' },
      { nutrient: 'fiber', source: 'photo', ingredient: 'ကုလားပဲ' },
    ]);
  });

  it.each([
    ['low confidence', { confidence: 'low', photoDetails: photoWith([seen('Banana')]) }, 'unsure'],
    ['non-food', { isFood: false, photoDetails: photoWith([seen('Banana')]) }, 'unsure'],
    ['unidentified food', { foodName: '', photoDetails: photoWith([seen('Banana')]) }, 'safe'],
    ['hidden or unsupported ingredients', { foodName: 'Unspecified stew', photoDetails: photoWith([{ name: 'milk', evidence: 'possible' }, seen('chicken-flavored broth')]) }, 'safe'],
  ] as const)('TC2 drops unsupported evidence from %s and preserves the verdict', async (_name, overrides, level) => {
    const outcome = await assessWith(judgeReturning(overrides))(photoScan());
    expect(outcome).toMatchObject({ kind: 'verdict', response: { level } });
    expect(outcome.kind === 'verdict' && outcome.response.nutrientHighlights).toBeUndefined();
  });

  it('combines visible noodles and positive macro estimates while preserving the caution', async () => {
    const judge = judgeReturning({
      foodName: 'အစပ်ခေါက်ဆွဲ', confidence: 'medium',
      photoDetails: {
        ...photoWith([seen('ဂျုံခေါက်ဆွဲ'), { name: 'spinach', evidence: 'possible' }]),
        protein: { min: 4, max: 8 }, fat: { min: 0, max: 8 }, carbs: { min: 32, max: 40 },
      },
      concerns: [{ about: 'gerd', trigger: 'ငရုတ်ဆီ', severity: 'caution', explanation: 'ငရုတ်ဆီ ပါနိုင်ပါတယ်။' }],
    });

    expect(await assessWith(judge)(photoScan({ locale: 'my-MM' }))).toMatchObject({ kind: 'verdict', response: {
      level: 'caution', flaggedIngredients: ['ငရုတ်ဆီ'],
      nutrientHighlights: [
        { nutrient: 'protein', source: 'photo-estimate' },
        { nutrient: 'carbs', source: 'photo', ingredient: 'ဂျုံခေါက်ဆွဲ' },
      ],
    } });
  });

  it.each([
    ['unsupported claim', { benefitsSummary: 'အမဲသားက ပရိုတင်း ပေးပါတယ်။' }],
    ['omitted dish name', { benefitsSummary: 'ကုလားပဲက အမျှင်ဓာတ် ပေးပါတယ်။' }],
    ['possible ingredient', { benefitsSummary: 'ပဲဟင်းထဲက နွားနို့က ကယ်လ်စီယမ် ပေးပါတယ်။' }],
    ['visible and possible ingredients together', { benefitsSummary: 'ပဲဟင်းထဲက ကုလားပဲက အမျှင်ဓာတ်ပေးပါတယ်။ နွားနို့က ကယ်လ်စီယမ် ပေးပါတယ်။' }],
    ['repeated sentence', { benefitsSummary: 'ပဲဟင်းထဲက ကုလားပဲက ပရိုတင်း ပေးပါတယ်။ ပဲဟင်းထဲက ကုလားပဲက ပရိုတင်း ပေးပါတယ်။' }],
    ['other language', { benefitsSummary: 'Chickpeas give the body protein.' }],
    ['mixed Burmese and Thai script', { benefitsSummary: 'ပဲဟင်းထဲက ကုလားပဲက ကာဘိုဟိုက်เดรต ပေးပါတယ်။' }],
    ['empty summary', { benefitsSummary: '   ' }],
    ['overlong summary', { benefitsSummary: 'ကုလားပဲ'.repeat(200) }],
    ['multiple paragraphs', { benefitsSummary: 'ကုလားပဲက ပရိုတင်း ပေးပါတယ်။\n\n အမျှင်လည်း ပါပါတယ်။' }],
    ['low confidence', { confidence: 'low' }],
    ['non-food', { isFood: false }],
  ] as const)('drops the benefits paragraph for %s while keeping a verdict', async (_name, overrides) => {
    const judge = judgeReturning({
      foodName: 'ပဲဟင်း', benefitsSummary: 'ပဲဟင်းထဲက ကုလားပဲက ပရိုတင်းနဲ့ အမျှင်ဓာတ် ပေးပါတယ်။',
      photoDetails: photoWith([seen('ကုလားပဲ'), { name: 'နွားနို့', evidence: 'possible' }]),
      ...overrides,
    });
    const result = await assessWith(judge)(photoScan({ locale: 'my-MM' }));
    expect(result.kind).toBe('verdict');
    expect(result.kind === 'verdict' && result.response.benefitsSummary).toBeUndefined();
  });

  it('leads with the named main food and rejects a garnish-only generated result', async () => {
    const foodName = 'ဆော်လမွန်ငါးကင်နှင့် ဟင်းသီးဟင်းရွက်';
    const primary = { role: 'tissue-repair' as const, ingredient: 'salmon',
      paragraph: 'ဆော်လမွန်ငါးထဲက ပရိုတင်းကို ခန္ဓာကိုယ်က တစ်ရှူးတွေ ပြုပြင်ဖို့ သုံးပါတယ်။' };
    const side = { role: 'digestion' as const, ingredient: 'ဟင်းနုနွယ်',
      paragraph: 'ဟင်းနုနွယ်ထဲက အမျှင်ဓာတ်က ဝမ်းမှန်ဖို့ ကူညီပါတယ်။' };
    const photoDetails = photoWith([seen('ဟင်းနုနွယ်'), seen('သခွားသီး'), seen('ဆော်လမုန်ငါး')]);
    const initial = { foodName, photoDetails };
    const body = photoScan({ locale: 'my-MM' });

    expect(await assessWith(judgeReturning({ ...initial, photoBenefits: [side, primary] }))(body)).toMatchObject({
      kind: 'verdict', response: { benefitsDetails: [primary.paragraph, side.paragraph] },
    });
    const result = await assessWith(judgeReturning({ ...initial, photoBenefits: [side] }))(body);
    expect(result.kind === 'verdict' && result.response.benefitsDetails).toBeUndefined();
    expect(result.kind === 'verdict' && result.response.nutrientHighlights?.[0]).toEqual({
      source: 'photo', ingredient: 'ဆော်လမုန်ငါး', nutrient: 'protein',
    });
  });

  it('TC7 keeps at most three unique nutrients with minerals first', async () => {
    const judge = judgeReturning({ photoDetails: photoWith([
      seen('Egg'), seen('Orange'), seen('Bananas'), seen('အာလူး'), seen('chickpeas'), seen('nonsense'), seen('Yogurt'),
    ]) });
    const outcome = await assessWith(judge)(photoScan());
    expect(outcome.kind === 'verdict' && outcome.response.nutrientHighlights).toEqual([
      { nutrient: 'calcium', source: 'photo', ingredient: 'Yogurt' },
      { nutrient: 'iron', source: 'photo', ingredient: 'chickpeas' },
      { nutrient: 'potassium', source: 'photo', ingredient: 'Bananas' },
    ]);
  });

  it('hands the photo, profile and language to the judge', async () => {
    const judge = judgeReturning();
    const body = photoScan({ profile: { conditions: ['gerd'], notes: 'spicy food hurts' }, locale: 'fr' });

    await assessWith(judge)(body);

    expect(judge.calls).toEqual([{ photoBase64: body.photo, profile: { conditions: ['gerd'], notes: 'spicy food hurts' }, locale: 'fr' }]);
  });

  it('returns a verdict with condition labels, each flagged ingredient once, the notice and the time', async () => {
    const judge = judgeReturning({
      foodName: 'Creamy chilli pasta',
      concerns: [
        { about: 'gerd', trigger: 'chilli', severity: 'avoid', explanation: 'Chilli often brings on reflux.' },
        { about: 'notes', trigger: 'chilli', severity: 'caution', explanation: 'You said spicy food hurts.' },
        { about: 'gerd', trigger: 'cream', severity: 'caution', explanation: 'Fatty sauces can relax the valve above your stomach.' },
      ],
      tip: 'Ask for a tomato-free, mild version.',
    });

    const outcome = await assessWith(judge)(photoScan({ profile: { conditions: ['gerd'], notes: 'spicy food hurts' } }));

    expect(outcome).toEqual({
      kind: 'verdict',
      scanKind: 'photo',
      usage: USAGE,
      response: {
        level: 'avoid',
        foodName: 'Creamy chilli pasta',
        source: 'photo',
        details: { kind: 'photo', confidence: 'high' },
        reasons: [
          { condition: 'Acid reflux (GERD)', severity: 'avoid', explanation: 'Chilli often brings on reflux.' },
          { condition: 'Your notes', severity: 'caution', explanation: 'You said spicy food hurts.' },
          { condition: 'Acid reflux (GERD)', severity: 'caution', explanation: 'Fatty sauces can relax the valve above your stomach.' },
        ],
        flaggedIngredients: ['chilli', 'cream'],
        tip: 'Ask for a tomato-free, mild version.',
        notice: NOT_MEDICAL_ADVICE_NOTICE,
        assessedAt: '2026-11-16T10:00:00.000Z',
      },
    });
  });

  it('omits invalid estimates and leaves the low-confidence verdict unsure', async () => {
    const photoDetails = { portionGrams: 250, calories: { min: 600, max: 450 }, protein: null, fat: null, carbs: null, ingredients: [] };
    expect(await assessWith(judgeReturning({ photoDetails }))(photoScan())).toMatchObject({
      kind: 'verdict', response: { level: 'safe', details: { kind: 'photo', photo: { portionGrams: 250, calories: undefined } } },
    });
    const unclear = await assessWith(judgeReturning({ photoDetails, confidence: 'low' }))(photoScan());
    expect(unclear).toMatchObject({ kind: 'verdict', response: { level: 'unsure', details: { kind: 'photo', confidence: 'low' } } });
    expect(unclear.kind === 'verdict' && unclear.response.details).not.toHaveProperty('photo');
  });

  it('reports the AI as unavailable when the judge fails, and returns no verdict', async () => {
    const judge = fakeJudge({ ok: false, failure: 'timeout' });

    const outcome = await assessWith(judge)(photoScan());

    expect(outcome).toEqual({ kind: 'unavailable', scanKind: 'photo', failure: 'timeout', error: { code: 'ai-unavailable', message: expect.any(String) } });
  });

  it('treats a reason with no explanation as a bad reply rather than showing it', async () => {
    const judge = judgeReturning({ concerns: [{ about: 'gastritis', trigger: 'chilli', severity: 'avoid', explanation: '  ' }] });

    const outcome = await assessWith(judge)(photoScan());

    expect(outcome).toMatchObject({ kind: 'unavailable', failure: 'invalid-reply', error: { code: 'ai-unavailable' } });
  });
});

describe('judging a barcode', () => {
  it('TC10 an unknown barcode asks for a photo instead and Claude is not called', async () => {
    const judge = judgeReturning();
    const products = fakeProducts({ status: 'not-found' });

    const outcome = await assessWith(judge, products)(barcodeScan('2999999999995'));

    expect(outcome).toEqual({ kind: 'not-found', scanKind: 'barcode', error: { code: 'product-not-found', message: expect.stringContaining('take a photo') } });
    expect(products.barcodes).toEqual(['2999999999995']);
    expect(judge.calls).toHaveLength(0);
  });

  it('hands the product facts, profile and language to the judge, and no photo', async () => {
    const judge = judgeReturning();

    await assessWith(judge)({ ...barcodeScan(NUTELLA.barcode), profile: { conditions: ['ibs'] }, locale: 'de' });

    expect(judge.calls).toEqual([{ product: NUTELLA, profile: { conditions: ['ibs'] }, locale: 'de' }]);
  });

  it('returns a product verdict named as the label names it, not as the AI rephrases it', async () => {
    const judge = judgeReturning({
      foodName: 'Hazelnut chocolate spread',
      concerns: [{ about: 'gastritis', trigger: 'high fat', severity: 'caution', explanation: 'Rich spreads can sit heavily on an irritated stomach.' }],
    });

    const outcome = await assessWith(judge)(barcodeScan(NUTELLA.barcode));

    expect(outcome).toMatchObject({ kind: 'verdict', scanKind: 'barcode', response: { level: 'caution', foodName: 'Nutella', source: 'product', flaggedIngredients: ['high fat'] } });
  });

  it("uses the AI's name for a product the database has no name for", async () => {
    const judge = judgeReturning({ foodName: 'Rice crackers' });
    const products = fakeProducts({ status: 'found', product: { barcode: '12345678', ingredientsText: 'rice, salt', allergens: [] } });

    const outcome = await assessWith(judge, products)(barcodeScan('12345678'));

    expect(outcome).toMatchObject({ kind: 'verdict', response: { foodName: 'Rice crackers', source: 'product' } });
  });

  it('reports a product database outage as unavailable, with product wording, and Claude is not called', async () => {
    const judge = judgeReturning();
    const products = fakeProducts({ status: 'unavailable', failure: 'lookup-timeout' });

    const outcome = await assessWith(judge, products)(barcodeScan());

    expect(outcome).toEqual({
      kind: 'unavailable',
      scanKind: 'barcode',
      failure: 'lookup-timeout',
      error: { code: 'ai-unavailable', message: expect.stringContaining('this product') },
    });
    expect(judge.calls).toHaveLength(0);
  });

  it('reports the AI as unavailable when it cannot judge the product', async () => {
    const outcome = await assessWith(fakeJudge({ ok: false, failure: 'refusal' }))(barcodeScan());

    expect(outcome).toMatchObject({ kind: 'unavailable', scanKind: 'barcode', failure: 'refusal', error: { code: 'ai-unavailable' } });
  });
});
