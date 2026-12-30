import { ArrowRight, Factory, FlaskConical, LayoutDashboard, Pickaxe, Recycle } from 'lucide-react';
import { ItemIcon } from './ItemIcon';
import {
  PROLIFERATORS,
  RAW_ITEMS,
  fmt,
  fmtKw,
  isRaw,
  itemsById,
  type PlanResult,
} from '../lib/engine';

interface Props {
  plan: PlanResult;
  onOpenLayout: () => void;
}

export function SidebarPanels({ plan, onOpenLayout }: Props) {
  const maxRaw = Math.max(1, ...plan.raw.map((r) => r.amount));
  const tier = plan.config.proliferator;
  const hasProlif = tier > 0 && plan.proliferatorConsumed > 0;
  const prolifInfo = tier > 0 ? PROLIFERATORS[tier as 1 | 2 | 3] : null;

  return (
    <aside className="sidebar" aria-label="原料与设施摘要">
      <section className="layout-cta" role="region" aria-label="布局规划入口">
        <div className="cta-grid" aria-hidden="true" />
        <div className="cta-copy">
          <div className="panel-eyebrow amber"><LayoutDashboard size={13} /> LAYOUT PLANNER · DEMO</div>
          <h3>布局规划</h3>
          <p>按当前方案生成可交互沙盘</p>
          <button type="button" className="btn-primary cta-btn" onClick={onOpenLayout} data-testid="open-layout">
            打开布局规划 <ArrowRight size={16} />
          </button>
          {plan.steps.length > 0 && (
            <div className="cta-meta">
              <span>{plan.steps.length} 个工段</span>
              <span>{plan.totalMachinesBuilt} 台设施</span>
            </div>
          )}
        </div>
        <div className="cta-orbit" aria-hidden="true">
          <span className="orbit-ring r1" />
          <span className="orbit-ring r2" />
          <span className="orbit-core" />
        </div>
      </section>

      <section className="panel side-panel raw-panel">
        <header className="panel-head compact">
          <div>
            <div className="panel-eyebrow"><Pickaxe size={13} /> RAW INPUTS</div>
            <div className="panel-title-row">
              <h2>原料需求</h2>
              <span className="count-badge">{plan.raw.length} 种</span>
            </div>
          </div>
          <div className="panel-total">
            <strong>{fmt(plan.totalRawPerMin, 1)}</strong>
            <small>件/min</small>
          </div>
        </header>

        {plan.raw.length === 0 ? (
          <div className="side-empty">当前方案没有外部原料需求。</div>
        ) : (
          <div className="raw-list">
            {plan.raw.map((r) => {
              const item = itemsById[r.itemId];
              const meta = RAW_ITEMS[r.itemId];
              return (
                <div className="raw-row" key={r.itemId}>
                  <ItemIcon itemId={r.itemId} size={36} />
                  <div className="raw-info">
                    <div className="raw-name-line">
                      <span className="raw-name">{item?.name ?? r.itemId}</span>
                      <span className={`raw-tag cat-${meta?.category ?? 'special'}`}>{meta?.label ?? '特殊来源'}</span>
                    </div>
                    <div className="raw-bar">
                      <span style={{ width: `${Math.max(4, (r.amount / maxRaw) * 100)}%` }} />
                    </div>
                  </div>
                  <div className="raw-amount">
                    <strong>{fmt(r.amount, 2)}</strong>
                    <small>/min</small>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {hasProlif && prolifInfo && (
          <div className="spray-foot">
            <div className="spray-icon"><ItemIcon itemId={prolifInfo.itemId} size={32} /></div>
            <div>
              <div className="spray-title">
                <FlaskConical size={12} /> 喷涂自耗已计入
              </div>
              <p>
                消耗 <strong>{fmt(plan.proliferatorConsumed, 2)}</strong> 瓶/min · 喷涂{" "}
                <strong>{fmt(plan.totalSprayedInputs, 0)}</strong> 件/min
              </p>
            </div>
          </div>
        )}
      </section>

      {plan.byproducts.length > 0 && (
        <section className="panel side-panel byproduct-panel">
          <header className="panel-head compact">
            <div>
              <div className="panel-eyebrow amber"><Recycle size={13} /> BY-PRODUCTS</div>
              <div className="panel-title-row">
                <h2>副产物余量</h2>
                <span className="count-badge amber">{plan.byproducts.length} 种</span>
              </div>
            </div>
          </header>
          <div className="byproduct-list">
            {plan.byproducts.map((b) => (
              <div className="byproduct-row" key={b.itemId}>
                <ItemIcon itemId={b.itemId} size={32} />
                <div className="byproduct-name">
                  <strong>{itemsById[b.itemId]?.name ?? b.itemId}</strong>
                  <small>{isRaw(b.itemId) ? '原料余量' : '可外送 / 燃烧 / 另建消耗产线'}</small>
                </div>
                <div className="byproduct-amount">
                  <strong>+{fmt(b.amount, 2)}</strong>
                  <small>/min</small>
                </div>
              </div>
            ))}
          </div>
          <p className="byproduct-note">不计入目标产能与原料抵扣。</p>
        </section>
      )}

      <section className="panel side-panel facility-panel">
        <header className="panel-head compact">
          <div>
            <div className="panel-eyebrow"><Factory size={13} /> FACILITY MANIFEST</div>
            <div className="panel-title-row">
              <h2>设施清单</h2>
              <span className="count-badge">{plan.machineSummary.length} 类</span>
            </div>
          </div>
          <div className="panel-total">
            <strong>{plan.totalMachinesBuilt}</strong>
            <small>台实装</small>
          </div>
        </header>
        {plan.machineSummary.length === 0 ? (
          <div className="side-empty">无需生产设施。</div>
        ) : (
          <div className="facility-list">
            {plan.machineSummary.map((m) => (
              <div className="facility-row" key={m.machineId}>
                <ItemIcon itemId={m.machineId} size={32} />
                <div className="facility-info">
                  <div className="facility-name-line">
                    <strong>{m.machine.name}</strong>
                    <span className="facility-built">{m.built} 台</span>
                  </div>
                  <small>
                    理论 {fmt(m.required, 2)} 台 · {m.recipeIds.length} 道工序 · {fmtKw(m.powerKw)}
                  </small>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

    </aside>
  );
}
