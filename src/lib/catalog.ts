import {
  DEFAULT_RECIPE_FOR_ITEM,
  RAW_ITEMS,
  game,
  isRaw,
  itemsById,
  recipesById,
  type GameItem,
} from './engine';

export interface TargetGroup {
  id: string;
  label: string;
  hint: string;
  items: number[];
}

const targetable = new Set<number>(
  Object.keys(DEFAULT_RECIPE_FOR_ITEM)
    .map(Number)
    .filter((id) => !!itemsById[id] && !isRaw(id)),
);

// A few iconic outputs are also directly listed when they are normal craftable items.
const curatedGroups: { id: string; label: string; hint: string; ids: number[] }[] = [
  { id: 'matrix', label: '科研矩阵', hint: '从电磁矩阵到宇宙矩阵', ids: [6001, 6002, 6003, 6004, 6005, 6006] },
  {
    id: 'material',
    label: '关键材料',
    hint: '芯片、合金与高阶中间体',
    ids: [1303, 1305, 1304, 1126, 1402, 1125, 1206, 1205, 1302, 1118, 1123, 1124, 1126, 1109, 1112, 1113, 1107, 1127, 1105, 1115],
  },
  {
    id: 'dyson',
    label: '星际工程',
    hint: '戴森球与运载火箭',
    ids: [1501, 1502, 1503, 1209, 1210, 1403, 2311, 2312, 2208, 2210, 2310],
  },
  {
    id: 'fuel',
    label: '燃料与能量',
    hint: '燃料棒、反物质与能量载体',
    ids: [1801, 1802, 1803, 1804, 1122, 1208, 1128, 1129, 1130],
  },
  {
    id: 'building',
    label: '设施与物流',
    hint: '生产设施与星际物流',
    ids: [2302, 2303, 2304, 2305, 2308, 2309, 2314, 2315, 2317, 2318, 2319, 2901, 2902, 2103, 2104, 2105, 2107, 2120],
  },
  {
    id: 'combat',
    label: '战斗与弹药',
    hint: '弹药、无人机与舰船',
    ids: [1601, 1602, 1603, 1604, 1605, 1606, 1607, 1608, 1609, 1610, 1611, 1612, 1613, 3001, 3002, 3003, 3004, 3005, 3009, 5101, 5102, 5103, 5111, 5112],
  },
];

export const TARGET_GROUPS: TargetGroup[] = (() => {
  const used = new Set<number>();
  const groups: TargetGroup[] = [];
  for (const g of curatedGroups) {
    const items = [...new Set(g.ids)].filter((id) => targetable.has(id) && !used.has(id));
    items.forEach((id) => used.add(id));
    if (items.length) groups.push({ id: g.id, label: g.label, hint: g.hint, items });
  }
  const rest = [...targetable].filter((id) => !used.has(id)).sort((a, b) => a - b);
  const otherMaterials = rest.filter((id) => id < 2100 || id >= 5000);
  const otherFacilities = rest.filter((id) => id >= 2100 && id < 3000);
  if (otherMaterials.length) groups.push({ id: 'more-material', label: '更多产物', hint: '其他中间材料与组件', items: otherMaterials });
  if (otherFacilities.length) groups.push({ id: 'more-building', label: '更多设施', hint: '其他可制造建筑', items: otherFacilities });
  return groups;
})();

const groupByItem = new Map<number, TargetGroup>();
for (const g of TARGET_GROUPS) for (const id of g.items) groupByItem.set(id, g);

export function groupOfItem(itemId: number): TargetGroup | undefined {
  return groupByItem.get(itemId);
}

export const MATRIX_NAMES: Record<number, string> = {
  6001: '蓝糖 · 电磁矩阵',
  6002: '红糖 · 能量矩阵',
  6003: '黄糖 · 结构矩阵',
  6004: '紫糖 · 信息矩阵',
  6005: '绿糖 · 引力矩阵',
  6006: '白糖 · 宇宙矩阵',
};

export function itemSubtitle(itemId: number): string {
  if (MATRIX_NAMES[itemId]) return MATRIX_NAMES[itemId];
  if (isRaw(itemId)) return RAW_ITEMS[itemId].label;
  const g = groupOfItem(itemId);
  if (g) return g.label;
  const item = itemsById[itemId];
  if (!item) return '未知物品';
  return game.items.find((i) => i.id === itemId)?.name ?? '物品';
}

export function itemCategoryLabel(item: GameItem): string {
  if (item.type === 11) return '科研矩阵';
  if (item.type === 4) return '星际工程';
  if (item.type === 3) return '制造设施';
  if (item.type === 6) return '生产设施';
  if (item.type === 10) return '黑雾掉落';
  return '材料 / 中间体';
}

export const FEATURED_TARGET_IDS = [6001, 6002, 6003, 6004, 6005, 6006, 1503, 1303];

/** Raw-bar ordering helper for the sidebar. */
export function rawSortOrder(itemId: number): number {
  return RAW_ITEMS[itemId]?.category === 'ore' ? 0 : RAW_ITEMS[itemId]?.category === 'rare' ? 1 : RAW_ITEMS[itemId]?.category === 'fluid' ? 2 : 3;
}

export const ALL_RECIPE_TYPES = [
  { type: 0, label: '全部配方' },
  { type: 15, label: '矩阵研究' },
  { type: 1, label: '熔炼' },
  { type: 2, label: '化工' },
  { type: 3, label: '精炼' },
  { type: 4, label: '制造' },
  { type: 5, label: '对撞' },
  { type: 8, label: '分馏' },
];

export function recipeTypeLabel(type: number): string {
  return ALL_RECIPE_TYPES.find((t) => t.type === type)?.label ?? '其他';
}

export function recipeOf(id: number) {
  return recipesById[id];
}

export function itemName(id: number): string {
  return itemsById[id]?.name ?? `#${id}`;
}
