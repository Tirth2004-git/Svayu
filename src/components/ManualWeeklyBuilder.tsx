import {
  ChefHat,
  Copy,
  Heart,
  Loader2,
  Mic,
  Plus,
  Save,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { apiFetch } from '../lib/api';
import { startVoiceCapture } from '../lib/speech';
import type { DietPlan, FoodItem, Language } from '../types';

type SlotKey = 'breakfast' | 'morningSnack' | 'lunch' | 'snack' | 'dinner';

interface SelectedFoodEntry {
  uid: string;
  food: FoodItem;
  grams: number;
}

interface DayState {
  day: string;
  timings: Record<SlotKey, string>;
  meals: Record<SlotKey, SelectedFoodEntry[]>;
}

const WEEK_DAYS_MAP: Record<Language, string[]> = {
  en: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  gu: ['સોમવાર', 'મંગળવાર', 'બુધવાર', 'ગુરુવાર', 'શુક્રવાર', 'શનિવાર', 'રવિવાર'],
  hi: ['सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार', 'रविवार'],
};

const SLOT_LABELS: Record<Language, Record<SlotKey, string>> = {
  en: {
    breakfast: 'Breakfast',
    morningSnack: 'Morning Snack',
    lunch: 'Lunch',
    snack: 'Evening Snack',
    dinner: 'Dinner',
  },
  gu: {
    breakfast: 'સવારનો નાસ્તો',
    morningSnack: 'મધ્ય સવારનો નાસ્તો',
    lunch: 'બપોરનું ભોજન',
    snack: 'સાંજનો નાસ્તો',
    dinner: 'રાત્રિભોજન',
  },
  hi: {
    breakfast: 'सुबह का नाश्ता',
    morningSnack: 'मिड-मॉर्निंग स्नैक',
    lunch: 'दोपहर का भोजन',
    snack: 'शाम का नाश्ता',
    dinner: 'रात का भोजन',
  },
};

const DEFAULT_TIMINGS: Record<SlotKey, string> = {
  breakfast: '08:00',
  morningSnack: '11:00',
  lunch: '13:30',
  snack: '17:00',
  dinner: '20:00',
};

const SLOTS: SlotKey[] = ['breakfast', 'morningSnack', 'lunch', 'snack', 'dinner'];

const TEXT: Record<
  Language,
  {
    heading: string;
    subheading: string;
    planTitle: string;
    planGoal: string;
    planDiet: string;
    copyDay: string;
    copyAll: string;
    addFood: string;
    createRecipe: string;
    savePlan: string;
    saving: string;
    dailyTotals: string;
    searchPlaceholder: string;
    favOnly: string;
    emptySlot: string;
    recipeHeading: string;
    recipeName: string;
    recipeSave: string;
  }
> = {
  en: {
    heading: 'Build Weekly Timetable Yourself',
    subheading:
      'Pick exact foods from Svayu’s verified Indian database and set gram/ml quantities. Every calorie and nutrient is calculated strictly from database values.',
    planTitle: 'Timetable Name',
    planGoal: 'Goal',
    planDiet: 'Diet Type',
    copyDay: 'Copy Day to...',
    copyAll: 'Copy to All 7 Days',
    addFood: 'Add Food',
    createRecipe: 'Add Personal Recipe',
    savePlan: 'Save My Weekly Timetable',
    saving: 'Saving Timetable...',
    dailyTotals: 'Daily Calculated Totals',
    searchPlaceholder: 'Search food (Bajra, Moong, Palak...)',
    favOnly: 'Favourites only',
    emptySlot: 'No foods added yet. Tap Add Food.',
    recipeHeading: 'Create Personal Recipe (Exact DB Math)',
    recipeName: 'Recipe name (e.g., Methi Thepla, Moong Khichdi)',
    recipeSave: 'Save Recipe to Database',
  },
  gu: {
    heading: 'તમારી જાતે અઠવાડિયાનું ટાઈમ ટેબલ બનાવો',
    subheading:
      'સ્વાયુના ચકાસાયેલા ભારતીય ફૂડ ડેટાબેઝમાંથી ખોરાક અને ગ્રામ/મિલી પસંદ કરો. કેલરી અને પોષક તત્વો સીધા ડેટાબેઝ પરથી ગણવામાં આવે છે.',
    planTitle: 'ટાઈમ ટેબલનું નામ',
    planGoal: 'લક્ષ્ય',
    planDiet: 'આહાર પ્રકાર',
    copyDay: 'દિવસ કૉપિ કરો...',
    copyAll: 'બધા 7 દિવસમાં કૉપિ કરો',
    addFood: 'ખોરાક ઉમેરો',
    createRecipe: 'પોતાની રેસીપી ઉમેરો',
    savePlan: 'મારું અઠવાડિયાનું ટાઈમ ટેબલ સેવ કરો',
    saving: 'સેવ થઈ રહ્યું છે...',
    dailyTotals: 'દૈનિક ગણેલું કુલ પોષણ',
    searchPlaceholder: 'ખોરાક શોધો (બાજરી, મગ, પાલક...)',
    favOnly: 'ફક્ત પસંદગીના',
    emptySlot: 'હજુ કોઈ ખોરાક ઉમેર્યો નથી.',
    recipeHeading: 'પોતાની રેસીપી બનાવો (ડેટાબેઝ ગણતરી)',
    recipeName: 'રેસીપીનું નામ (જેમ કે મેથી થેપલા)',
    recipeSave: 'રેસીપી ડેટાબેઝમાં સેવ કરો',
  },
  hi: {
    heading: 'खुद साप्ताहिक टाइम टेबल बनाएं',
    subheading:
      'स्वासु के सत्यापित भारतीय फ़ूड डेटाबेस से भोजन और ग्राम/मि.ली. चुनें। कैलोरी और पोषक तत्व सीधे डेटाबेस से गिने जाते हैं।',
    planTitle: 'टाइम टेबल का नाम',
    planGoal: 'लक्ष्य',
    planDiet: 'आहार प्रकार',
    copyDay: 'दिन कॉपी करें...',
    copyAll: 'सभी 7 दिनों में कॉपी करें',
    addFood: 'भोजन जोड़ें',
    createRecipe: 'अपनी रेसिपी जोड़ें',
    savePlan: 'मेरा साप्ताहिक टाइम टेबल सेव करें',
    saving: 'सेव हो रहा है...',
    dailyTotals: 'दैनिक गणना किया गया कुल पोषण',
    searchPlaceholder: 'भोजन खोजें (बाजरा, मूंग, पालक...)',
    favOnly: 'केवल पसंदीदा',
    emptySlot: 'अभी कोई भोजन नहीं जोड़ा गया है।',
    recipeHeading: 'अपनी रेसिपी बनाएं (सटीक डेटाबेस गणना)',
    recipeName: 'रेसिपी का नाम (जैसे मेथी थेपला)',
    recipeSave: 'रेसिपी डेटाबेस में सेव करें',
  },
};

function calcTotals(entries: SelectedFoodEntry[]) {
  let calories = 0;
  let proteinG = 0;
  let carbsG = 0;
  let fatG = 0;
  let fiberG = 0;
  let calciumMg = 0;
  let ironMg = 0;
  let vitaminCMg = 0;
  for (const e of entries) {
    const f = e.grams / 100;
    calories += e.food.calories * f;
    proteinG += e.food.proteinG * f;
    carbsG += e.food.carbsG * f;
    fatG += e.food.fatG * f;
    fiberG += e.food.fiberG * f;
    calciumMg += (e.food.calciumMg || 0) * f;
    ironMg += (e.food.ironMg || 0) * f;
    vitaminCMg += (e.food.vitaminCMg || 0) * f;
  }
  return {
    calories: Math.round(calories),
    proteinG: Math.round(proteinG * 10) / 10,
    carbsG: Math.round(carbsG * 10) / 10,
    fatG: Math.round(fatG * 10) / 10,
    fiberG: Math.round(fiberG * 10) / 10,
    calciumMg: Math.round(calciumMg * 10) / 10,
    ironMg: Math.round(ironMg * 10) / 10,
    vitaminCMg: Math.round(vitaminCMg * 10) / 10,
  };
}

function makeUid() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function ManualWeeklyBuilder({
  language,
  favouriteFoodIds,
  selectedConditions,
  onSaved,
  onRecipeCreated,
}: {
  language: Language;
  favouriteFoodIds: string[];
  selectedConditions: string[];
  onSaved: (plan: DietPlan) => void;
  onRecipeCreated?: () => void;
}) {
  const txt = TEXT[language];
  const dayNames = WEEK_DAYS_MAP[language];
  const slotLabels = SLOT_LABELS[language];

  const [title, setTitle] = useState(
    language === 'gu'
      ? 'મારું અઠવાડિયાનું ટાઈમ ટેબલ'
      : language === 'hi'
        ? 'मेरा साप्ताहिक टाइम टेबल'
        : 'My Weekly Diet Timetable'
  );
  const [goal, setGoal] = useState('Weight maintenance');
  const [dietType, setDietType] = useState('Vegetarian');
  const [activeDayIdx, setActiveDayIdx] = useState(0);
  const [copyTargetIdx, setCopyTargetIdx] = useState<number>(1);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  const [days, setDays] = useState<DayState[]>(() =>
    dayNames.map((name) => ({
      day: name,
      timings: { ...DEFAULT_TIMINGS },
      meals: {
        breakfast: [],
        morningSnack: [],
        lunch: [],
        snack: [],
        dinner: [],
      },
    }))
  );

  // Sync day display names if language switches without losing meals
  useEffect(() => {
    setDays((prev) => prev.map((d, i) => ({ ...d, day: WEEK_DAYS_MAP[language][i] || d.day })));
  }, [language]);

  // Food Picker Modal State
  const [pickerSlot, setPickerSlot] = useState<SlotKey | null>(null);
  const [pickerMode, setPickerMode] = useState<'slot' | 'recipe'>('slot');
  const [searchQ, setSearchQ] = useState('');
  const [pickerDiet, setPickerDiet] = useState('all');
  const [pickerFavOnly, setPickerFavOnly] = useState(false);
  const [pickerFoods, setPickerFoods] = useState<FoodItem[]>([]);
  const [pickerLoading, setPickerLoading] = useState(false);
  const [listening, setListening] = useState(false);
  const [defaultGrams, setDefaultGrams] = useState(100);

  // Custom Recipe Modal State
  const [showRecipeModal, setShowRecipeModal] = useState(false);
  const [recipeName, setRecipeName] = useState('');
  const [recipeServings, setRecipeServings] = useState(2);
  const [recipeDiet, setRecipeDiet] = useState<'veg' | 'non_veg'>('veg');
  const [recipeIngredients, setRecipeIngredients] = useState<SelectedFoodEntry[]>([]);
  const [recipeSaving, setRecipeSaving] = useState(false);

  const isPickerOpen = pickerSlot !== null || pickerMode === 'recipe';
  useEffect(() => {
    if (!isPickerOpen) return;
    let alive = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setPickerLoading(true);
      apiFetch<{ foods: FoodItem[] }>(
        `/api/nutrition/foods?q=${encodeURIComponent(searchQ)}&dietType=${pickerDiet}&favOnly=${pickerFavOnly}&sort=name&limit=40`,
        { signal: controller.signal },
      )
        .then((res) => {
          if (alive) setPickerFoods(res.foods);
        })
        .catch(() => {})
        .finally(() => {
          if (alive) setPickerLoading(false);
        });
    }, 350);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isPickerOpen, searchQ, pickerDiet, pickerFavOnly]);

  const currentDay = days[activeDayIdx];
  const dayAllEntries = useMemo(
    () => SLOTS.flatMap((slot) => currentDay.meals[slot]),
    [currentDay]
  );
  const dayTotals = useMemo(() => calcTotals(dayAllEntries), [dayAllEntries]);
  const recipeTotals = useMemo(() => calcTotals(recipeIngredients), [recipeIngredients]);
  const favSet = useMemo(() => new Set(favouriteFoodIds), [favouriteFoodIds]);

  const addFoodToSlot = (food: FoodItem) => {
    const qty = Math.max(5, Math.min(2000, Number(defaultGrams) || 100));
    if (pickerMode === 'recipe') {
      setRecipeIngredients((prev) => [...prev, { uid: makeUid(), food, grams: qty }]);
      setPickerMode('slot');
      return;
    }
    if (!pickerSlot) return;
    setDays((prev) =>
      prev.map((d, i) =>
        i !== activeDayIdx
          ? d
          : {
              ...d,
              meals: {
                ...d.meals,
                [pickerSlot]: [...d.meals[pickerSlot], { uid: makeUid(), food, grams: qty }],
              },
            }
      )
    );
    setToast(`Added ${food.name} (${qty}g) to ${slotLabels[pickerSlot]}.`);
    window.setTimeout(() => setToast(''), 2000);
  };

  const updateEntryGrams = (slot: SlotKey, uid: string, grams: number) => {
    setDays((prev) =>
      prev.map((d, i) =>
        i !== activeDayIdx
          ? d
          : {
              ...d,
              meals: {
                ...d.meals,
                [slot]: d.meals[slot].map((e) =>
                  e.uid === uid ? { ...e, grams: Math.max(0, Math.min(3000, grams)) } : e
                ),
              },
            }
      )
    );
  };

  const removeEntry = (slot: SlotKey, uid: string) => {
    setDays((prev) =>
      prev.map((d, i) =>
        i !== activeDayIdx
          ? d
          : {
              ...d,
              meals: {
                ...d.meals,
                [slot]: d.meals[slot].filter((e) => e.uid !== uid),
              },
            }
      )
    );
  };

  const updateTiming = (slot: SlotKey, value: string) => {
    setDays((prev) =>
      prev.map((d, i) =>
        i !== activeDayIdx ? d : { ...d, timings: { ...d.timings, [slot]: value } }
      )
    );
  };

  const copyCurrentDayTo = (targetIdx: number) => {
    const src = days[activeDayIdx];
    const cloneMeals = () => ({
      breakfast: src.meals.breakfast.map((e) => ({ ...e, uid: makeUid() })),
      morningSnack: src.meals.morningSnack.map((e) => ({ ...e, uid: makeUid() })),
      lunch: src.meals.lunch.map((e) => ({ ...e, uid: makeUid() })),
      snack: src.meals.snack.map((e) => ({ ...e, uid: makeUid() })),
      dinner: src.meals.dinner.map((e) => ({ ...e, uid: makeUid() })),
    });
    setDays((prev) =>
      prev.map((d, i) =>
        i === targetIdx ? { ...d, timings: { ...src.timings }, meals: cloneMeals() } : d
      )
    );
    setToast(`Copied ${src.day} to ${days[targetIdx].day}.`);
    window.setTimeout(() => setToast(''), 2200);
  };

  const copyCurrentDayToAll = () => {
    const src = days[activeDayIdx];
    setDays((prev) =>
      prev.map((d, i) =>
        i === activeDayIdx
          ? d
          : {
              ...d,
              timings: { ...src.timings },
              meals: {
                breakfast: src.meals.breakfast.map((e) => ({ ...e, uid: makeUid() })),
                morningSnack: src.meals.morningSnack.map((e) => ({ ...e, uid: makeUid() })),
                lunch: src.meals.lunch.map((e) => ({ ...e, uid: makeUid() })),
                snack: src.meals.snack.map((e) => ({ ...e, uid: makeUid() })),
                dinner: src.meals.dinner.map((e) => ({ ...e, uid: makeUid() })),
              },
            }
      )
    );
    setToast(`Copied ${src.day} across all 7 days.`);
    window.setTimeout(() => setToast(''), 2400);
  };

  const handleVoiceSearch = () => {
    if (listening) return;
    setListening(true);
    startVoiceCapture(
      language,
      (text) => setSearchQ(text.trim()),
      () => setListening(false),
      (msg) => {
        setListening(false);
        setError(msg);
      }
    );
  };

  const handleSaveRecipe = async () => {
    if (!recipeName.trim() || recipeIngredients.length === 0) {
      setError('Enter a recipe name and add at least one ingredient.');
      return;
    }
    setRecipeSaving(true);
    setError('');
    try {
      const res = await apiFetch<{ foodItem: FoodItem }>('/api/nutrition/custom-recipe', {
        method: 'POST',
        body: JSON.stringify({
          name: recipeName.trim(),
          servings: recipeServings,
          dietType: recipeDiet,
          ingredients: recipeIngredients.map((r) => ({ foodId: r.food.id, grams: Math.max(1, r.grams) })),
        }),
      });
      setToast(`Saved recipe "${res.foodItem.name}" to your food database.`);
      setRecipeName('');
      setRecipeIngredients([]);
      setShowRecipeModal(false);
      onRecipeCreated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save recipe.');
    } finally {
      setRecipeSaving(false);
    }
  };

  const handleSaveTimetable = async () => {
    const totalEntries = days.reduce(
      (sum, d) => sum + SLOTS.reduce((s, slot) => s + d.meals[slot].length, 0),
      0
    );
    if (totalEntries === 0) {
      setError('Add at least one food item to your weekly timetable before saving.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = {
        title: title.trim() || 'My Weekly Diet Timetable',
        goal,
        conditions: selectedConditions,
        dietType,
        days: days.map((d) => ({
          day: d.day,
          mealTimings: d.timings,
          meals: {
            breakfast: d.meals.breakfast.map((e) => ({ foodId: e.food.id, grams: Math.max(1, e.grams) })),
            morningSnack: d.meals.morningSnack.map((e) => ({ foodId: e.food.id, grams: Math.max(1, e.grams) })),
            lunch: d.meals.lunch.map((e) => ({ foodId: e.food.id, grams: Math.max(1, e.grams) })),
            snack: d.meals.snack.map((e) => ({ foodId: e.food.id, grams: Math.max(1, e.grams) })),
            dinner: d.meals.dinner.map((e) => ({ foodId: e.food.id, grams: Math.max(1, e.grams) })),
          },
        })),
      };
      const res = await apiFetch<{ plan: DietPlan }>('/api/nutrition/diet-plan/manual', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setToast('Saved your personal weekly timetable.');
      onSaved(res.plan);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save manual weekly timetable.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold text-[#0e3a20]">{txt.heading}</h2>
            <p className="text-xs text-[#4b6353] mt-0.5 max-w-2xl">{txt.subheading}</p>
          </div>
          <button
            type="button"
            onClick={() => setShowRecipeModal(true)}
            className="min-h-[44px] px-4 rounded-xl border border-[#15803d]/40 bg-[#f0fdf4] text-sm font-semibold text-[#15803d] inline-flex items-center gap-2 hover:bg-[#dcfce7] cursor-pointer"
          >
            <ChefHat className="w-4 h-4" />
            <span>{txt.createRecipe}</span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <label className="text-xs text-[#4b6353] block">
            {txt.planTitle}
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm text-[#112217]"
            />
          </label>
          <label className="text-xs text-[#4b6353] block">
            {txt.planGoal}
            <select
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              className="mt-1 w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm text-[#112217]"
            >
              <option>Weight maintenance</option>
              <option>Weight loss</option>
              <option>Weight gain</option>
              <option>Muscle gain</option>
            </select>
          </label>
          <label className="text-xs text-[#4b6353] block">
            {txt.planDiet}
            <select
              value={dietType}
              onChange={(e) => setDietType(e.target.value)}
              className="mt-1 w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm text-[#112217]"
            >
              <option>Vegetarian</option>
              <option>Vegan</option>
              <option>Jain</option>
              <option>Eggetarian</option>
              <option>Non-Vegetarian</option>
            </select>
          </label>
        </div>

        {error && (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">{error}</p>
        )}
        {toast && (
          <p className="text-sm text-[#15803d] bg-[#f0fdf4] border border-[#dce6df] rounded-xl px-4 py-2.5">{toast}</p>
        )}

        {/* 7-Day Selector */}
        <div className="flex flex-wrap gap-1.5 p-1 bg-[#e8f2ec] rounded-xl">
          {days.map((d, idx) => {
            const count = SLOTS.reduce((s, slot) => s + d.meals[slot].length, 0);
            return (
              <button
                key={idx}
                type="button"
                onClick={() => setActiveDayIdx(idx)}
                className={`min-h-[42px] px-3.5 py-1.5 rounded-lg text-sm font-medium cursor-pointer tabular-nums ${
                  activeDayIdx === idx
                    ? 'bg-white text-[#0e3a20]'
                    : 'text-[#4b6353] hover:text-[#112217]'
                }`}
              >
                {d.day.slice(0, 3)}
                {count > 0 ? ` (${count})` : ''}
              </button>
            );
          })}
        </div>

        {/* Copy Day Controls */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <select
            value={copyTargetIdx}
            onChange={(e) => setCopyTargetIdx(Number(e.target.value))}
            className="min-h-[42px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
            aria-label="Target day to copy to"
          >
            {days.map((d, idx) => (
              <option key={idx} value={idx} disabled={idx === activeDayIdx}>
                {d.day}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={copyTargetIdx === activeDayIdx}
            onClick={() => copyCurrentDayTo(copyTargetIdx)}
            className="min-h-[42px] px-3.5 rounded-xl border border-[#dce6df] bg-white text-sm font-medium text-[#0e3a20] inline-flex items-center gap-1.5 hover:bg-[#f0fdf4] disabled:opacity-50 cursor-pointer"
          >
            <Copy className="w-4 h-4" />
            <span>{txt.copyDay}</span>
          </button>
          <button
            type="button"
            onClick={copyCurrentDayToAll}
            className="min-h-[42px] px-3.5 rounded-xl border border-[#15803d]/30 bg-[#f0fdf4] text-sm font-medium text-[#15803d] inline-flex items-center gap-1.5 hover:bg-[#dcfce7] cursor-pointer"
          >
            <Copy className="w-4 h-4" />
            <span>{txt.copyAll}</span>
          </button>
        </div>
      </section>

      {/* Daily Totals Summary */}
      <section className="rounded-2xl bg-[#f0fdf4] border border-[#dce6df] p-4">
        <p className="text-xs font-semibold text-[#15803d] uppercase tracking-wide">
          {currentDay.day} · {txt.dailyTotals}
        </p>
        <div className="mt-2 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-sm tabular-nums">
          <div>
            <span className="text-xs text-[#4b6353] block">Calories</span>
            <strong className="text-[#0e3a20]">{dayTotals.calories} kcal</strong>
          </div>
          <div>
            <span className="text-xs text-[#4b6353] block">Protein</span>
            <strong className="text-[#0e3a20]">{dayTotals.proteinG} g</strong>
          </div>
          <div>
            <span className="text-xs text-[#4b6353] block">Carbs</span>
            <strong className="text-[#0e3a20]">{dayTotals.carbsG} g</strong>
          </div>
          <div>
            <span className="text-xs text-[#4b6353] block">Fat</span>
            <strong className="text-[#0e3a20]">{dayTotals.fatG} g</strong>
          </div>
          <div>
            <span className="text-xs text-[#4b6353] block">Fiber</span>
            <strong className="text-[#0e3a20]">{dayTotals.fiberG} g</strong>
          </div>
          <div>
            <span className="text-xs text-[#4b6353] block">Calcium</span>
            <strong className="text-[#0e3a20]">{dayTotals.calciumMg} mg</strong>
          </div>
          <div>
            <span className="text-xs text-[#4b6353] block">Iron</span>
            <strong className="text-[#0e3a20]">{dayTotals.ironMg} mg</strong>
          </div>
          <div>
            <span className="text-xs text-[#4b6353] block">Vit C</span>
            <strong className="text-[#0e3a20]">{dayTotals.vitaminCMg} mg</strong>
          </div>
        </div>
      </section>

      {/* Meal Slot Builders */}
      <div className="space-y-3">
        {SLOTS.map((slot) => {
          const entries = currentDay.meals[slot];
          const slotTot = calcTotals(entries);
          return (
            <section key={slot} className="rounded-2xl bg-white border border-[#dce6df] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-3">
                  <h3 className="text-base font-semibold text-[#0e3a20]">{slotLabels[slot]}</h3>
                  <input
                    type="time"
                    value={currentDay.timings[slot]}
                    onChange={(e) => updateTiming(slot, e.target.value)}
                    className="min-h-[38px] rounded-lg border border-[#dce6df] bg-[#f6faf7] px-2.5 text-sm tabular-nums"
                    aria-label={`${slotLabels[slot]} time`}
                  />
                  {entries.length > 0 && (
                    <span className="text-xs font-medium text-[#15803d] tabular-nums">
                      {slotTot.calories} kcal · P {slotTot.proteinG}g · Fib {slotTot.fiberG}g
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPickerMode('slot');
                    setPickerSlot(slot);
                    setSearchQ('');
                  }}
                  className="min-h-[42px] px-4 rounded-xl bg-[#15803d] text-white text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-[#116932] cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{txt.addFood}</span>
                </button>
              </div>

              {entries.length === 0 ? (
                <p className="text-xs text-[#4b6353]">{txt.emptySlot}</p>
              ) : (
                <div className="divide-y divide-[#dce6df] border border-[#dce6df] rounded-xl overflow-hidden">
                  {entries.map((entry) => {
                    const rowTot = calcTotals([entry]);
                    return (
                      <div
                        key={entry.uid}
                        className="p-3 bg-[#f6faf7]/60 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div className="min-w-[180px] flex-1">
                          <p className="text-sm font-medium text-[#0e3a20]">{entry.food.name}</p>
                          <p className="text-xs text-[#4b6353] tabular-nums">
                            {rowTot.calories} kcal · P {rowTot.proteinG}g · C {rowTot.carbsG}g · F {rowTot.fatG}g · Fib {rowTot.fiberG}g
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <label className="text-xs text-[#4b6353] inline-flex items-center gap-1.5">
                            <input
                              type="number"
                              min={5}
                              max={3000}
                              value={entry.grams}
                              onChange={(e) => updateEntryGrams(slot, entry.uid, Number(e.target.value))}
                              className="w-20 min-h-[40px] rounded-lg border border-[#dce6df] bg-white px-2 text-sm text-right tabular-nums"
                            />
                            <span>g/ml</span>
                          </label>
                          <button
                            type="button"
                            onClick={() => removeEntry(slot, entry.uid)}
                            className="min-h-[40px] min-w-[40px] rounded-lg border border-red-200 bg-white text-red-700 inline-flex items-center justify-center hover:bg-red-50 cursor-pointer"
                            aria-label="Remove food"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <button
        type="button"
        onClick={handleSaveTimetable}
        disabled={saving}
        className="w-full min-h-[50px] px-6 rounded-2xl bg-[#15803d] text-white text-base font-semibold inline-flex items-center justify-center gap-2 hover:bg-[#116932] disabled:opacity-50 cursor-pointer"
      >
        {saving ? <Loader2 className="w-5 h-5 animate-spin" /> : <Save className="w-5 h-5" />}
        <span>{saving ? txt.saving : txt.savePlan}</span>
      </button>

      {/* Food Picker Modal */}
      {isPickerOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-2xl max-h-[85vh] bg-white rounded-3xl border border-[#dce6df] flex flex-col overflow-hidden">
            <div className="p-4 border-b border-[#dce6df] flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-[#0e3a20]">
                {pickerMode === 'recipe'
                  ? 'Pick Ingredient from Database'
                  : `Add Food to ${pickerSlot ? slotLabels[pickerSlot] : ''}`}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setPickerSlot(null);
                  setPickerMode('slot');
                }}
                className="min-h-[40px] min-w-[40px] rounded-xl border border-[#dce6df] inline-flex items-center justify-center hover:bg-[#f6faf7] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 border-b border-[#dce6df] space-y-3">
              <div className="flex flex-wrap gap-2">
                <div className="relative flex-1 min-w-[180px]">
                  <Search className="w-4 h-4 text-[#4b6353] absolute left-3 top-3.5" />
                  <input
                    type="search"
                    value={searchQ}
                    onChange={(e) => setSearchQ(e.target.value)}
                    placeholder={txt.searchPlaceholder}
                    className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] pl-9 pr-3 text-sm"
                  />
                </div>
                <button
                  type="button"
                  onClick={handleVoiceSearch}
                  className={`min-h-[44px] px-3.5 rounded-xl border text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                    listening
                      ? 'bg-[#15803d] text-white border-[#15803d]'
                      : 'bg-white border-[#dce6df] text-[#0e3a20] hover:bg-[#f0fdf4]'
                  }`}
                  aria-label="Voice search food"
                >
                  <Mic className="w-4 h-4" />
                </button>
                <label className="text-xs text-[#4b6353] inline-flex items-center gap-1.5">
                  <span>Qty (g):</span>
                  <input
                    type="number"
                    min={5}
                    max={2000}
                    value={defaultGrams}
                    onChange={(e) => setDefaultGrams(Number(e.target.value))}
                    className="w-20 min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-2 text-sm text-right tabular-nums"
                  />
                </label>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={pickerDiet}
                  onChange={(e) => setPickerDiet(e.target.value)}
                  className="min-h-[40px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-xs"
                >
                  <option value="all">All Diets</option>
                  <option value="veg">Vegetarian</option>
                  <option value="vegan">Vegan</option>
                  <option value="jain">Jain</option>
                  <option value="eggetarian">Eggetarian</option>
                  <option value="non_veg">Non-Veg</option>
                </select>
                <label className="inline-flex items-center gap-1.5 text-xs text-[#112217] cursor-pointer px-2">
                  <input
                    type="checkbox"
                    checked={pickerFavOnly}
                    onChange={(e) => setPickerFavOnly(e.target.checked)}
                    className="w-4 h-4 accent-[#15803d]"
                  />
                  <Heart className="w-3.5 h-3.5 text-[#15803d]" />
                  <span>{txt.favOnly}</span>
                </label>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto divide-y divide-[#dce6df]">
              {pickerLoading ? (
                <div className="p-8 text-center text-sm text-[#4b6353] flex items-center justify-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" /> Loading foods...
                </div>
              ) : pickerFoods.length === 0 ? (
                <p className="p-6 text-sm text-[#4b6353] text-center">No matching foods found.</p>
              ) : (
                pickerFoods.map((f) => (
                  <div key={f.id} className="p-3.5 flex items-center justify-between gap-3 hover:bg-[#f6faf7]">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#0e3a20] truncate">
                        {favSet.has(f.id) ? '★ ' : ''}
                        {f.name}
                      </p>
                      <p className="text-xs text-[#4b6353] tabular-nums">
                        {f.calories} kcal/100g · P {f.proteinG}g · C {f.carbsG}g · F {f.fatG}g · Fib {f.fiberG}g
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => addFoodToSlot(f)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-[#15803d] text-white text-xs font-semibold shrink-0 cursor-pointer hover:bg-[#116932]"
                    >
                      + {defaultGrams}g
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Custom Recipe Modal */}
      {showRecipeModal && (
        <div className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-xl max-h-[88vh] bg-white rounded-3xl border border-[#dce6df] flex flex-col overflow-hidden">
            <div className="p-4 border-b border-[#dce6df] flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#0e3a20]">{txt.recipeHeading}</h3>
              <button
                type="button"
                onClick={() => setShowRecipeModal(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl border border-[#dce6df] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto space-y-3">
              <input
                type="text"
                value={recipeName}
                onChange={(e) => setRecipeName(e.target.value)}
                placeholder={txt.recipeName}
                className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
              />
              <div className="grid grid-cols-2 gap-3">
                <label className="text-xs text-[#4b6353] block">
                  Servings
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={recipeServings}
                    onChange={(e) => setRecipeServings(Number(e.target.value))}
                    className="mt-1 w-full min-h-[42px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
                  />
                </label>
                <label className="text-xs text-[#4b6353] block">
                  Diet Type
                  <select
                    value={recipeDiet}
                    onChange={(e) => setRecipeDiet(e.target.value as 'veg' | 'non_veg')}
                    className="mt-1 w-full min-h-[42px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
                  >
                    <option value="veg">Vegetarian</option>
                    <option value="non_veg">Non-Vegetarian</option>
                  </select>
                </label>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPickerMode('recipe');
                  setSearchQ('');
                }}
                className="min-h-[44px] w-full rounded-xl border border-[#15803d] text-[#15803d] text-sm font-semibold hover:bg-[#f0fdf4] cursor-pointer"
              >
                + Pick Verified Ingredient from Database
              </button>

              {recipeIngredients.length > 0 && (
                <div className="divide-y divide-[#dce6df] border border-[#dce6df] rounded-xl overflow-hidden">
                  {recipeIngredients.map((ing) => (
                    <div key={ing.uid} className="p-2.5 flex items-center justify-between gap-2 text-sm">
                      <span className="truncate flex-1">{ing.food.name}</span>
                      <input
                        type="number"
                        min={1}
                        max={2000}
                        value={ing.grams}
                        onChange={(e) =>
                          setRecipeIngredients((prev) =>
                            prev.map((x) => (x.uid === ing.uid ? { ...x, grams: Number(e.target.value) } : x))
                          )
                        }
                        className="w-20 min-h-[36px] rounded-lg border border-[#dce6df] px-2 text-right tabular-nums text-xs"
                      />
                      <span className="text-xs text-[#4b6353]">g</span>
                      <button
                        type="button"
                        onClick={() => setRecipeIngredients((prev) => prev.filter((x) => x.uid !== ing.uid))}
                        className="text-red-700 p-1 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="rounded-xl bg-[#f0fdf4] border border-[#dce6df] p-3 text-xs tabular-nums">
                <strong>Total Recipe:</strong> {recipeTotals.calories} kcal · Protein {recipeTotals.proteinG}g · Carbs {recipeTotals.carbsG}g · Fat {recipeTotals.fatG}g · Fiber {recipeTotals.fiberG}g · Ca {recipeTotals.calciumMg}mg · Fe {recipeTotals.ironMg}mg
              </div>

              <button
                type="button"
                disabled={recipeSaving || !recipeName.trim() || recipeIngredients.length === 0}
                onClick={handleSaveRecipe}
                className="w-full min-h-[46px] rounded-xl bg-[#15803d] text-white text-sm font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {recipeSaving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{txt.recipeSave}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
