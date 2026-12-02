import { burmesePhotoFoodText, burmeseText } from './burmese.ts';
import { MAX_NUTRIENT_HIGHLIGHTS, NUTRIENT_IDS, type NutrientHighlight, type NutrientId, type VerdictResponse } from './verdict-response.ts';

const normalize = (name: string) => burmesePhotoFoodText(name.normalize('NFC')).replace(/[\u200b\u2060]/g, '')
  .trim().toLowerCase().replace(/\s+/g, ' ');

const aliasesByKey = {
  banana: ['banana', 'bananas', 'ripe banana', 'ငှက်ပျောသီး', 'ငှက်ပျောသီးမှည့်', 'ငှက်ပျောသီးများ'],
  salmon: ['salmon', 'salmon fillet', 'grilled salmon', 'cooked salmon', 'ဆော်လမွန်', 'ဆော်လမွန်ငါး', 'ဆော်လမွန်ငါးကင်', 'ဆော်လမွန်ငါးသား', 'ဆော်လမန်', 'ဆော်လမန်ငါး', 'ဆော်လမန်ငါးကင်', 'ဆော်လမန်ငါးသား', 'ဆော်လမုန်ငါး', 'ဆော်လမုန်ငါးကင်', 'ဆော်လမွန်ငါးအသား', 'ဆယ်လ်မွန်ငါး', 'ဆာလ်မွန်ငါး', 'ဆာလမွန်ငါး', 'ဆာမွန်ငါး', 'ဆာမွန်ငါးကင်'],
} as const;
const photoIngredientAliases = new Map<string, readonly string[]>(Object.entries(aliasesByKey));
const ingredientKeys = new Map([...photoIngredientAliases].flatMap(([key, aliases]) =>
  aliases.map(alias => [alias, key] as const),
));

/** Equivalent names can appear in English or Burmese in old and new photo scans. */
export function photoIngredientKey(name: string): string {
  const normalized = normalize(name);
  return ingredientKeys.get(normalized) ?? normalized;
}

export function photoIngredientMentioned(text: string, ingredient: string): boolean {
  const paragraph = normalize(text);
  const key = photoIngredientKey(ingredient);
  if (!key) return false;
  return (photoIngredientAliases.get(key) ?? [key]).some(alias => {
    if (!paragraph.includes(alias)) return false;
    if (!/^[a-z ]+$/.test(alias)) return true;
    return (' ' + paragraph.replace(/[^a-z]+/g, ' ') + ' ').includes(' ' + alias + ' ');
  });
}

/** Match visible ingredients against the dish title. The model lists the main ingredient first. */
export function primaryPhotoIngredient(verdict: VerdictResponse): string | undefined {
  if (verdict.source !== 'photo' || verdict.level === 'unsure'
    || (verdict.details?.kind === 'photo' && verdict.details.confidence === 'low')) return undefined;
  const visible = verdict.details?.kind === 'photo'
    ? verdict.details.photo?.ingredients?.filter(ingredient => ingredient.evidence === 'seen') ?? []
    : [];
  const dish = normalize(verdict.foodName);
  const named = visible.filter(ingredient => photoIngredientMentioned(dish, ingredient.name));
  const match = named.find(ingredient => (photoIngredientAliases.get(photoIngredientKey(ingredient.name)) ?? [normalize(ingredient.name)])
    .some(alias => dish.startsWith(alias))) ?? named[0];
  // For saved scans with no visible ingredient list, require an exact, known food name.
  if (!visible.length) return ingredientKeys.has(dish) ? verdict.foodName : undefined;
  return (match ?? visible[0])?.name;
}

// Exact aliases avoid treating flavored broths and substitute ingredients as the foods in their names.
const ingredientSources: { names: string[]; nutrients: NutrientId[] }[] = [
  { names: ['milk', 'cow’s milk', "cow's milk", 'နွားနို့', 'နို့'], nutrients: ['calcium', 'protein'] },
  { names: ['plain yogurt', 'yogurt', 'yoghurt', 'ဒိန်ချဉ်'], nutrients: ['calcium', 'protein'] },
  { names: ['lentil', 'lentils', 'ပဲနီလေး', 'ကုလားပဲ', 'chickpeas', 'chickpea'], nutrients: ['iron', 'protein', 'fiber'] },
  { names: ['spinach', 'ဟင်းနုနွယ်', 'ဟင်းနုနွယ်ရွက်'], nutrients: ['iron', 'fiber'] },
  { names: [...aliasesByKey.banana], nutrients: ['potassium', 'fiber'] },
  { names: [...aliasesByKey.salmon], nutrients: ['protein'] },
  { names: ['potato', 'potatoes', 'အာလူး'], nutrients: ['potassium'] },
  { names: ['orange', 'oranges', 'လိမ္မော်သီး', 'broccoli', 'ပန်းဂေါ်ဖီစိမ်း', 'ဘရိုကိုလီ'], nutrients: ['vitamin-c'] },
  { names: ['egg', 'eggs', 'boiled egg', 'ကြက်ဥ', 'ကြက်ဥပြုတ်', 'ပြုတ်ကြက်ဥ', 'ကြက်ဥတစ်ခြမ်း', 'chicken', 'ကြက်သား', 'fish', 'ငါး', 'ငါးသား', 'tuna', 'shrimp', 'ပုစွန်', 'tofu', 'တို့ဖူး', 'တိုဖူး'], nutrients: ['protein'] },
  { names: ['pork', 'sliced pork', 'roast pork', 'chashu', 'ဝက်သား', 'ဝက်သားပြား', 'ဝက်သားကင်'], nutrients: ['protein'] },
  { names: ['rice', 'white rice', 'steamed rice', 'cooked rice', 'plain rice', 'brown rice', 'ထမင်း', 'ထမင်းဖြူ', 'ဆန်လုံးညို'], nutrients: ['carbs'] },
  { names: [
    'noodles', 'rice noodles', 'wheat noodles', 'egg noodles', 'noodle soup', 'spicy noodle soup', 'ramen', 'ramen noodles', 'ramen noodle soup',
    'ခေါက်ဆွဲ', 'ခေါက်ဆွဲပြုတ်', 'ခေါက်ဆွဲဟင်းရည်', 'အစပ်ခေါက်ဆွဲဟင်းရည်', 'ခေါက်ဆွဲသုပ်', 'အစပ်ခေါက်ဆွဲ', 'ခေါက်ဆွဲအစပ်',
    'ဂျုံခေါက်ဆွဲ', 'ရာမင်', 'ရာမန်', 'ရာမင်ခေါက်ဆွဲ', 'ရာမန်ခေါက်ဆွဲ', 'ရမင်ခေါက်ဆွဲ', 'ဆန်ခေါက်ဆွဲ', 'ဆန်ကြာဆံ', 'ကြာဆံ', 'မုန့်ဟင်းခါး', 'ရှမ်းခေါက်ဆွဲ',
    'pasta', 'spaghetti', 'ပတ်စတာ', 'စပါဂက်တီ', 'bread', 'toast', 'ပေါင်မုန့်',
  ], nutrients: ['carbs'] },
];
const nutrientsByIngredient = new Map(ingredientSources.flatMap(({ names, nutrients }) =>
  names.map(name => [normalize(name), nutrients] as const),
));

const macros = ['protein', 'carbs', 'fat'] as const;

/** Reuse stored highlights and fill gaps from the scan's existing evidence, including in older history. */
export function nutrientHighlightsFor(verdict: VerdictResponse, reported: readonly NutrientId[] = []): NutrientHighlight[] {
  const sources = new Map<NutrientId, NutrientHighlight>();
  const add = (item: NutrientHighlight) => {
    if (!sources.has(item.nutrient)) sources.set(item.nutrient, item);
  };

  if (verdict.source === 'photo') {
    const details = verdict.details?.kind === 'photo' ? verdict.details : undefined;
    if (verdict.level === 'unsure' || details?.confidence === 'low'
      || !verdict.foodName.trim() || burmeseText(verdict.foodName.trim()) === burmeseText('Unknown food')) return [];

    const photo = details?.photo;
    const primary = primaryPhotoIngredient(verdict);
    const primaryKey = primary && photoIngredientKey(primary);
    // Only prioritize nutrients with ingredient evidence, so a macro estimate cannot displace them.
    const main = photo?.ingredients?.find(ingredient => ingredient.evidence === 'seen'
      && photoIngredientKey(ingredient.name) === primaryKey);
    if (main && photoIngredientMentioned(verdict.foodName, main.name)) {
      for (const nutrient of nutrientsByIngredient.get(normalize(main.name)) ?? main.nutrients ?? []) {
        add({ nutrient, source: 'photo', ingredient: main.name });
      }
    }
    const preferred = [...sources.values()];
    for (const item of verdict.nutrientHighlights ?? []) {
      if (item.source !== 'open-food-facts') add(item);
    }
    const seenIngredients = photo?.ingredients?.filter(ingredient => ingredient.evidence === 'seen') ?? [];
    for (const { name } of seenIngredients) {
      for (const nutrient of nutrientsByIngredient.get(normalize(name)) ?? []) {
        add({ nutrient, source: 'photo', ingredient: name });
      }
    }
    for (const { name, nutrients } of seenIngredients) {
      for (const nutrient of nutrients ?? []) {
        add({ nutrient, source: 'photo', ingredient: name });
      }
    }
    for (const nutrient of macros) {
      const estimate = photo?.[nutrient];
      if (estimate && estimate.min > 0) add({ nutrient, source: 'photo-estimate' });
    }
    // Use typical composition only for an exact match to a recognized food type.
    for (const nutrient of nutrientsByIngredient.get(normalize(verdict.foodName)) ?? []) {
      add({ nutrient, source: 'food-type' });
    }
    return [...preferred, ...NUTRIENT_IDS.flatMap(nutrient => {
      if (preferred.some(item => item.nutrient === nutrient)) return [];
      return sources.get(nutrient) ?? [];
    })].slice(0, MAX_NUTRIENT_HIGHLIGHTS);
  } else {
    for (const item of verdict.nutrientHighlights ?? []) {
      if (item.source === 'open-food-facts') add(item);
    }
    for (const nutrient of reported) add({ nutrient, source: 'open-food-facts' });
    const nutrition = verdict.details?.kind === 'product' ? verdict.details.product.nutrition : undefined;
    for (const nutrient of macros) {
      if ((nutrition?.[nutrient] ?? 0) > 0) add({ nutrient, source: 'open-food-facts' });
    }
  }

  return NUTRIENT_IDS.flatMap(nutrient => sources.get(nutrient) ?? []).slice(0, MAX_NUTRIENT_HIGHLIGHTS);
}
