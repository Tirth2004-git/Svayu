import fs from 'fs';
import path from 'path';
import type { FoodItem } from './types.ts';

interface RawNutritionEntry {
  id: number;
  code: string;
  name: string;
  nameHindi?: string;
  scientificName?: string;
  category: string;
  energy: number;
  protein: number;
  fat: number;
  carbs: number;
  fiber: number;
  calcium: number;
  iron: number;
  vitaminC: number;
  source: string;
  dataQuality?: string;
}

interface RawNutritionDataset {
  metadata?: {
    totalFoods?: number;
    sources?: Record<string, number>;
  };
  foods: RawNutritionEntry[];
}

const NON_VEG_CATEGORIES = new Set([
  'Animal Meat',
  'Poultry',
  'Egg and Egg Products',
  'Marine Fish',
  'Fresh Water Fish and Shellfish',
  'Marine Shellfish',
  'Marine Mollusks',
]);

const EGG_CATEGORIES = new Set(['Egg and Egg Products']);

function num(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? Number(n.toFixed(1)) : 0;
}

function deriveSuitableFor(entry: RawNutritionEntry): string[] {
  const tags: string[] = [];
  if (entry.protein >= 12) tags.push('High Protein');
  if (entry.fiber >= 6) tags.push('High Fiber');
  if (entry.iron >= 4) tags.push('High Iron');
  if (entry.calcium >= 120) tags.push('High Calcium');
  if (entry.vitaminC >= 25) tags.push('Rich in Vitamin C');
  if (entry.energy > 0 && entry.energy <= 100) tags.push('Low Calorie');
  if (entry.fat <= 2 && entry.energy > 0 && entry.energy <= 180) tags.push('Low Fat');
  if (entry.category === 'Cereals and Millets' && entry.fiber >= 6) tags.push('Diabetes');
  if (entry.category === 'Grain Legumes') tags.push('Muscle Building');
  if (entry.category === 'Green Leafy Vegetables') tags.push('Anemia', 'Heart Health');
  if (entry.category === 'Fruits' && entry.vitaminC >= 20) tags.push('Immunity');
  if (entry.category === 'Nuts and Oil Seeds') tags.push('Weight Gain', 'Heart Health');
  if (tags.length === 0) tags.push('Balanced Diet');
  return Array.from(new Set(tags));
}

function buildVitaminSummary(vitaminC: number, category: string): string {
  const parts: string[] = [];
  if (vitaminC > 0) parts.push(`Vit C ${num(vitaminC)}mg`);
  if (category === 'Green Leafy Vegetables') parts.push('Folate & Vit K (natural source)');
  if (category === 'Milk and Milk Products') parts.push('B12 & Riboflavin (natural source)');
  if (category === 'Cereals and Millets' || category === 'Grain Legumes') parts.push('B-complex (natural source)');
  return parts.length > 0 ? parts.join(', ') : 'Vit C 0mg';
}

function buildMineralSummary(calcium: number, iron: number): string {
  return `Calcium ${num(calcium)}mg, Iron ${num(iron)}mg`;
}

export function loadIndianNutritionDataset(): FoodItem[] {
  const datasetPath = path.resolve(import.meta.dirname, '../public/assets/aistudio/foods_80a42999.json');
  if (!fs.existsSync(datasetPath)) {
    console.warn('[Svayu] IFCT/Gopalan dataset not found at', datasetPath);
    return [];
  }
  try {
    const raw = fs.readFileSync(datasetPath, 'utf8');
    const parsed = JSON.parse(raw) as RawNutritionDataset;
    if (!Array.isArray(parsed.foods)) return [];

    return parsed.foods.map((entry) => {
      const calcium = num(entry.calcium);
      const iron = num(entry.iron);
      const vitaminC = num(entry.vitaminC);
      const isNonVeg = NON_VEG_CATEGORIES.has(entry.category) || /\begg\b/i.test(entry.name);

      return {
        id: `${String(entry.source || 'IFCT').toLowerCase()}-${entry.id}`,
        code: String(entry.code || entry.id),
        name: String(entry.name || '').trim(),
        regionalNames: String(entry.nameHindi || '').trim(),
        scientificName: String(entry.scientificName || '').trim(),
        category: String(entry.category || 'Miscellaneous Foods').trim(),
        dietType: isNonVeg ? 'non_veg' : 'veg',
        servingSize: '100g edible portion',
        basis: 'per 100g',
        ingredients: entry.scientificName ? `${entry.name} (${entry.scientificName})` : entry.name,
        calories: Math.round(num(entry.energy)),
        carbsG: num(entry.carbs),
        proteinG: num(entry.protein),
        fatG: num(entry.fat),
        fiberG: num(entry.fiber),
        calciumMg: calcium,
        ironMg: iron,
        vitaminCMg: vitaminC,
        vitamins: buildVitaminSummary(vitaminC, entry.category),
        minerals: buildMineralSummary(calcium, iron),
        suitableFor: deriveSuitableFor(entry),
        source: String(entry.source || 'IFCT2017'),
        dataQuality: String(entry.dataQuality || 'Verified'),
      };
    });
  } catch (err) {
    console.error('[Svayu] Failed to load Indian nutrition dataset:', err);
    return [];
  }
}

export function mergeFoodDatabases(existing: FoodItem[], imported: FoodItem[]): { merged: FoodItem[]; added: number } {
  const seenIds = new Set(existing.map((f) => f.id));
  const seenNameSource = new Set(
    existing.map((f) => `${f.name.trim().toLowerCase()}|${f.source.trim().toLowerCase()}`)
  );
  const merged = [...existing];
  let added = 0;

  for (const item of imported) {
    const key = `${item.name.trim().toLowerCase()}|${item.source.trim().toLowerCase()}`;
    if (seenIds.has(item.id) || seenNameSource.has(key)) continue;
    merged.push(item);
    seenIds.add(item.id);
    seenNameSource.add(key);
    added += 1;
  }
  return { merged, added };
}

const DAIRY_CATEGORIES = new Set(['Milk and Milk Products']);

export function selectRelevantFoodsFromDB(params: {
  foods: FoodItem[];
  dietType: string;
  condition?: string;
  conditions?: string[];
  goal: string;
  allergies: string[];
  dislikedFoods?: string[];
  preferredFoods?: string[];
  maxItems?: number;
}): FoodItem[] {
  const maxItems = params.maxItems ?? 110;
  const dietLower = params.dietType.toLowerCase();
  const goalLower = params.goal.toLowerCase();
  const allConditions = Array.from(
    new Set(
      [
        ...(params.conditions || []),
        ...(params.condition && params.condition.toLowerCase() !== 'none' ? [params.condition] : []),
      ]
        .map((c) => c.trim().toLowerCase())
        .filter((c) => c && c !== 'none')
    )
  );
  const hasCond = (regex: RegExp) => allConditions.some((c) => regex.test(c));

  const isVegan = dietLower.includes('vegan');
  const isJain = dietLower.includes('jain');
  const isEggVeg = dietLower.includes('egg');
  const isVegOnly =
    isVegan ||
    isJain ||
    (dietLower.includes('veg') &&
      !dietLower.includes('non-veg') &&
      !dietLower.includes('non veg') &&
      !dietLower.includes('mixed') &&
      !isEggVeg);

  const excludeTerms = [...params.allergies, ...(params.dislikedFoods || [])]
    .map((a) => a.trim().toLowerCase())
    .filter((a) => a.length >= 2);

  const preferTerms = (params.preferredFoods || [])
    .map((p) => p.trim().toLowerCase())
    .filter((p) => p.length >= 2);

  const rootVegExclude =
    /\b(onion|garlic|potato|carrot|beetroot|radish|turnip|ginger|yam|colocasia|sweet potato|tapioca|shallot|asafoetida)\b/i;
  const dairyTerms = /\b(milk|curd|dahi|paneer|ghee|butter|cheese|buttermilk|chaas|lassi|khoya|whey|cream|yogurt)\b/i;

  const eligible = params.foods.filter((f) => {
    const isEgg = EGG_CATEGORIES.has(f.category) || /\begg\b/i.test(f.name);
    const isDairy = DAIRY_CATEGORIES.has(f.category) || (f.dietType === 'veg' && dairyTerms.test(f.name));
    if (isVegan && (f.dietType === 'non_veg' || isEgg || isDairy || /\bhoney\b/i.test(f.name))) return false;
    if (isVegOnly && (f.dietType === 'non_veg' || isEgg)) return false;
    if (isEggVeg && f.dietType === 'non_veg' && !isEgg) return false;
    if (isJain && (f.category === 'Roots and Tubers' || rootVegExclude.test(f.name))) return false;
    if (excludeTerms.length > 0) {
      const hay = `${f.name} ${f.regionalNames} ${f.ingredients}`.toLowerCase();
      if (excludeTerms.some((term) => hay.includes(term))) return false;
    }
    return true;
  });

  // Score foods across all selected health conditions, preferences, and goal
  const score = (f: FoodItem): number => {
    let s = 0;
    const isPrepared = !f.code;
    if (isPrepared) s += 8;

    const hay = `${f.name} ${f.regionalNames} ${f.category}`.toLowerCase();
    if (preferTerms.length > 0 && preferTerms.some((term) => hay.includes(term))) {
      s += 18;
    }

    if (allConditions.length === 0) {
      s += f.proteinG * 1.2 + f.fiberG * 1.6 + (f.calciumMg || 0) * 0.02 + (f.ironMg || 0) * 0.6;
    } else {
      if (hasCond(/diabetes|sugar/)) {
        s += f.fiberG * 3.0 - Math.max(0, f.carbsG - 45) * 0.35 + f.proteinG * 1.0;
        if (f.category === 'Sugars') s -= 100;
        if (f.category === 'Cereals and Millets' && /bajra|jowar|ragi|barley|oat|amaranth|millet/i.test(f.name)) s += 14;
        if (f.category === 'Grain Legumes' || f.category === 'Green Leafy Vegetables') s += 10;
      }
      if (hasCond(/hypertension|blood pressure|bp|heart|cardiac|cholesterol/)) {
        s += f.fiberG * 2.4 - f.fatG * 1.2 + (f.calciumMg || 0) * 0.03;
        if (f.category === 'Green Leafy Vegetables' || f.category === 'Fruits' || f.category === 'Grain Legumes') s += 10;
        if (f.category === 'Edible Oils and Fats' || f.category === 'Sugars') s -= 40;
      }
      if (hasCond(/kidney|renal|ckd/)) {
        s += f.calories > 0 && f.proteinG < 14 ? 8 : -4;
        if (f.category === 'Other Vegetables' || f.category === 'Fruits') s += 6;
        if (f.category === 'Nuts and Oil Seeds' || f.category === 'Grain Legumes') s -= 6;
      }
      if (hasCond(/anemia|anaemia|iron/)) {
        s += (f.ironMg || 0) * 4.5 + (f.vitaminCMg || 0) * 0.35 + f.proteinG * 0.7;
      }
      if (hasCond(/obesity|overweight/)) {
        s += f.fiberG * 2.5 + f.proteinG * 1.4 - f.calories * 0.04;
        if (f.category === 'Sugars' || f.category === 'Edible Oils and Fats') s -= 45;
      }
      if (hasCond(/pcos|pcod/)) {
        s += f.fiberG * 2.6 + f.proteinG * 1.6 - Math.max(0, f.carbsG - 40) * 0.25;
        if (f.category === 'Sugars') s -= 80;
        if (f.category === 'Cereals and Millets' && /bajra|jowar|ragi|barley|oat|millet/i.test(f.name)) s += 12;
      }
      if (hasCond(/thyroid/)) {
        s += f.proteinG * 1.2 + f.fiberG * 1.8 + (f.ironMg || 0) * 1.5;
      }
      if (hasCond(/liver|fatty liver|hepatic/)) {
        s += f.fiberG * 2.2 - f.fatG * 1.8 + f.proteinG * 1.0;
        if (f.category === 'Sugars' || f.category === 'Edible Oils and Fats') s -= 60;
      }
      if (hasCond(/gastritis|gerd|acidity|reflux/)) {
        s += f.fiberG * 1.6 - f.fatG * 1.2;
        if (f.category === 'Condiments and Spices' && /chill|pepper|garlic|clove|mustard/i.test(f.name)) s -= 40;
        if (/oats|moong|rice|lauki|bottle gourd|banana|apple|curd|buttermilk|khichdi/i.test(f.name)) s += 12;
      }
      if (hasCond(/constipation/)) {
        s += f.fiberG * 4.2;
        if (f.category === 'Fruits' || f.category === 'Green Leafy Vegetables' || f.category === 'Grain Legumes') s += 10;
      }
      if (hasCond(/osteoporosis|bone|calcium/)) {
        s += (f.calciumMg || 0) * 0.14 + f.proteinG * 0.8;
        if (/ragi|sesame|til|milk|curd|paneer|amla|methi|drumstick/i.test(f.name)) s += 12;
      }
      if (hasCond(/digestive|ibs|gut|bowel/)) {
        s += f.fiberG * 1.5 + f.proteinG * 0.8 - f.fatG * 1.0;
        if (/moong|rice|khichdi|curd|buttermilk|banana|apple|papaya|bottle gourd|ridge gourd/i.test(f.name)) s += 12;
      }
    }

    if (goalLower.includes('weight loss')) {
      s += f.fiberG * 2.2 + f.proteinG * 1.4 - f.calories * 0.04;
    } else if (goalLower.includes('weight gain')) {
      s += f.calories * 0.04 + f.proteinG * 1.8 + f.fatG * 0.4;
    } else if (goalLower.includes('muscle')) {
      s += f.proteinG * 3.5 + (f.calciumMg || 0) * 0.01;
    }

    return s;
  };

  const byCategory = new Map<string, FoodItem[]>();
  for (const f of eligible) {
    const list = byCategory.get(f.category) || [];
    list.push(f);
    byCategory.set(f.category, list);
  }
  for (const list of byCategory.values()) {
    list.sort((a, b) => score(b) - score(a));
  }

  const categoryQuotas: Record<string, number> = {
    Gujarati: 10,
    'North Indian': 4,
    'South Indian': 4,
    'Personal Recipe': 6,
    'Cereals and Millets': 14,
    'Grain Legumes': 14,
    'Green Leafy Vegetables': 14,
    'Other Vegetables': 14,
    Fruits: 12,
    'Milk and Milk Products': isVegan ? 0 : 8,
    'Nuts and Oil Seeds': 10,
    'Roots and Tubers': isJain ? 0 : 6,
    'Condiments and Spices': 6,
    'Egg and Egg Products': isEggVeg || !isVegOnly ? 5 : 0,
    Poultry: isVegOnly || isEggVeg ? 0 : 5,
    'Marine Fish': isVegOnly || isEggVeg ? 0 : 5,
    'Fresh Water Fish and Shellfish': isVegOnly || isEggVeg ? 0 : 4,
    'Animal Meat': isVegOnly || isEggVeg ? 0 : 4,
  };

  const picked: FoodItem[] = [];
  const pickedIds = new Set<string>();

  for (const [cat, quota] of Object.entries(categoryQuotas)) {
    if (quota <= 0) continue;
    const list = byCategory.get(cat) || [];
    for (const item of list.slice(0, quota)) {
      if (pickedIds.has(item.id)) continue;
      picked.push(item);
      pickedIds.add(item.id);
    }
  }

  if (picked.length < maxItems) {
    const sortedAll = [...eligible].sort((a, b) => score(b) - score(a));
    for (const item of sortedAll) {
      if (picked.length >= maxItems) break;
      if (!pickedIds.has(item.id)) {
        picked.push(item);
        pickedIds.add(item.id);
      }
    }
  }

  return picked.slice(0, maxItems);
}
