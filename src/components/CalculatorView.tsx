import { Sparkles } from 'lucide-react';
import { ConfigConsole } from './ConfigConsole';
import { MetricsRow } from './MetricsRow';
import { ProcessPipeline } from './ProcessPipeline';
import { SidebarPanels } from './SidebarPanels';
import { ItemIcon } from './ItemIcon';
import type { PlanResult, PlannerConfig } from '../lib/engine';
import { PRESETS, type BlueprintPreset } from '../lib/presets';

interface Props {
  config: PlannerConfig;
  plan: PlanResult;
  rateUnit: 'min' | 'sec';
  activePresetId: string | null;
  onRateUnitChange: (unit: 'min' | 'sec') => void;
  onPatch: (patch: Partial<PlannerConfig>) => void;
  onRate: (perMin: number) => void;
  onApplyPreset: (preset: BlueprintPreset) => void;
  onRecipeChoice: (itemId: number, recipeId: number) => void;
  onMachineChange: (recipeId: number, machineId: number) => void;
  onUpgradeAll: () => void;
  onResetMachines: () => void;
  onResetRecipes: () => void;
  onOpenLayout: () => void;
}

export function CalculatorView({
  config,
  plan,
  rateUnit,
  activePresetId,
  onRateUnitChange,
  onPatch,
  onRate,
  onApplyPreset,
  onRecipeChoice,
  onMachineChange,
  onUpgradeAll,
  onResetMachines,
  onResetRecipes,
  onOpenLayout,
}: Props) {
  return (
    <div className="page calculator-page">
      <section className="hero-intro">
        <div className="hero-copy">
          <h1>
            量化<span className="text-glow">计算器</span>
          </h1>
        </div>

        <div className="preset-rail" aria-label="蓝图速选">
          <div className="preset-rail-head">
            <Sparkles size={14} />
            <span>蓝图速选</span>
          </div>
          <div className="preset-list">
            {PRESETS.map((preset) => {
              const active = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`preset-btn ${active ? 'is-active' : ''}`}
                  style={{ ['--preset-accent' as string]: preset.accent }}
                  onClick={() => onApplyPreset(preset)}
                  title={preset.hint}
                  aria-pressed={active}
                  data-testid={`preset-${preset.id}`}
                >
                  <ItemIcon itemId={preset.targetId} size={32} />
                  <span className="preset-text">
                    <strong>{preset.name}</strong>
                    <small>{preset.rateLabel}</small>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <ConfigConsole
        config={config}
        plan={plan}
        rateUnit={rateUnit}
        onRateUnitChange={onRateUnitChange}
        onPatch={onPatch}
        onRate={onRate}
      />

      <MetricsRow plan={plan} />

      <div className="calc-grid">
        <ProcessPipeline
          plan={plan}
          config={config}
          onRecipeChoice={onRecipeChoice}
          onMachineChange={onMachineChange}
          onUpgradeAll={onUpgradeAll}
          onResetMachines={onResetMachines}
          onResetRecipes={onResetRecipes}
        />
        <SidebarPanels plan={plan} onOpenLayout={onOpenLayout} />
      </div>

      <footer className="page-foot">
        <span>非官方工具 · 游戏数据与图标版权归 Youthcat Studio 所有</span>
      </footer>
    </div>
  );
}
