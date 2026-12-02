import { burmeseText, burmeseVerdict, nutrientHighlightsFor, photoIngredientKey, primaryPhotoIngredient, type NutrientId, type VerdictReason, type VerdictResponse } from '@food-scanner/contracts';
import { useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, View, type ImageSourcePropType } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors, shared } from '../theme.ts';
import { GlassCard, GlassIcon } from '../ui/glass.tsx';
import { useMotionAllowed } from '../ui/use-motion.ts';
import { VERDICT_LOOKS } from './verdict-look.ts';

type Range = { min: number; max: number };
const number = (value: number) => value.toLocaleString('my-MM', { maximumFractionDigits: 1 });
const rangeText = ({ min, max }: Range, unit: string) => `${number(min)}${min === max ? '' : '–' + number(max)} ${unit}`;
const reasonPriority = (reason: VerdictReason) => 2 * Number(reason.severity === 'avoid') + Number(reason.foodEvidence?.certainty === 'observed');
const BENEFITS_TITLE = 'ခန္ဓာကိုယ်အတွက်ဘာအကျိုးပြုလဲ';

const nutrientCopy: Record<NutrientId, { name: string; role: string }> = {
  calcium: { name: 'ကယ်လ်စီယမ်', role: 'အရိုးနဲ့ သွားတွေ ဖွဲ့စည်းဖို့ လိုအပ်တဲ့ သတ္တုဓာတ်ဖြစ်ပြီး ကြွက်သားတွေ ကျုံ့ဆန့်ရာမှာလည်း ပါဝင်ပါတယ်။' },
  iron: { name: 'သံဓာတ်', role: 'သွေးနီဥထဲက ဟီမိုဂလိုဘင် ဖွဲ့စည်းဖို့ လိုပါတယ်။ ဒီပရိုတင်းက အဆုတ်ကနေ ကိုယ်ခန္ဓာအနှံ့ အောက်ဆီဂျင် သယ်ပို့ပေးပါတယ်။' },
  potassium: { name: 'ပိုတက်စီယမ်', role: 'အာရုံကြောနဲ့ ကြွက်သားတွေ အလုပ်လုပ်ဖို့ ကူညီပေးပါတယ်။' },
  'vitamin-c': { name: 'ဗီတာမင် စီ', role: 'အရေပြားနဲ့ တစ်ရှူးတွေအတွက် လိုအပ်တဲ့ ကော်လာဂျင် ဖွဲ့စည်းဖို့ ကူညီပေးပါတယ်။' },
  protein: { name: 'ပရိုတင်း', role: 'အစာချေပြီးတဲ့အခါ အမိုင်နိုအက်ဆစ်တွေ ရစေပါတယ်။ ခန္ဓာကိုယ်က အဲဒီအမိုင်နိုအက်ဆစ်တွေကို ကြွက်သားနဲ့ တစ်ရှူးတွေ တည်ဆောက်ဖို့၊ ပြုပြင်ဖို့ သုံးပါတယ်။' },
  fiber: { name: 'အမျှင်ဓာတ်', role: 'အူလမ်းကြောင်းထဲမှာ ဝမ်းသွားရလွယ်စေပြီး ဝမ်းမှန်ဖို့ အထောက်အကူပြုပါတယ်။' },
  carbs: { name: 'ကာဗိုဟိုက်ဒရိတ်', role: 'အစာချေတဲ့အခါ အများစုက ဂလူးကို့စ်အဖြစ် ပြောင်းသွားပါတယ်။ ကြွက်သားနဲ့ ဦးနှောက်က အဲဒီဂလူးကို့စ်ကို နေ့စဉ် အလုပ်လုပ်ဖို့ စွမ်းအင်အဖြစ် သုံးပါတယ်။' },
  fat: { name: 'အဆီ', role: 'ဗီတာမင်အချို့ကို ခန္ဓာကိုယ်က စုပ်ယူနိုင်ဖို့ ကူညီပေးပါတယ်။' },
};

const mainFoodCopy = new Map<string, { paragraphs: string[]; skipNutrients: NutrientId[] }>([
  ['salmon', {
    paragraphs: [
      'ဆော်လမွန်ငါးမှာ EPA နဲ့ DHA လို့ခေါ်တဲ့ အိုမီဂါ-၃ အဆီဓာတ်တွေ ပါဝင်ပါတယ်။ ခန္ဓာကိုယ်က ဒီအဆီဓာတ်တွေကို ဆဲလ်တစ်ခုချင်းစီကို ဝန်းရံထားတဲ့ ဆဲလ်အမြှေးပါး ဖွဲ့စည်းရာမှာ အသုံးပြုပါတယ်။',
      'ဆော်လမွန်ငါးရဲ့ ပရိုတင်းကို အစာချေလိုက်တဲ့အခါ အမိုင်နိုအက်ဆစ်တွေ ရလာပါတယ်။ ခန္ဓာကိုယ်က အဲဒီအမိုင်နိုအက်ဆစ်တွေကို ကြွက်သားနဲ့ တခြားတစ်ရှူးတွေ ထိန်းသိမ်းပြုပြင်ဖို့ အသုံးပြုပါတယ်။',
    ],
    // A generic potassium note from vegetable garnishes would distract from this main dish.
    skipNutrients: ['protein', 'fat', 'potassium'],
  }],
  ['banana', {
    paragraphs: [
      'ငှက်ပျောသီးက ပိုတက်စီယမ် ရရှိစေပါတယ်။ ဒီသတ္တုဓာတ်က အာရုံကြောကနေ ကြွက်သားဆီ အချက်ပြမှု ပို့ရာမှာ ပါဝင်ပြီး လမ်းလျှောက်တာလို နေ့စဉ်လှုပ်ရှားမှုတွေအတွက် ကြွက်သားတွေ ကျုံ့နိုင်ဖို့ ကူညီပေးပါတယ်။',
      'ငှက်ပျောသီးမှာပါတဲ့ အမျှင်ဓာတ်က အစာချေပြီးတဲ့ အစာအကြွင်းအကျန်တွေ အူလမ်းကြောင်းထဲ ရွေ့လျားဖို့ ကူညီပြီး ဝမ်းမှန်ဖို့ အထောက်အကူပြုပါတယ်။',
      'ငှက်ပျောသီးထဲက ကာဗိုဟိုက်ဒရိတ်ကို အစာချေပြီး ရလာတဲ့ ဂလူးကို့စ်ကို ကိုယ်ခန္ဓာဆဲလ်တွေက စွမ်းအင်အဖြစ် အသုံးပြုနိုင်ပါတယ်။',
    ],
    skipNutrients: ['potassium', 'fiber', 'carbs'],
  }],
]);

function fallbackBenefitsParagraphs(verdict: VerdictResponse): string[] {
  const primary = primaryPhotoIngredient(verdict);
  const primaryKey = primary && photoIngredientKey(primary);
  const mainCopy = primaryKey ? mainFoodCopy.get(primaryKey) : undefined;
  // Skip generic estimates and overlapping or low-priority benefits.
  const selected = nutrientHighlightsFor(verdict).filter(highlight =>
    highlight.source !== 'photo-estimate' && !mainCopy?.skipNutrients.includes(highlight.nutrient),
  );
  const remaining = selected.map((highlight, index) => {
    const { name, role } = nutrientCopy[highlight.nutrient];
    const first = selected[0];
    const sameIngredient = index > 0 && first?.source === 'photo' && highlight.source === 'photo'
      && first.ingredient === highlight.ingredient;
    let context = '';
    if (highlight.source === 'photo' && !sameIngredient) {
      const dish = index === 0 && verdict.foodName !== highlight.ingredient ? `${verdict.foodName}ထဲက ` : '';
      context = `${dish}${highlight.ingredient}မှာပါတဲ့ `;
    } else if (index === 0) {
      context = `${verdict.foodName}မှာ ${highlight.source === 'open-food-facts' ? 'ပါဝင်တဲ့' : 'ပါဝင်နိုင်တဲ့'} `;
    }
    return `${context}${name}က${index === 0 ? '' : 'လည်း'} ${role}`;
  });
  return mainCopy ? [...mainCopy.paragraphs, ...remaining] : remaining;
}

function benefitsParagraphs(verdict: VerdictResponse): string[] {
  const clearPhoto = verdict.source === 'photo' && verdict.level !== 'unsure'
    && (verdict.details?.kind !== 'photo' || verdict.details.confidence !== 'low');
  const details = clearPhoto ? verdict.benefitsDetails : undefined;
  const summary = clearPhoto ? verdict.benefitsSummary : undefined;
  return details?.length ? details : summary ? [summary] : fallbackBenefitsParagraphs(verdict);
}

export function VerdictCard({ verdict: savedVerdict, photo, note, onBack }: {
  verdict: VerdictResponse;
  photo?: ImageSourcePropType | undefined;
  note?: string | undefined;
  onBack?: () => void;
}) {
  const [sheet, setSheet] = useState<'scan' | 'calories' | 'benefits' | null>(null);
  const [imageFailed, setImageFailed] = useState(false);
  const verdict = burmeseVerdict(savedVerdict);
  const motion = useMotionAllowed();
  const look = VERDICT_LOOKS[verdict.level];
  const advice = verdict.level === 'unsure' ? verdict.retakeHint : verdict.tip;
  const photoDetails = verdict.details?.kind === 'photo' ? verdict.details : undefined;
  const product = verdict.details?.kind === 'product' ? verdict.details.product : undefined;
  const estimated = photoDetails?.photo;
  const nutritionFacts = product?.nutrition;
  const reported = nutritionFacts && { ...nutritionFacts, quantity: nutritionFacts.quantity
    .replace('per 100 mL', '၁၀၀ မီလီလီတာလျှင်').replace('per 100 g', '၁၀၀ ဂရမ်လျှင်').replace('per serving · ', 'တစ်ပွဲလျှင် · ') };
  const energy = estimated?.calories ? rangeText(estimated.calories, 'ကီလိုကယ်လိုရီ')
    : reported?.calories === undefined ? undefined : `${number(reported.calories)} ကီလိုကယ်လိုရီ`;
  const serving = estimated?.portionGrams ? `${number(estimated.portionGrams)} ဂရမ်ခန့်` : reported?.quantity;
  const ingredients = estimated?.ingredients?.map(item => ({ name: item.name, label: item.evidence === 'seen' ? 'ပုံတွင် မြင်ရ' : 'ပါဝင်နိုင်' }))
    ?? product?.ingredients?.map(name => ({ name, label: 'အညွှန်းတွင် ပါ' })) ?? [];
  const nutrition = (['protein', 'fat', 'carbs'] as const).flatMap(key => {
    const estimate = estimated?.[key];
    const amount = reported?.[key];
    return estimate ? [{ key, value: rangeText(estimate, 'ဂရမ်') }]
      : amount === undefined ? [] : [{ key, value: `${number(amount)} ဂရမ်` }];
  });
  const flagged = [...new Set(verdict.flaggedIngredients)].filter(name => name !== burmeseText('Personal triggers'));
  const listedAllergens = new Set(product?.allergens?.map(name => name.toLowerCase()));
  const isAllergen = (name: string) => listedAllergens.has(name.toLowerCase());
  const highlighted = [...flagged].sort((a, b) => Number(isAllergen(b)) - Number(isAllergen(a))).slice(0, 2);
  const seen = new Set([burmeseText('Compare the ingredients with your own notes. This scan does not evaluate free-text notes.')]);
  if (advice) seen.add(advice);
  const reasons = [...verdict.reasons].sort((a, b) => reasonPriority(b) - reasonPriority(a)).filter(({ explanation }) => {
    if (seen.has(explanation)) return false;
    seen.add(explanation);
    return true;
  });
  const summary = advice ?? reasons[0]?.explanation ?? look.line;
  const info = () => setSheet('scan');
  const benefits = benefitsParagraphs(verdict);
  const benefitSource = verdict.source === 'photo' ? 'ဓာတ်ပုံအရ ခန့်မှန်းချက်' : 'ကုန်ပစ္စည်း အညွှန်းအရ · Open Food Facts';
  const sheetTitle = sheet === 'benefits' ? BENEFITS_TITLE : sheet === 'calories' ? 'ကယ်လိုရီ' : 'စားမယ်ဆိုရင်';

  return (
    <View style={{ width: '100%', maxWidth: 720, alignSelf: 'center' }}>
      {photo && !imageFailed && (
        <View style={styles.hero}>
          <Image source={photo} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityLabel="စစ်ဆေးထားသော အစားအစာပုံ" onError={() => setImageFailed(true)} />
          {onBack && <View style={styles.back}><GlassIcon label="နောက်သို့" glyph="‹" onPress={onBack} /></View>}
        </View>
      )}
      {onBack && (!photo || imageFailed) && <View style={styles.compactHeader}>
        <GlassIcon label="နောက်သို့" glyph="‹" onPress={onBack} />
        <Text style={shared.muted}>စစ်ဆေးချက်</Text>
      </View>}
      <View style={styles.body}>
        <View style={styles.titleLine}>
          <Text style={[shared.title, styles.title]} accessibilityRole="header">{verdict.foodName}</Text>
          {energy ? (
            <Pressable accessibilityRole="button" accessibilityLabel={`${estimated ? 'ခန့်မှန်း ' : ''}${energy} · အသေးစိတ်`}
              onPress={() => setSheet('calories')} style={styles.energy}>
              <Text style={styles.energyText}>{energy}</Text>
              {reported && <Text style={styles.energyText}>{reported.quantity}</Text>}
            </Pressable>
          ) : <Text style={shared.muted}>ကယ်လိုရီ မသိရသေးပါ</Text>}
        </View>

        <GlassCard>
          <View style={styles.headingRow}>
            <Text testID="verdict-badge" style={[shared.heading, styles.title, { color: look.colour }]} accessibilityRole="header">{look.badge}</Text>
            <GlassIcon label="စစ်ဆေးချက် အသေးစိတ်" glyph="ⓘ" onPress={info} />
          </View>
          <Text style={shared.body}>{summary}</Text>
          {flagged.length > 0 && (
            <View style={styles.tags}>
              {highlighted.some(isAllergen) && <Text style={shared.muted}>ဓာတ်မတည့်မှု သတိပြုရန်</Text>}
              {highlighted.map(name => <Text key={name} style={styles.tag}>{name}</Text>)}
            </View>
          )}
        </GlassCard>

        {benefits.length > 0 && (
          <GlassCard>
            <View style={styles.headingRow}>
              <Text style={[shared.heading, styles.title]} accessibilityRole="header">{BENEFITS_TITLE}</Text>
              <GlassIcon label="အာဟာရအကျိုးကျေးဇူး အသေးစိတ်" glyph="ⓘ" onPress={() => setSheet('benefits')} />
            </View>
            <Text testID="food-benefits-preview" style={shared.body} numberOfLines={3}>{benefits[0]}</Text>
            <Text style={shared.muted}>{benefitSource}</Text>
          </GlassCard>
        )}
        {serving && <Text style={shared.muted}>ပမာဏ · {serving}</Text>}
        {(product?.ingredientStatement || ingredients.length > 0) && (
          <GlassCard>
            <Text style={shared.heading}>ပါဝင်ပစ္စည်းများ</Text>
            {product?.ingredientStatement ? <Text style={shared.body}>{product.ingredientStatement}</Text> : ingredients.map((ingredient, index) => (
              <View key={`${ingredient.name}-${index}`} style={styles.row}>
                <Text style={shared.body}>{ingredient.name}</Text>
                <Text style={[styles.tag, ingredient.label !== 'ပါဝင်နိုင်' && styles.source]}>{ingredient.label}</Text>
              </View>
            ))}
          </GlassCard>
        )}

        {(nutrition.length > 0 || estimated?.calories) && (
          <GlassCard>
            <Text style={shared.heading}>{estimated ? 'အာဟာရ ခန့်မှန်းချက်' : 'အာဟာရ တန်ဖိုး'}</Text>
            {reported && <Text style={shared.muted}>{reported.quantity}</Text>}
            {estimated?.calories && <View accessibilityLabel={`ခန့်မှန်း ${energy}`}>
              <View style={styles.range} />
              <View style={styles.row}><Text style={shared.muted}>{number(estimated.calories.min)} ကီလိုကယ်လိုရီ</Text><Text style={shared.muted}>{number(estimated.calories.max)} ကီလိုကယ်လိုရီ</Text></View>
            </View>}
            {nutrition.map(row => <View key={row.key} style={styles.row}>
              <Text style={shared.body}>{({ protein: 'ပရိုတင်း', fat: 'အဆီ', carbs: 'ကာဗိုဟိုက်ဒရိတ်' })[row.key]}</Text><Text style={styles.amount}>{row.value}</Text>
            </View>)}
          </GlassCard>
        )}
      </View>

      <Modal visible={sheet !== null} animationType={motion ? 'fade' : 'none'} presentationStyle="pageSheet" onRequestClose={() => setSheet(null)}>
        <SafeAreaView style={styles.sheet}>
          <ScrollView contentContainerStyle={shared.screen}>
            <Text testID="verdict-detail-title" style={shared.title} accessibilityRole="header">{sheetTitle}</Text>
            {sheet === 'calories' && <Text style={shared.body}>{estimated ? `ဓာတ်ပုံထဲရှိ ပမာဏအတွက် ${energy} ခန့် ရှိသည်။` : `${energy} ${reported?.quantity ?? ''} · Open Food Facts`}</Text>}
            {sheet === 'benefits' && (
              <GlassCard>
                <Text style={shared.heading} accessibilityRole="header">{verdict.foodName}</Text>
                {benefits.map((paragraph, index) => (
                  <View key={index} style={index > 0 ? styles.benefitsParagraphDivider : undefined}>
                    <Text testID="food-benefits-paragraph" style={shared.body}>{paragraph}</Text>
                  </View>
                ))}
                <Text style={shared.muted}>{benefitSource}</Text>
              </GlassCard>
            )}
            {sheet === 'scan' && (
              <>
                {(advice || reasons.length === 0) && <GlassCard>
                  {advice && verdict.level !== 'unsure' && <Text style={shared.heading}>ဘယ်လို စားရင် ပိုအဆင်ပြေမလဲ</Text>}
                  <Text style={shared.body}>{summary}</Text>
                </GlassCard>}
                {reasons.length > 0 && <GlassCard>
                  <Text style={shared.heading}>ဘာကို သတိထားရမလဲ</Text>
                  {reasons.map(({ explanation, foodEvidence }) => (
                    <View key={explanation} style={styles.reason}>
                      {foodEvidence && <View style={styles.tags}>
                        <Text style={styles.amount}>{foodEvidence.item}</Text>
                        <Text style={[styles.tag, foodEvidence.certainty === 'observed' && styles.source]}>
                          {foodEvidence.certainty === 'possible' ? 'ပါနိုင်တယ်' : verdict.source === 'photo' ? 'ပုံထဲမှာ တွေ့ရတယ်' : 'အညွှန်းမှာ ပါတယ်'}
                        </Text>
                      </View>}
                      <Text style={shared.body}>{explanation}</Text>
                    </View>
                  ))}
                </GlassCard>}
                {note && <GlassCard>
                  <Text style={shared.heading}>ကိုယ့်မှတ်စုနဲ့ တိုက်စစ်ပါ</Text>
                  <Text style={shared.body}>{note}</Text>
                </GlassCard>}
                <Text style={shared.muted} testID="verdict-notice">{verdict.notice}</Text>
              </>
            )}
            <Pressable style={shared.button} accessibilityRole="button" onPress={() => setSheet(null)}><Text style={shared.buttonText}>ပြီးပါပြီ</Text></Pressable>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 18, paddingTop: 20, gap: 14 },
  hero: { minHeight: 210, height: 228, backgroundColor: colors.tint },
  back: { position: 'absolute', top: 12, left: 16 },
  compactHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingTop: 8 },
  titleLine: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  title: { flexShrink: 1, minWidth: 0 },
  energy: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 23, backgroundColor: colors.primary, maxWidth: '100%' },
  energyText: { color: colors.primaryText, fontWeight: '700', fontSize: 13 },
  amount: { fontSize: 16, fontWeight: '700', color: colors.text },
  headingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  benefitsParagraphDivider: { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 12 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tag: { backgroundColor: '#F4E8D3', borderRadius: 13, color: '#513D1E', paddingHorizontal: 8, paddingVertical: 4, fontSize: 13 },
  source: { backgroundColor: '#DEECDA', color: colors.primary },
  reason: { gap: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: 4, paddingVertical: 5, borderBottomColor: colors.border, borderBottomWidth: StyleSheet.hairlineWidth },
  range: { height: 5, borderRadius: 8, backgroundColor: colors.primary },
  sheet: { flex: 1, backgroundColor: colors.background },
});
