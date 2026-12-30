import { ArrowRight, ChevronDown, ChevronsUp, FlaskConical, Layers3, RotateCcw, SlidersHorizontal, Zap } from 'lucide-react';
import { ItemIcon } from './ItemIcon';
import {
  DEFAULT_RECIPE_FOR_ITEM,
  PROLIFERATORS,
  fmt,
  fmtKw,
  itemsById,
  machineOptionsFor,
  recipeOptionsFor,
  recipesById,
  type PlanResult,
  type PlannerConfig,
  type Step,
} from '../lib/engine';
import { recipeTypeLabel } from '../lib/catalog';

interface Props {
  plan: PlanResult;
  config: PlannerConfig;
  onRecipeChoice: (itemId: number, recipeId: number) => void;
  onMachineChange: (recipeId: number, machineId: number) => void;
  onUpgradeAll: () => void;
  onResetMachines: () => void;
  onResetRecipes: () => void;
}

function effectText(step: Step, config: PlannerConfig): { label: string; tone: 'boost' | 'speed' | 'muted' | 'warn' } | null {
  const { effect } = step;
  if (config.proliferator === 0) return null;
  if (effect.active) {
    const info = PROLIFERATORS[config.proliferator];
    if (config.proliferatorMode === 'extra') {
      return { label: `增产 +${fmt((info.extra - 1) * 100, 1)}%`, tone: 'boost' };
    }
    return { label: `加速 ×${fmt(info.speed, 2)}`, tone: 'speed' };
  }
  if (effect.reason === 'extra-not-allowed') return { label: '仅支持加速喷涂', tone: 'warn' };
  if (effect.reason === 'speed-not-allowed') return { label: '不支持加速喷涂', tone: 'warn' };
  return null;
}

export function ProcessPipeline({
  plan,
  config,
  onRecipeChoice,
  onMachineChange,
  onUpgradeAll,
  onResetMachines,
  onResetRecipes,
}: Props) {
  const hasRecipeChoices = Object.keys(config.recipeChoices).length > 0;
  const hasMachineChoices = Object.keys(config.machineChoices).length > 0;
  const activeModes = new Set(plan.steps.map((s) => s.effect.active));

  return (
    <section className="panel pipeline-panel" aria-label="生产流程">
      <header className="panel-head pipeline-head">
        <div>
          <div className="panel-eyebrow"><Layers3 size={13} /> PROCESS PIPELINE</div>
          <div className="panel-title-row">
            <h2>生产流程</h2>
            <span className="count-badge">{plan.steps.length} 道工序</span>
            {config.proliferator > 0 && activeModes.has(true) && (
              <span className="count-badge accent-amber"><FlaskConical size={11} /> 喷涂核算中</span>
            )}
          </div>
        </div>
        <div className="pipeline-actions">
          {hasRecipeChoices && (
            <button type="button" className="btn-ghost sm" onClick={onResetRecipes} title="恢复所有默认配方">
              <RotateCcw size={13} /> 默认配方
            </button>
          )}
          {hasMachineChoices && (
            <button type="button" className="btn-ghost sm" onClick={onResetMachines} title="全部恢复基础设施">
              <RotateCcw size={13} /> 基础设施
            </button>
          )}
          <button type="button" className="btn-ghost sm" onClick={onUpgradeAll} title="所有工序选用可用设施中速度最高的一档">
            <ChevronsUp size={14} /> 全部高阶
          </button>
        </div>
      </header>

      {plan.warnings.length > 0 && (
        <div className="notice-list">
          {plan.warnings.map((w, i) => (
            <div className={`notice ${plan.steps.length ? 'notice-warn' : 'notice-error'}`} key={i}>{w}</div>
          ))}
        </div>
      )}

      {plan.steps.length === 0 ? (
        <div className="empty-pipeline">
          <div className="empty-orbit"><FlaskConical size={26} /></div>
          <h3>这项物品无需展开产线</h3>
          <p>{plan.warnings[0] ?? '请选择其他目标产物。'}</p>
        </div>
      ) : (
        <>
          <ol className="step-list">
            {plan.steps.map((step, index) => {
              const primary = itemsById[step.primaryItemId];
              const mainOutput = step.outputs.find((o) => o.itemId === step.primaryItemId) ?? step.outputs[0];
              const recipeOptions = recipeOptionsFor(step.primaryItemId);
              const selectedForPrimary = config.recipeChoices[step.primaryItemId] ?? DEFAULT_RECIPE_FOR_ITEM[step.primaryItemId];
              const showRecipeSelect = recipeOptions.length > 1 && selectedForPrimary === step.recipeId;
              const machineOptions = machineOptionsFor(step.recipe);
              const fx = effectText(step, config);
              return (
                <li className="step-row" key={step.id} data-step={step.recipeId}>
                  <div className="step-rail">
                    <span className="step-index">{String(index + 1).padStart(2, '0')}</span>
                  </div>
                  <article className="step-card">
                    <div className="step-top">
                      <ItemIcon itemId={step.primaryItemId} size={46} className="step-icon" />
                      <div className="step-heading">
                        <div className="step-title-line">
                          <h3>{step.recipe.name}</h3>
                          {step.recipe.name !== primary?.name && (
                            <span className="product-tag">主产物 · {primary?.name}</span>
                          )}
                          {fx && <span className={`effect-badge tone-${fx.tone}`}>{fx.tone === 'speed' ? <Zap size={11} /> : fx.tone === 'boost' ? <FlaskConical size={11} /> : null}{fx.label}</span>}
                        </div>
                        <div className="step-subline">
                          <span>{recipeTypeLabel(step.recipe.type)}</span>
                          <span className="dot-sep">·</span>
                          <span>单次 {fmt(step.recipe.time, 2)}s{step.effect.active && step.effect.speedMul > 1 ? ` → ${fmt(step.effectiveTime, 2)}s` : ''}</span>
                          <span className="dot-sep">·</span>
                          <span>{fmt(step.cycles, 2)} 次/min</span>
                        </div>
                      </div>
                      <div className="step-rate">
                        <div className="step-rate-main">
                          <strong>{fmt(mainOutput?.amount ?? 0, 2)}</strong>
                          <span>/min</span>
                        </div>
                        <small>{primary?.name}</small>
                      </div>
                    </div>

                    <div className="step-controls">
                      {showRecipeSelect ? (
                        <label className="inline-select recipe-select">
                          <span className="select-caption"><SlidersHorizontal size={12} /> 配方</span>
                          <span className="select-shell">
                            <select
                              value={step.recipeId}
                              onChange={(e) => onRecipeChoice(step.primaryItemId, Number(e.target.value))}
                              aria-label={`${primary?.name} 的生产配方`}
                            >
                              {recipeOptions.map((r) => (
                                <option key={r.id} value={r.id}>
                                  {r.name}{r.name !== primary?.name ? `（${primary?.name}）` : ''}
                                </option>
                              ))}
                            </select>
                            <ChevronDown size={13} />
                          </span>
                        </label>
                      ) : (
                        <div className="recipe-fixed">
                          <span className="select-caption"><SlidersHorizontal size={12} /> 配方</span>
                          <span className="fixed-value">{step.recipe.name}</span>
                        </div>
                      )}

                      <label className="inline-select machine-select">
                        <span className="select-caption">设施</span>
                        <span className="machine-current"><ItemIcon itemId={step.machineId} size={20} tile={false} /></span>
                        <span className="select-shell">
                          <select
                            value={step.machineId}
                            onChange={(e) => onMachineChange(step.recipeId, Number(e.target.value))}
                            aria-label={`${step.recipe.name} 的生产设施`}
                          >
                            {machineOptions.map((m) => (
                              <option key={m.id} value={m.id}>
                                {m.name} · {fmt(m.speed ?? 1, 2)}×
                              </option>
                            ))}
                          </select>
                          <ChevronDown size={13} />
                        </span>
                      </label>

                      <div className="step-mini-stats">
                        <span className="mini-stat strong">×{step.machinesBuilt} 台实装</span>
                        <span className="mini-stat">理论 {fmt(step.machinesRequired, 2)} 台</span>
                        <span className="mini-stat">负载 {fmt(step.utilization * 100, 0)}%</span>
                        <span className="mini-stat power"><Zap size={11} /> {fmtKw(step.powerKw)}</span>
                      </div>
                    </div>

                    <div className="step-flows">
                      <div className="flow-side">
                        <span className="flow-caption">投入</span>
                        <div className="material-list">
                          {step.inputs.map((inp) => (
                            <MaterialChip key={inp.itemId} itemId={inp.itemId} amount={inp.amount} />
                          ))}
                        </div>
                      </div>
                      <span className="flow-arrow"><ArrowRight size={15} /></span>
                      <div className="flow-side">
                        <span className="flow-caption">产出</span>
                        <div className="material-list">
                          {step.outputs.map((out) => (
                            <MaterialChip key={out.itemId} itemId={out.itemId} amount={out.amount} highlight={out.itemId === step.primaryItemId} />
                          ))}
                        </div>
                      </div>
                    </div>
                  </article>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}

function MaterialChip({ itemId, amount, highlight = false }: { itemId: number; amount: number; highlight?: boolean }) {
  const item = itemsById[itemId];
  return (
    <span className={`material-chip ${highlight ? 'is-primary' : ''}`} title={`${item?.name} ${amount} /min`}>
      <ItemIcon itemId={itemId} size={22} tile={false} />
      <span className="material-name">{item?.name}</span>
      <strong>{fmt(amount, 2)}</strong>
      <small>/m</small>
    </span>
  );
}
