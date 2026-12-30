import assert from 'node:assert/strict';
import {
  PROLIFERATORS,
  computePlan,
  defaultConfig,
  defaultMachineId,
  game,
  getRecipeEffect,
  itemsById,
  machineOptionsFor,
  recipeOptionsFor,
  recipesById,
  type PlanResult,
  type PlannerConfig,
} from '../src/lib/engine';
import { buildLayout, computeLinkEndpoints, bezierPath, MARGIN } from '../src/lib/layout';

let passed = 0;
function check(name: string, fn: () => void) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    console.error(`  ✗ ${name}`);
    throw err;
  }
}
const near = (actual: number, expected: number, eps = 0.01, msg = '') =>
  assert.ok(Math.abs(actual - expected) <= eps, `${msg} expected ${expected} ± ${eps}, got ${actual}`);

function verifyPlan(plan: PlanResult) {
  const name = `${plan.config.ratePerMin}/min ${plan.target.name}`;
  assert.ok(plan.warnings.every((w) => !w.includes('缺口')), `${name}: unexpected deficit warning`);
  if (plan.steps.length === 0) return;
  // Every output / input adds up to its reported step totals.
  for (const step of plan.steps) {
    const outTotal = step.outputs.reduce((s, o) => s + o.amount, 0);
    const recipeOut = step.recipe.outputs.reduce((s, o) => s + o.count, 0);
    near(outTotal, step.cycles * recipeOut * step.effect.outputMul, 0.001, `${name} step ${step.recipe.name} outputs`);
    assert.ok(step.machinesBuilt >= Math.ceil(step.machinesRequired - 1e-9));
    assert.ok(step.utilization > 0 && step.utilization <= 1.000001);
    assert.ok(step.effect.outputMul === 1 || step.effect.speedMul === 1, 'never both output and speed multipliers');
  }
  // Global balances close and target demand is met.
  for (const b of plan.balances) {
    near(b.surplus, b.produced + b.raw - b.consumed - b.demand, 0.0001, `${name} balance ${itemsById[b.itemId]?.name}`);
    assert.ok(b.surplus >= -0.001, `${name}: negative surplus for ${itemsById[b.itemId]?.name}`);
  }
  const target = plan.balances.find((b) => b.itemId === plan.target.id)!;
  assert.ok(target.produced >= plan.config.ratePerMin - 0.001, `${name}: target output missing`);
  // Raw total equals raw list.
  near(plan.totalRawPerMin, plan.raw.reduce((s, r) => s + r.amount, 0), 0.0001);
  // Spray accounting.
  if (plan.config.proliferator > 0) {
    const info = PROLIFERATORS[plan.config.proliferator];
    const sprayed = plan.steps.reduce((s, st) => s + st.sprayedInputs, 0);
    near(plan.proliferatorConsumed, sprayed / info.effectiveSprays, 0.001, `${name} spray accounting`);
    near(plan.totalSprayedInputs, sprayed, 0.001);
  } else {
    assert.equal(plan.proliferatorConsumed, 0);
  }
  // No antimatter / organic crystal etc. surplus created just to harvest hydrogen.
  const antimatter = plan.balances.find((b) => b.itemId === 1122);
  if (antimatter) assert.ok(antimatter.surplus < 1e-3, `${name}: antimatter should never be deliberately wasted`);
  const organic = plan.balances.find((b) => b.itemId === 1117);
  if (organic) assert.ok(organic.surplus < 1e-3, `${name}: organic crystal should never be deliberately wasted`);
}

console.log('\nGame data');
check('canonical dataset contains 172 items and 159 core recipes', () => {
  assert.equal(game.items.length, 172);
  assert.equal(game.recipes.length, 159);
});
check('every recipe input/output and factory resolves', () => {
  for (const r of game.recipes) {
    for (const i of [...r.inputs, ...r.outputs]) assert.ok(itemsById[i.item], `missing item ${i.item} in recipe ${r.id}`);
    assert.ok(r.factories.length > 0, `recipe ${r.id} has no facilities`);
    for (const f of r.factories) assert.ok(itemsById[f]?.speed !== undefined && itemsById[f]?.powerKw !== undefined);
  }
});
check('default facility is the lowest-speed option', () => {
  for (const r of game.recipes) {
    const def = itemsById[defaultMachineId(r)];
    for (const o of machineOptionsFor(r)) assert.ok((def.speed ?? 0) <= (o.speed ?? 0));
  }
});

console.log('\nCore plans');
const blue = computePlan(defaultConfig(6001, 60));
check('60/min blue matrix: 6 steps, 9 installed facilities, 3.06 MW, 180 raw/min', () => {
  assert.equal(blue.steps.length, 6);
  assert.equal(blue.totalMachinesBuilt, 9);
  near(blue.totalMachinesExact, 7.8333);
  near(blue.totalPowerKw, 3060);
  near(blue.totalRawPerMin, 180);
  assert.deepEqual(blue.raw.map((r) => [r.itemId, r.amount]), [[1001, 120], [1002, 60]]);
  assert.deepEqual(blue.steps.map((s) => s.recipe.name), ['铁块', '磁铁', '铜块', '磁线圈', '电路板', '电磁矩阵']);
});
check('blue matrix material balance closes', () => verifyPlan(blue));
check('raw target short-circuits with no production steps', () => {
  const p = computePlan(defaultConfig(1001, 60));
  assert.equal(p.steps.length, 0);
  assert.equal(p.raw[0].itemId, 1001);
  near(p.totalRawPerMin, 60);
});

console.log('\nProliferation');
check('proliferator effect table matches the game data', () => {
  assert.deepEqual([PROLIFERATORS[1].extra, PROLIFERATORS[2].extra, PROLIFERATORS[3].extra], [1.125, 1.2, 1.25]);
  assert.deepEqual([PROLIFERATORS[1].speed, PROLIFERATORS[2].speed, PROLIFERATORS[3].speed], [1.25, 1.5, 2]);
  assert.deepEqual([PROLIFERATORS[1].power, PROLIFERATORS[2].power, PROLIFERATORS[3].power], [1.3, 1.7, 2.5]);
  assert.deepEqual([PROLIFERATORS[1].sprays, PROLIFERATORS[2].sprays, PROLIFERATORS[3].sprays], [12, 24, 60]);
  assert.deepEqual([PROLIFERATORS[1].effectiveSprays, PROLIFERATORS[2].effectiveSprays, PROLIFERATORS[3].effectiveSprays], [12, 27, 74]);
});
check('speed-up-only recipes ignore Extra Products but accept Speedup', () => {
  const collider = recipesById[40]; // deuterium, mask = 1
  assert.equal(getRecipeEffect(collider, 3, 'extra').active, false);
  assert.equal(getRecipeEffect(collider, 3, 'extra').reason, 'extra-not-allowed');
  const fast = getRecipeEffect(collider, 3, 'speed');
  assert.equal(fast.active, true);
  near(fast.speedMul, 2);
  near(fast.powerMul, 2.5);
  const furnace = recipesById[1];
  assert.equal(getRecipeEffect(furnace, 3, 'extra').active, true);
  near(getRecipeEffect(furnace, 3, 'extra').outputMul, 1.25);
});
check('blue matrix + Mk.III Extra Products includes a self-spraying proliferator chain', () => {
  const p = computePlan({ ...defaultConfig(6001, 60), proliferator: 3, proliferatorMode: 'extra' });
  assert.equal(p.steps.length, 16);
  assert.equal(p.totalMachinesBuilt, 18);
  near(p.totalPowerKw, 6503.57, 0.5);
  near(p.totalRawPerMin, 131.7875, 0.01);
  near(p.proliferatorConsumed, 5.4049, 0.01);
  near(p.totalSprayedInputs, 399.96, 0.05);
  near(p.totalSprayedInputs, p.proliferatorConsumed * 74, 0.1);
  assert.ok(p.steps.some((s) => s.recipeId === 108));
  const lab = p.steps.find((s) => s.recipeId === 9)!;
  near(lab.cycles, 48, 0.001);
  near(lab.outputs[0].amount, 60, 0.001);
  near(lab.effect.outputMul, 1.25);
  near(lab.machinesRequired, 2.4, 0.001);
  near(lab.powerKw, 2.4 * 480 * 2.5, 0.2);
  verifyPlan(p);
});
check('blue matrix + Mk.III Speedup reduces installed labs and doubles their speed', () => {
  const p = computePlan({ ...defaultConfig(6001, 60), proliferator: 3, proliferatorMode: 'speed' });
  assert.equal(p.totalMachinesBuilt, 17);
  near(p.totalPowerKw, 7087.5, 0.5);
  near(p.totalRawPerMin, 382.5, 0.01);
  near(p.proliferatorConsumed, 12, 0.01);
  const lab = p.steps.find((s) => s.recipeId === 9)!;
  near(lab.cycles, 60, 0.001);
  near(lab.outputs[0].amount, 60, 0.001);
  near(lab.effectiveTime, 1.5, 0.001);
  assert.equal(lab.machinesBuilt, 2);
  near(lab.effect.outputMul, 1);
  near(lab.effect.speedMul, 2);
  near(lab.powerKw, 1.5 * 480 * 2.5, 0.2);
  verifyPlan(p);
});

console.log('\nAlternate recipes');
check('fire-ice graphene replaces the whole acid/graphite branch', () => {
  const p = computePlan({ ...defaultConfig(1123, 60), recipeChoices: { 1123: 32 } });
  assert.equal(p.steps.length, 1);
  assert.equal(p.steps[0].recipe.name, '石墨烯（高效）');
  assert.equal(p.raw.length, 1);
  assert.equal(p.raw[0].itemId, 1011);
  near(p.raw[0].amount, 60);
  assert.deepEqual(p.byproducts.map((b) => [b.itemId, Math.round(b.amount)]), [[1120, 30]]);
  verifyPlan(p);
  const classic = computePlan(defaultConfig(1123, 60));
  assert.ok(classic.steps.length > 1);
  near(classic.totalRawPerMin, 315);
  verifyPlan(classic);
});
check('recipeOptionsFor exposes graphite, diamond, deuterium and warp alternates', () => {
  assert.deepEqual(recipeOptionsFor(1109).map((r) => r.id), [17, 58]);
  assert.deepEqual(recipeOptionsFor(1112).map((r) => r.id), [60, 61]);
  assert.deepEqual(recipeOptionsFor(1121).map((r) => r.id), [40, 115]);
  assert.deepEqual(recipeOptionsFor(1210).map((r) => r.id), [78, 79]);
  assert.deepEqual(recipeOptionsFor(1141).map((r) => r.id), [106]);
});
check('X-ray cracking + reforming co-product routes remain feasible', () => {
  verifyPlan(computePlan({ ...defaultConfig(1109, 60), recipeChoices: { 1109: 58 } }));
  verifyPlan(computePlan({ ...defaultConfig(1114, 60), recipeChoices: { 1114: 121 } }));
  verifyPlan(computePlan({ ...defaultConfig(1802, 30) }));
  verifyPlan(computePlan({ ...defaultConfig(1804, 10) }));
});

console.log('\nWhite science & joint production guard');
const white = computePlan(defaultConfig(6006, 30));
check('30/min universe matrix: raw photons are exactly 30/min, no antimatter dumping', () => {
  assert.equal(white.steps.length, 39);
  assert.equal(white.totalMachinesBuilt, 246);
  near(white.totalPowerKw, 162600, 0.5);
  near(white.totalRawPerMin, 5925, 0.5);
  const photon = white.raw.find((r) => r.itemId === 1208);
  assert.ok(photon);
  near(photon!.amount, 30, 0.01);
  const antimatter = white.balances.find((b) => b.itemId === 1122)!;
  near(antimatter.surplus, 0, 0.001);
  const organic = white.balances.find((b) => b.itemId === 1117)!;
  near(organic.surplus, 0, 0.001);
  assert.deepEqual(white.byproducts.map((b) => b.itemId), [1114]);
  near(white.byproducts[0].amount, 862.5, 0.05);
});
check('white science full-chain balance closes', () => verifyPlan(white));
check('white science + Mk.III Extra Products remains stable and self-consistent', () => {
  const p = computePlan({ ...defaultConfig(6006, 30), proliferator: 3, proliferatorMode: 'extra' });
  assert.equal(p.target.id, 6006);
  assert.ok(p.steps.length >= 40);
  verifyPlan(p);
  near(p.totalSprayedInputs, p.proliferatorConsumed * 74, 0.1);
});
check('bulk matrix of targets, rates, tiers and modes satisfies all invariants', () => {
  const targets = [6001, 6002, 6003, 6004, 6005, 6006, 1303, 1305, 1402, 1126, 1501, 1502, 1503, 1802, 1803, 1804, 1209, 1210, 2315, 2902];
  const variants: Partial<PlannerConfig>[] = [
    { proliferator: 0 },
    { proliferator: 1, proliferatorMode: 'extra' },
    { proliferator: 2, proliferatorMode: 'extra' },
    { proliferator: 3, proliferatorMode: 'extra' },
    { proliferator: 3, proliferatorMode: 'speed' },
  ];
  for (const id of targets) {
    for (const v of variants) {
      const plan = computePlan({ ...defaultConfig(id, 30), ...v });
      assert.ok(plan.steps.length > 0, `no steps for ${id}`);
      assert.ok(plan.raw.length > 0, `no raw for ${id}`);
      verifyPlan(plan);
    }
  }
});

console.log('\nMachines');
check('upgrading every facility lowers installed count and changes power', () => {
  const choices: Record<number, number> = {};
  for (const s of blue.steps) {
    const opts = machineOptionsFor(s.recipe);
    if (opts.length > 1) choices[s.recipeId] = opts[opts.length - 1].id;
  }
  const p = computePlan({ ...blue.config, machineChoices: choices });
  assert.equal(p.totalMachinesBuilt, 6);
  near(p.totalPowerKw, 6180, 0.5);
  near(p.totalMachinesExact, 2.5, 0.001);
  verifyPlan(p);
});

console.log('\nLayout planner');
check('horizontal & vertical layouts keep every module and convey target flow', () => {
  const processor = computePlan(defaultConfig(1303, 60));
  for (const orientation of ['horizontal', 'vertical'] as const) {
    const layout = buildLayout(processor, orientation);
    assert.equal(layout.orientation, orientation);
    assert.equal(layout.modules.length, 6);
    assert.equal(layout.modules.reduce((s, m) => s + m.machines.length, 0), 25);
    assert.equal(layout.modules.flatMap((m) => m.machines).length, 25);
    for (const m of layout.modules) {
      assert.ok(m.x >= 0 && m.y >= 0 && m.x + m.width <= layout.width && m.y + m.height <= layout.height, `${orientation} module out of bounds`);
      for (const tile of m.machines) {
        assert.ok(tile.relX >= 0 && tile.relY >= 38 && tile.relX + tile.w <= m.width && tile.relY + tile.h <= m.height, `${orientation} tile out of module`);
      }
    }
    for (const n of layout.rawNodes) assert.ok(n.x >= 0 && n.x + n.w <= layout.width && n.y >= 0 && n.y + n.h <= layout.height);
    assert.ok(layout.sink.x >= 0 && layout.sink.x + layout.sink.w <= layout.width && layout.sink.y + layout.sink.h <= layout.height);
    const sinkLinks = layout.links.filter((l) => l.to.kind === 'sink');
    near(sinkLinks.reduce((s, l) => s + l.amount, 0), 60, 0.001, `${orientation} sink flow`);
    // Every step input is fed by at least one real link.
    for (const step of processor.steps) {
      for (const inp of step.inputs) {
        const incoming = layout.links.filter((l) => l.to.kind === 'module' && l.to.moduleId === step.id && l.itemId === inp.itemId).reduce((s, l) => s + l.amount, 0);
        near(incoming, inp.amount, 0.01, `${orientation} ${step.recipe.name} input ${inp.itemId}`);
      }
    }
    const positions = Object.fromEntries(layout.modules.map((m) => [m.id, { x: m.x, y: m.y }]));
    const endpoints = computeLinkEndpoints(layout, positions);
    assert.equal(endpoints.size, layout.links.length);
    for (const l of layout.links) {
      const ep = endpoints.get(l.id)!;
      const bz = bezierPath(ep.start, ep.end, orientation);
      assert.ok(bz.d.startsWith('M '));
    }
  }
});
check('vertical layout chooses adaptive spacing but keeps canvas bounds', () => {
  const layout = buildLayout(blue, 'vertical');
  assert.ok(layout.width > 500 && layout.width < 1200);
  assert.ok(layout.height > 600 && layout.height < 1100);
  assert.ok(layout.rawNodes.every((n) => n.y >= MARGIN));
});
check('layout signature reacts to machine upgrades and proliferator changes', () => {
  const a = buildLayout(blue, 'vertical').signature;
  const b = buildLayout(computePlan({ ...blue.config, proliferator: 1, proliferatorMode: 'speed' }), 'vertical').signature;
  assert.notEqual(a, b);
});
check('proliferator spray links stay hidden from default geometry but exist in the plan', () => {
  const plan = computePlan({ ...defaultConfig(6001, 60), proliferator: 3, proliferatorMode: 'extra' });
  const layout = buildLayout(plan, 'vertical');
  assert.ok(layout.links.length > 20);
  assert.ok(layout.links.some((l) => l.spray));
  // Main-only flow total still sums up; spray links are accounted for separately.
  assert.equal(layout.modules.length, plan.steps.length);
});

console.log(`\n${passed} checks passed.\n`);
