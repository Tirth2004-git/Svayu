import { CalendarClock, Check, Loader2, Plus } from 'lucide-react';
import { useState } from 'react';
import { AI_TEXT } from '../../lib/aiText';
import { apiFetch } from '../../lib/api';
import { MEAL_LABELS } from '../../lib/notifications';
import type { Language, MealReminderType, SuggestedNutrition, SuggestedNutritionMeal } from '../../types';

/** Suggested meals, which the patient can add to the nutrition timetable. */
export function FoodSuggestions({
  nutrition,
  language,
  onSaved,
}: {
  nutrition: SuggestedNutrition;
  language: Language;
  onSaved: (message: string) => void;
}) {
  const text = AI_TEXT[language];
  const [error, setError] = useState('');
  const [savingMealKey, setSavingMealKey] = useState<string | null>(null);
  const [addedMealKeys, setAddedMealKeys] = useState<Record<string, boolean>>({});

  const applyNutritionMeals = async (meals: SuggestedNutritionMeal[], singleKey?: string) => {
    const busyKey = singleKey || 'all';
    setSavingMealKey(busyKey);
    setError('');
    try {
      await apiFetch('/api/reminders/diet/apply-suggestions', {
        method: 'POST',
        body: JSON.stringify({
          meals: meals.map((m) => ({
            mealType: m.mealType as MealReminderType,
            suggestedTime: m.suggestedTime,
            foodName: m.foodName,
            enabled: true,
          })),
        }),
      });
      setAddedMealKeys((prev) => {
        const next = { ...prev };
        for (const m of meals) next[m.mealType] = true;
        return next;
      });
      onSaved(
        meals.length === 1
          ? `${MEAL_LABELS[language]?.[meals[0].mealType] || meals[0].mealType} added to your nutrition timetable (${meals[0].suggestedTime}).`
          : `All ${meals.length} suggested meals added to your nutrition timetable.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update nutrition timetable.');
    } finally {
      setSavingMealKey(null);
    }
  };

  return (
    <div className="space-y-4">
      {nutrition.summary && <p className="text-sm text-[#4b6353]">{nutrition.summary}</p>}
      {nutrition.avoidFoods.length > 0 && (
        <p className="text-xs text-red-800 bg-red-50/70 border border-red-200/70 rounded-xl px-3 py-2">
          <strong>{text.avoidFoods}</strong>{' '}
          {nutrition.avoidFoods.join(' · ')}
        </p>
      )}

      <div className="divide-y divide-[#dce6df] rounded-xl bg-white border border-[#dce6df] overflow-hidden">
        {nutrition.meals.map((meal) => {
          const mealKey: string = meal.mealType;
          const isAdded = Boolean(addedMealKeys[mealKey]);
          return (
            <div
              key={mealKey}
              className="p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="text-sm font-semibold text-[#0e3a20]">
                  <span className="tabular-nums text-[#15803d] mr-2">{meal.suggestedTime}</span>
                  {MEAL_LABELS[language]?.[meal.mealType] || meal.mealType}
                </p>
                <p className="text-sm text-[#112217]">{meal.foodName}</p>
                <p className="text-xs text-[#4b6353]">
                  {meal.keyNutrients ? `${meal.keyNutrients} · ` : ''}
                  {meal.reason}
                </p>
              </div>
              <button
                type="button"
                disabled={savingMealKey === mealKey}
                onClick={() => applyNutritionMeals([meal], mealKey)}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                  isAdded
                    ? 'bg-[#dcfce7] text-[#15803d] border border-[#15803d]/30'
                    : 'bg-white text-[#15803d] border border-[#15803d]/40 hover:bg-[#f0fdf4]'
                }`}
              >
                {savingMealKey === mealKey ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : isAdded ? (
                  <Check className="w-3.5 h-3.5" />
                ) : (
                  <Plus className="w-3.5 h-3.5" />
                )}
                <span>{isAdded ? text.added : text.addMeal}</span>
              </button>
            </div>
          );
        })}
      </div>
      {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{error}</p>}
      <button
        type="button"
        disabled={savingMealKey === 'all'}
        onClick={() => applyNutritionMeals(nutrition.meals)}
        className="min-h-[42px] px-4 rounded-xl bg-[#15803d] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-[#166534] disabled:opacity-50 shrink-0 cursor-pointer"
      >
        {savingMealKey === 'all' ? (
          <Loader2 className="w-4 h-4 animate-spin" />
        ) : (
          <CalendarClock className="w-4 h-4" />
        )}
        <span>{text.addAllMeals}</span>
      </button>
    </div>
  );
}
