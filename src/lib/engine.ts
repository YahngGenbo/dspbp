import solver from 'javascript-lp-solver';
import rawGame from '../data/game.json';

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export interface GameItem {
  id: number;
  name: string;
  type: number;
  icon: string | null;
  speed?: number;
  space?: number;
  powerKw?: number;
}

export interface Recipe {
  id: number;
  type: number;
  name: string;
  time: number;
  icon: string;
  inputs: { item: number; count: number }[];
  outputs: { item: number; count: number }[];
  factories: number[];
  /** bit 0 = speed-up allowed, bit 1 = extra-products allowed */
  mob: number;
}

export interface GameData {
  items: GameItem[];
  recipes: Recipe[];
}

export type ProlifTier = 0 | 1 | 2 | 3;
export type ProlifMode = 'extra' | 'speed';

export interface PlannerConfig {
  targetId: number;
  /** target output per minute */
  ratePerMin: number;
  /** 0 = none, 1–3 = Mk.I–Mk.III */
  proliferator: ProlifTier;
  proliferatorMode: ProlifMode;
  /** itemId -> preferred producer recipe id */
  recipeChoices: Record<number, number>;
  /** recipeId -> selected factory item id */
  machineChoices: Record<number, number>;
}

export interface ProlifInfo {
  tier: 1 | 2 | 3;
  name: string;
  shortName: string;
  itemId: number;
  points: number;
  sprays: number;
  /** Usable sprays per bottle once the bottle itself is sprayed (extra-product loop):
   *  floor(sprays × extra − 1 + ε). */
  effectiveSprays: number;
  extra: number;
  speed: number;
  power: number;
}

export interface RecipeEffect {
  active: boolean;
  tier: ProlifTier;
  outputMul: number;
  speedMul: number;
  powerMul: number;
  reason?: 'no-proliferator' | 'extra-not-allowed' | 'speed-not-allowed';
}

export interface Flow {
  itemId: number;
  amount: number;
}

export interface Step {
  id: string;
  recipeId: number;
  recipe: Recipe;
  primaryItemId: number;
  machineId: number;
  machine: GameItem;
  /** recipe cycles per minute */
  cycles: number;
  /** exact machines needed at current load */
  machinesRequired: number;
  /** installed machines (per-recipe ceiling) */
  machinesBuilt: number;
  utilization: number;
  /** minutes of work per machine per minute (0–1) */
  cyclesPerMachine: number;
  powerKw: number;
  effect: RecipeEffect;
  inputs: Flow[];
  outputs: Flow[];
  /** total input units sprayed per minute (0 if no spray) */
  sprayedInputs: number;
  /** seconds per cycle after speed-up */
  effectiveTime: number;
}

export interface ItemBalance {
  itemId: number;
  produced: number;
  consumed: number;
  raw: number;
  demand: number;
  surplus: number;
}

export interface MachineSummary {
  machineId: number;
  machine: GameItem;
  required: number;
  built: number;
  powerKw: number;
  recipeIds: number[];
}

export interface PlanResult {
  config: PlannerConfig;
  target: GameItem;
  steps: Step[];
  raw: { itemId: number; amount: number }[];
  byproducts: { itemId: number; amount: number }[];
  totalRawPerMin: number;
  totalPowerKw: number;
  totalMachinesExact: number;
  totalMachinesBuilt: number;
  totalSprayedInputs: number;
  proliferatorConsumed: number;
  machineSummary: MachineSummary[];
  balances: ItemBalance[];
  warnings: string[];
  allowedRecipeIds: number[];
}

/* ------------------------------------------------------------------ */
/*  Static game data                                                   */
/* ------------------------------------------------------------------ */

export const game = rawGame as GameData;
export const itemsById: Record<number, GameItem> = Object.fromEntries(game.items.map((i) => [i.id, i]));
export const recipesById: Record<number, Recipe> = Object.fromEntries(game.recipes.map((r) => [r.id, r]));

export const PROLIFERATORS: Record<number, ProlifInfo> = {
  1: { tier: 1, name: '增产剂 Mk.I', shortName: 'Mk.I', itemId: 1141, points: 1, sprays: 12, effectiveSprays: 12, extra: 1.125, speed: 1.25, power: 1.3 },
  2: { tier: 2, name: '增产剂 Mk.II', shortName: 'Mk.II', itemId: 1142, points: 2, sprays: 24, effectiveSprays: 27, extra: 1.2, speed: 1.5, power: 1.7 },
  3: { tier: 3, name: '增产剂 Mk.III', shortName: 'Mk.III', itemId: 1143, points: 4, sprays: 60, effectiveSprays: 74, extra: 1.25, speed: 2, power: 2.5 },
};

/** Recipes that make more than one product. The map names the "main" product. */
export const PRIMARY_OUTPUT: Record<number, number> = {
  16: 1114, // plasma refining → refined oil (+ hydrogen)
  32: 1123, // graphene from fire ice (+ hydrogen)
  58: 1109, // X-ray cracking → energetic graphite (+ hydrogen)
  74: 1122, // mass-energy storage → antimatter (+ hydrogen)
};

export function primaryOutputOf(recipe: Recipe): number {
  return PRIMARY_OUTPUT[recipe.id] ?? recipe.outputs[0].item;
}

/** Everything the player can gather straight from the world — no recipe required. */
export const RAW_ITEMS: Record<number, { category: 'ore' | 'rare' | 'fluid' | 'special'; label: string }> = {
  1001: { category: 'ore', label: '基础矿物' },
  1002: { category: 'ore', label: '基础矿物' },
  1003: { category: 'ore', label: '基础矿物' },
  1004: { category: 'ore', label: '基础矿物' },
  1005: { category: 'ore', label: '基础矿物' },
  1006: { category: 'ore', label: '基础矿物' },
  1011: { category: 'rare', label: '稀有矿物' },
  1012: { category: 'rare', label: '稀有矿物' },
  1013: { category: 'rare', label: '稀有矿物' },
  1014: { category: 'rare', label: '稀有矿物' },
  1015: { category: 'rare', label: '稀有矿物' },
  1016: { category: 'rare', label: '稀有矿物' },
  1007: { category: 'fluid', label: '流体采集' },
  1000: { category: 'fluid', label: '流体采集' },
  1208: { category: 'special', label: '特殊获取' },
  1030: { category: 'special', label: '特殊获取' },
  1031: { category: 'special', label: '特殊获取' },
  2207: { category: 'special', label: '特殊获取' },
  5201: { category: 'special', label: '黑雾掉落' },
  5202: { category: 'special', label: '黑雾掉落' },
  5203: { category: 'special', label: '黑雾掉落' },
  5204: { category: 'special', label: '黑雾掉落' },
  5205: { category: 'special', label: '黑雾掉落' },
  5206: { category: 'special', label: '黑雾掉落' },
};

export const isRaw = (itemId: number): boolean => itemId in RAW_ITEMS;

/** Canonical, acyclic production routes. Every alternate is one click away in the UI. */
export const DEFAULT_CHOICES: Record<number, number> = {
  1109: 17,
  1112: 60,
  1113: 37,
  1114: 16,
  1117: 25,
  1120: 16,
  1121: 40,
  1123: 31,
  1124: 33,
  1126: 28,
  1206: 99,
  1210: 78,
  1404: 68,
};

/** Build the full default map (including items with a single producer). */
export const DEFAULT_RECIPE_FOR_ITEM: Record<number, number> = (() => {
  const map: Record<number, number> = {};
  for (const r of game.recipes) {
    const primary = primaryOutputOf(r);
    if (!(primary in map)) map[primary] = r.id;
  }
  return { ...map, ...DEFAULT_CHOICES };
})();

const producersByItem: Record<number, Recipe[]> = {};
for (const r of game.recipes) {
  const primary = primaryOutputOf(r);
  (producersByItem[primary] ??= []).push(r);
}
for (const key of Object.keys(producersByItem)) producersByItem[Number(key)].sort((a, b) => a.id - b.id);

/** Recipes that are true alternative producers for an item (primary product only). */
export function recipeOptionsFor(itemId: number): Recipe[] {
  if (itemId === 1120) return [recipesById[16]];
  return producersByItem[itemId] ?? [];
}

/** All recipes that list `itemId` anywhere in their outputs (incl. co-products). */
export function allProducersOf(itemId: number): Recipe[] {
  return game.recipes.filter((r) => r.outputs.some((o) => o.item === itemId));
}

export function defaultMachineId(recipe: Recipe): number {
  const candidates = recipe.factories
    .map((id) => itemsById[id])
    .filter((i): i is GameItem => !!i && i.speed !== undefined)
    .sort((a, b) => (a.speed ?? 0) - (b.speed ?? 0) || (a.powerKw ?? 0) - (b.powerKw ?? 0));
  return candidates[0]?.id ?? recipe.factories[0];
}

export function machineOptionsFor(recipe: Recipe): GameItem[] {
  return recipe.factories
    .map((id) => itemsById[id])
    .filter((i): i is GameItem => !!i && i.speed !== undefined)
    .sort((a, b) => (a.speed ?? 0) - (b.speed ?? 0));
}

/** Effect of the selected proliferator on one recipe. */
export function getRecipeEffect(recipe: Recipe, tier: ProlifTier, mode: ProlifMode): RecipeEffect {
  if (tier === 0) {
    return { active: false, tier: 0, outputMul: 1, speedMul: 1, powerMul: 1, reason: 'no-proliferator' };
  }
  const info = PROLIFERATORS[tier];
  if (mode === 'extra') {
    if (!(recipe.mob & 2)) {
      return { active: false, tier: 0, outputMul: 1, speedMul: 1, powerMul: 1, reason: 'extra-not-allowed' };
    }
    return { active: true, tier, outputMul: info.extra, speedMul: 1, powerMul: info.power };
  }
  if (!(recipe.mob & 1)) {
    return { active: false, tier: 0, outputMul: 1, speedMul: 1, powerMul: 1, reason: 'speed-not-allowed' };
  }
  return { active: true, tier, outputMul: 1, speedMul: info.speed, powerMul: info.power };
}

/** Recipes that can actually receive the chosen proliferator (used for spray accounting). */
function recipeConsumesProliferator(recipe: Recipe, tier: ProlifTier, mode: ProlifMode): boolean {
  return tier > 0 && getRecipeEffect(recipe, tier, mode).active;
}

export function defaultConfig(targetId = 6001, ratePerMin = 60): PlannerConfig {
  return { targetId, ratePerMin, proliferator: 0, proliferatorMode: 'extra', recipeChoices: {}, machineChoices: {} };
}

/* ------------------------------------------------------------------ */
/*  LP solver                                                          */
/* ------------------------------------------------------------------ */

interface RawLpResult {
  feasible: boolean;
  bounded: boolean;
  objective: number;
  flows: Record<number, number>;
  rawSupply: Record<number, number>;
}

interface LpDemand {
  [itemId: number]: number;
}

/** A token cost on waste only breaks ties in favour of cleaner routes. It must
 *  stay small: a large penalty would reward turning one unwanted by-product
 *  into an even less wanted downstream item just to dodge the penalty. */
const SURPLUS_PENALTY = 0.001;

/** Recipes whose secondary hydrogen must never justify extra runs: their main
 *  product output is capped at real demand. (Plasma refining is exempt — it is
 *  the legitimate primary source for both hydrogen and refined oil.) */
const MAIN_PRODUCT_CAPPED_RECIPES = new Set([32, 58, 74]);

function solveFlow(allowedIds: number[], demand: LpDemand, tier: ProlifTier, mode: ProlifMode): RawLpResult {
  const constraints: Record<string, { equal?: number; min?: number; max?: number }> = {};
  const variables: Record<string, Record<string, number>> = {};
  const usedItems = new Set<number>();
  const prolifInfo = tier > 0 ? PROLIFERATORS[tier] : null;

  for (const rid of allowedIds) {
    const r = recipesById[rid];
    const effect = getRecipeEffect(r, tier, mode);
    const v: Record<string, number> = { cost: 0 };
    for (const out of r.outputs) {
      const coeff = out.count * effect.outputMul;
      if (coeff !== 0) v[`i${out.item}`] = (v[`i${out.item}`] ?? 0) + coeff;
      usedItems.add(out.item);
    }
    for (const inp of r.inputs) {
      if (inp.count !== 0) v[`i${inp.item}`] = (v[`i${inp.item}`] ?? 0) - inp.count;
      usedItems.add(inp.item);
    }
    variables[`r${rid}`] = v;
    // Proliferator consumed by spraying this recipe's inputs is a linear cost.
    if (prolifInfo && effect.active) {
      const inputUnits = r.inputs.reduce((s, i) => s + i.count, 0);
      const key = `i${prolifInfo.itemId}`;
      usedItems.add(prolifInfo.itemId);
      variables[`r${rid}`][key] = (variables[`r${rid}`][key] ?? 0) - inputUnits / prolifInfo.effectiveSprays;
    }
  }

  for (const rawId of Object.keys(RAW_ITEMS).map(Number)) {
    variables[`raw${rawId}`] = { [`i${rawId}`]: 1, cost: 1 };
    usedItems.add(rawId);
  }

  for (const itemId of usedItems) {
    constraints[`i${itemId}`] = { equal: demand[itemId] ?? 0 };
    // Free disposal of unwanted co-products, at a steep price.
    variables[`surplus${itemId}`] = { [`i${itemId}`]: -1, cost: SURPLUS_PENALTY };
  }
  // Demand items not touched by recipes (e.g. raw target) must still be constrained.
  for (const [itemId, amount] of Object.entries(demand)) {
    if (!constraints[`i${itemId}`]) {
      constraints[`i${itemId}`] = { equal: amount };
      variables[`surplus${itemId}`] = { [`i${itemId}`]: -1, cost: SURPLUS_PENALTY };
    }
  }

  // Joint-production guard: a recipe that only makes hydrogen as a by-product
  // may not run beyond real demand for its main product.
  for (const rid of allowedIds) {
    if (!MAIN_PRODUCT_CAPPED_RECIPES.has(rid)) continue;
    const r = recipesById[rid];
    const primary = PRIMARY_OUTPUT[rid];
    const effect = getRecipeEffect(r, tier, mode);
    const key = `cap${rid}`;
    const out = r.outputs.find((o) => o.item === primary);
    if (!out) continue;
    variables[`r${rid}`][key] = out.count * effect.outputMul;
    for (const otherId of allowedIds) {
      const consumer = recipesById[otherId];
      for (const inp of consumer.inputs) {
        if (inp.item === primary) {
          variables[`r${otherId}`][key] = (variables[`r${otherId}`][key] ?? 0) - inp.count;
        }
      }
    }
    constraints[key] = { max: demand[primary] ?? 0 };
  }

  const model = { optimize: 'cost', opType: 'min' as const, constraints, variables };
  let solved: Record<string, unknown>;
  try {
    solved = solver.Solve(model as never) as unknown as Record<string, unknown>;
  } catch (err) {
    return { feasible: false, bounded: false, objective: Infinity, flows: {}, rawSupply: {} };
  }

  const flows: Record<number, number> = {};
  const rawSupply: Record<number, number> = {};
  for (const rid of allowedIds) {
    const val = Number(solved[`r${rid}`] ?? 0);
    if (Number.isFinite(val) && val > 1e-9) flows[rid] = val;
  }
  for (const rawId of Object.keys(RAW_ITEMS).map(Number)) {
    const val = Number(solved[`raw${rawId}`] ?? 0);
    if (Number.isFinite(val) && val > 1e-9) rawSupply[rawId] = val;
  }
  const feasible = solved.feasible !== false && solved.feasible !== undefined;
  const bounded = solved.bounded !== false;
  return { feasible, bounded, objective: Number(solved.result ?? 0), flows, rawSupply };
}

/* ------------------------------------------------------------------ */
/*  Graph selection                                                    */
/* ------------------------------------------------------------------ */

function collectRecipes(
  rootItems: number[],
  choices: Record<number, number>,
  allowed: Set<number>,
  warnings: string[],
): void {
  const visitedItems = new Set<number>();
  const stack = [...rootItems];
  while (stack.length) {
    const itemId = stack.pop()!;
    if (visitedItems.has(itemId)) continue;
    visitedItems.add(itemId);
    if (isRaw(itemId)) continue;
    const choice = choices[itemId] ?? DEFAULT_RECIPE_FOR_ITEM[itemId];
    const recipe = recipesById[choice];
    if (!recipe) {
      warnings.push(`物品「${itemsById[itemId]?.name ?? itemId}」缺少可用配方`);
      continue;
    }
    allowed.add(recipe.id);
    for (const inp of recipe.inputs) stack.push(inp.item);
  }
}

/* ------------------------------------------------------------------ */
/*  Main planner                                                       */
/* ------------------------------------------------------------------ */

const EPS = 1e-7;

export function computePlan(config: PlannerConfig): PlanResult {
  const target = itemsById[config.targetId];
  if (!target) throw new Error(`Unknown target item: ${config.targetId}`);
  const warnings: string[] = [];
  if (isRaw(target.id)) {
    return {
      config,
      target,
      steps: [],
      raw: [{ itemId: target.id, amount: config.ratePerMin }],
      byproducts: [],
      totalRawPerMin: config.ratePerMin,
      totalPowerKw: 0,
      totalMachinesExact: 0,
      totalMachinesBuilt: 0,
      totalSprayedInputs: 0,
      proliferatorConsumed: 0,
      machineSummary: [],
      balances: [{ itemId: target.id, produced: 0, consumed: 0, raw: config.ratePerMin, demand: config.ratePerMin, surplus: 0 }],
      warnings: ['目标为可直接采集的原矿，无需生产设施。'],
      allowedRecipeIds: [],
    };
  }

  const allowed = new Set<number>();
  collectRecipes([target.id], config.recipeChoices, allowed, warnings);
  const prolifTier = config.proliferator;
  // Only build the proliferator supply chain when at least one recipe in the
  // target chain can actually accept the selected mode. Otherwise there is
  // nothing to spray (e.g. heavy hydrogen / fuel rods under Extra Products).
  const anyRecipeAcceptsMode =
    prolifTier > 0 &&
    [...allowed].some((rid) => recipeConsumesProliferator(recipesById[rid], prolifTier, config.proliferatorMode));
  if (prolifTier > 0 && anyRecipeAcceptsMode) {
    collectRecipes([PROLIFERATORS[prolifTier].itemId], config.recipeChoices, allowed, warnings);
  }
  const allowedIds = [...allowed].sort((a, b) => a - b);

  const solution = solveFlow(allowedIds, { [target.id]: config.ratePerMin }, prolifTier, config.proliferatorMode);

  if (!solution.feasible) {
    warnings.push('当前配方组合无法满足目标产能，请切换替代配方或调整增产策略。');
    return {
      config,
      target,
      steps: [],
      raw: [],
      byproducts: [],
      totalRawPerMin: 0,
      totalPowerKw: 0,
      totalMachinesExact: 0,
      totalMachinesBuilt: 0,
      totalSprayedInputs: 0,
      proliferatorConsumed: 0,
      machineSummary: [],
      balances: [],
      warnings,
      allowedRecipeIds: allowedIds,
    };
  }

  const flows = solution.flows;
  const rawSupply = solution.rawSupply;

  // Spray consumption is implied by the solved recipe rates (self-spraying included).
  let usage = 0;
  if (prolifTier > 0) {
    let sprayed = 0;
    for (const [ridStr, x] of Object.entries(flows)) {
      const r = recipesById[Number(ridStr)];
      if (!recipeConsumesProliferator(r, prolifTier, config.proliferatorMode)) continue;
      sprayed += x * r.inputs.reduce((s, i) => s + i.count, 0);
    }
    usage = sprayed / PROLIFERATORS[prolifTier].effectiveSprays;
  }

  /* -------------------------- build steps -------------------------- */
  const steps: Step[] = [];
  let totalSprayedInputs = 0;
  for (const [ridStr, cycles] of Object.entries(flows)) {
    const rid = Number(ridStr);
    const recipe = recipesById[rid];
    const effect = getRecipeEffect(recipe, prolifTier, config.proliferatorMode);
    const chosenMachine = config.machineChoices[rid];
    const machine = recipe.factories.includes(chosenMachine) ? itemsById[chosenMachine] : itemsById[defaultMachineId(recipe)];
    if (!machine || machine.speed === undefined || machine.powerKw === undefined) {
      warnings.push(`配方「${recipe.name}」缺少可用生产设施`);
      continue;
    }
    const effectiveTime = recipe.time / (machine.speed * effect.speedMul);
    const cyclesPerMachine = 60 / effectiveTime;
    const machinesRequired = cycles / cyclesPerMachine;
    const machinesBuilt = Math.max(1, Math.ceil(machinesRequired - 1e-9));
    const powerKw = machinesRequired * machine.powerKw * effect.powerMul;
    const inputs = recipe.inputs.map((i) => ({ itemId: i.item, amount: cycles * i.count }));
    const outputs = recipe.outputs.map((o) => ({ itemId: o.item, amount: cycles * o.count * effect.outputMul }));
    const inputUnits = recipe.inputs.reduce((s, i) => s + i.count, 0) * cycles;
    const sprayedInputs = effect.active ? inputUnits : 0;
    totalSprayedInputs += sprayedInputs;

    steps.push({
      id: `r${rid}`,
      recipeId: rid,
      recipe,
      primaryItemId: primaryOutputOf(recipe),
      machineId: machine.id,
      machine,
      cycles,
      machinesRequired,
      machinesBuilt,
      utilization: machinesRequired / machinesBuilt,
      cyclesPerMachine,
      powerKw,
      effect,
      inputs,
      outputs,
      sprayedInputs,
      effectiveTime,
    });
  }

  // Sort processes from raw materials toward the final product using actual flows.
  const ordered = orderSteps(steps);
  steps.splice(0, steps.length, ...ordered);

  /* ------------------------- raw & balances ------------------------ */
  const raw = Object.entries(rawSupply)
    .map(([id, amount]) => ({ itemId: Number(id), amount }))
    .filter((r) => r.amount > EPS)
    .sort((a, b) => b.amount - a.amount);
  const totalRawPerMin = raw.reduce((s, r) => s + r.amount, 0);

  const balancesMap = new Map<number, ItemBalance>();
  const getBal = (itemId: number): ItemBalance => {
    let b = balancesMap.get(itemId);
    if (!b) {
      b = { itemId, produced: 0, consumed: 0, raw: 0, demand: 0, surplus: 0 };
      balancesMap.set(itemId, b);
    }
    return b;
  };
  for (const step of steps) {
    for (const o of step.outputs) getBal(o.itemId).produced += o.amount;
    for (const i of step.inputs) getBal(i.itemId).consumed += i.amount;
  }
  for (const [id, amount] of Object.entries(rawSupply)) getBal(Number(id)).raw += amount;
  getBal(target.id).demand += config.ratePerMin;
  if (prolifTier > 0) getBal(PROLIFERATORS[prolifTier].itemId).demand += usage;
  for (const b of balancesMap.values()) {
    b.surplus = b.produced + b.raw - b.consumed - b.demand;
    if (Math.abs(b.surplus) < 1e-6) b.surplus = 0;
  }
  const balances = [...balancesMap.values()].sort((a, b) => b.produced + b.consumed - (a.produced + a.consumed));

  const byproducts = balances
    .filter((b) => b.surplus > 1e-5 && !isRaw(b.itemId))
    .map((b) => ({ itemId: b.itemId, amount: b.surplus }))
    .sort((a, b) => b.amount - a.amount);

  // Detect negative balances (shouldn't happen) and floating point drift.
  for (const b of balances) {
    if (b.surplus < -1e-4) warnings.push(`物品「${itemsById[b.itemId]?.name ?? b.itemId}」出现缺口，请检查配方设置`);
  }
  for (const s of steps) {
    if (s.recipeId === 115) {
      warnings.push('重氢分馏采用分馏塔理论满速估算，未考虑传送带通行能力。');
      break;
    }
  }

  /* ------------------------ machine summary ------------------------ */
  const machineMap = new Map<number, MachineSummary>();
  for (const s of steps) {
    let m = machineMap.get(s.machineId);
    if (!m) {
      m = { machineId: s.machineId, machine: s.machine, required: 0, built: 0, powerKw: 0, recipeIds: [] };
      machineMap.set(s.machineId, m);
    }
    m.required += s.machinesRequired;
    m.built += s.machinesBuilt;
    m.powerKw += s.powerKw;
    m.recipeIds.push(s.recipeId);
  }
  const machineSummary = [...machineMap.values()].sort((a, b) => b.built - a.built || a.machineId - b.machineId);
  const totalPowerKw = steps.reduce((s, st) => s + st.powerKw, 0);
  const totalMachinesExact = steps.reduce((s, st) => s + st.machinesRequired, 0);
  const totalMachinesBuilt = steps.reduce((s, st) => s + st.machinesBuilt, 0);

  return {
    config,
    target,
    steps,
    raw,
    byproducts,
    totalRawPerMin,
    totalPowerKw,
    totalMachinesExact,
    totalMachinesBuilt,
    totalSprayedInputs,
    proliferatorConsumed: prolifTier > 0 ? usage : 0,
    machineSummary,
    balances,
    warnings,
    allowedRecipeIds: allowedIds,
  };
}

/* ------------------------------------------------------------------ */
/*  Topology helpers                                                   */
/* ------------------------------------------------------------------ */

/** Order recipes upstream-first, based on who actually supplies whom. */
function orderSteps(steps: Step[]): Step[] {
  const adj = new Map<number, Set<number>>();
  for (const s of steps) adj.set(s.recipeId, new Set());
  for (const consumer of steps) {
    for (const inp of consumer.inputs) {
      for (const producer of steps) {
        if (producer.recipeId === consumer.recipeId) continue;
        if (producer.outputs.some((o) => o.itemId === inp.itemId)) {
          adj.get(producer.recipeId)!.add(consumer.recipeId);
        }
      }
    }
  }
  const memo = new Map<number, number>();
  const visiting = new Set<number>();
  const depth = (rid: number): number => {
    if (memo.has(rid)) return memo.get(rid)!;
    if (visiting.has(rid)) return 0;
    visiting.add(rid);
    let d = 0;
    for (const next of adj.get(rid) ?? []) d = Math.max(d, depth(next));
    visiting.delete(rid);
    // Distance to the final sink: raw-material processes end up with the highest value.
    const total = d + 1;
    memo.set(rid, total);
    return total;
  };
  const revDepth = new Map<number, number>();
  for (const s of steps) revDepth.set(s.recipeId, depth(s.recipeId));
  return [...steps].sort((a, b) => {
    const da = revDepth.get(a.recipeId) ?? 0;
    const db = revDepth.get(b.recipeId) ?? 0;
    return db - da || a.recipeId - b.recipeId;
  });
}

/** Format helpers */
export function fmt(n: number, digits = 2): string {
  if (!Number.isFinite(n)) return '—';
  if (n === 0) return '0';
  if (Math.abs(n) >= 100000) return Math.round(n).toLocaleString('en-US');
  const abs = Math.abs(n);
  const d = abs >= 100 ? Math.min(digits, 1) : abs >= 10 ? Math.min(digits, 2) : abs >= 1 ? digits : Math.min(Math.max(digits, 2), 4);
  return Number(n.toFixed(d)).toLocaleString('en-US', { maximumFractionDigits: d });
}

export function fmtKw(n: number): string {
  if (n >= 1000) return `${fmt(n / 1000, 2)} MW`;
  return `${fmt(n, 1)} kW`;
}
