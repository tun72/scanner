import sharp from 'sharp';
import { describe, expect, it, vi } from 'vitest';
import { createAssessFood } from '../src/assessment/assess-food.ts';
import { buildServer } from '../src/http/server.ts';
import { createGeminiFoodJudge } from '../src/infrastructure/gemini-food-judge.ts';
import { loadConfig } from '../src/config.ts';
import { FIXED_NOW, barcodeScan, fakeProducts, photoScan } from './helpers.ts';

const response = (finishReason = 'STOP', facts = {}) => Response.json({
  candidates: [{ finishReason, content: { parts: [{ text: JSON.stringify({
    isFood: true, foodName: 'Rice with cream', confidence: 'high',
    features: [{ kind: 'lactose', evidence: 'observed' }, { kind: 'spicy', evidence: 'possible' }],
    suggestion: 'Ask for the chilli on the side.',
    ...facts,
  }) }] } }],
  usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 30, thoughtsTokenCount: 5 },
});

describe('Gemini food-only mode', () => {
  it('TC10 combines named foods with Gemini nutrient evidence from clearly visible ingredients', async () => {
    const jpeg = await sharp({ create: { width: 32, height: 24, channels: 3, background: 'white' } }).jpeg().toBuffer();
    const photoDetails = {
      portionGrams: null, calories: null, protein: null, fat: null, carbs: null,
      ingredients: [
        { name: 'ငှက်ပျောသီး', evidence: 'seen' },
        { name: 'အမဲသားကင် အတုံးသေး', evidence: 'seen', nutrients: ['protein'] },
        { name: 'နွားနို့', evidence: 'possible', nutrients: ['calcium'] },
      ],
    };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response('STOP', { foodName: 'ငှက်ပျောသီး', features: [], photoDetails }));
    const assessFood = createAssessFood({ judge: createGeminiFoodJudge({ apiKey: 'fixture', fetcher }), products: fakeProducts(), now: () => FIXED_NOW });

    const result = await assessFood(photoScan({ photo: jpeg.toString('base64'), locale: 'my-MM' }));
    expect(result).toMatchObject({ kind: 'verdict', response: {
      foodName: 'ငှက်ပျောသီး', details: { confidence: 'high', photo: { ingredients: photoDetails.ingredients } },
      nutrientHighlights: [
        { nutrient: 'potassium', source: 'photo', ingredient: 'ငှက်ပျောသီး' },
        { nutrient: 'fiber', source: 'photo', ingredient: 'ငှက်ပျောသီး' },
        { nutrient: 'protein', source: 'photo', ingredient: 'အမဲသားကင် အတုံးသေး' },
      ],
    } });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it('publishes distinct body roles for the photographed ingredients in one request', async () => {
    const jpeg = await sharp({ create: { width: 32, height: 24, channels: 3, background: 'white' } }).jpeg().toBuffer();
    const benefitsDetails = [
      'ပဲဟင်းထဲက ကုလားပဲမှာ ပရိုတင်း ပါပါတယ်။ အစာချေပြီး ရလာတဲ့ အမိုင်နိုအက်ဆစ်တွေကို ခန္ဓာကိုယ်က ကြွက်သားနဲ့ တစ်ရှူးတွေ ပြုပြင်ဖို့ သုံးပါတယ်။',
      'ကုလားပဲထဲက အမျှင်ဓာတ်ကလည်း အူလမ်းကြောင်းထဲမှာ ဝမ်းသွားရလွယ်စေပါတယ်။',
      'ကုလားပဲမှာပါတဲ့ သံဓာတ်ကို ခန္ဓာကိုယ်က သွေးနီဥတွေမှာ အောက်ဆီဂျင် သယ်ပို့ပေးတဲ့ ဟီမိုဂလိုဘင် ဖွဲ့ဖို့ အသုံးပြုပါတယ်။',
      'ဆန်လုံးညိုထမင်းက ကာဗိုဟိုက်ဒရိတ် ပေးပါတယ်။ အစာချေပြီး ရလာတဲ့ ဂလူးကို့စ်ကို ခန္ဓာကိုယ်က စွမ်းအင်အဖြစ် သုံးပါတယ်။',
    ];
    const [repair, digestion, oxygen, energy] = benefitsDetails;
    const photoBenefits = [
      { role: 'tissue-repair', ingredient: 'ကုလားပဲ', paragraph: repair },
      { role: 'digestion', ingredient: 'ကုလားပဲ', paragraph: digestion },
      { role: 'oxygen-transport', ingredient: 'ကုလားပဲ', paragraph: oxygen },
      { role: 'energy', ingredient: 'ဆန်လုံးညိုထမင်း', paragraph: energy },
      { role: 'energy', ingredient: 'ဆန်လုံးညိုထမင်း', paragraph: 'ဆန်လုံးညိုထမင်းမှာပါတဲ့ ကာဗိုဟိုက်ဒရိတ်ကလည်း စွမ်းအင် ပေးပါတယ်။' },
      { role: 'bones-teeth', ingredient: 'နို့', paragraph: 'နို့မှာပါတဲ့ ကယ်လ်စီယမ်ကို အရိုးတည်ဆောက်ဖို့ သုံးပါတယ်။' },
    ];
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response('STOP', {
      foodName: 'ပဲဟင်း', features: [], photoBenefits,
      photoDetails: {
        portionGrams: null, calories: null, protein: null, fat: null, carbs: null,
        ingredients: [{ name: 'ကုလားပဲ', evidence: 'seen' }, { name: 'ဆန်လုံးညိုထမင်း', evidence: 'seen' }],
      },
    }));
    const assess = createAssessFood({ judge: createGeminiFoodJudge({ apiKey: 'fixture', fetcher }), products: fakeProducts(), now: () => FIXED_NOW });

    const result = await assess(photoScan({ locale: 'my-MM', photo: jpeg.toString('base64'), profile: { conditions: ['ibs'], notes: 'private notes' } }));
    expect(result).toMatchObject({ kind: 'verdict', response: { foodName: 'ပဲဟင်း', benefitsDetails } });
    expect(fetcher).toHaveBeenCalledOnce();
    const body = String(fetcher.mock.calls[0]?.[1]?.body);
    expect(JSON.parse(body).generationConfig.responseJsonSchema.properties.photoBenefits).toMatchObject({ anyOf: [expect.objectContaining({ maxItems: 6 }), expect.objectContaining({ type: 'null' })] });
    expect(JSON.parse(body).systemInstruction.parts[0].text).toContain('Use each role at most once');
    expect(JSON.parse(body).systemInstruction.parts[0].text).toContain('two or three clear sentences');
    expect(JSON.parse(body).systemInstruction.parts[0].text).toContain('natural Burmese');
    expect(body).not.toContain('private notes');
  });

  it('selects Gemini explicitly and requires its own key', () => {
    expect(loadConfig({ FOOD_SCAN_PROVIDER: 'gemini', GEMINI_API_KEY: 'fixture' })).toMatchObject({ geminiApiKey: 'fixture', geminiModel: 'gemini-3.5-flash-lite' });
    expect(loadConfig({ FOOD_SCAN_PROVIDER: 'gemini', GEMINI_API_KEY: 'fixture', GEMINI_MODEL: ' gemini-3.6-flash ' }).geminiModel).toBe('gemini-3.6-flash');
    expect(() => loadConfig({ FOOD_SCAN_PROVIDER: 'gemini', ANTHROPIC_API_KEY: 'old-provider' })).toThrow('GEMINI_API_KEY is not set.');
  });

  it('handles a 503 within one scan, after confirming the photo and removing its metadata', async () => {
    const jpeg = await sharp({ create: { width: 32, height: 24, channels: 3, background: 'white' } })
      .jpeg().withExif({ IFD0: { Artist: 'Private metadata sample' } }).toBuffer();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(response());
    const requireFoodOnlyPhoto = true;
    const assessFood = createAssessFood({
      judge: createGeminiFoodJudge({ apiKey: 'fixture', fetcher }), products: fakeProducts(),
      now: () => FIXED_NOW, requireFoodOnlyPhoto,
    });
    const api = buildServer({ assessFood, requireFoodOnlyPhoto, logLevel: 'silent' });
    const payload = photoScan({
      photo: jpeg.toString('base64'), profile: { conditions: ['lactose-intolerance'], notes: 'Private notes sample' },
    });

    try {
      expect((await api.inject('/v1/photo-sharing')).json()).toEqual({ requireFoodOnlyPhoto: true });
      expect((await api.inject({ method: 'POST', url: '/v1/assessments', payload })).statusCode).toBe(400);
      expect(fetcher).not.toHaveBeenCalled();

      const result = await api.inject({ method: 'POST', url: '/v1/assessments', payload: { ...payload, foodOnly: true } });
      expect(result.statusCode).toBe(200);
      expect(result.json()).toMatchObject({
        foodName: 'Rice with cream', level: 'caution',
        flaggedIngredients: ['Lactose-containing dairy'],
        tip: 'Ask for the chilli on the side.',
      });
      expect(fetcher).toHaveBeenCalledTimes(2);
      const [url, options] = fetcher.mock.calls[0]!;
      expect(fetcher.mock.calls[1]![1]?.body).toBe(options?.body);
      expect(fetcher.mock.calls[1]![1]?.signal).not.toBe(options?.signal);
      expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
      expect(options?.headers).toMatchObject({ 'x-goog-api-key': 'fixture' });
      const body = String(options?.body);
      expect(JSON.parse(body).systemInstruction.parts[0].text).toContain('Acid reflux (GERD), Gastritis, Stomach or duodenal ulcer');
      expect(body).not.toContain('Private notes sample');
      expect(body).not.toContain('lactose-intolerance');
      expect(body).not.toContain('installId');
      const image = Buffer.from(JSON.parse(body).contents[0].parts[0].inlineData.data, 'base64');
      expect((await sharp(image).metadata()).exif).toBeUndefined();
    } finally {
      await api.close();
    }
  });

  it('keeps one food-specific reason per feature and preserves observed and possible evidence', async () => {
    const explanation = 'ငရုတ်သီးအဖတ်တွေ မြင်ရပြီး အစပ်မတည့်ရင် ရင်ပူလာနိုင်ပါတယ်။';
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response('STOP', {
      features: [
        { kind: 'spicy', evidence: 'possible', item: 'ငရုတ်ဆီ' },
        { kind: 'spicy', evidence: 'observed', item: 'ငရုတ်သီးအဖတ်', explanation },
        { kind: 'fatty', evidence: 'possible', item: 'ဆီများတဲ့ ဟင်းရည်', explanation: 'ဟင်းရည်က ဆီများပုံရပြီး ဆီများတဲ့အစာတွေ စားရင် ဗိုက်မအီတတ်သူတွေအတွက် သတိထားသင့်ပါတယ်။' },
      ],
      suggestion: 'ငရုတ်သီးကို သပ်သပ်ထည့်ပေးဖို့ ပြောပါ။',
    }));
    const assess = createAssessFood({ judge: createGeminiFoodJudge({ apiKey: 'fixture', fetcher }), products: fakeProducts(), now: () => FIXED_NOW });

    const result = await assess({ ...barcodeScan(), locale: 'my-MM', profile: { conditions: ['gerd', 'gastritis', 'peptic-ulcer'] } });
    expect(result).toMatchObject({ kind: 'verdict', response: {
      flaggedIngredients: ['ငရုတ်သီးအဖတ်', 'ဆီများတဲ့ ဟင်းရည်'],
      reasons: [
        expect.objectContaining({ explanation, foodEvidence: { item: 'ငရုတ်သီးအဖတ်', certainty: 'observed' } }),
        expect.objectContaining({ foodEvidence: { item: 'ဆီများတဲ့ ဟင်းရည်', certainty: 'possible' } }),
      ],
      tip: 'ငရုတ်သီးကို သပ်သပ်ထည့်ပေးဖို့ ပြောပါ။',
    } });
  });

  it('requests Burmese food identification and localizes the result without sharing the profile', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(response('STOP', { benefitsSummary: 'နို့က ကယ်လ်စီယမ် ပေးပါတယ်။' }));
    const assess = createAssessFood({ judge: createGeminiFoodJudge({ apiKey: 'fixture', fetcher }), products: fakeProducts(), now: () => FIXED_NOW });
    const result = await assess({ ...barcodeScan(), locale: 'my-MM', profile: { conditions: ['lactose-intolerance'], notes: 'private test note' } });
    expect(result).toMatchObject({ kind: 'verdict', response: {
      reasons: [expect.objectContaining({ condition: 'နို့သကြား မချေဖျက်နိုင်ခြင်း' })],
      flaggedIngredients: ['နို့သကြားပါသော နို့ထွက်ပစ္စည်းများ'], notice: expect.stringMatching(/[က-အ]/),
    } });
    const body = String(fetcher.mock.calls[0]?.[1]?.body);
    expect(body).toContain('natural Burmese');
    expect(body).not.toContain('private test note');
    expect(body).not.toContain('photoBenefits');
    expect(result.kind === 'verdict' && result.response.benefitsSummary).toBeUndefined();
  });

  it('sends public product facts and handles quota and safety errors without returning a verdict', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({}, { status: 429 })).mockResolvedValueOnce(response('SAFETY'));
    const judge = createGeminiFoodJudge({ apiKey: 'fixture', fetcher });
    const input = { profile: { conditions: ['ibs' as const] }, locale: 'en', product: { barcode: '3017620422003', name: 'Thyme crackers', allergens: [] } };
    await expect(judge.judgeProduct(input)).resolves.toEqual({ ok: false, failure: 'api-error' });
    expect(fetcher).toHaveBeenCalledOnce();
    await expect(judge.judgeProduct(input)).resolves.toEqual({ ok: false, failure: 'refusal' });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(String(fetcher.mock.calls[0]![1]?.body)).toContain('Thyme crackers');
  });

  it('retries an interrupted connection only once', async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockRejectedValueOnce(new TypeError('fetch failed'))
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    const judge = createGeminiFoodJudge({ apiKey: 'fixture', fetcher });
    const input = { profile: { conditions: ['ibs' as const] }, locale: 'en', product: { barcode: '3017620422003', name: 'Crackers', allergens: [] } };

    await expect(judge.judgeProduct(input)).resolves.toEqual({ ok: false, failure: 'api-error' });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('stops when Gemini asks to retry after the scan window', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, {
      status: 503, headers: { 'retry-after': '120' },
    }));
    const judge = createGeminiFoodJudge({ apiKey: 'fixture', fetcher });
    const input = { profile: { conditions: ['ibs' as const] }, locale: 'en', product: { barcode: '3017620422003', name: 'Crackers', allergens: [] } };

    await expect(judge.judgeProduct(input)).resolves.toEqual({ ok: false, failure: 'api-error' });
    expect(fetcher).toHaveBeenCalledOnce();
  });
});
