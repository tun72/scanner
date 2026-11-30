import { z } from 'zod';

export const VERDICT_LEVELS = ['safe', 'caution', 'avoid', 'unsure'] as const;
export const VerdictLevelSchema = z.enum(VERDICT_LEVELS);
export type VerdictLevel = z.infer<typeof VerdictLevelSchema>;

export const CONCERN_SEVERITIES = ['caution', 'avoid'] as const;
export const ConcernSeveritySchema = z.enum(CONCERN_SEVERITIES);
export type ConcernSeverity = z.infer<typeof ConcernSeveritySchema>;

export const VerdictReasonSchema = z.object({
  /** Display label of the user's condition (or "Your notes") this reason concerns. */
  condition: z.string().min(1),
  severity: ConcernSeveritySchema,
  explanation: z.string().min(1),
  foodEvidence: z.object({
    item: z.string().min(1).max(100),
    certainty: z.enum(['observed', 'possible']),
  }).optional().catch(undefined),
});
export type VerdictReason = z.infer<typeof VerdictReasonSchema>;

const amount = z.number().nonnegative().max(100_000);
export const NutritionRangeSchema = z.object({ min: amount, max: amount })
  .refine(({ min, max }) => min <= max);
export const NUTRIENT_IDS = ['calcium', 'iron', 'potassium', 'vitamin-c', 'protein', 'fiber', 'carbs', 'fat'] as const;
export type NutrientId = typeof NUTRIENT_IDS[number];
export const MAX_NUTRIENT_HIGHLIGHTS = 3;

export const NutrientIdSchema = z.enum(NUTRIENT_IDS);

export const PhotoDetailsSchema = z.object({
  portionGrams: amount.positive().optional().catch(undefined),
  calories: NutritionRangeSchema.optional().catch(undefined),
  protein: NutritionRangeSchema.optional().catch(undefined),
  fat: NutritionRangeSchema.optional().catch(undefined),
  carbs: NutritionRangeSchema.optional().catch(undefined),
  ingredients: z.array(z.object({
    name: z.string().trim().min(1).max(90),
    evidence: z.enum(['seen', 'possible']),
    nutrients: z.array(NutrientIdSchema).max(MAX_NUTRIENT_HIGHLIGHTS).optional().catch(undefined),
  })).max(12).optional().catch(undefined),
});
export const ProductDetailsSchema = z.object({
  ingredientStatement: z.string().min(1).max(4000).optional(),
  nutrition: z.object({
    quantity: z.string().min(1).max(80),
    calories: amount.optional(),
    protein: amount.optional(),
    fat: amount.optional(),
    carbs: amount.optional(),
  }).optional(),
  ingredients: z.array(z.string().min(1).max(90)).max(20).optional(),
  allergens: z.array(z.string().min(1).max(90)).max(30).optional(),
});
export type ProductDetails = z.infer<typeof ProductDetailsSchema>;

const NutrientHighlightSchema = z.discriminatedUnion('source', [
  z.object({ nutrient: NutrientIdSchema, source: z.literal('photo'), ingredient: z.string().trim().min(1).max(90) }),
  z.object({ nutrient: NutrientIdSchema, source: z.literal('open-food-facts') }),
  z.object({ nutrient: z.enum(['protein', 'carbs', 'fat']), source: z.literal('photo-estimate') }),
  z.object({ nutrient: NutrientIdSchema, source: z.literal('food-type') }),
]);
export type NutrientHighlight = z.infer<typeof NutrientHighlightSchema>;

const NutrientHighlightsSchema = z.array(NutrientHighlightSchema).min(1).max(MAX_NUTRIENT_HIGHLIGHTS)
  .refine(highlights => new Set(highlights.map(highlight => highlight.nutrient)).size === highlights.length);

const ScanDetailsSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('photo'), confidence: z.enum(['low', 'medium', 'high']), photo: PhotoDetailsSchema.optional(),
  }),
  z.object({ kind: z.literal('product'), product: ProductDetailsSchema }),
]);

export const BenefitsSummarySchema = z.string().trim().min(1).max(900).regex(/^[^\r\n\u2028\u2029]+$/);
export const MAX_BENEFIT_PARAGRAPHS = 6;
export const BenefitsDetailsSchema = z.array(BenefitsSummarySchema).min(1).max(MAX_BENEFIT_PARAGRAPHS);

/**
 * What the API returns for a judged scan.
 * Unlike requests, responses tolerate unknown fields so an older app keeps working when the API adds one.
 */
export const VerdictResponseSchema = z.object({
  level: VerdictLevelSchema,
  foodName: z.string().min(1),
  source: z.enum(['photo', 'product']),
  reasons: z.array(VerdictReasonSchema),
  flaggedIngredients: z.array(z.string().min(1)),
  tip: z.string().min(1).optional(),
  retakeHint: z.string().min(1).optional(),
  /** The not-medical-advice text shown with every verdict. */
  notice: z.string().min(1),
  assessedAt: z.iso.datetime(),
  details: ScanDetailsSchema.optional().catch(undefined),
  nutrientHighlights: NutrientHighlightsSchema.optional().catch(undefined),
  benefitsSummary: BenefitsSummarySchema.optional().catch(undefined),
  benefitsDetails: BenefitsDetailsSchema.optional().catch(undefined),
});
export type VerdictResponse = z.infer<typeof VerdictResponseSchema>;
