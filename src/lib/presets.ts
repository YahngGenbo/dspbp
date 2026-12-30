import { defaultConfig, type PlannerConfig } from './engine';

export interface BlueprintPreset {
  id: string;
  name: string;
  targetId: number;
  rateLabel: string;
  hint: string;
  accent: string;
  config: PlannerConfig;
}

export const PRESETS: BlueprintPreset[] = [
  {
    id: 'blue',
    name: '蓝糖起步',
    targetId: 6001,
    rateLabel: '电磁矩阵 · 60/min',
    hint: '六道工序的经典开局，适合熟悉量化逻辑',
    accent: '#5ea7ff',
    config: { ...defaultConfig(6001, 60) },
  },
  {
    id: 'processor',
    name: '芯片产线',
    targetId: 1303,
    rateLabel: '处理器 · 60/min',
    hint: '硅、铜、铁三线并进，结构清晰',
    accent: '#5eead4',
    config: { ...defaultConfig(1303, 60) },
  },
  {
    id: 'solar',
    name: '太阳帆阵列',
    targetId: 1501,
    rateLabel: '太阳帆 · 120/min',
    hint: '采用可燃冰制石墨烯，带氢副产物',
    accent: '#ffd166',
    config: { ...defaultConfig(1501, 120), recipeChoices: { 1123: 32 } },
  },
  {
    id: 'yellow',
    name: '黄糖增产',
    targetId: 6003,
    rateLabel: '结构矩阵 · 30/min · Mk.II 增产',
    hint: '开启额外产出，体验增产剂全链核算',
    accent: '#ffb454',
    config: { ...defaultConfig(6003, 30), proliferator: 2, proliferatorMode: 'extra' },
  },
  {
    id: 'white',
    name: '宇宙矩阵',
    targetId: 6006,
    rateLabel: '宇宙矩阵 · 30/min',
    hint: '五色矩阵与反物质的终局总装',
    accent: '#f690c2',
    config: { ...defaultConfig(6006, 30) },
  },
];

export const presetById = (id: string): BlueprintPreset | undefined => PRESETS.find((p) => p.id === id);

/** Always operate on a fresh object so React state never mutates a preset. */
export function cloneConfig(config: PlannerConfig): PlannerConfig {
  return {
    ...config,
    recipeChoices: { ...config.recipeChoices },
    machineChoices: { ...config.machineChoices },
  };
}
