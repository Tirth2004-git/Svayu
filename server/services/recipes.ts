import { z } from 'zod';
import { foodsFor, loadForPatient } from '../repositories/records.ts';
import type { CustomRecipe, CustomRecipeIngredient, FoodItem } from '../types.ts';
import { HttpError } from '../utils/http.ts';
import { makeId } from '../utils/ids.ts';
import { round1 } from '../utils/numbers.ts';
import type { createRecipeSchema } from '../validators/nutrition.ts';

export async function listRecipes(patientId: string) {
  const store = await loadForPatient(patientId, ['customRecipes']);
  const recipes = store.customRecipes;
  return { recipes };
}

export async function createRecipe(patientId: string, input: z.infer<typeof createRecipeSchema>) {

  const store = await loadForPatient(patientId, [], ['customRecipes', 'foodDatabase']);
  const foods = await foodsFor(patientId);
  const dbMap = new Map(foods.map((f) => [f.id, f]));

  let totalWeightG = 0;
  let totalCal = 0;
  let totalPro = 0;
  let totalCarb = 0;
  let totalFat = 0;
  let totalFib = 0;
  let totalCa = 0;
  let totalFe = 0;
  let totalVc = 0;
  let hasNonVeg = input.dietType === 'non_veg';
  const resolved: CustomRecipeIngredient[] = [];

  for (const ing of input.ingredients) {
    const food = dbMap.get(ing.foodId);
    if (!food) throw new HttpError(400, `Ingredient not found in verified database: ${ing.foodId}`);
    const factor = ing.grams / 100;
    if (food.dietType === 'non_veg') hasNonVeg = true;
    const item: CustomRecipeIngredient = {
      foodId: food.id,
      name: food.name,
      grams: round1(ing.grams),
      calories: Math.round(food.calories * factor),
      proteinG: round1(food.proteinG * factor),
      carbsG: round1(food.carbsG * factor),
      fatG: round1(food.fatG * factor),
      fiberG: round1(food.fiberG * factor),
      calciumMg: round1((food.calciumMg || 0) * factor),
      ironMg: round1((food.ironMg || 0) * factor),
      vitaminCMg: round1((food.vitaminCMg || 0) * factor),
    };
    totalWeightG += item.grams;
    totalCal += food.calories * factor;
    totalPro += food.proteinG * factor;
    totalCarb += food.carbsG * factor;
    totalFat += food.fatG * factor;
    totalFib += food.fiberG * factor;
    totalCa += (food.calciumMg || 0) * factor;
    totalFe += (food.ironMg || 0) * factor;
    totalVc += (food.vitaminCMg || 0) * factor;
    resolved.push(item);
  }

  const id = makeId('recipe');
  const recipe: CustomRecipe = {
    id,
    patientId,
    name: input.name,
    servings: input.servings,
    totalWeightG: round1(totalWeightG),
    ingredients: resolved,
    createdAt: new Date().toISOString(),
  };

  store.customRecipes.unshift(recipe);

  // Also add a private per-100g entry to the food list so it can be searched, logged & used in manual plans
  const norm = totalWeightG > 0 ? 100 / totalWeightG : 1;
  const foodEntry: FoodItem = {
    id: `recipe-${id}`,
    ownerId: patientId,
    code: `REC-${id.slice(-4).toUpperCase()}`,
    name: recipe.name,
    regionalNames: 'Personal Recipe',
    category: 'Personal Recipe',
    dietType: hasNonVeg ? 'non_veg' : 'veg',
    servingSize: '100g edible portion',
    basis: 'per 100g',
    ingredients: resolved.map((r) => `${r.name} (${r.grams}g)`).join(', '),
    calories: Math.round(totalCal * norm),
    carbsG: round1(totalCarb * norm),
    proteinG: round1(totalPro * norm),
    fatG: round1(totalFat * norm),
    fiberG: round1(totalFib * norm),
    calciumMg: round1(totalCa * norm),
    ironMg: round1(totalFe * norm),
    vitaminCMg: round1(totalVc * norm),
    vitamins: `Vit C ${round1(totalVc * norm)}mg (calculated from ingredients)`,
    minerals: `Calcium ${round1(totalCa * norm)}mg, Iron ${round1(totalFe * norm)}mg`,
    suitableFor: ['Personal Recipe'],
    source: 'Personal Recipe',
    dataQuality: 'Calculated from verified DB ingredients',
  };
  store.foodDatabase.unshift(foodEntry);
  await store.save();

  return { recipe, foodItem: foodEntry };
}

export async function removeRecipe(patientId: string, id: string) {
  const store = await loadForPatient(patientId, [
    ['customRecipes', { _id: id }],
    ['foodDatabase', { _id: `recipe-${id}` }],
  ]);
  const existing = store.customRecipes.find((r) => r.id === id);
  if (!existing) throw new HttpError(404, 'Recipe not found.');
  store.customRecipes = [];
  store.foodDatabase = [];
  await store.save();
  return { ok: true };
}
