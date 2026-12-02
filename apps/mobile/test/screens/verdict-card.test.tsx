import { describe, expect, it } from '@jest/globals';
import { fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';
import { VerdictCard } from '../../src/history/verdict-card.tsx';
import { NOTICE, verdict } from '../helpers.ts';

const badgeColour = () => StyleSheet.flatten(screen.getByTestId('verdict-badge').props.style).color;
const benefitsTitle = 'ခန္ဓာကိုယ်အတွက်ဘာအကျိုးပြုလဲ';
const benefitsDetailsLabel = 'အာဟာရအကျိုးကျေးဇူး အသေးစိတ်';
const openBenefitsDetails = () => fireEvent.press(screen.getByRole('button', { name: benefitsDetailsLabel }));

describe('the verdict card', () => {
  it('shows separate saved benefits for each contribution below the caution verdict', async () => {
    await render(<VerdictCard verdict={verdict({ level: 'caution', nutrientHighlights: [
      { nutrient: 'calcium', source: 'photo', ingredient: 'ဒိန်ချဉ်' },
      { nutrient: 'fiber', source: 'photo', ingredient: 'ကုလားပဲ' },
    ] })} />);

    expect(screen.getAllByRole('header').map(heading => heading.props.children)).toEqual([
      'Spicy noodle soup', 'သတိပြုရန်', benefitsTitle,
    ]);
    expect(screen.getAllByText('ဓာတ်ပုံအရ ခန့်မှန်းချက်')).toHaveLength(1);
    expect(screen.getByTestId('food-benefits-preview').props.children).toContain('ဒိန်ချဉ်');
    await openBenefitsDetails();
    const paragraphs = screen.getAllByTestId('food-benefits-paragraph');
    expect(paragraphs).toHaveLength(3);
    const paragraph = paragraphs.map(item => item.props.children).join(' ');
    expect(paragraph).toContain('Spicy noodle soupထဲက ဒိန်ချဉ်မှာပါတဲ့ ကယ်လ်စီယမ်');
    expect(paragraph).toContain('အရိုးနဲ့ သွားတွေ ဖွဲ့စည်းဖို့');
    expect(paragraph).toContain('ကုလားပဲမှာပါတဲ့ အမျှင်ဓာတ်');
    expect(paragraph).toContain('အူလမ်းကြောင်းထဲမှာ ဝမ်းသွားရလွယ်စေ');
    expect(paragraph).toContain('ကာဗိုဟိုက်ဒရိတ်');
    expect(screen.queryByText('ကယ်လ်စီယမ်')).toBeNull();
  });

  it('explains the benefits for an older noodle scan and hides the card when there is no evidence', async () => {
    const view = await render(<VerdictCard verdict={verdict({ foodName: 'အစပ်ခေါက်ဆွဲ', level: 'caution' })} />);
    expect(screen.getByText('သတိပြုရန်')).toBeTruthy();
    expect(screen.getByTestId('food-benefits-preview').props.children).toContain('အစပ်ခေါက်ဆွဲမှာ ပါဝင်နိုင်တဲ့ ကာဗိုဟိုက်ဒရိတ်');
    expect(screen.getByText('ဓာတ်ပုံအရ ခန့်မှန်းချက်')).toBeTruthy();
    expect(screen.queryByText('အာဟာရအချက်အလက် မလုံလောက်သေးပါ။')).toBeNull();

    for (const saved of [
      verdict({ level: 'unsure' }),
      verdict({ foodName: 'Unknown food' }),
      verdict({ foodName: 'Konjac noodles' }),
      verdict({ source: 'product', foodName: 'Noodles', details: { kind: 'product', product: { ingredients: ['Noodles'] } } }),
    ]) {
      await view.rerender(<VerdictCard verdict={saved} />);
      expect(screen.queryByText(benefitsTitle)).toBeNull();
    }
  });

  it('shows what the noodles and sliced pork each contribute on a saved ramen result', async () => {
    await render(<VerdictCard verdict={verdict({
      foodName: 'ရာမင်ခေါက်ဆွဲ',
      level: 'caution',
      details: { kind: 'photo', confidence: 'high', photo: {
        portionGrams: 500, calories: { min: 450, max: 650 },
        ingredients: [
          { name: 'ဂျုံခေါက်ဆွဲ', evidence: 'seen' },
          { name: 'ဝက်သားပြား', evidence: 'seen' },
        ],
      } },
    })} />);

    expect(screen.getByText('သတိပြုရန်')).toBeTruthy();
    await openBenefitsDetails();
    const paragraphs = screen.getAllByTestId('food-benefits-paragraph');
    expect(paragraphs).toHaveLength(2);
    const paragraph = paragraphs.map(item => item.props.children).join(' ');
    expect(paragraph).toContain('ဂျုံခေါက်ဆွဲမှာပါတဲ့ ကာဗိုဟိုက်ဒရိတ်');
    expect(paragraph).toContain('ဝက်သားပြားမှာပါတဲ့ ပရိုတင်း');
    expect(paragraph).toContain('အမိုင်နိုအက်ဆစ်');
    expect(paragraph).toContain('ဂလူးကို့စ်');
  });

  it.each(['ဆลมอน', 'ဆော်လ몬ငါး'])('shows distinct main-food benefits with incomplete AI details and the name %s', async salmonName => {
    const banana = verdict({
      foodName: 'ငှက်ပျောသီး',
      benefitsDetails: ['ငှက်ပျောသီးတွင်ပါဝင်သော ကာဘိုဟိုက်เดรตသည် စွမ်းအင်ပေးပါတယ်။'],
      details: { kind: 'photo', confidence: 'high', photo: { ingredients: [{ name: 'banana', evidence: 'seen' }] } },
    });
    const salmon = verdict({
      foodName: `${salmonName}ကင်နှင့် ဟင်းသီးဟင်းရွက်`,
      benefitsDetails: [
        'ဆော်လမွန်ငါး၏ ပရိုတင်းက ကြွက်သားတည်ဆောက်ဖို့ အထောက်အကူပြုပါသည်။',
        'ဟင်းနုနွယ်တွင် ပါဝင်သော အမျှင်ဓာတ်သည် အစာခြေစနစ်ကို အထောက်အကူပြုပါသည်။',
        'သခွားသီးတွင် ပါဝင်သော ပိုတက်စီယမ်သည် ကြွက်သားများ အလုပ်လုပ်ရန် ကူညီပါသည်။',
      ],
      details: { kind: 'photo', confidence: 'high', photo: { ingredients: [
        { name: 'ဟင်းနုနွယ်', evidence: 'seen' },
        { name: 'သခွားသီး', evidence: 'seen', nutrients: ['potassium'] },
        { name: salmonName, evidence: 'seen' },
      ] } },
    });
    const view = await render(<VerdictCard verdict={banana} />);
    await openBenefitsDetails();
    const bananaLines = screen.getAllByTestId('food-benefits-paragraph').map(item => String(item.props.children));
    expect(bananaLines[0]).toContain('ငှက်ပျောသီးက ပိုတက်စီယမ်');
    expect(bananaLines).toHaveLength(3);
    expect(bananaLines.every(line => line.startsWith('ငှက်ပျောသီး'))).toBe(true);
    expect(bananaLines.join(' ')).not.toMatch(/\p{Script=Thai}/u);

    await view.rerender(<VerdictCard verdict={salmon} />);
    const salmonLines = screen.getAllByTestId('food-benefits-paragraph').map(item => String(item.props.children));
    expect(screen.getAllByText('ဆော်လမွန်ငါးကင်နှင့် ဟင်းသီးဟင်းရွက်')).toHaveLength(2);
    expect(salmonLines[0]).toContain('ဆော်လမွန်ငါးမှာ EPA နဲ့ DHA');
    expect(salmonLines[1]).toContain('ဆော်လမွန်ငါးရဲ့ ပရိုတင်း');
    expect(salmonLines[2]).toContain('ဗီတာမင် B12');
    expect(salmonLines).toHaveLength(3);
    expect(salmonLines.every(line => line.startsWith('ဆော်လမွန်ငါး'))).toBe(true);
    const bananaSentences = bananaLines.flatMap(line => line.split('။').filter(Boolean).map(sentence => sentence.trim()));
    const salmonSentences = salmonLines.flatMap(line => line.split('။').filter(Boolean).map(sentence => sentence.trim()));
    expect(salmonSentences.some(sentence => bananaSentences.includes(sentence))).toBe(false);
  });

  it('opens and closes all detail paragraphs for the scanned food and preserves a previously saved summary', async () => {
    const ramen = 'ရာမင်ထဲက ဂျုံခေါက်ဆွဲမှာ ကာဗိုဟိုက်ဒရိတ် ပါပါတယ်။ ကြွက်သားတွေက အစာချေပြီး ရလာတဲ့ ဂလူးကို့စ်ကို စွမ်းအင်အဖြစ် သုံးပါတယ်။';
    const pork = 'ဝက်သားပြားရဲ့ ပရိုတင်းကို အစာချေပြီး ရလာတဲ့ အမိုင်နိုအက်ဆစ်တွေကို ခန္ဓာကိုယ်က တစ်ရှူးတွေ ပြုပြင်ဖို့ သုံးပါတယ်။';
    const spinach = 'ဟင်းနုနွယ်ရွက်မှာပါတဲ့ အမျှင်ဓာတ်က ဝမ်းမှန်ဖို့ အထောက်အကူပြုပါတယ်။';
    const tofu = 'တို့ဖူးက ပရိုတင်း ပါဝင်တဲ့ ပဲထွက်အစားအစာ ဖြစ်ပါတယ်။';
    const yogurt = 'ဒိန်ချဉ်မှာပါတဲ့ ကယ်လ်စီယမ်က အရိုးနဲ့ သွားတွေ သန်မာဖို့ အထောက်အကူပြုပါတယ်။';
    const benefitsDetails = [ramen, pork, spinach, tofu];
    const view = await render(<VerdictCard verdict={verdict({
      foodName: 'ရာမင်', level: 'caution', benefitsDetails,
      nutrientHighlights: [{ nutrient: 'carbs', source: 'photo', ingredient: 'ဂျုံခေါက်ဆွဲ' }],
    })} />);
    expect(screen.getByTestId('food-benefits-preview').props.children).toBe(ramen);
    expect(screen.queryByText(pork)).toBeNull();
    expect(screen.getAllByText('ဓာတ်ပုံအရ ခန့်မှန်းချက်')).toHaveLength(1);
    expect(screen.getByText('သတိပြုရန်')).toBeTruthy();
    expect(screen.queryByText('ကာဗိုဟိုက်ဒရိတ်', { exact: true })).toBeNull();
    await openBenefitsDetails();
    expect(screen.getByTestId('verdict-detail-title').props.children).toBe(benefitsTitle);
    expect(screen.getAllByTestId('food-benefits-paragraph').map(item => item.props.children)).toEqual(benefitsDetails);
    await fireEvent.press(screen.getByRole('button', { name: 'ပြီးပါပြီ' }));
    expect(screen.queryByText(pork)).toBeNull();

    await view.rerender(<VerdictCard verdict={verdict({ foodName: 'ဒိန်ချဉ်', benefitsSummary: yogurt })} />);
    expect(screen.getByTestId('food-benefits-preview').props.children).toBe(yogurt);
    expect(screen.queryByText(ramen)).toBeNull();
    await openBenefitsDetails();
    expect(screen.getByTestId('food-benefits-paragraph').props.children).toBe(yogurt);
  });

  it('labels a calorie range as estimated and distinguishes what is visible from possible ingredients', async () => {
    await render(<VerdictCard verdict={verdict({
      details: { kind: 'photo', confidence: 'medium', photo: {
        portionGrams: 350, calories: { min: 450, max: 600 }, protein: { min: 32, max: 40 },
        ingredients: [{ name: 'Tuna', evidence: 'seen' }, { name: 'Dressing', evidence: 'possible' }],
      } },
    })} />);

    expect(screen.getByText('ပုံတွင် မြင်ရ')).toBeTruthy();
    expect(screen.getByText('ပါဝင်နိုင်')).toBeTruthy();
    expect(screen.getByText('၃၂–၄၀ ဂရမ်')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'ခန့်မှန်း ၄၅၀–၆၀၀ ကီလိုကယ်လိုရီ · အသေးစိတ်' }));
    expect(screen.getByText('ဓာတ်ပုံထဲရှိ ပမာဏအတွက် ၄၅၀–၆၀၀ ကီလိုကယ်လိုရီ ခန့် ရှိသည်။')).toBeTruthy();
  });

  it('shows reported nutrition with its quantity and keeps older verdicts readable', async () => {
    const app = await render(<VerdictCard verdict={verdict({
      flaggedIngredients: ['fat', 'lime', 'chilli'],
      details: { kind: 'product', product: { nutrition: { quantity: 'per 100 mL', calories: 0 }, allergens: ['chilli'] } },
    })} />);
    expect(screen.getByText('ဓာတ်မတည့်မှု သတိပြုရန်')).toBeTruthy();
    expect(screen.getByText('chilli')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: '၀ ကီလိုကယ်လိုရီ · အသေးစိတ်' }));
    expect(screen.getByText('၀ ကီလိုကယ်လိုရီ ၁၀၀ မီလီလီတာလျှင် · Open Food Facts')).toBeTruthy();
    await app.unmount();
    await render(<VerdictCard verdict={verdict()} />);
    expect(screen.getByText('ကယ်လိုရီ မသိရသေးပါ')).toBeTruthy();
  });

  it('TC16 the verdict screen shows level, food, reasons, flagged ingredients and tip', async () => {
    await render(<VerdictCard verdict={verdict()} />);

    expect(screen.getByTestId('verdict-badge').props.children).toBe('ရှောင်ရန်');
    expect(badgeColour()).toBe('#B3261E');
    expect(screen.getByText('Spicy noodle soup')).toBeTruthy();
    expect(screen.getByText('chilli')).toBeTruthy();
    expect(screen.getByText('Ask for a mild broth without chilli.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'စစ်ဆေးချက် အသေးစိတ်' }));
    expect(screen.getByText('Chilli and a hot, acidic broth often bring on reflux.')).toBeTruthy();
    expect(screen.getByText(NOTICE)).toBeTruthy();
  });

  it('shows food-specific evidence with a distinct action and cleans up older repeated copy', async () => {
    await render(<VerdictCard verdict={verdict({
      tip: 'ငရုတ်ဆီကို သပ်သပ်ထည့်ပေးဖို့ ပြောပါ။',
      reasons: [
        { condition: 'Gastritis', severity: 'caution', explanation: 'အစပ်ပါဝင်ပစ္စည်းများ ပါဝင်ပုံ ရသည်။ ပါဝင်ပစ္စည်းများကို စစ်ပြီး သင်စားနေကျ ခံနိုင်သည့်ပမာဏကို ထည့်သွင်းစဉ်းစားပါ။' },
        { condition: 'Gastritis', severity: 'caution', explanation: 'ဟင်းရည်ပေါ်မှာ ဆီလွှာတွေ့ရပါတယ်။', foodEvidence: { item: 'ဆီများတဲ့ ဟင်းရည်', certainty: 'observed' } },
        { condition: 'Gastritis', severity: 'caution', explanation: 'အရောင်အရ သံပရာရည် ပါနိုင်ပါတယ်။', foodEvidence: { item: 'သံပရာရည်', certainty: 'possible' } },
      ],
    })} />);

    await fireEvent.press(screen.getByRole('button', { name: 'စစ်ဆေးချက် အသေးစိတ်' }));
    expect(screen.getByText('ဘယ်လို စားရင် ပိုအဆင်ပြေမလဲ')).toBeTruthy();
    expect(screen.getByText('ပုံထဲမှာ တွေ့ရတယ်')).toBeTruthy();
    expect(screen.getByText('ပါနိုင်တယ်')).toBeTruthy();
    expect(screen.getByText('သံပရာရည်')).toBeTruthy();
    expect(screen.getByText('တွေ့ရတာက အစပ်ပါဝင်ပစ္စည်းများ ပါ။')).toBeTruthy();
    expect(screen.queryByText(/သင်စားနေကျ ခံနိုင်သည့်ပမာဏ/)).toBeNull();
  });

  it.each([
    ['safe', 'သင့်လျော်နိုင်', '#1F7A4D'],
    ['caution', 'သတိပြုရန်', '#9A5B00'],
    ['unsure', 'မသေချာပါ', '#5B6470'],
  ] as const)('shows %s as a %s badge in its colour', async (level, badge, colour) => {
    await render(<VerdictCard verdict={verdict({ level, reasons: [], flaggedIngredients: [] })} />);

    expect(screen.getByTestId('verdict-badge').props.children).toBe(badge);
    expect(badgeColour()).toBe(colour);
  });

  it('shows the retake hint, not a tip, when it is not sure', async () => {
    await render(
      <VerdictCard verdict={verdict({ level: 'unsure', reasons: [], flaggedIngredients: [], tip: 'Unused tip', retakeHint: 'Take the photo closer, in good light.' })} />,
    );

    expect(screen.getByText('Take the photo closer, in good light.')).toBeTruthy();
    expect(screen.queryByText('Unused tip')).toBeNull();
    expect(screen.queryByText('Why')).toBeNull();
  });
});
