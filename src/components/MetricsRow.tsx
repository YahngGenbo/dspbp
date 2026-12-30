import { Activity, Boxes, Crosshair, Pickaxe, Zap } from 'lucide-react';
import { PROLIFERATORS, fmt, itemsById, type PlanResult } from '../lib/engine';

export function MetricsRow({ plan }: { plan: PlanResult }) {
  const kw = plan.totalPowerKw;
  const powerValue = kw >= 1000 ? fmt(kw / 1000, 2) : fmt(kw, 1);
  const powerUnit = kw >= 1000 ? 'MW' : 'kW';
  const util = plan.totalMachinesBuilt > 0 ? plan.totalMachinesExact / plan.totalMachinesBuilt : 0;
  const tier = plan.config.proliferator;
  const hasProlif = tier > 0 && plan.proliferatorConsumed > 0;

  return (
    <section className="metrics-grid" aria-label="方案关键指标">
      <article className="metric-card tone-teal">
        <div className="metric-head">
          <span>目标产能</span>
          <Crosshair size={16} />
        </div>
        <div className="metric-value">
          <strong data-testid="metric-rate">{fmt(plan.config.ratePerMin, 2)}</strong>
          <span>件 / min</span>
        </div>
        <div className="metric-sub">
          <span className="metric-dot" /> {plan.target.name} · 产出速率
        </div>
        <div className="metric-aura" aria-hidden="true" />
      </article>

      <article className="metric-card tone-blue">
        <div className="metric-head">
          <span>全链设施</span>
          <Boxes size={16} />
        </div>
        <div className="metric-value">
          <strong data-testid="metric-machines">{plan.totalMachinesBuilt}</strong>
          <span>台 / 实装</span>
        </div>
        <div className="metric-sub">
          <span className="metric-dot" /> 理论 {fmt(plan.totalMachinesExact, 2)} 台 · {plan.steps.length} 道工序
        </div>
        <div className="metric-meter" title={`综合负载 ${fmt(util * 100, 1)}%`}>
          <span style={{ width: `${Math.min(100, util * 100)}%` }} />
        </div>
      </article>

      <article className="metric-card tone-amber">
        <div className="metric-head">
          <span>预估功耗</span>
          <Zap size={16} />
        </div>
        <div className="metric-value">
          <strong data-testid="metric-power">{powerValue}</strong>
          <span>{powerUnit} / 运行负载</span>
        </div>
        <div className="metric-sub">
          <span className="metric-dot" /> {hasProlif ? '喷涂功耗已计入 · 不含采矿物流' : '不含采矿与物流设备'}
        </div>
        <div className="metric-aura amber" aria-hidden="true" />
      </article>

      <article className="metric-card tone-coral">
        <div className="metric-head">
          <span>原料开采当量</span>
          <Pickaxe size={16} />
        </div>
        <div className="metric-value">
          <strong data-testid="metric-raw">{fmt(plan.totalRawPerMin, 1)}</strong>
          <span>件 / min</span>
        </div>
        <div className="metric-sub">
          <span className="metric-dot" /> {plan.raw.length} 种原矿 / 流体
          {plan.byproducts.length > 0 && <> · 副产物 {plan.byproducts.length} 种</>}
        </div>
        <div className="metric-aura coral" aria-hidden="true" />
      </article>

      {hasProlif && (
        <div className="metric-prolif-note" aria-hidden="true">
          <Activity size={12} />
          {PROLIFERATORS[tier as 1 | 2 | 3].shortName} 全链消耗 {fmt(plan.proliferatorConsumed, 2)} 瓶/min · 喷涂 {fmt(plan.totalSprayedInputs, 0)} 件/min
        </div>
      )}
    </section>
  );
}
