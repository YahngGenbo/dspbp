import { useEffect } from 'react';
import { FlaskConical, X } from 'lucide-react';

interface Props {
  open: boolean;
  onClose: () => void;
}

const SECTIONS = [
  {
    tag: '01',
    title: '游戏数据范围',
    body: '采用原版游戏数据（含黑雾相关配方），整理为 172 种物品、159 条核心配方。已剔除快速组装、无中生有、分馏塔专属与模组内容；数据口径参照 dsp-calc.pro 的公开原版数据集。',
  },
  {
    tag: '02',
    title: '线性规划 · 最小原料当量',
    body: '把每条启用配方的每分钟投产次数作为变量，在满足目标产出与各工序投入的前提下，最小化原矿、流体等原始资源的总开采件数。多产物配方按固定比例联产，余量列入「副产物余量」，不冲抵原料，也不计入目标产能。',
  },
  {
    tag: '03',
    title: '联产保护',
    body: '可燃冰制石墨烯、X 射线裂解、质能储存的副产氢不能成为无限多产主产物的理由。模型将这些配方的主产物产量限制在真实需求之内，避免为了副产氢而堆积大量反物质或石墨烯。',
  },
  {
    tag: '04',
    title: '设施台数与电力',
    body: '台数按每道工序独立向上取整；理论台数 = 每分钟循环次数 ÷ 单机每分钟循环次数，负载 = 理论台数 ÷ 实装台数。预估功耗按实际运行负载 × 设施基础功率 × 喷涂耗电倍率估算，不含采矿、物流运输、射线接收站与电网损耗。',
  },
  {
    tag: '05',
    title: '增产剂模型',
    body: 'Mk.I / II / III 的额外产出为 +12.5% / +20% / +25%，加速为 ×1.25 / ×1.5 / ×2，耗电为 ×1.3 / ×1.7 / ×2.5。仅支持加速的配方（如燃料棒、重氢、X 射线裂解等）在「增产」模式下自动不生效。增产剂产线按基础配方计入全链；基础喷涂次数为 12 / 24 / 60 次，计入增产剂自喷涂后的有效次数为 12 / 27 / 74 次/瓶，喷涂自耗作为线性项与产线联立求解。',
  },
  {
    tag: '06',
    title: '未纳入的边界',
    body: '默认重氢走微型粒子对撞机；手动切换「重氢分馏」时按分馏塔理论满速估算，未计传送带通过率。燃料热值、射线接收效率、戴森球发电与战斗消耗不在本工具范围；布局规划为概念沙盘，并非逐格游戏蓝图。',
  },
];

export function InfoModal({ open, onClose }: Props) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="info-modal" role="dialog" aria-modal="true" aria-labelledby="info-modal-title">
        <header className="info-modal-head">
          <div className="info-modal-badge"><FlaskConical size={22} /></div>
          <div>
            <div className="panel-eyebrow">METHODOLOGY</div>
            <h2 id="info-modal-title">计算口径与边界</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭计算口径" data-testid="close-info">
            <X size={18} />
          </button>
        </header>
        <div className="info-modal-body">
          <div className="info-grid">
            {SECTIONS.map((s) => (
              <section className="info-section" key={s.tag}>
                <span className="info-tag">{s.tag}</span>
                <div>
                  <h3>{s.title}</h3>
                  <p>{s.body}</p>
                </div>
              </section>
            ))}
          </div>
        </div>
        <footer className="info-modal-foot">
          <span>非官方工具 · 与 Youthcat Studio 无关</span>
          <button type="button" className="btn-primary" onClick={onClose}>关闭</button>
        </footer>
      </div>
    </div>
  );
}
