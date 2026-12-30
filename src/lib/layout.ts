import {
  PROLIFERATORS,
  RAW_ITEMS,
  isRaw,
  itemsById,
  recipesById,
  type Flow,
  type PlanResult,
  type Step,
} from './engine';

/* ------------------------------------------------------------------ */
/*  Geometry constants (world units == CSS px at zoom 1)               */
/* ------------------------------------------------------------------ */

export const GRID = 22;
export const TILE_GAP = 12;
export const MODULE_HEADER = 38;
export const MODULE_PAD = 16;
export const COL_GAP = 74;
export const ROW_GAP = 64;
export const MARGIN = 24;
export const RAW_W = 148;
export const RAW_H = 54;
export const RAW_GAP = 14;
export const RAW_RAIL_GAP = 38;
export const SINK_W = 164;
export const SINK_H = 68;
export const MAX_MACHINE_COLS = 8;
const V_MODULE_GAP = 40;
const V_ROW_GAP = 68;
const RAW_TOP_STRIP = 24;
const RAW_TO_FIRST_ROW = 50;
const LAST_ROW_TO_SINK = 44;

export type Accent = { main: string; rgb: string; label: string };

export const RECIPE_ACCENTS: Record<number, Accent> = {
  1: { main: '#ffb454', rgb: '255, 180, 84', label: '熔炼' },
  2: { main: '#7ee0a3', rgb: '126, 224, 163', label: '化工' },
  3: { main: '#ff8a6b', rgb: '255, 138, 107', label: '精炼' },
  4: { main: '#6fb6ff', rgb: '111, 182, 255', label: '制造' },
  5: { main: '#b79bff', rgb: '183, 155, 255', label: '对撞' },
  8: { main: '#ff9f6b', rgb: '255, 159, 107', label: '分馏' },
  15: { main: '#f690c2', rgb: '246, 144, 194', label: '研究' },
};

export function accentForStep(step: Pick<Step, 'recipe'>): Accent {
  return RECIPE_ACCENTS[step.recipe.type] ?? RECIPE_ACCENTS[4];
}

export type Footprint = { w: number; h: number };

export function footprintForMachine(machineId: number): Footprint {
  switch (machineId) {
    case 2302:
    case 2315:
    case 2319:
      return { w: 2 * GRID, h: 2 * GRID };
    case 2310:
      return { w: 4 * GRID, h: 4 * GRID };
    case 2314:
      return { w: 3 * GRID, h: 3 * GRID };
    default:
      return { w: 3 * GRID, h: 3 * GRID };
  }
}

/* ------------------------------------------------------------------ */
/*  Types                                                              */
/* ------------------------------------------------------------------ */

export interface LayoutMachine {
  id: string;
  moduleId: string;
  recipeId: number;
  index: number;
  /** top-left relative to the module */
  relX: number;
  relY: number;
  w: number;
  h: number;
}

export interface LayoutModule {
  id: string;
  recipeId: number;
  step: Step;
  title: string;
  subtitle: string;
  accent: Accent;
  /** initial top-left in world coordinates */
  x: number;
  y: number;
  width: number;
  height: number;
  cols: number;
  rows: number;
  machines: LayoutMachine[];
  layer: number;
}

export interface LayoutRawNode {
  itemId: number;
  amount: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayoutSink {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type LinkEnd =
  | { kind: 'raw'; itemId: number }
  | { kind: 'module'; moduleId: string }
  | { kind: 'sink' };

export interface LayoutLink {
  id: string;
  itemId: number;
  amount: number;
  from: LinkEnd;
  to: LinkEnd;
  /** 'spray' links feed the proliferator sprayers rather than a recipe input slot */
  spray?: boolean;
}

export interface LayoutPlan {
  modules: LayoutModule[];
  rawNodes: LayoutRawNode[];
  sink: LayoutSink;
  links: LayoutLink[];
  width: number;
  height: number;
  layerCount: number;
  signature: string;
  orientation: LayoutOrientation;
}

export type LayoutOrientation = 'horizontal' | 'vertical';

/* ------------------------------------------------------------------ */
/*  Transport plan: assign every unit of supply to a real consumer     */
/* ------------------------------------------------------------------ */

interface SupplyEvent {
  from: LinkEnd;
  amount: number;
  order: number;
}
interface DemandEvent {
  to: LinkEnd;
  amount: number;
  order: number;
  spray?: boolean;
}

function buildLinks(plan: PlanResult): LayoutLink[] {
  const links: LayoutLink[] = [];
  const tier = plan.config.proliferator;
  const prolifItem = tier > 0 ? PROLIFERATORS[tier].itemId : null;
  const sprays = tier > 0 ? PROLIFERATORS[tier].sprays : 1;

  const itemIds = new Set<number>();
  for (const s of plan.steps) {
    for (const o of s.outputs) itemIds.add(o.itemId);
    for (const i of s.inputs) itemIds.add(i.itemId);
  }
  for (const r of plan.raw) itemIds.add(r.itemId);
  itemIds.add(plan.target.id);
  if (prolifItem) itemIds.add(prolifItem);

  for (const itemId of itemIds) {
    const supplies: SupplyEvent[] = [];
    const demands: DemandEvent[] = [];

    const raw = plan.raw.find((r) => r.itemId === itemId);
    if (raw && raw.amount > 1e-7) supplies.push({ from: { kind: 'raw', itemId }, amount: raw.amount, order: -1 });

    plan.steps.forEach((s, index) => {
      for (const o of s.outputs) {
        if (o.itemId === itemId && o.amount > 1e-7) {
          supplies.push({ from: { kind: 'module', moduleId: s.id }, amount: o.amount, order: index });
        }
      }
    });
    if (supplies.length === 0) continue;

    plan.steps.forEach((s, index) => {
      for (const i of s.inputs) {
        if (i.itemId === itemId && i.amount > 1e-7) {
          demands.push({ to: { kind: 'module', moduleId: s.id }, amount: i.amount, order: index });
        }
      }
      if (prolifItem === itemId && s.sprayedInputs > 1e-7) {
        const amount = s.sprayedInputs / sprays;
        if (amount > 1e-7) {
          demands.push({ to: { kind: 'module', moduleId: s.id }, amount, order: 1000 + index, spray: true });
        }
      }
    });

    if (itemId === plan.target.id) {
      demands.push({ to: { kind: 'sink' }, amount: plan.config.ratePerMin, order: 5000 });
    }

    // Stable, intuitive assignment: raw supply first, then process outputs in pipeline order.
    supplies.sort((a, b) => a.order - b.order);
    demands.sort((a, b) => a.order - b.order);
    const demandLeft = demands.map((d) => d.amount);

    for (const supply of supplies) {
      let left = supply.amount;
      for (let di = 0; di < demands.length && left > 1e-7; di++) {
        if (demandLeft[di] <= 1e-7) continue;
        const take = Math.min(left, demandLeft[di]);
        demandLeft[di] -= take;
        left -= take;
        const d = demands[di];
        links.push({
          id: `${itemId}|${endKey(supply.from)}>${endKey(d.to)}${d.spray ? '|spray' : ''}`,
          itemId,
          amount: take,
          from: supply.from,
          to: d.to,
          spray: d.spray,
        });
      }
      // Leftover = surplus by-product; the summary panel reports it, the canvas leaves it off the belts.
    }
  }
  return links;
}

function endKey(e: LinkEnd): string {
  if (e.kind === 'raw') return `raw${e.itemId}`;
  if (e.kind === 'sink') return 'sink';
  return e.moduleId;
}

/* ------------------------------------------------------------------ */
/*  Layered auto-layout                                                */
/* ------------------------------------------------------------------ */

function moduleMeta(step: Step): { title: string; subtitle: string } {
  const primary = itemsById[step.primaryItemId];
  const outputs = step.outputs.map((o) => itemsById[o.itemId]?.name).filter(Boolean);
  return {
    title: step.recipe.name,
    subtitle: outputs.length > 1 ? outputs.join(' + ') : step.recipe.name === primary?.name ? step.machine.name : `主产物 ${primary?.name ?? ''}`,
  };
}

export function buildLayout(plan: PlanResult, orientation: LayoutOrientation = 'horizontal'): LayoutPlan {
  const steps = plan.steps;
  const signature = steps.map((s) => `${s.recipeId}:${s.machinesBuilt}:${s.machineId}`).join('|') + `|${plan.config.proliferator}|${orientation}`;

  if (steps.length === 0) {
    return {
      modules: [],
      rawNodes: [],
      sink: { x: 0, y: 0, w: SINK_W, h: SINK_H },
      links: [],
      width: 800,
      height: 420,
      layerCount: 0,
      signature: `${signature}|empty`,
      orientation,
    };
  }

  const links = buildLinks(plan);

  /* ---------------- create modules & machine tiles ---------------- */
  const modules: LayoutModule[] = steps.map((step) => {
    const foot = footprintForMachine(step.machineId);
    const count = Math.max(1, step.machinesBuilt);
    const cols = Math.max(1, Math.min(count, MAX_MACHINE_COLS, Math.ceil(Math.sqrt(count * 1.75))));
    const rows = Math.ceil(count / cols);
    const meta = moduleMeta(step);
    const bodyW = MODULE_PAD * 2 + cols * foot.w + (cols - 1) * TILE_GAP;
    const titleWidth = [...meta.title].reduce((sum, ch) => sum + (/[\u4e00-\u9fff]/.test(ch) ? 12.3 : 7.2), 0);
    const headerMinW = Math.max(114, titleWidth + 92);
    const width = Math.max(bodyW, headerMinW);
    const height = MODULE_HEADER + MODULE_PAD + rows * foot.h + (rows - 1) * TILE_GAP + MODULE_PAD;
    const bodyInnerW = cols * foot.w + (cols - 1) * TILE_GAP;
    const bodyOffsetX = (width - bodyInnerW) / 2;
    const machines: LayoutMachine[] = [];
    for (let i = 0; i < count; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      machines.push({
        id: `${step.id}:m${i}`,
        moduleId: step.id,
        recipeId: step.recipeId,
        index: i,
        relX: bodyOffsetX + col * (foot.w + TILE_GAP),
        relY: MODULE_HEADER + MODULE_PAD + row * (foot.h + TILE_GAP),
        w: foot.w,
        h: foot.h,
      });
    }
    return {
      id: step.id,
      recipeId: step.recipeId,
      step,
      title: meta.title,
      subtitle: meta.subtitle,
      accent: accentForStep(step),
      x: 0,
      y: 0,
      width,
      height,
      cols,
      rows,
      machines,
      layer: 0,
    };
  });

  const byId = new Map(modules.map((m) => [m.id, m]));

  /* ---------------- graph layers via Kahn ------------------------- */
  // Proliferator production is a support loop: Mk.III sprays the very factories
  // that build Mk.III. For the floor plan we break that feedback and park the
  // three sprayer factories in a dedicated auxiliary column on the far left.
  const targetIsProlif = [1141, 1142, 1143].includes(plan.target.id);
  const auxRecipeIds = targetIsProlif ? new Set<number>() : new Set([106, 107, 108]);
  const isAux = (m: LayoutModule) => auxRecipeIds.has(m.recipeId);
  const hasAux = modules.some(isAux);
  const edges = new Map<string, Set<string>>();
  const indegree = new Map<string, number>();
  for (const m of modules) {
    edges.set(m.id, new Set());
    indegree.set(m.id, 0);
  }
  for (const link of links) {
    if (link.spray) continue;
    if (link.from.kind === 'module' && link.to.kind === 'module' && link.from.moduleId !== link.to.moduleId) {
      const from = byId.get(link.from.moduleId);
      const to = byId.get(link.to.moduleId);
      if (!from || !to || isAux(from) || isAux(to)) continue;
      const outs = edges.get(link.from.moduleId);
      if (outs && !outs.has(link.to.moduleId)) {
        outs.add(link.to.moduleId);
        indegree.set(link.to.moduleId, (indegree.get(link.to.moduleId) ?? 0) + 1);
      }
    }
  }
  const queue = modules.filter((m) => !isAux(m) && (indegree.get(m.id) ?? 0) === 0).map((m) => m.id);
  const layerMap = new Map<string, number>(queue.map((id) => [id, 0]));
  let processed = 0;
  while (queue.length) {
    const id = queue.shift()!;
    processed++;
    const base = layerMap.get(id) ?? 0;
    for (const next of edges.get(id) ?? []) {
      layerMap.set(next, Math.max(layerMap.get(next) ?? 0, base + 1));
      const deg = (indegree.get(next) ?? 0) - 1;
      indegree.set(next, deg);
      if (deg === 0) queue.push(next);
    }
  }
  // Cycle fallback (rare): place remaining modules after everything else.
  const mainModules = modules.filter((m) => !isAux(m));
  if (processed < mainModules.length) {
    let maxLayer = Math.max(0, ...layerMap.values());
    for (const m of mainModules) {
      if (!layerMap.has(m.id)) layerMap.set(m.id, ++maxLayer);
    }
  }
  const shift = hasAux ? 1 : 0;
  for (const m of modules) {
    m.layer = isAux(m) ? 0 : (layerMap.get(m.id) ?? 0) + shift;
  }

  const layerCount = Math.max(...modules.map((m) => m.layer)) + 1;
  const layers: LayoutModule[][] = Array.from({ length: layerCount }, () => []);
  for (const m of modules) layers[m.layer].push(m);
  for (const layer of layers) layer.sort((a, b) => a.recipeId - b.recipeId);

  /* ---------------- order layers by barycenter -------------------- */
  const parents = new Map<string, Set<string>>();
  for (const m of modules) parents.set(m.id, new Set());
  for (const link of links) {
    if (link.spray) continue;
    if (link.from.kind === 'module' && link.to.kind === 'module' && link.from.moduleId !== link.to.moduleId) {
      parents.get(link.to.moduleId)?.add(link.from.moduleId);
    }
  }
  const relCenter = new Map<string, number>();
  const vertical = orientation === 'vertical';
  const layoutRelative = () => {
    for (let l = 0; l < layerCount; l++) {
      if (l > 0) {
        layers[l].sort((a, b) => {
          const bary = (m: LayoutModule) => {
            const ps = [...(parents.get(m.id) ?? [])].map((id) => relCenter.get(id)).filter((v): v is number => v !== undefined);
            return ps.length ? ps.reduce((s, v) => s + v, 0) / ps.length : a.layer * 1000 + a.recipeId;
          };
          return bary(a) - bary(b) || a.step.recipeId - b.step.recipeId;
        });
      }
      let cursor = 0;
      for (const m of layers[l]) {
        if (vertical) {
          relCenter.set(m.id, cursor + m.width / 2);
          cursor += m.width + V_MODULE_GAP;
        } else {
          relCenter.set(m.id, cursor + m.height / 2);
          cursor += m.height + ROW_GAP;
        }
      }
    }
  };
  layoutRelative();
  // One more pass to account for cross-layer edges.
  relCenter.clear();
  layers.forEach((layer) => layer.sort((a, b) => a.recipeId - b.recipeId));
  layoutRelative();

  const targetModules = links
    .filter((l) => l.to.kind === 'sink' && l.from.kind === 'module')
    .map((l) => byId.get((l.from as { kind: 'module'; moduleId: string }).moduleId))
    .filter((m): m is LayoutModule => !!m);

  const rawNodes: LayoutRawNode[] = [];
  let sink: LayoutSink;
  let width: number;
  let height: number;
  const rawCount = plan.raw.length;
  const rawSorted = [...plan.raw].sort((a, b) => b.amount - a.amount);

  if (vertical) {
    /* ---------------- vertical: layers become rows ---------------- */
    const rowBaseWidths = layers.map((layer) => layer.reduce((s, m) => s + m.width, 0));
    const rowHeights = layers.map((layer) => Math.max(...layer.map((m) => m.height)));
    const maxModulesInRow = Math.max(1, ...layers.map((layer) => layer.length));
    const maxRowWAtBaseGap = Math.max(...rowBaseWidths.map((w, i) => w + Math.max(0, layers[i].length - 1) * V_MODULE_GAP));
    const rawRowW = rawCount > 0 ? rawCount * RAW_W + (rawCount - 1) * RAW_GAP : 0;
    const rawY = MARGIN + RAW_TOP_STRIP;
    const rowStartY = rawY + RAW_H + RAW_TO_FIRST_ROW;
    const totalRowsH = rowHeights.reduce((s, h) => s + h, 0) + Math.max(0, layerCount - 1) * V_ROW_GAP;
    const lastBottom = rowStartY + totalRowsH;
    height = lastBottom + LAST_ROW_TO_SINK + SINK_H + MARGIN;

    // When height is the limiting dimension, spend the unused horizontal room on
    // wider gaps between modules instead of leaving empty margins on both sides.
    const baseInnerW = Math.max(maxRowWAtBaseGap, rawRowW);
    const baseWidth = baseInnerW + MARGIN * 2;
    const fitHeightZoom = 717 / height;
    const maxWidthAtHeight = 770 / fitHeightZoom;
    const spare = maxWidthAtHeight - baseWidth;
    const extraGap = maxModulesInRow > 1 && spare > 0 ? Math.min(90, spare / (maxModulesInRow - 1)) : 0;
    const hGap = V_MODULE_GAP + extraGap;
    const rowWidths = rowBaseWidths.map((w, i) => w + Math.max(0, layers[i].length - 1) * hGap);
    const maxRowW = Math.max(...rowWidths);
    const innerW = Math.max(maxRowW, rawRowW);
    width = innerW + MARGIN * 2;

    let rowY = rowStartY;
    for (let l = 0; l < layerCount; l++) {
      const layer = layers[l];
      const rowW = rowWidths[l];
      const rowH = rowHeights[l];
      let x = MARGIN + (innerW - rowW) / 2;
      for (const m of layer) {
        m.x = x;
        m.y = rowY + (rowH - m.height) / 2;
        x += m.width + hGap;
      }
      rowY += rowH + V_ROW_GAP;
    }
    const targetCenterX = targetModules.length ? targetModules.reduce((s, m) => s + m.x + m.width / 2, 0) / targetModules.length : MARGIN + innerW / 2;
    sink = {
      x: Math.min(Math.max(targetCenterX - SINK_W / 2, MARGIN), width - MARGIN - SINK_W),
      y: lastBottom + LAST_ROW_TO_SINK,
      w: SINK_W,
      h: SINK_H,
    };
    const rawRowX = MARGIN + (innerW - rawRowW) / 2;
    const rawMeta = rawSorted.map((r, index) => {
      const consumers = links
        .filter((l) => l.from.kind === 'raw' && l.from.itemId === r.itemId && l.to.kind === 'module')
        .map((l) => byId.get((l.to as { kind: 'module'; moduleId: string }).moduleId))
        .filter((m): m is LayoutModule => !!m);
      const avgX = consumers.length ? consumers.reduce((s, m) => s + m.x + m.width / 2, 0) / consumers.length : width / 2;
      return { r, index, target: avgX };
    });
    rawMeta.sort((a, b) => a.target - b.target || a.index - b.index);
    rawMeta.forEach((meta, idx) => {
      rawNodes.push({
        itemId: meta.r.itemId,
        amount: meta.r.amount,
        x: rawRowX + idx * (RAW_W + RAW_GAP),
        y: rawY,
        w: RAW_W,
        h: RAW_H,
      });
    });
    rawNodes.sort((a, b) => a.x - b.x);
  } else {
    /* ---------------- horizontal: layers become columns ----------- */
    const startX = MARGIN + RAW_W + RAW_RAIL_GAP;
    let maxH = 0;
    layers.forEach((layer) => {
      const total = layer.reduce((s, m) => s + m.height, 0) + Math.max(0, layer.length - 1) * ROW_GAP;
      maxH = Math.max(maxH, total);
    });
    const rawNeed = rawCount > 0 ? rawCount * RAW_H + (rawCount - 1) * RAW_GAP : 0;
    height = Math.max(maxH, rawNeed) + MARGIN * 2;
    const moduleTop = MARGIN + (height - MARGIN * 2 - maxH) / 2;

    let colX = startX;
    for (let l = 0; l < layerCount; l++) {
      const layer = layers[l];
      const colW = Math.max(...layer.map((m) => m.width));
      const total = layer.reduce((s, m) => s + m.height, 0) + Math.max(0, layer.length - 1) * ROW_GAP;
      let y = moduleTop + (maxH - total) / 2;
      for (const m of layer) {
        m.x = colX + (colW - m.width) / 2;
        m.y = y;
        y += m.height + ROW_GAP;
      }
      colX += colW + COL_GAP;
    }

    /* raw feed rail */
    const rawMeta = rawSorted.map((r, index) => {
      const consumers = links
        .filter((l) => l.from.kind === 'raw' && l.from.itemId === r.itemId && l.to.kind === 'module')
        .map((l) => byId.get((l.to as { kind: 'module'; moduleId: string }).moduleId))
        .filter((m): m is LayoutModule => !!m);
      const avgCenter = consumers.length
        ? consumers.reduce((s, m) => s + m.y + m.height / 2, 0) / consumers.length
        : height / 2;
      return { r, index, target: avgCenter - RAW_H / 2 };
    });
    rawMeta.sort((a, b) => a.target - b.target || a.index - b.index);
    let rawCursor = MARGIN;
    for (const meta of rawMeta) {
      const y = Math.min(Math.max(meta.target, rawCursor), height - MARGIN - RAW_H);
      rawNodes.push({ itemId: meta.r.itemId, amount: meta.r.amount, x: MARGIN, y, w: RAW_W, h: RAW_H });
      rawCursor = y + RAW_H + RAW_GAP;
    }
    // Bottom-up pass so nodes never spill outside the canvas.
    for (let i = rawNodes.length - 2; i >= 0; i--) {
      const limit = rawNodes[i + 1].y - RAW_GAP - RAW_H;
      if (rawNodes[i].y > limit) rawNodes[i].y = limit;
    }
    rawNodes.sort((a, b) => a.y - b.y);

    /* sink node */
    const sinkX = colX - COL_GAP + 28;
    const sinkCenter = targetModules.length
      ? targetModules.reduce((s, m) => s + m.y + m.height / 2, 0) / targetModules.length
      : height / 2;
    sink = {
      x: sinkX,
      y: Math.min(Math.max(sinkCenter - SINK_H / 2, MARGIN), height - MARGIN - SINK_H),
      w: SINK_W,
      h: SINK_H,
    };
    width = sinkX + SINK_W + MARGIN;
  }

  return {
    modules,
    rawNodes,
    sink,
    links,
    width,
    height,
    layerCount,
    signature,
    orientation,
  };
}

/* ------------------------------------------------------------------ */
/*  Link geometry                                                      */
/* ------------------------------------------------------------------ */

export type Point = { x: number; y: number };

export function rawNodeById(layout: LayoutPlan, itemId: number): LayoutRawNode | undefined {
  return layout.rawNodes.find((n) => n.itemId === itemId);
}

/** Compute start/end ports with light spacing so parallel belts stay readable. */
export function computeLinkEndpoints(layout: LayoutPlan, positions: Record<string, Point>): Map<string, { start: Point; end: Point }> {
  const result = new Map<string, { start: Point; end: Point }>();
  const byId = new Map(layout.modules.map((m) => [m.id, m]));
  const pos = (id: string): Point => positions[id] ?? { x: byId.get(id)?.x ?? 0, y: byId.get(id)?.y ?? 0 };
  const vertical = layout.orientation === 'vertical';

  const srcGroups = new Map<string, LayoutLink[]>();
  const dstGroups = new Map<string, LayoutLink[]>();
  for (const l of layout.links) {
    const fk = endKey(l.from);
    const tk = endKey(l.to);
    if (!srcGroups.has(fk)) srcGroups.set(fk, []);
    srcGroups.get(fk)!.push(l);
    if (!dstGroups.has(tk)) dstGroups.set(tk, []);
    dstGroups.get(tk)!.push(l);
  }

  const startBase = (l: LayoutLink): Point => {
    if (l.from.kind === 'raw') {
      const n = rawNodeById(layout, l.from.itemId);
      if (!n) return { x: 0, y: 0 };
      return vertical ? { x: n.x + n.w / 2, y: n.y + n.h } : { x: n.x + n.w, y: n.y + n.h / 2 };
    }
    if (l.from.kind === 'module') {
      const m = byId.get(l.from.moduleId);
      const p = pos(l.from.moduleId);
      if (!m) return { x: 0, y: 0 };
      return vertical
        ? { x: p.x + m.width / 2, y: p.y + m.height }
        : { x: p.x + m.width, y: p.y + MODULE_HEADER + (m.height - MODULE_HEADER) / 2 + 12 };
    }
    return { x: 0, y: 0 };
  };
  const endBase = (l: LayoutLink): Point => {
    if (l.to.kind === 'sink') {
      const s = layout.sink;
      return vertical ? { x: s.x + s.w / 2, y: s.y } : { x: s.x, y: s.y + s.h / 2 };
    }
    if (l.to.kind === 'module') {
      const m = byId.get(l.to.moduleId);
      const p = pos(l.to.moduleId);
      if (!m) return { x: 0, y: 0 };
      return vertical
        ? { x: p.x + m.width / 2, y: p.y }
        : { x: p.x, y: p.y + MODULE_HEADER + (m.height - MODULE_HEADER) / 2 + 12 };
    }
    return { x: 0, y: 0 };
  };

  for (const l of layout.links) {
    const s = startBase(l);
    const e = endBase(l);
    const sg = srcGroups.get(endKey(l.from)) ?? [];
    const dg = dstGroups.get(endKey(l.to)) ?? [];
    // Spread by destination order for tidier fan-outs.
    if (vertical) {
      sg.sort((a, b) => endBase(a).x - endBase(b).x);
      dg.sort((a, b) => startBase(a).x - startBase(b).x);
    } else {
      sg.sort((a, b) => endBase(a).y - endBase(b).y);
      dg.sort((a, b) => startBase(a).y - startBase(b).y);
    }
    const si = sg.findIndex((x) => x.id === l.id);
    const di = dg.findIndex((x) => x.id === l.id);
    const sMax = vertical ? (l.from.kind === 'raw' ? 36 : 34) : l.from.kind === 'raw' ? 24 : 28;
    const eMax = vertical ? (l.to.kind === 'sink' ? 34 : 36) : l.to.kind === 'sink' ? 28 : 30;
    const sOff = sg.length > 1 ? (si / (sg.length - 1) - 0.5) * sMax : 0;
    const eOff = dg.length > 1 ? (di / (dg.length - 1) - 0.5) * eMax : 0;
    result.set(
      l.id,
      vertical
        ? { start: { x: s.x + sOff, y: s.y }, end: { x: e.x + eOff, y: e.y } }
        : { start: { x: s.x, y: s.y + sOff }, end: { x: e.x, y: e.y + eOff } },
    );
  }
  return result;
}

export function bezierPath(start: Point, end: Point, orientation: LayoutOrientation = 'horizontal'): { d: string; c1: Point; c2: Point } {
  if (orientation === 'vertical') {
    const dy = end.y - start.y;
    if (dy >= 36) {
      const bend = Math.max(30, dy * 0.42);
      const c1 = { x: start.x, y: start.y + bend };
      const c2 = { x: end.x, y: end.y - bend };
      return { d: `M ${start.x} ${start.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`, c1, c2 };
    }
    // Same row or backwards: route a gentle arc out to the side.
    const bow = Math.max(58, Math.abs(dy) * 0.2 + 56);
    const c1 = { x: start.x - 32, y: start.y + bow };
    const c2 = { x: end.x + 32, y: end.y - bow };
    return { d: `M ${start.x} ${start.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`, c1, c2 };
  }
  const dx = end.x - start.x;
  if (dx >= 40) {
    const bend = Math.max(34, dx * 0.42);
    const c1 = { x: start.x + bend, y: start.y };
    const c2 = { x: end.x - bend, y: end.y };
    return { d: `M ${start.x} ${start.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`, c1, c2 };
  }
  // Same column or backwards: route a gentle arc outside the modules.
  const bow = Math.max(70, Math.abs(dx) * 0.2 + 64);
  const c1 = { x: start.x + bow, y: start.y - 26 };
  const c2 = { x: end.x - bow, y: end.y + 26 };
  return { d: `M ${start.x} ${start.y} C ${c1.x} ${c1.y}, ${c2.x} ${c2.y}, ${end.x} ${end.y}`, c1, c2 };
}

export function cubicPoint(t: number, p0: Point, p1: Point, p2: Point, p3: Point): Point {
  const u = 1 - t;
  return {
    x: u * u * u * p0.x + 3 * u * u * t * p1.x + 3 * u * t * t * p2.x + t * t * t * p3.x,
    y: u * u * u * p0.y + 3 * u * u * t * p1.y + 3 * u * t * t * p2.y + t * t * t * p3.y,
  };
}

/* ------------------------------------------------------------------ */
/*  Display colours                                                    */
/* ------------------------------------------------------------------ */

const ITEM_COLOR_OVERRIDE: Record<number, string> = {
  1001: '#a9bdd6',
  1002: '#ff9a62',
  1003: '#b3c7d9',
  1004: '#74d9ea',
  1005: '#b3aa98',
  1006: '#8796ad',
  1007: '#a58bff',
  1008: '#a58bff',
  1000: '#4cc3ff',
  1011: '#7be4c5',
  1014: '#ffd166',
  1015: '#ff92b3',
  1016: '#c7a4ff',
  1120: '#ff8fc7',
  1123: '#71e0d1',
  1124: '#79a8ff',
  1126: '#ffcf70',
  1303: '#6fd8ff',
  1305: '#f8a5ff',
  1402: '#82e6bd',
  6001: '#5ea7ff',
  6006: '#ffe7a8',
};

const PALETTE = ['#5eead4', '#6fb6ff', '#ffb454', '#ff8a6b', '#b79bff', '#7ee0a3', '#f690c2', '#facc15', '#7dd3fc', '#fb7185', '#a3e635', '#c4b5fd'];

export function itemColor(itemId: number): string {
  if (ITEM_COLOR_OVERRIDE[itemId]) return ITEM_COLOR_OVERRIDE[itemId];
  if (itemId >= 6001 && itemId <= 6006) {
    return ['#5ea7ff', '#ff6b7a', '#ffd166', '#b58cff', '#6ee7b7', '#ffe7a8'][itemId - 6001];
  }
  return PALETTE[(itemId * 7 + 3) % PALETTE.length];
}

export function flowTotal(flows: Flow[]): number {
  return flows.reduce((s, f) => s + f.amount, 0);
}

export function isProlifItem(itemId: number): boolean {
  return itemId === 1141 || itemId === 1142 || itemId === 1143;
}

export { RAW_ITEMS, isRaw, itemsById, recipesById };
