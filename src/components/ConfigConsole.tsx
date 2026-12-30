import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Factory,
  FlaskConical,
  Search,
  Target,
  TrendingUp,
  X,
  Zap,
} from 'lucide-react';
import { ItemIcon } from './ItemIcon';
import {
  PROLIFERATORS,
  fmt,
  itemsById,
  type PlanResult,
  type PlannerConfig,
  type ProlifMode,
  type ProlifTier,
} from '../lib/engine';
import { TARGET_GROUPS, itemSubtitle } from '../lib/catalog';

interface Props {
  config: PlannerConfig;
  plan: PlanResult;
  rateUnit: 'min' | 'sec';
  onRateUnitChange: (unit: 'min' | 'sec') => void;
  onPatch: (patch: Partial<PlannerConfig>) => void;
  onRate: (perMin: number) => void;
}

const PROLIF_TIERS: { tier: ProlifTier; name: string; sub: string }[] = [
  { tier: 0, name: '原生', sub: '不喷涂' },
  { tier: 1, name: 'Mk.I', sub: '+12.5%' },
  { tier: 2, name: 'Mk.II', sub: '+20%' },
  { tier: 3, name: 'Mk.III', sub: '+25%' },
];

function formatRateInput(value: number): string {
  return String(Number(value.toFixed(4)));
}

export function ConfigConsole({ config, plan, rateUnit, onRateUnitChange, onPatch, onRate }: Props) {
  const target = itemsById[config.targetId];
  const displayRate = rateUnit === 'min' ? config.ratePerMin : config.ratePerMin / 60;
  const [rateText, setRateText] = useState(formatRateInput(displayRate));
  const [pickerOpen, setPickerOpen] = useState(false);
  const [query, setQuery] = useState('');
  const pickerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setRateText(formatRateInput(displayRate));
  }, [displayRate, rateUnit]);

  useEffect(() => {
    if (!pickerOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(e.target as Node)) setPickerOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setPickerOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKey);
    const id = window.setTimeout(() => searchRef.current?.focus(), 30);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKey);
      window.clearTimeout(id);
    };
  }, [pickerOpen]);

  const searchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const all = TARGET_GROUPS.flatMap((g) => g.items);
    return [...new Set(all)].filter((id) => {
      const name = itemsById[id]?.name.toLowerCase() ?? '';
      return name.includes(q) || String(id).includes(q) || itemSubtitle(id).toLowerCase().includes(q);
    });
  }, [query]);

  const commitRate = () => {
    const parsed = Number(rateText);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setRateText(formatRateInput(displayRate));
      return;
    }
    const perMin = rateUnit === 'min' ? parsed : parsed * 60;
    const clamped = Math.min(1000000, Math.max(0.01, perMin));
    onRate(Number(clamped.toFixed(4)));
    setRateText(formatRateInput(rateUnit === 'min' ? clamped : clamped / 60));
  };

  const quickRates = rateUnit === 'min' ? [30, 60, 120, 240] : [0.5, 1, 2, 4];
  const info = config.proliferator > 0 ? PROLIFERATORS[config.proliferator] : null;

  const selectTarget = (id: number) => {
    if (id !== config.targetId) onPatch({ targetId: id, recipeChoices: {}, machineChoices: {} });
    setPickerOpen(false);
    setQuery('');
  };

  return (
    <section className="config-card" aria-label="生产目标配置">
      <div className="config-orbit" aria-hidden="true" />
      <div className="config-field target-field" ref={pickerRef}>
        <div className="field-label">
          <span className="field-icon"><Target size={14} /></span>
          <span>目标产物</span>
        </div>
        <button
          type="button"
          className={`target-trigger ${pickerOpen ? 'is-open' : ''}`}
          onClick={() => setPickerOpen((v) => !v)}
          aria-haspopup="listbox"
          aria-expanded={pickerOpen}
          data-testid="target-trigger"
        >
          <ItemIcon itemId={target.id} size={48} className="target-trigger-icon" />
          <span className="target-trigger-text">
            <strong>{target.name}</strong>
            <small>{itemSubtitle(target.id)}</small>
          </span>
          <ChevronDown size={18} className="target-chevron" />
        </button>

        {pickerOpen && (
          <div className="target-popover" role="dialog" aria-label="选择目标产物">
            <div className="target-search">
              <Search size={16} />
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索产物名称或编号"
                aria-label="搜索产物"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchResults?.length) selectTarget(searchResults[0]);
                }}
              />
              {query && (
                <button type="button" className="icon-ghost" onClick={() => setQuery('')} aria-label="清空搜索">
                  <X size={14} />
                </button>
              )}
            </div>
            <div className="target-options" role="listbox">
              {searchResults ? (
                searchResults.length ? (
                  <div className="target-group">
                    <div className="target-group-head"><span>搜索结果</span><small>{searchResults.length} 项</small></div>
                    <div className="target-option-grid">
                      {searchResults.map((id) => (
                        <TargetOption key={id} id={id} selected={id === config.targetId} onSelect={selectTarget} />
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="target-empty">
                    <Search size={22} />
                    <p>没有找到「{query}」</p>
                    <small>试试产物全名或物品编号</small>
                  </div>
                )
              ) : (
                TARGET_GROUPS.map((group) => (
                  <div className="target-group" key={group.id}>
                    <div className="target-group-head">
                      <span>{group.label}</span>
                      <small>{group.hint}</small>
                    </div>
                    <div className="target-option-grid">
                      {group.items.map((id) => (
                        <TargetOption key={id} id={id} selected={id === config.targetId} onSelect={selectTarget} />
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
            <div className="target-popover-foot">
              <span><Factory size={13} /> 原版数据 · 159 条核心配方</span>
            </div>
          </div>
        )}
      </div>

      <div className="field-divider" />

      <div className="config-field rate-field">
        <div className="field-label">
          <span className="field-icon"><Zap size={14} /></span>
          <span>目标产能</span>
        </div>
        <div className="rate-line">
          <input
            className="rate-input"
            value={rateText}
            onChange={(e) => setRateText(e.target.value.replace(/[^\d.]/g, ''))}
            onBlur={commitRate}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              if (e.key === 'Escape') {
                setRateText(formatRateInput(displayRate));
                (e.target as HTMLInputElement).blur();
              }
            }}
            inputMode="decimal"
            aria-label="目标产能"
            data-testid="rate-input"
          />
          <div className="unit-toggle" role="group" aria-label="产能单位">
            <button type="button" className={rateUnit === 'min' ? 'is-active' : ''} onClick={() => onRateUnitChange('min')}>
              / min
            </button>
            <button type="button" className={rateUnit === 'sec' ? 'is-active' : ''} onClick={() => onRateUnitChange('sec')}>
              / s
            </button>
          </div>
        </div>
        <div className="rate-presets">
          {quickRates.map((v) => {
            const active = Math.abs(displayRate - v) < 1e-6;
            return (
              <button
                key={v}
                type="button"
                className={`rate-chip ${active ? 'is-active' : ''}`}
                onClick={() => onRate(rateUnit === 'min' ? v : v * 60)}
              >
                {v}<small>/{rateUnit === 'min' ? 'm' : 's'}</small>
              </button>
            );
          })}
        </div>
      </div>

      <div className="field-divider" />

      <div className="config-field prolif-field">
        <div className="field-label">
          <span className="field-icon"><FlaskConical size={14} /></span>
          <span>增产策略</span>
        </div>
        <div className="prolif-row">
          <div className="prolif-tiers" role="group" aria-label="增产剂等级">
            {PROLIF_TIERS.map(({ tier, name, sub }) => {
              const active = config.proliferator === tier;
              return (
                <button
                  key={tier}
                  type="button"
                  className={`prolif-pill ${active ? 'is-active' : ''} tier-${tier}`}
                  onClick={() => onPatch({ proliferator: tier })}
                  aria-pressed={active}
                >
                  {tier > 0 ? <ItemIcon itemId={1140 + tier} size={22} tile={false} /> : <span className="prolif-none-dot">∅</span>}
                  <span className="prolif-pill-text">
                    <strong>{name}</strong>
                    <small>{tier === 0 ? sub : sub}</small>
                  </span>
                </button>
              );
            })}
          </div>
          {config.proliferator > 0 && (
            <div className="mode-toggle" role="group" aria-label="喷涂模式">
              <button
                type="button"
                className={config.proliferatorMode === 'extra' ? 'is-active' : ''}
                onClick={() => onPatch({ proliferatorMode: 'extra' as ProlifMode })}
                title="额外产出模式：输入不增，成品更多"
              >
                <TrendingUp size={14} /> 增产
              </button>
              <button
                type="button"
                className={config.proliferatorMode === 'speed' ? 'is-active' : ''}
                onClick={() => onPatch({ proliferatorMode: 'speed' as ProlifMode })}
                title="加速模式：单机提速，耗电上升"
              >
                <Zap size={14} /> 加速
              </button>
            </div>
          )}
        </div>
        <div className={`prolif-effect ${config.proliferator > 0 ? 'is-on' : ''}`}>
          {info ? (
            <>
              <span className="effect-dot" />
              {config.proliferatorMode === 'extra'
                ? `额外产出 +${fmt((info.extra - 1) * 100, 1)}% · 功耗 ×${info.power}`
                : `生产加速 +${fmt((info.speed - 1) * 100, 0)}% · 功耗 ×${info.power}`}
              <span className="effect-sep">/</span>
              自喷涂后有效 {info.effectiveSprays} 次/瓶
              {plan.proliferatorConsumed > 0 && (
                <span className="effect-count">已计入自耗</span>
              )}
            </>
          ) : (
            <>
              <span className="effect-dot muted" />
              不喷涂：以原生速度与基础耗电作为基准方案
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function TargetOption({ id, selected, onSelect }: { id: number; selected: boolean; onSelect: (id: number) => void }) {
  const item = itemsById[id];
  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      className={`target-option ${selected ? 'is-selected' : ''}`}
      onClick={() => onSelect(id)}
    >
      <ItemIcon itemId={id} size={28} />
      <span>{item.name}</span>
      {selected && <Check size={14} className="target-option-check" />}
    </button>
  );
}
