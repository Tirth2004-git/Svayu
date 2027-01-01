import {
  BellRing,
  CalendarDays,
  Camera,
  Check,
  Droplets,
  Heart,
  Loader2,
  Mic,
  Pencil,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { apiFetch, fileToBase64 } from '../lib/api';
import { T, STATUS_TEXT } from '../lib/i18n';
import { getNowInTimezone } from '../lib/notifications';
import { startVoiceCapture } from '../lib/speech';
import type {
  DietPlan,
  DietPlanWeek,
  FoodConsumptionLog,
  FoodItem,
  Language,
  NutritionPreferences,
  PatientProfile,
} from '../types';
import { ManualWeeklyBuilder } from './ManualWeeklyBuilder';
import { NutritionProgressPanel } from './NutritionProgressPanel';

const THALI_IMG = '/src/assets/images/gujarati_thali_nutrition_1798128684044.jpg';
const PAGE_SIZE = 48;

const HEALTH_CONDITIONS = [
  'Diabetes',
  'Hypertension',
  'Kidney diseases',
  'Heart diseases',
  'Anaemia',
  'Obesity',
  'PCOS',
  'Thyroid disorders',
  'Liver diseases',
  'Gastritis & GERD',
  'Constipation',
  'Osteoporosis',
  'Digestive disorders',
  'Other',
];

const UI_TEXT: Record<
  Language,
  {
    aiBtn: string;
    manualBtn: string;
    modeAi: string;
    modeManual: string;
    generateBtn: string;
    generating: string;
    savedPlans: string;
    pushReminders: string;
    openReminders: string;
    printPdf: string;
    safetyBanner: string;
    details: string;
    favOnly: string;
  }
> = {
  en: {
    aiBtn: 'Weekly Timetable by AI Suggestion',
    manualBtn: 'Weekly Timetable by Yourself',
    modeAi: 'By AI Suggestion',
    modeManual: 'By Yourself',
    generateBtn: 'Generate My Diet Plan',
    generating: 'Generating Personalized Plan...',
    savedPlans: 'Saved Diet Plans',
    pushReminders: 'Send Day to Meal Reminders',
    openReminders: 'Open Reminders',
    printPdf: 'Print / PDF',
    safetyBanner:
      'Svayu nutrition guidance is for educational support only—not medical diagnosis or prescription. Please consult a doctor or registered dietitian before making major diet changes, especially with kidney disease, diabetes, or active medications.',
    details: 'Details',
    favOnly: 'Favourites',
  },
  gu: {
    aiBtn: 'AI સૂચન દ્વારા અઠવાડિયાનું ટાઈમ ટેબલ',
    manualBtn: 'તમારી જાતે અઠવાડિયાનું ટાઈમ ટેબલ',
    modeAi: 'AI સૂચન દ્વારા',
    modeManual: 'તમારી જાતે',
    generateBtn: 'મારો ડાયેટ પ્લાન બનાવો',
    generating: 'ડાયેટ પ્લાન બની રહ્યો છે...',
    savedPlans: 'સેવ કરેલા ડાયેટ પ્લાન',
    pushReminders: 'આ દિવસને રિમાઇન્ડરમાં ઉમેરો',
    openReminders: 'રિમાઇન્ડર ખોલો',
    printPdf: 'પ્રિન્ટ / PDF',
    safetyBanner:
      'સ્વાયુનું પોષણ માર્ગદર્શન ફક્ત શૈક્ષણિક સહાય માટે છે — તે નિદાન અથવા પ્રિસ્ક્રિપ્શન નથી. ખાસ કરીને કિડની, ડાયાબિટીસ અથવા દવાઓ ચાલુ હોય ત્યારે ડૉક્ટર અથવા ડાયેટિશિયનની સલાહ લો.',
    details: 'વિગતો',
    favOnly: 'પસંદગીના',
  },
  hi: {
    aiBtn: 'AI सुझाव से साप्ताहिक टाइम टेबल',
    manualBtn: 'खुद साप्ताहिक टाइम टेबल',
    modeAi: 'AI सुझाव से',
    modeManual: 'खुद से',
    generateBtn: 'मेरा डाइट प्लान बनाएं',
    generating: 'डाइट प्लान बन रहा है...',
    savedPlans: 'सेव किए गए डाइट प्लान',
    pushReminders: 'इस दिन को रिमाइंडर में भेजें',
    openReminders: 'रिमाइंडर खोलें',
    printPdf: 'प्रिंट / PDF',
    safetyBanner:
      'स्वायु का पोषण मार्गदर्शन केवल शैक्षिक सहायता के लिए है — यह निदान या प्रिस्क्रिप्शन नहीं है। विशेष रूप से किडनी, डायबिटीज या चल रही दवाओं के साथ डॉक्टर या डाइटिशियन से सलाह लें।',
    details: 'विवरण',
    favOnly: 'पसंदीदा',
  },
};

export function NutritionView({
  language,
  profile,
  timezone,
  foodLogs,
  dietPlans,
  onRefresh,
  onOpenReminders,
}: {
  language: Language;
  profile: PatientProfile;
  timezone: string;
  foodLogs: FoodConsumptionLog[];
  dietPlans: DietPlan[];
  onRefresh: () => void;
  onOpenReminders?: () => void;
}) {
  const t = T[language];
  const ui = UI_TEXT[language];

  const [tab, setTab] = useState<'plan' | 'tracker' | 'database' | 'photo'>('plan');
  const [planMode, setPlanMode] = useState<'ai' | 'manual'>('ai');

  // Food DB & preferences state
  const [foods, setFoods] = useState<FoodItem[]>([]);
  const [categories, setCategories] = useState<string[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [filteredCount, setFilteredCount] = useState(0);
  const [limit, setLimit] = useState(PAGE_SIZE);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('all');
  const [dietTypeFilter, setDietTypeFilter] = useState('all');
  const [favOnly, setFavOnly] = useState(false);
  const [sort, setSort] = useState('name');
  const [dbRefreshTick, setDbRefreshTick] = useState(0);
  const [voiceActive, setVoiceActive] = useState(false);
  const [logSlot, setLogSlot] = useState<'breakfast' | 'lunch' | 'snack' | 'dinner'>('lunch');
  const [detailFood, setDetailFood] = useState<FoodItem | null>(null);
  const [detailGrams, setDetailGrams] = useState(100);

  // User nutrition prefs
  const [favouriteFoodIds, setFavouriteFoodIds] = useState<string[]>([]);

  // Feedback banners
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');

  // Photo AI state
  const [photoQuery, setPhotoQuery] = useState('');
  const [photoSlot, setPhotoSlot] = useState<'breakfast' | 'lunch' | 'snack' | 'dinner'>('lunch');
  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoResult, setPhotoResult] = useState<{
    foodName: string;
    estimatedServing: string;
    ingredients: string;
    calories: number;
    carbsG: number;
    proteinG: number;
    fatG: number;
    fiberG: number;
    vitamins: string;
    minerals: string;
    healthNote: string;
    needsConfirmation: string;
  } | null>(null);

  // Personal Diet Creator + Multi-Disease state
  const [age, setAge] = useState<number>(profile.age || 35);
  const [sex, setSex] = useState<string>({ male: 'Male', female: 'Female', other: 'Other' }[profile.sex as string] ?? 'Not given');
  const [heightCm, setHeightCm] = useState<string>(profile.heightCm ? String(profile.heightCm) : '168');
  const [weightKg, setWeightKg] = useState<string>(profile.weightKg ? String(profile.weightKg) : '68');
  const [goal, setGoal] = useState('Weight maintenance');
  const [activityLevel, setActivityLevel] = useState('Moderate');
  const [planDietType, setPlanDietType] = useState('Vegetarian');
  const [cuisineFocus, setCuisineFocus] = useState('Gujarati');
  const [preferredText, setPreferredText] = useState('');
  const [dislikedText, setDislikedText] = useState('');
  const [allergiesText, setAllergiesText] = useState((profile.allergies || []).join(', '));
  const [dailyBudgetInr, setDailyBudgetInr] = useState(250);
  const [mealsPerDay, setMealsPerDay] = useState(5);
  const [weeksCount, setWeeksCount] = useState(1);
  const [selectedConditions, setSelectedConditions] = useState<string[]>(() =>
    (profile.existingConditions || []).filter((c) => HEALTH_CONDITIONS.includes(c))
  );
  const [kidneyStage, setKidneyStage] = useState('Stage 1–2 (Mild)');
  const [onDialysis, setOnDialysis] = useState(false);
  const [kidneyLabNotes, setKidneyLabNotes] = useState('');
  const [planLoading, setPlanLoading] = useState(false);

  // Active plan viewer & editing state
  const [activePlanId, setActivePlanId] = useState<string>(dietPlans[0]?.id || '');
  const [selectedWeekIdx, setSelectedWeekIdx] = useState(0);
  const [editingMeal, setEditingMeal] = useState<{
    dayIndex: number;
    slot: 'breakfast' | 'morningSnack' | 'lunch' | 'snack' | 'dinner';
    text: string;
  } | null>(null);
  const [remBusyDay, setRemBusyDay] = useState<number | null>(null);

  // Load nutrition preferences on mount
  useEffect(() => {
    apiFetch<{ preferences: NutritionPreferences }>('/api/nutrition/preferences')
      .then((res) => {
        if (res.preferences) {
          setFavouriteFoodIds(res.preferences.favouriteFoodIds || []);
          if (res.preferences.dislikedFoods?.length) {
            setDislikedText(res.preferences.dislikedFoods.join(', '));
          }
          if (res.preferences.preferredFoods?.length) {
            setPreferredText(res.preferences.preferredFoods.join(', '));
          }
          if (res.preferences.dailyBudgetInr) setDailyBudgetInr(res.preferences.dailyBudgetInr);
          if (res.preferences.mealsPerDay) setMealsPerDay(res.preferences.mealsPerDay);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (dietPlans.length > 0 && !dietPlans.some((p) => p.id === activePlanId)) {
      setActivePlanId(dietPlans[0].id);
      setSelectedWeekIdx(0);
    }
  }, [dietPlans, activePlanId]);

  useEffect(() => {
    setLimit(PAGE_SIZE);
  }, [q, category, dietTypeFilter, favOnly, sort]);

  useEffect(() => {
    let current = true;
    const controller = new AbortController();
    const timer = window.setTimeout(() => apiFetch<{
      foods: FoodItem[];
      totalCount: number;
      filteredCount: number;
      categories: string[];
    }>(
      `/api/nutrition/foods?q=${encodeURIComponent(q)}&category=${encodeURIComponent(category)}&dietType=${dietTypeFilter}&favOnly=${favOnly}&sort=${sort}&limit=${limit}`,
      { signal: controller.signal },
    )
      .then((res) => {
        if (!current) return;
        setFoods(res.foods);
        setTotalCount(res.totalCount);
        setFilteredCount(res.filteredCount);
        if (Array.isArray(res.categories) && res.categories.length > 0) {
          setCategories(res.categories);
        }
      })
      .catch((err) => current && err?.name !== 'AbortError' && setError(STATUS_TEXT[language].loadFailed)), 350);
    return () => {
      current = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [q, category, dietTypeFilter, favOnly, sort, limit, dbRefreshTick, language]);

  const showToast = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(''), 2800);
  };

  const bmiValue = useMemo(() => {
    const h = Number(heightCm);
    const w = Number(weightKg);
    if (!Number.isFinite(h) || !Number.isFinite(w) || h <= 50 || w <= 10) return null;
    return Number((w / Math.pow(h / 100, 2)).toFixed(1));
  }, [heightCm, weightKg]);

  const bmiCategory =
    bmiValue === null
      ? ''
      : bmiValue < 18.5
        ? 'Underweight'
        : bmiValue < 25
          ? 'Normal'
          : bmiValue < 30
            ? 'Overweight'
            : 'Obese';

  const favSet = useMemo(() => new Set(favouriteFoodIds), [favouriteFoodIds]);

  const toggleFavourite = async (foodId: string) => {
    const next = favSet.has(foodId)
      ? favouriteFoodIds.filter((id) => id !== foodId)
      : [...favouriteFoodIds, foodId];
    setFavouriteFoodIds(next);
    try {
      await apiFetch('/api/nutrition/preferences', {
        method: 'PUT',
        body: JSON.stringify({ favouriteFoodIds: next }),
      });
    } catch {
      setFavouriteFoodIds(favouriteFoodIds);
    }
  };

  const toggleCondition = (cond: string) => {
    setSelectedConditions((prev) =>
      prev.includes(cond) ? prev.filter((c) => c !== cond) : [...prev, cond]
    );
  };

  const logFood = async (item: {
    mealType: 'breakfast' | 'lunch' | 'snack' | 'dinner' | 'water';
    foodName: string;
    serving: string;
    calories: number;
    carbsG?: number;
    proteinG?: number;
    fatG?: number;
    fiberG?: number;
    isPhotoEstimate?: boolean;
  }) => {
    try {
      await apiFetch('/api/nutrition/log', { method: 'POST', body: JSON.stringify(item) });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save this entry.');
      return;
    }
    if (item.mealType !== 'water') {
      showToast(`Logged ${item.foodName} (${item.mealType}).`);
    } else {
      showToast('Added 1 glass of water (250 ml).');
    }
    onRefresh();
  };

  const handleDeleteLog = async (id: string) => {
    try {
      await apiFetch(`/api/nutrition/log/${id}`, { method: 'DELETE' });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete log entry.');
    }
  };

  const handleVoiceDbSearch = () => {
    if (voiceActive) return;
    setVoiceActive(true);
    startVoiceCapture(
      language,
      (text) => setQ(text.trim()),
      () => setVoiceActive(false),
      (msg) => {
        setVoiceActive(false);
        setError(msg);
      }
    );
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoLoading(true);
    setError('');
    try {
      const { base64, mimeType } = await fileToBase64(file);
      const res = await apiFetch<NonNullable<typeof photoResult>>('/api/ai/food-analyze', {
        method: 'POST',
        body: JSON.stringify({ language, imageBase64: base64, mimeType, query: photoQuery }),
      });
      setPhotoResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not analyze food photo');
    } finally {
      setPhotoLoading(false);
    }
  };

  const handleTextEstimate = async () => {
    if (!photoQuery.trim()) return;
    setPhotoLoading(true);
    setError('');
    try {
      const res = await apiFetch<NonNullable<typeof photoResult>>('/api/ai/food-analyze', {
        method: 'POST',
        body: JSON.stringify({ language, query: photoQuery }),
      });
      setPhotoResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not estimate food');
    } finally {
      setPhotoLoading(false);
    }
  };

  const handleGeneratePlan = async () => {
    setPlanLoading(true);
    setError('');
    const dislikedFoods = dislikedText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const preferredFoods = preferredText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const allergies = allergiesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const hasKidney = selectedConditions.some((c) => /kidney/i.test(c));

    try {
      // Save preferences alongside generating plan
      await apiFetch('/api/nutrition/preferences', {
        method: 'PUT',
        body: JSON.stringify({
          dislikedFoods,
          preferredFoods,
          dailyBudgetInr: Number(dailyBudgetInr) || 250,
          mealsPerDay,
        }),
      }).catch(() => {});

      const res = await apiFetch<{ plan: DietPlan }>('/api/ai/diet-plan', {
        method: 'POST',
        body: JSON.stringify({
          language,
          age: Number(age) || 35,
          sex,
          heightCm: Number(heightCm) > 50 ? Number(heightCm) : null,
          weightKg: Number(weightKg) > 10 ? Number(weightKg) : null,
          goal,
          condition: selectedConditions[0] || 'None',
          conditions: selectedConditions,
          dietType: planDietType,
          cuisineFocus,
          allergies,
          dislikedFoods,
          preferredFoods,
          dailyBudgetInr: Number(dailyBudgetInr) || 250,
          mealsPerDay,
          activityLevel,
          weeksCount,
          ...(hasKidney
            ? {
                kidneyContext: {
                  stage: kidneyStage,
                  onDialysis,
                  labNotes: kidneyLabNotes.trim(),
                },
              }
            : {}),
        }),
      });
      setActivePlanId(res.plan.id);
      setSelectedWeekIdx(0);
      showToast('Personalized AI diet plan generated and saved.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not generate weekly diet plan');
    } finally {
      setPlanLoading(false);
    }
  };

  const handleDeletePlan = async (planId: string) => {
    try {
      await apiFetch(`/api/nutrition/diet-plan/${planId}`, { method: 'DELETE' });
      showToast('Deleted diet plan.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete diet plan.');
    }
  };

  const handleSaveEditedMeal = async () => {
    if (!activePlan || !editingMeal) return;
    try {
      await apiFetch(`/api/nutrition/diet-plan/${activePlan.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          weekNumber: selectedWeekIdx + 1,
          dayIndex: editingMeal.dayIndex,
          mealSlot: editingMeal.slot,
          mealText: editingMeal.text.trim(),
        }),
      });
      setEditingMeal(null);
      showToast('Meal updated.');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update meal.');
    }
  };

  const handleApplyDayToReminders = async (dayIndex: number) => {
    if (!activePlan) return;
    setRemBusyDay(dayIndex);
    setError('');
    try {
      const res = await apiFetch<{ applied: number; day: string }>(
        `/api/nutrition/diet-plan/${activePlan.id}/apply-reminders`,
        {
          method: 'POST',
          body: JSON.stringify({ weekNumber: selectedWeekIdx + 1, dayIndex }),
        }
      );
      showToast(`Sent ${res.applied} meals from ${res.day} to Smart Diet Reminders.`);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update reminders.');
    } finally {
      setRemBusyDay(null);
    }
  };

  // Fix UTC bug: always compute today in user's local timezone
  const today = getNowInTimezone(timezone).date;
  const todayLogs = foodLogs.filter((f) => f.date === today);
  const totals = todayLogs.reduce(
    (acc, f) => ({
      cal: acc.cal + (f.calories || 0),
      pro: acc.pro + (f.proteinG || 0),
      carb: acc.carb + (f.carbsG || 0),
      fat: acc.fat + (f.fatG || 0),
      fib: acc.fib + (f.fiberG || 0),
      water: acc.water + (f.mealType === 'water' ? 1 : 0),
    }),
    { cal: 0, pro: 0, carb: 0, fat: 0, fib: 0, water: 0 }
  );

  const activePlan = dietPlans.find((p) => p.id === activePlanId) || dietPlans[0];
  const planWeeks: DietPlanWeek[] =
    activePlan?.weeks && activePlan.weeks.length > 0
      ? activePlan.weeks
      : activePlan
        ? [{ weekNumber: 1, theme: 'Week 1', targetFocus: activePlan.goal, days: activePlan.days }]
        : [];
  const currentWeek = planWeeks[Math.min(selectedWeekIdx, Math.max(0, planWeeks.length - 1))];
  const hasKidneySelected = selectedConditions.some((c) => /kidney/i.test(c));

  const detailScale = Math.max(0.01, detailGrams / 100);
  const detailMissingMicros =
    detailFood &&
    detailFood.calciumMg === undefined &&
    detailFood.ironMg === undefined &&
    detailFood.vitaminCMg === undefined;

  return (
    <div className="space-y-6">
      {/* Hero Banner with Two-Way Weekly Timetable CTAs */}
      <section className="grid grid-cols-1 lg:grid-cols-12 rounded-3xl bg-white border border-[#dce6df] overflow-hidden items-stretch">
        <div className="lg:col-span-7 p-6 flex flex-col justify-center">
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0e3a20]">{t.nutrition.title}</h1>
          <p className="mt-2 text-sm text-[#4b6353] max-w-xl">{t.nutrition.subtitle}</p>
          {totalCount > 0 && (
            <p className="mt-2 text-xs text-[#15803d] font-medium tabular-nums">
              {totalCount} verified Indian & regional foods · IFCT 2017 & Gopalan 2004 · Today: {Math.round(totals.cal)} kcal
            </p>
          )}
          <div className="mt-5 flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => {
                setTab('plan');
                setPlanMode('ai');
              }}
              className="min-h-[46px] px-4 rounded-xl bg-[#15803d] text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#116932] cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{ui.aiBtn}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('plan');
                setPlanMode('manual');
              }}
              className="min-h-[46px] px-4 rounded-xl bg-[#f0fdf4] border border-[#15803d] text-[#15803d] text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#dcfce7] cursor-pointer"
            >
              <CalendarDays className="w-4 h-4" />
              <span>{ui.manualBtn}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                logFood({ mealType: 'water', foodName: 'Water (250 ml)', serving: '1 glass', calories: 0 })
              }
              className="min-h-[46px] px-4 rounded-xl bg-white border border-[#dce6df] text-sm font-medium text-[#0e3a20] inline-flex items-center gap-2 hover:bg-[#f0fdf4] cursor-pointer tabular-nums"
            >
              <Droplets className="w-4 h-4 text-[#15803d]" />
              <span>{t.nutrition.addWater} ({totals.water})</span>
            </button>
          </div>
        </div>
        <div className="lg:col-span-5 min-h-[200px] bg-[#f0fdf4]">
          <img
            src={THALI_IMG}
            alt="Healthy Gujarati balanced thali with dal, bajra rotla, green sabzi, salad and chaas"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
            onError={(e) => {
              (e.currentTarget as HTMLImageElement).style.display = 'none';
            }}
          />
        </div>
      </section>

      {error && (
        <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">{error}</p>
      )}
      {toast && (
        <p className="text-sm text-[#15803d] bg-[#f0fdf4] border border-[#dce6df] rounded-xl px-4 py-2.5 flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{toast}</span>
        </p>
      )}

      {/* Main Navigation Tabs */}
      <div className="flex flex-wrap gap-1 p-1 bg-[#e8f2ec] rounded-xl w-fit print:hidden">
        {([
          { id: 'plan', label: t.nutrition.dietPlan },
          { id: 'tracker', label: t.nutrition.tracker },
          { id: 'database', label: `${t.nutrition.foodSearch}${totalCount ? ` (${totalCount})` : ''}` },
          { id: 'photo', label: t.nutrition.photoScan },
        ] as const).map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setTab(item.id)}
            className={`min-h-[42px] px-4 py-2 rounded-lg text-sm font-medium cursor-pointer ${
              tab === item.id ? 'bg-white text-[#0e3a20]' : 'text-[#4b6353] hover:text-[#112217]'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* ---------- PLAN TAB: TWO-WAY WEEKLY TIMETABLE ---------- */}
      {tab === 'plan' && (
        <div className="space-y-5">
          {/* Clear 2-Way Toggle */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 print:hidden">
            <button
              type="button"
              onClick={() => setPlanMode('ai')}
              className={`min-h-[60px] p-4 rounded-2xl border-2 text-left transition cursor-pointer flex items-center gap-3 ${
                planMode === 'ai'
                  ? 'border-[#15803d] bg-[#f0fdf4] text-[#0e3a20]'
                  : 'border-[#dce6df] bg-white text-[#4b6353] hover:border-[#15803d]/40'
              }`}
            >
              <Sparkles className={`w-5 h-5 shrink-0 ${planMode === 'ai' ? 'text-[#15803d]' : ''}`} />
              <div>
                <p className="text-base font-semibold">{ui.modeAi}</p>
                <p className="text-xs text-[#4b6353]">Personalized 1–4 week plan grounded in 632+ Indian foods</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setPlanMode('manual')}
              className={`min-h-[60px] p-4 rounded-2xl border-2 text-left transition cursor-pointer flex items-center gap-3 ${
                planMode === 'manual'
                  ? 'border-[#15803d] bg-[#f0fdf4] text-[#0e3a20]'
                  : 'border-[#dce6df] bg-white text-[#4b6353] hover:border-[#15803d]/40'
              }`}
            >
              <CalendarDays className={`w-5 h-5 shrink-0 ${planMode === 'manual' ? 'text-[#15803d]' : ''}`} />
              <div>
                <p className="text-base font-semibold">{ui.modeManual}</p>
                <p className="text-xs text-[#4b6353]">Build your own 7-day chart with exact gram/ml DB math</p>
              </div>
            </button>
          </div>

          {planMode === 'manual' ? (
            <ManualWeeklyBuilder
              language={language}
              favouriteFoodIds={favouriteFoodIds}
              selectedConditions={selectedConditions}
              onSaved={(saved) => {
                setActivePlanId(saved.id);
                setSelectedWeekIdx(0);
                onRefresh();
              }}
              onRecipeCreated={() => setDbRefreshTick((n) => n + 1)}
            />
          ) : (
            <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-5 print:hidden">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-[#0e3a20]">Personal Diet Creator (AI)</h2>
                  <p className="text-xs text-[#4b6353] mt-0.5">
                    Tailored to your BMI, health conditions, active medicines, food preferences, allergies, and daily budget.
                  </p>
                </div>
                {bmiValue !== null && (
                  <div className="px-3.5 py-2 rounded-xl bg-[#f0fdf4] border border-[#dce6df] text-right tabular-nums">
                    <span className="text-[11px] text-[#4b6353] block">Auto BMI</span>
                    <strong className="text-sm text-[#0e3a20]">
                      {bmiValue} kg/m² · {bmiCategory}
                    </strong>
                  </div>
                )}
              </div>

              {/* Body & Lifestyle Inputs */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <label className="text-xs text-[#4b6353] block">
                  Age (years)
                  <input
                    type="number"
                    min={1}
                    max={120}
                    value={age}
                    onChange={(e) => setAge(Number(e.target.value))}
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm text-[#112217]"
                  />
                </label>
                <label className="text-xs text-[#4b6353] block">
                  Gender
                  <select
                    value={sex}
                    onChange={(e) => setSex(e.target.value)}
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm text-[#112217]"
                  >
                    <option>Male</option>
                    <option>Female</option>
                    <option>Other</option>
                    <option>Not given</option>
                  </select>
                </label>
                <label className="text-xs text-[#4b6353] block">
                  Height (cm)
                  <input
                    type="number"
                    min={50}
                    max={250}
                    value={heightCm}
                    onChange={(e) => setHeightCm(e.target.value)}
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm text-[#112217]"
                  />
                </label>
                <label className="text-xs text-[#4b6353] block">
                  Weight (kg)
                  <input
                    type="number"
                    min={10}
                    max={350}
                    value={weightKg}
                    onChange={(e) => setWeightKg(e.target.value)}
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm text-[#112217]"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <label className="text-xs text-[#4b6353] block">
                  Goal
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
                  Activity Level
                  <select
                    value={activityLevel}
                    onChange={(e) => setActivityLevel(e.target.value)}
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm text-[#112217]"
                  >
                    <option>Sedentary</option>
                    <option>Light</option>
                    <option>Moderate</option>
                    <option>Active</option>
                  </select>
                </label>
                <label className="text-xs text-[#4b6353] block">
                  Diet Type
                  <select
                    value={planDietType}
                    onChange={(e) => setPlanDietType(e.target.value)}
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm text-[#112217]"
                  >
                    <option>Vegetarian</option>
                    <option>Vegan</option>
                    <option>Eggetarian</option>
                    <option>Jain</option>
                    <option>Non-Vegetarian</option>
                  </select>
                </label>
                <label className="text-xs text-[#4b6353] block">
                  Cuisine Focus
                  <select
                    value={cuisineFocus}
                    onChange={(e) => setCuisineFocus(e.target.value)}
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm text-[#112217]"
                  >
                    <option>Gujarati</option>
                    <option>Indian Regional</option>
                    <option>International</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="text-xs text-[#4b6353] block">
                  Daily Food Budget (₹ INR)
                  <input
                    type="number"
                    min={50}
                    max={5000}
                    value={dailyBudgetInr}
                    onChange={(e) => setDailyBudgetInr(Number(e.target.value))}
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm text-[#112217]"
                  />
                </label>
                <label className="text-xs text-[#4b6353] block">
                  Meals per Day
                  <select
                    value={mealsPerDay}
                    onChange={(e) => setMealsPerDay(Number(e.target.value))}
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm text-[#112217]"
                  >
                    <option value={3}>3 Meals</option>
                    <option value={4}>4 Meals</option>
                    <option value={5}>5 Meals (Recommended)</option>
                    <option value={6}>6 Small Meals</option>
                  </select>
                </label>
                <label className="text-xs text-[#4b6353] block">
                  Plan Duration
                  <select
                    value={weeksCount}
                    onChange={(e) => setWeeksCount(Number(e.target.value))}
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm text-[#112217]"
                  >
                    <option value={1}>1 Week (7 Days)</option>
                    <option value={2}>2 Weeks (14 Days)</option>
                    <option value={4}>Monthly (4 Weeks / 28 Days)</option>
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="text-xs text-[#4b6353] block">
                  Preferred Foods (comma separated)
                  <input
                    type="text"
                    value={preferredText}
                    onChange={(e) => setPreferredText(e.target.value)}
                    placeholder="e.g., Bajra, Moong, Curd"
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm text-[#112217]"
                  />
                </label>
                <label className="text-xs text-[#4b6353] block">
                  Disliked Foods (comma separated)
                  <input
                    type="text"
                    value={dislikedText}
                    onChange={(e) => setDislikedText(e.target.value)}
                    placeholder="e.g., Bitter gourd, Broccoli"
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm text-[#112217]"
                  />
                </label>
                <label className="text-xs text-[#4b6353] block">
                  Allergies / Intolerances
                  <input
                    type="text"
                    value={allergiesText}
                    onChange={(e) => setAllergiesText(e.target.value)}
                    placeholder="e.g., Peanuts, Lactose, Gluten"
                    className="mt-1 w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm text-[#112217]"
                  />
                </label>
              </div>

              {/* Multi-Disease Selection (All 14 Conditions) */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-[#0e3a20]">
                  Health Conditions (select all that apply — evaluated together for safety)
                </p>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                  {HEALTH_CONDITIONS.map((cond) => {
                    const active = selectedConditions.includes(cond);
                    return (
                      <label
                        key={cond}
                        className={`min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium flex items-center gap-2 cursor-pointer ${
                          active
                            ? 'bg-[#f0fdf4] border-[#15803d] text-[#0e3a20]'
                            : 'bg-white border-[#dce6df] text-[#4b6353] hover:bg-[#f6faf7]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={active}
                          onChange={() => toggleCondition(cond)}
                          className="w-4 h-4 accent-[#15803d] shrink-0"
                        />
                        <span className="leading-tight">{cond}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Special Kidney Disease Context */}
              {hasKidneySelected && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 space-y-3">
                  <div className="flex items-start gap-2 text-amber-900">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <p className="text-xs font-semibold">
                      Kidney Disease Safety Context (Required for Nephrologist / Dietitian Review)
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <label className="text-xs text-amber-900 block">
                      CKD Stage
                      <select
                        value={kidneyStage}
                        onChange={(e) => setKidneyStage(e.target.value)}
                        className="mt-1 w-full min-h-[42px] rounded-lg border border-amber-300 bg-white px-2.5 text-xs"
                      >
                        <option>Stage 1–2 (Mild)</option>
                        <option>Stage 3 (Moderate)</option>
                        <option>Stage 4 (Severe)</option>
                        <option>Stage 5 (End-stage)</option>
                        <option>Not sure</option>
                      </select>
                    </label>
                    <label className="text-xs text-amber-900 flex items-center gap-2 pt-4 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={onDialysis}
                        onChange={(e) => setOnDialysis(e.target.checked)}
                        className="w-4 h-4 accent-amber-700"
                      />
                      <span>Currently on Dialysis</span>
                    </label>
                    <label className="text-xs text-amber-900 block">
                      Latest Lab Notes (Creatinine, K+, Na+)
                      <input
                        type="text"
                        value={kidneyLabNotes}
                        onChange={(e) => setKidneyLabNotes(e.target.value)}
                        placeholder="Optional: e.g., K+ 4.8, eGFR 45"
                        className="mt-1 w-full min-h-[42px] rounded-lg border border-amber-300 bg-white px-2.5 text-xs"
                      />
                    </label>
                  </div>
                </div>
              )}

              <p className="text-xs text-[#4b6353] bg-[#f6faf7] border border-[#dce6df] rounded-xl px-3.5 py-2.5 flex items-start gap-2">
                <ShieldAlert className="w-4 h-4 text-[#15803d] shrink-0 mt-0.5" />
                <span>{ui.safetyBanner}</span>
              </p>

              <button
                type="button"
                onClick={handleGeneratePlan}
                disabled={planLoading}
                className="w-full min-h-[50px] px-6 rounded-2xl bg-[#15803d] text-white text-base font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer hover:bg-[#116932]"
              >
                {planLoading ? <Loader2 className="w-5 h-5 animate-spin" /> : <Sparkles className="w-5 h-5" />}
                <span>{planLoading ? ui.generating : ui.generateBtn}</span>
              </button>
            </section>
          )}

          {/* Saved Diet Plans Switcher */}
          {dietPlans.length > 0 && (
            <section className="rounded-2xl bg-white border border-[#dce6df] p-4 space-y-2.5 print:hidden">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#0e3a20]">
                  {ui.savedPlans} ({dietPlans.length})
                </h3>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="min-h-[38px] px-3.5 rounded-xl border border-[#15803d]/40 text-xs font-semibold text-[#15803d] inline-flex items-center gap-1.5 hover:bg-[#f0fdf4] cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{ui.printPdf}</span>
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {dietPlans.map((p) => {
                  const selected = p.id === activePlan?.id;
                  return (
                    <div
                      key={p.id}
                      className={`inline-flex items-center rounded-xl border text-xs ${
                        selected
                          ? 'bg-[#f0fdf4] border-[#15803d] text-[#0e3a20]'
                          : 'bg-white border-[#dce6df] text-[#4b6353]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setActivePlanId(p.id);
                          setSelectedWeekIdx(0);
                        }}
                        className="px-3 py-2 font-medium cursor-pointer"
                      >
                        {p.title || `${p.goal} (${p.condition})`} ·{' '}
                        {p.sourceType === 'manual' ? 'Manual' : 'AI'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeletePlan(p.id)}
                        className="px-2 py-2 border-l border-[#dce6df] text-red-700 hover:bg-red-50 rounded-r-xl cursor-pointer"
                        aria-label="Delete saved plan"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Active Plan Viewer */}
          {activePlan && (
            <div className="space-y-4">
              {/* Disease Guidance & Safety Card */}
              {activePlan.diseaseGuidance && (
                <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-3">
                  <h3 className="text-base font-semibold text-[#0e3a20]">
                    Disease-Specific Guidance & Medication Safety
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl bg-[#f0fdf4] border border-[#dce6df] p-3.5">
                      <p className="font-semibold text-[#15803d] mb-1">Foods to Prefer</p>
                      <p className="text-[#112217]">
                        {(activePlan.diseaseGuidance.preferFoods || []).join(' · ') || '—'}
                      </p>
                    </div>
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5">
                      <p className="font-semibold text-amber-900 mb-1">Foods to Limit / Avoid</p>
                      <p className="text-amber-950">
                        {(activePlan.diseaseGuidance.avoidFoods || []).join(' · ') || '—'}
                      </p>
                    </div>
                  </div>
                  <p className="text-xs text-[#112217]">
                    <strong>Nutrient Targets:</strong> {activePlan.diseaseGuidance.nutrientTargets}
                  </p>
                  <p className="text-xs text-[#112217]">
                    <strong>Medication-Food Interactions:</strong>{' '}
                    {activePlan.diseaseGuidance.medicationInteractions}
                  </p>
                  <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2">
                    <strong>Precautions:</strong> {activePlan.diseaseGuidance.precautions}
                  </p>
                </section>
              )}

              {/* Recommended Foods from DB */}
              {activePlan.recommendedFoods && activePlan.recommendedFoods.length > 0 && (
                <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-3">
                  <h3 className="text-base font-semibold text-[#0e3a20]">
                    Top Verified Foods from Your Database
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {activePlan.recommendedFoods.map((rf, idx) => (
                      <div key={`${rf.code}-${idx}`} className="rounded-xl bg-[#f6faf7] border border-[#dce6df] p-3.5 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-[#0e3a20]">{rf.name}</p>
                          <span className="text-xs text-[#15803d] font-medium shrink-0">{rf.code}</span>
                        </div>
                        <p className="text-xs text-[#112217]">{rf.reason}</p>
                        <p className="text-xs text-[#4b6353] tabular-nums">Per 100g: {rf.per100g}</p>
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Week-by-Week Meal Table */}
              <section className="rounded-2xl bg-white border border-[#dce6df] overflow-hidden">
                <div className="p-5 border-b border-[#dce6df] space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h3 className="text-base font-semibold text-[#0e3a20]">
                        {activePlan.title || `${activePlan.goal} · ${activePlan.condition}`}
                      </h3>
                      <p className="text-xs text-[#4b6353] tabular-nums mt-0.5">
                        {activePlan.sourceType === 'manual' ? 'Self-planned exact DB timetable' : 'AI suggested timetable'} · Daily Avg: {activePlan.dailyCalories} kcal · P {activePlan.proteinTargetG}g · C {activePlan.carbsTargetG}g · F {activePlan.fatTargetG}g
                        {activePlan.fiberTargetG ? ` · Fib ${activePlan.fiberTargetG}g` : ''}
                      </p>
                      {activePlan.condition && activePlan.condition !== 'None' && (
                        <p className="text-xs text-[#15803d] mt-1">Conditions: {activePlan.condition}</p>
                      )}
                    </div>
                    {onOpenReminders && (
                      <button
                        type="button"
                        onClick={onOpenReminders}
                        className="min-h-[38px] px-3.5 rounded-xl border border-[#dce6df] text-xs font-medium text-[#0e3a20] inline-flex items-center gap-1.5 hover:bg-[#f0fdf4] cursor-pointer print:hidden"
                      >
                        <BellRing className="w-3.5 h-3.5 text-[#15803d]" />
                        <span>{ui.openReminders}</span>
                      </button>
                    )}
                  </div>

                  {planWeeks.length > 1 && (
                    <div className="flex flex-wrap gap-1 p-1 bg-[#e8f2ec] rounded-xl w-fit print:hidden">
                      {planWeeks.map((w, idx) => (
                        <button
                          key={w.weekNumber}
                          type="button"
                          onClick={() => setSelectedWeekIdx(idx)}
                          className={`min-h-[38px] px-4 py-1.5 rounded-lg text-sm font-medium cursor-pointer ${
                            selectedWeekIdx === idx ? 'bg-white text-[#0e3a20]' : 'text-[#4b6353]'
                          }`}
                        >
                          Week {w.weekNumber}
                        </button>
                      ))}
                    </div>
                  )}

                  {currentWeek && (
                    <p className="text-sm text-[#0e3a20] font-medium">
                      Week {currentWeek.weekNumber}: {currentWeek.theme}
                      {currentWeek.targetFocus ? (
                        <span className="font-normal text-[#4b6353]"> — {currentWeek.targetFocus}</span>
                      ) : null}
                    </p>
                  )}
                </div>

                <div className="divide-y divide-[#dce6df]">
                  {currentWeek?.days.map((d, i) => (
                    <div key={i} className="p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-[#0e3a20] mr-2">{d.day}</span>
                          <span className="text-xs font-semibold text-[#15803d] tabular-nums">
                            {d.totalCalories} kcal
                          </span>
                          <span className="text-xs text-[#4b6353] tabular-nums ml-2">
                            P {d.proteinG ?? 0}g · C {d.carbsG ?? 0}g · F {d.fatG ?? 0}g · Fib {d.fiberG ?? 0}g
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={remBusyDay === i}
                          onClick={() => handleApplyDayToReminders(i)}
                          className="min-h-[38px] px-3 rounded-xl bg-[#f0fdf4] border border-[#15803d]/30 text-xs font-semibold text-[#15803d] inline-flex items-center gap-1.5 hover:bg-[#dcfce7] cursor-pointer disabled:opacity-50 print:hidden"
                        >
                          {remBusyDay === i ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <BellRing className="w-3.5 h-3.5" />
                          )}
                          <span>{ui.pushReminders}</span>
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-xs">
                        {([
                          { key: 'breakfast', label: 'Breakfast', time: d.mealTimings?.breakfast || '08:00', val: d.breakfast },
                          { key: 'morningSnack', label: 'Morning Snack', time: d.mealTimings?.morningSnack || '11:00', val: d.morningSnack || '—' },
                          { key: 'lunch', label: 'Lunch', time: d.mealTimings?.lunch || '13:30', val: d.lunch },
                          { key: 'snack', label: 'Evening Snack', time: d.mealTimings?.snack || '17:00', val: d.snack },
                          { key: 'dinner', label: 'Dinner', time: d.mealTimings?.dinner || '20:00', val: d.dinner },
                        ] as const).map((slot) => (
                          <div key={slot.key} className="rounded-xl bg-[#f6faf7] border border-[#dce6df] p-3 flex flex-col justify-between gap-2">
                            <div>
                              <div className="flex items-center justify-between text-[#4b6353] mb-1">
                                <span className="font-semibold text-[#0e3a20]">{slot.label}</span>
                                <span className="tabular-nums">{slot.time}</span>
                              </div>
                              <p className="text-[#112217] leading-relaxed">{slot.val}</p>
                            </div>
                            <button
                              type="button"
                              onClick={() => setEditingMeal({ dayIndex: i, slot: slot.key, text: slot.val === '—' ? '' : slot.val })}
                              className="self-start text-[11px] font-medium text-[#15803d] inline-flex items-center gap-1 hover:underline cursor-pointer print:hidden"
                            >
                              <Pencil className="w-3 h-3" /> Edit
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>

                <p className="p-4 text-xs text-[#4b6353] bg-[#f6faf7] border-t border-[#dce6df]">
                  {activePlan.notes}
                </p>
              </section>

              {/* Shopping List, Budget & Alternatives */}
              {((activePlan.shoppingList && activePlan.shoppingList.length > 0) ||
                (activePlan.alternatives && activePlan.alternatives.length > 0)) && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                  {activePlan.shoppingList && activePlan.shoppingList.length > 0 && (
                    <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-3">
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-semibold text-[#0e3a20] inline-flex items-center gap-2">
                          <ShoppingBag className="w-4 h-4 text-[#15803d]" />
                          <span>Weekly Shopping List</span>
                        </h3>
                        {activePlan.estimatedWeeklyBudgetInr ? (
                          <span className="text-sm font-bold text-[#15803d] tabular-nums">
                            ~₹{activePlan.estimatedWeeklyBudgetInr} / week
                          </span>
                        ) : null}
                      </div>
                      <div className="divide-y divide-[#dce6df] text-xs">
                        {activePlan.shoppingList.map((s, idx) => (
                          <div key={idx} className="py-2 flex items-center justify-between gap-2">
                            <span className="text-[#112217]">
                              {s.item} <span className="text-[#4b6353]">({s.quantity})</span>
                            </span>
                            {s.estimatedCostInr ? (
                              <span className="tabular-nums font-medium text-[#0e3a20]">₹{s.estimatedCostInr}</span>
                            ) : null}
                          </div>
                        ))}
                      </div>
                    </section>
                  )}

                  {activePlan.alternatives && activePlan.alternatives.length > 0 && (
                    <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-3">
                      <h3 className="text-sm font-semibold text-[#0e3a20]">
                        Budget-Friendly & Allergy-Safe Alternatives
                      </h3>
                      <ul className="space-y-2 text-xs text-[#112217] list-disc pl-4">
                        {activePlan.alternatives.map((alt, idx) => (
                          <li key={idx}>{alt}</li>
                        ))}
                      </ul>
                    </section>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ---------- TRACKER TAB: PROGRESS CHARTS & TODAY'S LOG ---------- */}
      {tab === 'tracker' && (
        <NutritionProgressPanel
          language={language}
          todayLogs={todayLogs}
          totals={totals}
          onDeleteLog={handleDeleteLog}
        />
      )}

      {/* ---------- FOOD DATABASE TAB ---------- */}
      {tab === 'database' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative lg:col-span-2 flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#4b6353] absolute left-3.5 top-3.5" />
                <input
                  type="search"
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Search Bajra, Palak, Moong, A001..."
                  className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-white pl-10 pr-3 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={handleVoiceDbSearch}
                className={`min-h-[44px] px-3.5 rounded-xl border inline-flex items-center justify-center cursor-pointer ${
                  voiceActive
                    ? 'bg-[#15803d] text-white border-[#15803d]'
                    : 'bg-white border-[#dce6df] text-[#0e3a20] hover:bg-[#f0fdf4]'
                }`}
                aria-label="Voice search food database"
              >
                <Mic className="w-4 h-4" />
              </button>
            </div>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="min-h-[44px] rounded-xl border border-[#dce6df] bg-white px-3 text-sm"
            >
              <option value="all">All Categories ({categories.length})</option>
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            <select
              value={dietTypeFilter}
              onChange={(e) => setDietTypeFilter(e.target.value)}
              className="min-h-[44px] rounded-xl border border-[#dce6df] bg-white px-3 text-sm"
            >
              <option value="all">All Diets</option>
              <option value="veg">Vegetarian</option>
              <option value="vegan">Vegan</option>
              <option value="jain">Jain</option>
              <option value="eggetarian">Eggetarian</option>
              <option value="non_veg">Non-Vegetarian</option>
            </select>
            <select
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="min-h-[44px] rounded-xl border border-[#dce6df] bg-white px-3 text-sm"
            >
              <option value="name">Sort: Name (A–Z)</option>
              <option value="protein">Sort: Highest Protein</option>
              <option value="iron">Sort: Highest Iron</option>
              <option value="calcium">Sort: Highest Calcium</option>
              <option value="vitaminC">Sort: Highest Vitamin C</option>
              <option value="fiber">Sort: Highest Fiber</option>
              <option value="calories_asc">Sort: Lowest Calories</option>
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-xs text-[#4b6353] tabular-nums">
                Showing {foods.length} of {filteredCount} matching foods
              </p>
              <label className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0e3a20] cursor-pointer">
                <input
                  type="checkbox"
                  checked={favOnly}
                  onChange={(e) => setFavOnly(e.target.checked)}
                  className="w-4 h-4 accent-[#15803d]"
                />
                <Heart className="w-3.5 h-3.5 text-[#15803d]" />
                <span>{ui.favOnly} ({favouriteFoodIds.length})</span>
              </label>
            </div>
            <label className="text-xs text-[#4b6353] inline-flex items-center gap-2">
              <span>Log into:</span>
              <select
                value={logSlot}
                onChange={(e) => setLogSlot(e.target.value as typeof logSlot)}
                className="min-h-[38px] rounded-lg border border-[#dce6df] bg-white px-2.5 text-xs font-medium text-[#0e3a20]"
              >
                <option value="breakfast">Breakfast</option>
                <option value="lunch">Lunch</option>
                <option value="snack">Snack</option>
                <option value="dinner">Dinner</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {foods.map((food) => {
              const isFav = favSet.has(food.id);
              return (
                <div
                  key={food.id}
                  className="rounded-2xl bg-white border border-[#dce6df] p-5 flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-base font-semibold text-[#0e3a20]">{food.name}</h3>
                        <p className="text-xs text-[#4b6353]">
                          {[food.regionalNames, food.scientificName].filter(Boolean).join(' · ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-sm font-bold text-[#15803d] tabular-nums">
                          {food.calories} kcal
                        </span>
                        <button
                          type="button"
                          onClick={() => toggleFavourite(food.id)}
                          className={`min-h-[36px] min-w-[36px] rounded-lg border inline-flex items-center justify-center cursor-pointer ${
                            isFav
                              ? 'bg-[#f0fdf4] border-[#15803d] text-[#15803d]'
                              : 'bg-white border-[#dce6df] text-[#4b6353]'
                          }`}
                          aria-label={isFav ? 'Remove favourite' : 'Add favourite'}
                        >
                          <Heart className={`w-4 h-4 ${isFav ? 'fill-[#15803d]' : ''}`} />
                        </button>
                      </div>
                    </div>
                    <p className="mt-2 text-xs text-[#4b6353]">
                      {food.category} · {food.servingSize} · {food.dietType === 'veg' ? 'Veg' : 'Non-veg'}
                      {food.code ? ` · ${food.source} (${food.code})` : ''}
                    </p>
                    <p className="mt-2 text-xs text-[#112217] tabular-nums font-medium">
                      Protein {food.proteinG}g · Carbs {food.carbsG}g · Fat {food.fatG}g · Fiber {food.fiberG}g
                    </p>
                    {food.calciumMg !== undefined || food.ironMg !== undefined || food.vitaminCMg !== undefined ? (
                      <p className="mt-1 text-xs text-[#4b6353] tabular-nums">
                        Calcium {food.calciumMg ?? 'N/A'}mg · Iron {food.ironMg ?? 'N/A'}mg · Vit C {food.vitaminCMg ?? 'N/A'}mg
                      </p>
                    ) : (
                      <p className="mt-1 text-xs text-[#4b6353]">Micronutrients: see Details (not fully listed in dataset)</p>
                    )}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDetailFood(food);
                        setDetailGrams(100);
                      }}
                      className="min-h-[42px] px-4 rounded-xl border border-[#dce6df] bg-white text-sm font-medium text-[#0e3a20] hover:bg-[#f6faf7] cursor-pointer"
                    >
                      {ui.details}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        logFood({
                          mealType: logSlot,
                          foodName: food.name,
                          serving: food.servingSize,
                          calories: food.calories,
                          carbsG: food.carbsG,
                          proteinG: food.proteinG,
                          fatG: food.fatG,
                          fiberG: food.fiberG,
                        })
                      }
                      className="min-h-[42px] flex-1 rounded-xl bg-[#f0fdf4] border border-[#15803d]/30 text-sm font-medium text-[#15803d] inline-flex items-center justify-center gap-1.5 hover:bg-[#dcfce7] cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>{t.nutrition.logMeal}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {foods.length < filteredCount && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                onClick={() => setLimit((prev) => prev + PAGE_SIZE)}
                className="min-h-[44px] px-6 rounded-xl border border-[#15803d]/40 bg-white text-sm font-semibold text-[#15803d] hover:bg-[#f0fdf4] cursor-pointer tabular-nums"
              >
                Load More Foods ({filteredCount - foods.length} remaining)
              </button>
            </div>
          )}
        </div>
      )}

      {/* ---------- PHOTO AI TAB ---------- */}
      {tab === 'photo' && (
        <section className="rounded-2xl bg-white border border-[#dce6df] p-5 sm:p-6 space-y-4">
          <p className="text-sm text-[#4b6353]">{t.nutrition.estimateNote}</p>
          <div className="flex flex-wrap gap-3">
            <input
              type="text"
              value={photoQuery}
              onChange={(e) => setPhotoQuery(e.target.value)}
              placeholder="Optional: Describe portion (e.g., 2 thepla with curd)..."
              className="flex-1 min-w-[220px] min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-4 text-sm"
            />
            <select
              value={photoSlot}
              onChange={(e) => setPhotoSlot(e.target.value as typeof photoSlot)}
              className="min-h-[44px] rounded-xl border border-[#dce6df] bg-white px-3 text-sm"
            >
              <option value="breakfast">Breakfast</option>
              <option value="lunch">Lunch</option>
              <option value="snack">Snack</option>
              <option value="dinner">Dinner</option>
            </select>
            <button
              type="button"
              onClick={handleTextEstimate}
              disabled={photoLoading || !photoQuery.trim()}
              className="min-h-[44px] px-5 rounded-xl bg-[#15803d] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer"
            >
              Estimate Text
            </button>
            <label className="min-h-[44px] px-5 rounded-xl border border-[#15803d] text-[#15803d] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer hover:bg-[#f0fdf4]">
              {photoLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
              <span>Upload Food Photo</span>
              <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
            </label>
          </div>

          {photoResult && (
            <div className="rounded-xl bg-[#f6faf7] border border-[#dce6df] p-5 space-y-3">
              <div className="flex flex-wrap justify-between gap-2">
                <div>
                  <h3 className="text-lg font-semibold text-[#0e3a20]">{photoResult.foodName}</h3>
                  <p className="text-xs text-[#4b6353]">Estimated serving: {photoResult.estimatedServing}</p>
                </div>
                <span className="text-xl font-bold text-[#15803d] tabular-nums">
                  {photoResult.calories} kcal (est.)
                </span>
              </div>
              <p className="text-sm tabular-nums text-[#112217]">
                Carbs {photoResult.carbsG}g · Protein {photoResult.proteinG}g · Fat {photoResult.fatG}g · Fiber {photoResult.fiberG}g
              </p>
              <p className="text-xs text-[#4b6353]">{photoResult.healthNote}</p>
              <p className="text-xs text-amber-800">{photoResult.needsConfirmation}</p>
              <button
                type="button"
                onClick={() => {
                  logFood({
                    mealType: photoSlot,
                    foodName: photoResult.foodName,
                    serving: photoResult.estimatedServing,
                    calories: photoResult.calories,
                    carbsG: photoResult.carbsG,
                    proteinG: photoResult.proteinG,
                    fatG: photoResult.fatG,
                    fiberG: photoResult.fiberG,
                    isPhotoEstimate: true,
                  });
                  setTab('tracker');
                }}
                className="min-h-[42px] px-5 rounded-xl bg-[#15803d] text-white text-sm font-semibold cursor-pointer"
              >
                Confirm & Add to Today’s Meals
              </button>
            </div>
          )}
        </section>
      )}

      {/* Food Nutrition Details Modal */}
      {detailFood && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl border border-[#dce6df] p-5 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-lg font-semibold text-[#0e3a20]">{detailFood.name}</h3>
                <p className="text-xs text-[#4b6353]">
                  {detailFood.category} · {detailFood.source}
                  {detailFood.code ? ` (${detailFood.code})` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailFood(null)}
                className="min-h-[38px] min-w-[38px] rounded-xl border border-[#dce6df] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <label className="text-xs text-[#4b6353] flex items-center justify-between gap-3 bg-[#f6faf7] border border-[#dce6df] rounded-xl p-3">
              <span className="font-medium text-[#0e3a20]">Custom Serving (g / ml)</span>
              <input
                type="number"
                min={5}
                max={2000}
                value={detailGrams}
                onChange={(e) => setDetailGrams(Math.max(1, Number(e.target.value)))}
                className="w-24 min-h-[38px] rounded-lg border border-[#dce6df] bg-white px-2 text-right text-sm tabular-nums"
              />
            </label>

            <div className="grid grid-cols-2 gap-2 text-sm tabular-nums">
              <div className="p-3 rounded-xl bg-[#f0fdf4] border border-[#dce6df]">
                <span className="text-xs text-[#4b6353] block">Energy</span>
                <strong>{Math.round(detailFood.calories * detailScale)} kcal</strong>
              </div>
              <div className="p-3 rounded-xl bg-[#f6faf7] border border-[#dce6df]">
                <span className="text-xs text-[#4b6353] block">Protein</span>
                <strong>{(detailFood.proteinG * detailScale).toFixed(1)} g</strong>
              </div>
              <div className="p-3 rounded-xl bg-[#f6faf7] border border-[#dce6df]">
                <span className="text-xs text-[#4b6353] block">Carbs</span>
                <strong>{(detailFood.carbsG * detailScale).toFixed(1)} g</strong>
              </div>
              <div className="p-3 rounded-xl bg-[#f6faf7] border border-[#dce6df]">
                <span className="text-xs text-[#4b6353] block">Fat</span>
                <strong>{(detailFood.fatG * detailScale).toFixed(1)} g</strong>
              </div>
              <div className="p-3 rounded-xl bg-[#f6faf7] border border-[#dce6df]">
                <span className="text-xs text-[#4b6353] block">Fiber</span>
                <strong>{(detailFood.fiberG * detailScale).toFixed(1)} g</strong>
              </div>
              <div className="p-3 rounded-xl bg-[#f6faf7] border border-[#dce6df]">
                <span className="text-xs text-[#4b6353] block">Calcium</span>
                <strong>
                  {detailFood.calciumMg !== undefined
                    ? `${(detailFood.calciumMg * detailScale).toFixed(1)} mg`
                    : 'Not in DB'}
                </strong>
              </div>
              <div className="p-3 rounded-xl bg-[#f6faf7] border border-[#dce6df]">
                <span className="text-xs text-[#4b6353] block">Iron</span>
                <strong>
                  {detailFood.ironMg !== undefined
                    ? `${(detailFood.ironMg * detailScale).toFixed(1)} mg`
                    : 'Not in DB'}
                </strong>
              </div>
              <div className="p-3 rounded-xl bg-[#f6faf7] border border-[#dce6df]">
                <span className="text-xs text-[#4b6353] block">Vitamin C</span>
                <strong>
                  {detailFood.vitaminCMg !== undefined
                    ? `${(detailFood.vitaminCMg * detailScale).toFixed(1)} mg`
                    : 'Not in DB'}
                </strong>
              </div>
            </div>

            {detailMissingMicros && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                Some micronutrient values are not recorded for this prepared dish in the source database.
              </p>
            )}

            <button
              type="button"
              onClick={() => {
                logFood({
                  mealType: logSlot,
                  foodName: detailFood.name,
                  serving: `${detailGrams}g`,
                  calories: Math.round(detailFood.calories * detailScale),
                  carbsG: Number((detailFood.carbsG * detailScale).toFixed(1)),
                  proteinG: Number((detailFood.proteinG * detailScale).toFixed(1)),
                  fatG: Number((detailFood.fatG * detailScale).toFixed(1)),
                  fiberG: Number((detailFood.fiberG * detailScale).toFixed(1)),
                });
                setDetailFood(null);
              }}
              className="w-full min-h-[46px] rounded-xl bg-[#15803d] text-white text-sm font-semibold cursor-pointer hover:bg-[#116932]"
            >
              Log {detailGrams}g to {logSlot}
            </button>
          </div>
        </div>
      )}

      {/* Replace / Edit Meal Modal */}
      {editingMeal && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white rounded-3xl border border-[#dce6df] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#0e3a20]">Replace / Edit Meal</h3>
              <button
                type="button"
                onClick={() => setEditingMeal(null)}
                className="min-h-[38px] min-w-[38px] rounded-xl border border-[#dce6df] inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={4}
              value={editingMeal.text}
              onChange={(e) => setEditingMeal({ ...editingMeal, text: e.target.value })}
              className="w-full rounded-xl border border-[#dce6df] bg-[#f6faf7] p-3 text-sm"
            />
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setEditingMeal(null)}
                className="min-h-[44px] flex-1 rounded-xl border border-[#dce6df] text-sm font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveEditedMeal}
                className="min-h-[44px] flex-1 rounded-xl bg-[#15803d] text-white text-sm font-semibold cursor-pointer"
              >
                Save Meal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
