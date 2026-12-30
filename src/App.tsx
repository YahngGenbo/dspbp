import { useCallback, useEffect, useMemo, useState } from 'react';
import { Header, type TabId, type Theme } from './components/Header';
import { InfoModal } from './components/InfoModal';
import { CalculatorView } from './components/CalculatorView';
import { LayoutView } from './components/LayoutView';
import { CodexView } from './components/CodexView';
import {
  DEFAULT_RECIPE_FOR_ITEM,
  computePlan,
  defaultMachineId,
  itemsById,
  machineOptionsFor,
  recipesById,
  type PlannerConfig,
  type ProlifMode,
  type ProlifTier,
} from './lib/engine';
import { PRESETS, cloneConfig, type BlueprintPreset } from './lib/presets';

const STORAGE_KEY = 'dyson-forge:state:v1';
type RateUnit = 'min' | 'sec';

function tabFromHash(): TabId {
  const hash = window.location.hash.replace(/^#\/?/, '');
  return hash === 'layout' || hash === 'codex' || hash === 'calculator' ? hash : 'calculator';
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function loadInitialState(): { config: PlannerConfig; rateUnit: RateUnit; activePresetId: string | null; theme: Theme } {
  const fallback = { config: cloneConfig(PRESETS[0].config), rateUnit: 'min' as RateUnit, activePresetId: 'blue' as string | null, theme: 'light' as Theme };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed) || !isPlainObject(parsed.config)) return fallback;
    const c = parsed.config;
    const targetId = Number(c.targetId);
    if (!itemsById[targetId] || Object.keys(DEFAULT_RECIPE_FOR_ITEM).length === 0) return fallback;
    const rate = Number(c.ratePerMin);
    if (!Number.isFinite(rate) || rate <= 0) return fallback;
    const tier = [0, 1, 2, 3].includes(Number(c.proliferator)) ? (Number(c.proliferator) as ProlifTier) : 0;
    const mode: ProlifMode = c.proliferatorMode === 'speed' ? 'speed' : 'extra';
    const recipeChoices: Record<number, number> = {};
    if (isPlainObject(c.recipeChoices)) {
      for (const [k, v] of Object.entries(c.recipeChoices)) {
        const itemId = Number(k);
        const recipeId = Number(v);
        if (recipesById[recipeId] && itemsById[itemId]) recipeChoices[itemId] = recipeId;
      }
    }
    const machineChoices: Record<number, number> = {};
    if (isPlainObject(c.machineChoices)) {
      for (const [k, v] of Object.entries(c.machineChoices)) {
        const recipeId = Number(k);
        const machineId = Number(v);
        if (recipesById[recipeId]?.factories.includes(machineId)) machineChoices[recipeId] = machineId;
      }
    }
    const config: PlannerConfig = { targetId, ratePerMin: Math.min(1000000, rate), proliferator: tier, proliferatorMode: mode, recipeChoices, machineChoices };
    const matched = PRESETS.find(
      (p) =>
        p.config.targetId === config.targetId &&
        p.config.ratePerMin === config.ratePerMin &&
        p.config.proliferator === config.proliferator &&
        p.config.proliferatorMode === config.proliferatorMode &&
        JSON.stringify(p.config.recipeChoices) === JSON.stringify(config.recipeChoices) &&
        Object.keys(config.machineChoices).length === 0,
    );
    return {
      config,
      rateUnit: parsed.rateUnit === 'sec' ? 'sec' : 'min',
      activePresetId: matched?.id ?? null,
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
    };
  } catch {
    return fallback;
  }
}

export default function App() {
  const initial = useMemo(loadInitialState, []);
  const [tab, setTab] = useState<TabId>(tabFromHash);
  const [config, setConfig] = useState<PlannerConfig>(initial.config);
  const [rateUnit, setRateUnit] = useState<RateUnit>(initial.rateUnit);
  const [activePresetId, setActivePresetId] = useState<string | null>(initial.activePresetId);
  const [theme, setTheme] = useState<Theme>(initial.theme);
  const [infoOpen, setInfoOpen] = useState(false);

  const plan = useMemo(() => computePlan(config), [config]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ config, rateUnit, theme }));
    } catch {
      /* private mode / storage disabled — the calculator still works in memory */
    }
  }, [config, rateUnit, theme]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#060b16' : '#eef4fb');
  }, [theme]);

  useEffect(() => {
    const onHash = () => setTab(tabFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const changeTab = useCallback((next: TabId) => {
    setTab(next);
    if (window.location.hash !== `#${next}`) window.history.replaceState(null, '', `#${next}`);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  const patchConfig = useCallback((patch: Partial<PlannerConfig>) => {
    setConfig((prev) => ({
      ...prev,
      ...patch,
      recipeChoices: patch.recipeChoices ? { ...patch.recipeChoices } : { ...prev.recipeChoices },
      machineChoices: patch.machineChoices ? { ...patch.machineChoices } : { ...prev.machineChoices },
    }));
    setActivePresetId(null);
  }, []);

  const handleRate = useCallback((perMin: number) => {
    setConfig((prev) => (Math.abs(prev.ratePerMin - perMin) < 1e-9 ? prev : { ...prev, ratePerMin: perMin }));
    setActivePresetId(null);
  }, []);

  const applyPreset = useCallback((preset: BlueprintPreset) => {
    setConfig(cloneConfig(preset.config));
    setRateUnit('min');
    setActivePresetId(preset.id);
  }, []);

  const handleRecipeChoice = useCallback((itemId: number, recipeId: number) => {
    setConfig((prev) => {
      const next = { ...prev.recipeChoices };
      if (DEFAULT_RECIPE_FOR_ITEM[itemId] === recipeId) delete next[itemId];
      else next[itemId] = recipeId;
      return { ...prev, recipeChoices: next };
    });
    setActivePresetId(null);
  }, []);

  const handleMachineChange = useCallback((recipeId: number, machineId: number) => {
    setConfig((prev) => {
      const next = { ...prev.machineChoices };
      const recipe = recipesById[recipeId];
      if (!recipe) return prev;
      if (defaultMachineId(recipe) === machineId) delete next[recipeId];
      else next[recipeId] = machineId;
      return { ...prev, machineChoices: next };
    });
    setActivePresetId(null);
  }, []);

  const handleUpgradeAll = useCallback(() => {
    setConfig((prev) => {
      const next = { ...prev.machineChoices };
      for (const step of plan.steps) {
        const options = machineOptionsFor(step.recipe);
        const top = options[options.length - 1]?.id;
        if (top === undefined) continue;
        if (top === defaultMachineId(step.recipe)) delete next[step.recipeId];
        else next[step.recipeId] = top;
      }
      return { ...prev, machineChoices: next };
    });
    setActivePresetId(null);
  }, [plan.steps]);

  const handleResetMachines = useCallback(() => {
    setConfig((prev) => ({ ...prev, machineChoices: {} }));
    setActivePresetId(null);
  }, []);

  const handleResetRecipes = useCallback(() => {
    setConfig((prev) => ({ ...prev, recipeChoices: {} }));
    setActivePresetId(null);
  }, []);

  const handleReset = useCallback(() => {
    setConfig(cloneConfig(PRESETS[0].config));
    setRateUnit('min');
    setActivePresetId(PRESETS[0].id);
  }, []);

  const handleToggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'light' ? 'dark' : 'light'));
  }, []);

  const handleUseTarget = useCallback((itemId: number) => {
    setConfig((prev) => ({ ...prev, targetId: itemId, ratePerMin: 60, recipeChoices: {}, machineChoices: {} }));
    setActivePresetId(null);
    setRateUnit('min');
    changeTab('calculator');
  }, [changeTab]);

  return (
    <div className="app-shell">
      <div className="cosmos-bg" aria-hidden="true">
        <div className="stars stars-a" />
        <div className="stars stars-b" />
        <div className="nebula nebula-teal" />
        <div className="nebula nebula-amber" />
        <div className="nebula nebula-blue" />
      </div>
      <Header tab={tab} theme={theme} onTab={changeTab} onReset={handleReset} onInfo={() => setInfoOpen(true)} onToggleTheme={handleToggleTheme} />
      <main className="app-main">
        {tab === 'calculator' && (
          <CalculatorView
            config={config}
            plan={plan}
            rateUnit={rateUnit}
            activePresetId={activePresetId}
            onRateUnitChange={(unit) => { setRateUnit(unit); }}
            onPatch={patchConfig}
            onRate={handleRate}
            onApplyPreset={applyPreset}
            onRecipeChoice={handleRecipeChoice}
            onMachineChange={handleMachineChange}
            onUpgradeAll={handleUpgradeAll}
            onResetMachines={handleResetMachines}
            onResetRecipes={handleResetRecipes}
            onOpenLayout={() => changeTab('layout')}
          />
        )}
        {tab === 'layout' && <LayoutView plan={plan} onOpenCalculator={() => changeTab('calculator')} />}
        {tab === 'codex' && <CodexView onUseTarget={handleUseTarget} />}
      </main>
      <InfoModal open={infoOpen} onClose={() => setInfoOpen(false)} />
    </div>
  );
}
