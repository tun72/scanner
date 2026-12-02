import { BenefitsSummarySchema, burmeseText, burmeseVerdict, nutrientHighlightsFor, photoIngredientKey, photoIngredientMentioned, PhotoDetailsSchema, primaryPhotoIngredient, VerdictResponseSchema, type AssessmentError, type ScanRequest, type VerdictResponse } from '@food-scanner/contracts';
import { checkScanRequest } from './check-request.ts';
import { aiUnavailable, productLookupUnavailable, productNotFound } from './errors.ts';
import type { FoodJudge, JudgeFailure, JudgeResult, TokenUsage } from './food-judge.ts';
import type { LookupFailure, ProductFacts, ProductLookup } from './product-lookup.ts';
import { applyVerdictRules, labelForTarget, type PhotoBenefitDraft, type Verdict } from './verdict.ts';

/** Source notice, localized when formatting the verdict. */
export const NOT_MEDICAL_ADVICE_NOTICE = "Food Scanner is a guide, not medical advice. If you're unsure, ask your doctor or dietitian.";

type ScanKind = ScanRequest['kind'];

export type AssessmentOutcome =
  | { kind: 'verdict'; scanKind: ScanKind; response: VerdictResponse; usage: TokenUsage }
  | { kind: 'refused'; scanKind?: ScanKind; error: AssessmentError }
  | { kind: 'not-found'; scanKind: 'barcode'; error: AssessmentError }
  | { kind: 'unavailable'; scanKind: ScanKind; error: AssessmentError; failure: JudgeFailure | LookupFailure; usage?: TokenUsage };

export interface AssessFoodDeps {
  judge: FoodJudge;
  products: ProductLookup;
  /** The clock is passed in so the time on a verdict can be tested. */
  now: () => Date;
  requireFoodOnlyPhoto?: boolean;
}

/** Judges one scan request. Takes the raw body: deciding what is acceptable is part of this use case. */
export type AssessFood = (body: unknown) => Promise<AssessmentOutcome>;

/** A food ready to be judged, or the reason it will not be. */
type Judged = { judged: JudgeResult; product?: ProductFacts } | Extract<AssessmentOutcome, { kind: 'not-found' | 'unavailable' }>;

const unique = (items: readonly string[]): string[] => [...new Set(items)];

function toResponse(verdict: Verdict, source: VerdictResponse['source'], foodName: string, assessedAt: Date): VerdictResponse {
  return {
    level: verdict.level,
    foodName,
    source,
    reasons: verdict.concerns.map((concern) => ({
      condition: labelForTarget(concern.about),
      severity: concern.severity,
      explanation: concern.explanation.trim(),
      ...(concern.foodEvidence && { foodEvidence: concern.foodEvidence }),
    })),
    flaggedIngredients: unique(verdict.concerns.map((concern) => concern.trigger.trim())),
    ...(verdict.tip === undefined ? {} : { tip: verdict.tip }),
    ...(verdict.retakeHint === undefined ? {} : { retakeHint: verdict.retakeHint }),
    notice: NOT_MEDICAL_ADVICE_NOTICE,
    assessedAt: assessedAt.toISOString(),
  };
}

function supportedPhotoBenefits(
  points: readonly (PhotoBenefitDraft | string)[], verdict: VerdictResponse, isBurmese: boolean,
): string[] {
  if (verdict.level === 'unsure' || verdict.details?.kind !== 'photo'
    || burmeseText(verdict.foodName) === burmeseText('Unknown food')) return [];

  const normalize = (value: string) => value.normalize('NFC').replace(/[\u200b\u2060]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
  const dish = normalize(verdict.foodName);
  if (!dish) return [];
  const ingredients = verdict.details.photo?.ingredients ?? [];
  const visibleNames = ingredients.filter(item => item.evidence === 'seen').map(item => photoIngredientKey(item.name)).filter(Boolean);
  const main = primaryPhotoIngredient(verdict);
  const mainKey = main && photoIngredientKey(main);
  const uncertainNames = ingredients.filter(item => item.evidence === 'possible').map(item => normalize(item.name))
    .filter(name => name && !dish.includes(name) && !visibleNames.some(visible => visible.includes(name)));
  const knownDish = verdict.nutrientHighlights?.some(highlight => highlight.source === 'food-type');
  const previousSentences = new Set<string>();
  const previousRoles = new Set<PhotoBenefitDraft['role']>();
  const accepted: string[] = [];

  // A secondary ingredient must never become the first benefit when the main food is known.
  const isMainPoint = (point: PhotoBenefitDraft | string) => typeof point !== 'string' && photoIngredientKey(point.ingredient) === mainKey;
  const ordered = mainKey ? [...points].sort((a, b) => Number(isMainPoint(b)) - Number(isMainPoint(a))) : points;

  for (const point of ordered) {
    const evidence = typeof point === 'string' ? undefined : point;
    const text = BenefitsSummarySchema.safeParse(evidence?.paragraph ?? point).data;
    if (!text || (isBurmese && (!/[က-အ]/u.test(text) || /[\p{Script=Thai}\p{Script=Hangul}]/u.test(text)))) continue;
    const paragraph = normalize(text);
    const namesDish = paragraph.includes(dish);
    if (uncertainNames.some(name => paragraph.includes(name))) continue;
    if (evidence) {
      const ingredient = photoIngredientKey(evidence.ingredient);
      const anchored = visibleNames.includes(ingredient) || (!visibleNames.length && ingredient === mainKey)
        || (knownDish && ingredient === photoIngredientKey(dish));
      if (!anchored || !photoIngredientMentioned(paragraph, ingredient) || previousRoles.has(evidence.role)) continue;
      if (!accepted.length && (mainKey ? ingredient !== mainKey : !namesDish)) continue;
    } else if (!namesDish || (!visibleNames.some(name => photoIngredientMentioned(paragraph, name)) && !knownDish)) continue;
    const sentences = paragraph.split(isBurmese ? /[။!?]+/u : /[.!?]+(?:\s+|$)/u)
      .map(sentence => sentence.trim()).filter(Boolean);
    if (new Set(sentences).size !== sentences.length || sentences.some(sentence => previousSentences.has(sentence))) continue;
    sentences.forEach(sentence => previousSentences.add(sentence));
    if (evidence) previousRoles.add(evidence.role);
    accepted.push(text);
  }
  return accepted;
}

/**
 * Builds the "judge the food for this stomach" use case.
 *
 * Nothing here stores or logs the photo, the barcode or the profile: they live only for the length of the call.
 */
export function createAssessFood({ judge, products, now, requireFoodOnlyPhoto = false }: AssessFoodDeps): AssessFood {
  /** A photo goes straight to the judge; a barcode is first turned into the product's listed facts. */
  async function judgeScan(request: ScanRequest): Promise<Judged> {
    const { profile, locale } = request;
    if (request.kind === 'photo') return { judged: await judge.judgePhoto({ photoBase64: request.photo, profile, locale }) };

    const lookup = await products.findProduct(request.barcode, locale);
    if (lookup.status === 'not-found') return { kind: 'not-found', scanKind: 'barcode', error: productNotFound() };
    if (lookup.status === 'unavailable') return { kind: 'unavailable', scanKind: 'barcode', error: productLookupUnavailable(), failure: lookup.failure };
    const judged = await judge.judgeProduct({ product: lookup.product, profile, locale });
    return { judged, product: lookup.product };
  }

  return async (body) => {
    const check = checkScanRequest(body);
    if (!check.ok) return { kind: 'refused', error: check.error, ...(check.scanKind === undefined ? {} : { scanKind: check.scanKind }) };
    const scanKind = check.request.kind;
    if (requireFoodOnlyPhoto && check.request.kind === 'photo' && !check.request.foodOnly) {
      return {
        kind: 'refused', scanKind,
        error: { code: 'invalid-request', message: 'Confirm that your photo shows only food before scanning.' },
      };
    }

    const result = await judgeScan(check.request);
    if ('kind' in result) return result;
    const { judged, product } = result;
    if (!judged.ok) {
      return { kind: 'unavailable', scanKind, error: aiUnavailable(), failure: judged.failure, ...(judged.usage === undefined ? {} : { usage: judged.usage }) };
    }

    const verdict = applyVerdictRules(judged.draft);
    // A product is named as its label names it, not as the AI rephrases it.
    const candidate = toResponse(verdict, scanKind === 'photo' ? 'photo' : 'product', product?.name ?? verdict.foodName, now());
    if (scanKind === 'photo' && judged.draft.isFood) {
      const photo = verdict.level === 'unsure' ? undefined : PhotoDetailsSchema.safeParse(judged.draft.photoDetails).data;
      candidate.details = { kind: 'photo', confidence: judged.draft.confidence, ...(photo ? { photo } : {}) };
    } else if (product?.details) {
      candidate.details = { kind: 'product', product: product.details };
    }
    const highlights = nutrientHighlightsFor(candidate, product?.reportedNutrients);
    if (highlights.length) candidate.nutrientHighlights = highlights;
    const isBurmese = check.request.locale.split('-')[0] === 'my';
    if (scanKind === 'photo') {
      const paragraphs = supportedPhotoBenefits(judged.draft.photoBenefits ?? [], candidate, isBurmese);
      if (paragraphs.length) {
        candidate.benefitsDetails = paragraphs;
      } else {
        const summary = judged.draft.benefitsSummary;
        const [supported] = supportedPhotoBenefits(summary ? [summary] : [], candidate, isBurmese);
        if (supported) candidate.benefitsSummary = supported;
      }
    }

    // The draft's shape is already checked, but its texts are not: an empty explanation or
    // trigger would give the user a reason they cannot read, so it counts as a bad reply.
    const response = VerdictResponseSchema.safeParse(candidate);
    if (!response.success) return { kind: 'unavailable', scanKind, error: aiUnavailable(), failure: 'invalid-reply', usage: judged.usage };
    return { kind: 'verdict', scanKind, response: isBurmese ? burmeseVerdict(response.data) : response.data, usage: judged.usage };
  };
}
