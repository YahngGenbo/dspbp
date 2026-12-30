import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  ArrowDown,
  ArrowRight,
  Boxes,
  Crosshair,
  Eye,
  EyeOff,
  FlaskConical,
  GripVertical,
  Info,
  Layers3,
  LayoutDashboard,
  Maximize2,
  Minus,
  Move,
  Plus,
  Recycle,
  RotateCcw,
  Route,
  SlidersHorizontal,
  Sparkles,
  Tag,
  Zap,
} from 'lucide-react';
import { ItemIcon } from './ItemIcon';
import {
  PROLIFERATORS,
  RAW_ITEMS,
  fmt,
  fmtKw,
  itemsById,
  type PlanResult,
  type Step,
} from '../lib/engine';
import {
  GRID,
  RAW_GAP,
  SINK_H,
  SINK_W,
  bezierPath,
  buildLayout,
  computeLinkEndpoints,
  cubicPoint,
  flowTotal,
  footprintForMachine,
  itemColor,
  type LayoutLink,
  type LayoutModule,
  type LayoutPlan,
  type LinkEnd,
  type Point,
} from '../lib/layout';

interface Props {
  plan: PlanResult;
  onOpenCalculator: () => void;
}

type Selection =
  | { type: 'module'; id: string }
  | { type: 'machine'; moduleId: string; machineId: string }
  | { type: 'link'; id: string }
  | { type: 'raw'; itemId: number }
  | null;

type Interaction =
  | { type: 'pan'; sx: number; sy: number; tx: number; ty: number }
  | { type: 'module'; id: string; sx: number; sy: number; ox: number; oy: number; k: number; w: number; h: number }
  | null;

interface View {
  k: number;
  tx: number;
  ty: number;
}

const MIN_ZOOM = 0.08;
const MAX_ZOOM = 2.4;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function rawLabel(itemId: number): string {
  return itemsById[itemId]?.name ?? RAW_ITEMS[itemId]?.label ?? `#${itemId}`;
}

export function LayoutView({ plan, onOpenCalculator }: Props) {
  const layouts = useMemo(() => ({ horizontal: buildLayout(plan, 'horizontal'), vertical: buildLayout(plan, 'vertical') }), [plan]);
  const autoOrientation = useMemo(() => {
    // Heuristic for the desktop canvas aspect (~812 × 759): pick whichever flow direction fills more of the stage.
    const fitScore = (w: number, h: number) => Math.min(770 / Math.max(1, w), 717 / Math.max(1, h));
    const hScore = fitScore(layouts.horizontal.width, layouts.horizontal.height);
    const vScore = fitScore(layouts.vertical.width, layouts.vertical.height);
    return vScore > hScore * 1.04 ? 'vertical' : 'horizontal';
  }, [layouts]);
  const [orientation, setOrientation] = useState<'auto' | 'horizontal' | 'vertical'>('auto');
  const baseLayout = layouts[orientation === 'auto' ? autoOrientation : orientation];
  const moduleById = useMemo(() => new Map(baseLayout.modules.map((m) => [m.id, m])), [baseLayout]);
  const [positions, setPositions] = useState<Record<string, Point>>(() => Object.fromEntries(baseLayout.modules.map((m) => [m.id, { x: m.x, y: m.y }])));
  const [view, setView] = useState<View>({ k: 1, tx: 0, ty: 0 });
  const [selection, setSelection] = useState<Selection>(null);
  const [hoverLink, setHoverLink] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [panning, setPanning] = useState(false);
  const [showLinks, setShowLinks] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [showSpray, setShowSpray] = useState(false);
  const [autoTick, setAutoTick] = useState(0);

  const viewportRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef(view);
  const positionsRef = useRef(positions);
  const interactRef = useRef<Interaction>(null);
  const autoFitRef = useRef(true);
  const selectionRef = useRef(selection);
  selectionRef.current = selection;
  useEffect(() => { viewRef.current = view; }, [view]);
  useEffect(() => { positionsRef.current = positions; }, [positions]);
  useEffect(() => { setShowLabels(true); setShowSpray(false); }, [baseLayout.signature]);

  /* ------------------------- fit & resize ------------------------- */
  const fitView = useCallback(() => {
    const el = viewportRef.current;
    if (!el) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    if (!w || !h) return;
    const pad = 21;
    const k = clamp(Math.min((w - pad * 2) / baseLayout.width, (h - pad * 2) / baseLayout.height), MIN_ZOOM, 1.02);
    const next = { k, tx: (w - baseLayout.width * k) / 2, ty: (h - baseLayout.height * k) / 2 };
    viewRef.current = next;
    setView(next);
  }, [baseLayout.width, baseLayout.height]);

  useLayoutEffect(() => {
    const next = Object.fromEntries(baseLayout.modules.map((m) => [m.id, { x: m.x, y: m.y }]));
    positionsRef.current = next;
    setPositions(next);
    setSelection(null);
    setHoverLink(null);
    autoFitRef.current = true;
    fitView();
    setAutoTick((t) => t + 1);
  }, [baseLayout.signature, fitView, baseLayout.modules]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (autoFitRef.current) fitView();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fitView]);

  /* ------------------------- wheel zoom --------------------------- */
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      autoFitRef.current = false;
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      setView((v) => {
        const k2 = clamp(v.k * Math.exp(-e.deltaY * 0.0012), MIN_ZOOM, MAX_ZOOM);
        const wx = (mx - v.tx) / v.k;
        const wy = (my - v.ty) / v.k;
        const next = { k: k2, tx: mx - wx * k2, ty: my - wy * k2 };
        viewRef.current = next;
        return next;
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  /* --------------------- global pointer tracking ------------------ */
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const it = interactRef.current;
      if (!it) return;
      if (it.type === 'pan') {
        setView((v) => {
          const next = { ...v, tx: it.tx + (e.clientX - it.sx), ty: it.ty + (e.clientY - it.sy) };
          viewRef.current = next;
          return next;
        });
      } else {
        const nx = clamp(it.ox + (e.clientX - it.sx) / it.k, 0, Math.max(0, baseLayout.width - it.w));
        const ny = clamp(it.oy + (e.clientY - it.sy) / it.k, 0, Math.max(0, baseLayout.height - it.h));
        const snapped = { x: Math.round(nx / (GRID / 2)) * (GRID / 2), y: Math.round(ny / (GRID / 2)) * (GRID / 2) };
        setPositions((prev) => {
          const next = { ...prev, [it.id]: snapped };
          positionsRef.current = next;
          return next;
        });
      }
    };
    const onUp = () => {
      if (!interactRef.current) return;
      interactRef.current = null;
      setDraggingId(null);
      setPanning(false);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
  }, [baseLayout.width, baseLayout.height]);

  /* ------------------------- interactions ------------------------- */
  const startPan = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('[data-interactive]')) return;
    autoFitRef.current = false;
    setPanning(true);
    setSelection(null);
    setHoverLink(null);
    interactRef.current = { type: 'pan', sx: e.clientX, sy: e.clientY, tx: viewRef.current.tx, ty: viewRef.current.ty };
  };

  const startModuleDrag = (e: ReactPointerEvent<HTMLDivElement>, m: LayoutModule) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    autoFitRef.current = false;
    setSelection({ type: 'module', id: m.id });
    setDraggingId(m.id);
    const p = positionsRef.current[m.id] ?? { x: m.x, y: m.y };
    interactRef.current = { type: 'module', id: m.id, sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y, k: viewRef.current.k, w: m.width, h: m.height };
  };

  const resetPositions = () => {
    const next = Object.fromEntries(baseLayout.modules.map((m) => [m.id, { x: m.x, y: m.y }]));
    positionsRef.current = next;
    setPositions(next);
    autoFitRef.current = true;
    fitView();
    setAutoTick((t) => t + 1);
  };

  const zoomBy = (factor: number) => {
    const el = viewportRef.current;
    if (!el) return;
    autoFitRef.current = false;
    const mx = el.clientWidth / 2;
    const my = el.clientHeight / 2;
    setView((v) => {
      const k2 = clamp(v.k * factor, MIN_ZOOM, MAX_ZOOM);
      const wx = (mx - v.tx) / v.k;
      const wy = (my - v.ty) / v.k;
      const next = { k: k2, tx: mx - wx * k2, ty: my - wy * k2 };
      viewRef.current = next;
      return next;
    });
  };

  /* ------------------------- link geometry ------------------------ */
  const visibleLinks = useMemo(() => baseLayout.links.filter((l) => !l.spray || showSpray), [baseLayout.links, showSpray]);
  const hasSprayLinks = useMemo(() => baseLayout.links.some((l) => l.spray), [baseLayout.links]);
  const endpoints = useMemo(() => computeLinkEndpoints(baseLayout, positions), [baseLayout, positions]);
  const geometries = useMemo(
    () =>
      visibleLinks.map((link) => {
        const ep = endpoints.get(link.id);
        if (!ep) return null;
        const bz = bezierPath(ep.start, ep.end, baseLayout.orientation);
        const mid = cubicPoint(0.5, ep.start, bz.c1, bz.c2, ep.end);
        return { link, ...bz, mid };
      }).filter((g): g is NonNullable<typeof g> => !!g),
    [visibleLinks, endpoints, baseLayout.orientation],
  );

  const focusedModuleId = selection && (selection.type === 'module' || selection.type === 'machine') ? (selection.type === 'module' ? selection.id : selection.moduleId) : null;
  const focusedLinkId = hoverLink ?? (selection?.type === 'link' ? selection.id : null);
  const activeLinkIds = new Set<string>();
  if (visibleLinks.length) {
    if (focusedLinkId) activeLinkIds.add(focusedLinkId);
    else if (focusedModuleId) {
      for (const l of visibleLinks) {
        if ((l.from.kind === 'module' && l.from.moduleId === focusedModuleId) || (l.to.kind === 'module' && l.to.moduleId === focusedModuleId)) activeLinkIds.add(l.id);
      }
    } else if (selection?.type === 'raw') {
      for (const l of visibleLinks) if (l.from.kind === 'raw' && l.from.itemId === selection.itemId) activeLinkIds.add(l.id);
    }
  }
  const hasLinkFocus = activeLinkIds.size > 0;
  const selectedMachineId = selection?.type === 'machine' ? selection.machineId : null;

  const endLabel = (e: LinkEnd): string => {
    if (e.kind === 'raw') return `原料入口 · ${rawLabel(e.itemId)}`;
    if (e.kind === 'sink') return `成品出口 · ${plan.target.name}`;
    return `工段 · ${moduleById.get(e.moduleId)?.title ?? e.moduleId}`;
  };

  const rawConsumers = (itemId: number) => baseLayout.links.filter((l) => l.from.kind === 'raw' && l.from.itemId === itemId);

  /* ------------------------- inspector data ----------------------- */
  const selectedModule = (() => {
    if (selection?.type === 'module') return moduleById.get(selection.id) ?? null;
    if (selection?.type === 'machine') return moduleById.get(selection.moduleId) ?? null;
    return null;
  })();
  const selectedMachineIndex = (() => {
    if (selection?.type !== 'machine' || !selectedModule) return null;
    return selectedModule.machines.find((m) => m.id === selection.machineId) ?? null;
  })();
  const selectedLink = selection?.type === 'link' ? baseLayout.links.find((l) => l.id === selection.id) ?? null : null;
  const selectedRaw = selection?.type === 'raw' ? baseLayout.rawNodes.find((n) => n.itemId === selection.itemId) ?? null : null;

  /* ------------------------- lane captions ------------------------ */
  const laneGuides = useMemo(() => {
    if (baseLayout.modules.length === 0) return [] as { id: string; x: number; y: number; w: number; title: string; sub: string; color: string }[];
    const guides: { id: string; x: number; y: number; w: number; title: string; sub: string; color: string }[] = [];
    const firstRaw = [...baseLayout.rawNodes].sort((a, b) => a.y - b.y)[0];
    if (firstRaw) {
      guides.push({ id: 'raw', x: firstRaw.x, y: Math.max(3, firstRaw.y - (baseLayout.orientation === 'vertical' ? 24 : 27)), w: firstRaw.w, title: '原料入口', sub: 'INPUT', color: '#5eead4' });
    }
    for (let l = 0; l < baseLayout.layerCount; l++) {
      const layer = baseLayout.modules.filter((m) => m.layer === l);
      if (!layer.length) continue;
      const minX = Math.min(...layer.map((m) => m.x));
      const maxX = Math.max(...layer.map((m) => m.x + m.width));
      const minY = Math.min(...layer.map((m) => m.y));
      const isLast = l === baseLayout.layerCount - 1;
      const isFirst = l === 0;
      const title = baseLayout.layerCount === 1 ? '成品总装' : isFirst ? '基础加工' : isLast ? '成品总装' : '中间体制备';
      const sub = baseLayout.layerCount === 1 ? 'FINAL' : isFirst ? 'STAGE 01' : isLast ? `STAGE ${String(l + 1).padStart(2, '0')}` : `STAGE ${String(l + 1).padStart(2, '0')}`;
      if (baseLayout.orientation === 'vertical') {
        // Vertical flow: pin stage captions to the left gutter, clear of the downward belt lanes.
        guides.push({ id: `layer${l}`, x: 24, y: Math.max(3, minY - 26), w: Math.max(118, Math.min(156, maxX - minX)), title, sub, color: isLast ? '#ffcf7b' : isFirst ? '#82c4ff' : '#a6c2e8' });
      } else {
        guides.push({ id: `layer${l}`, x: minX, y: Math.max(3, minY - 27), w: maxX - minX, title, sub, color: isLast ? '#ffcf7b' : isFirst ? '#82c4ff' : '#a6c2e8' });
      }
    }
    guides.push({
      id: 'sink',
      x: baseLayout.orientation === 'vertical' ? Math.max(24, baseLayout.sink.x - 126) : baseLayout.sink.x,
      y: Math.max(3, baseLayout.sink.y - 27),
      w: baseLayout.orientation === 'vertical' ? 156 : baseLayout.sink.w,
      title: '成品出口',
      sub: 'OUTPUT',
      color: '#ffcf7b',
    });
    return guides;
  }, [baseLayout]);

  /* ------------------------- derived overview --------------------- */
  const categoryStats = useMemo(() => {
    const map = new Map<string, { label: string; color: string; built: number; modules: number }>();
    for (const m of baseLayout.modules) {
      const entry = map.get(m.accent.label) ?? { label: m.accent.label, color: m.accent.main, built: 0, modules: 0 };
      entry.built += m.step.machinesBuilt;
      entry.modules += 1;
      map.set(m.accent.label, entry);
    }
    return [...map.values()].sort((a, b) => b.built - a.built);
  }, [baseLayout.modules]);

  const navModules = useMemo(() => [...baseLayout.modules].sort((a, b) => a.layer - b.layer || a.y - b.y || a.x - b.x), [baseLayout.modules]);
  const avgLoad = plan.totalMachinesBuilt > 0 ? plan.totalMachinesExact / plan.totalMachinesBuilt : 0;
  const layoutSelectModule = (id: string) => setSelection({ type: 'module', id });

  return (
    <div className="page layout-page">
      <div className="layout-topline">
        <div className="layout-heading">
          <div className="eyebrow">
            <span className="eyebrow-pip amber" />
            LAYOUT STUDIO <span className="eyebrow-slash">/</span> 布局规划 <span className="demo-chip">DEMO</span>
          </div>
          <div className="layout-title-row">
            <h1>车间布局沙盘</h1>
          </div>
        </div>
        <button type="button" className="btn-ghost layout-back" onClick={onOpenCalculator}>
          <SlidersHorizontal size={14} /> 调整生产方案
        </button>
      </div>

      <div className="layout-workspace">
        {/* --------------------------- left rail --------------------------- */}
        <aside className="layout-side panel">
          <header className="layout-side-head">
            <div>
              <div className="panel-eyebrow"><Layers3 size={13} /> MODULES</div>
              <h3>工段导航</h3>
            </div>
            <button type="button" className="icon-btn small" onClick={resetPositions} title="还原自动排布" aria-label="还原自动排布">
              <RotateCcw size={14} />
            </button>
          </header>
          {baseLayout.modules.length === 0 ? (
            <div className="side-empty">当前方案暂无可布局工段。</div>
          ) : (
            <>
              <div className="module-nav">
                {navModules.map((m) => {
                  const active = selection && (selection.type === 'module' || selection.type === 'machine') && (selection.type === 'module' ? selection.id === m.id : selection.moduleId === m.id);
                  return (
                    <button
                      key={m.id}
                      type="button"
                      className={`module-nav-row ${active ? 'is-active' : ''}`}
                      style={{ ['--nav-accent' as string]: m.accent.main } as CSSProperties}
                      onClick={() => layoutSelectModule(m.id)}
                    >
                      <span className="nav-dot" />
                      <span className="nav-text">
                        <strong>{m.title}</strong>
                        <small>{m.subtitle}</small>
                      </span>
                      <span className="nav-count">×{m.step.machinesBuilt}</span>
                    </button>
                  );
                })}
              </div>
              <div className="side-divider" />
              <div className="side-mini-block">
                <div className="side-mini-title"><Crosshair size={12} /> 当前蓝图</div>
                <div className="blueprint-mini">
                  <ItemIcon itemId={plan.target.id} size={36} />
                  <div>
                    <strong>{plan.target.name}</strong>
                    <small>{fmt(plan.config.ratePerMin, 2)} 件/min · {plan.totalMachinesBuilt} 台设施</small>
                  </div>
                </div>
                {plan.byproducts.length > 0 && (
                  <div className="mini-byproducts">
                    <span><Recycle size={12} /> 副产物余量</span>
                    {plan.byproducts.map((b) => (
                      <small key={b.itemId}>{itemsById[b.itemId]?.name} +{fmt(b.amount, 2)}/min</small>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </aside>

        {/* --------------------------- canvas ----------------------------- */}
        <section className="canvas-card panel">
          <header className="canvas-toolbar">
            <div className="canvas-blueprint">
              <ItemIcon itemId={plan.target.id} size={28} />
              <div>
                <strong>{plan.target.name}</strong>
                <small>{fmt(plan.config.ratePerMin, 2)} /min · {baseLayout.layerCount} 层 · {baseLayout.modules.length} 工段</small>
              </div>
            </div>
            <div className="canvas-tools">
              <div className="orientation-group" role="group" aria-label="料流排布方向">
                <button type="button" className={orientation === 'auto' ? 'is-active' : ''} onClick={() => setOrientation('auto')} title={`自动选择（当前：${autoOrientation === 'vertical' ? '纵向 ↓' : '横向 →'}）`} aria-pressed={orientation === 'auto'} data-testid="orient-auto">
                  <Sparkles size={12} /> 自动
                </button>
                <button type="button" className={orientation === 'horizontal' ? 'is-active' : ''} onClick={() => setOrientation('horizontal')} title="横向流水：原料在左，成品在右" aria-pressed={orientation === 'horizontal'} data-testid="orient-horizontal">
                  <ArrowRight size={12} /> 横向
                </button>
                <button type="button" className={orientation === 'vertical' ? 'is-active' : ''} onClick={() => setOrientation('vertical')} title="纵向流水：原料在上，成品在下" aria-pressed={orientation === 'vertical'} data-testid="orient-vertical">
                  <ArrowDown size={12} /> 纵向
                </button>
              </div>
              <button type="button" className={`tool-toggle ${showLinks ? 'is-on' : ''}`} onClick={() => setShowLinks((v) => !v)} aria-pressed={showLinks}>
                {showLinks ? <Eye size={14} /> : <EyeOff size={14} />} 料流连线
              </button>
              <button type="button" className={`tool-toggle ${showLabels && showLinks ? 'is-on' : ''}`} onClick={() => setShowLabels((v) => !v)} aria-pressed={showLabels} disabled={!showLinks}>
                <Tag size={14} /> 流量标签
              </button>
              {hasSprayLinks && (
                <button type="button" className={`tool-toggle amber ${showSpray && showLinks ? 'is-on' : ''}`} onClick={() => setShowSpray((v) => !v)} aria-pressed={showSpray} disabled={!showLinks} data-testid="toggle-spray" title="显示增产剂送往各工段的喷涂反馈虚线">
                  <FlaskConical size={13} /> 喷涂流
                </button>
              )}
            </div>
          </header>

          <div className={`canvas-shell ${panning ? 'is-panning' : ''}`}>
            <div
              ref={viewportRef}
              className={`layout-viewport ${panning ? 'is-panning' : ''}`}
              onPointerDown={startPan}
              style={{
                backgroundSize: `${GRID * view.k * 2}px ${GRID * view.k * 2}px, ${GRID * view.k * 2}px ${GRID * view.k * 2}px, ${GRID * view.k}px ${GRID * view.k}px, ${GRID * view.k}px ${GRID * view.k}px`,
                backgroundPosition: `${view.tx}px ${view.ty}px, ${view.tx}px ${view.ty}px, ${view.tx}px ${view.ty}px, ${view.tx}px ${view.ty}px`,
              }}
              data-testid="layout-viewport"
            >
              {baseLayout.modules.length === 0 ? (
                <div className="canvas-empty">
                  <div className="empty-orbit"><LayoutDashboard size={28} /></div>
                  <h3>暂无可布局工段</h3>
                  <p>{plan.warnings[0] ?? '请先在「生产计算」选择目标产物与产能。'}</p>
                  <button type="button" className="btn-primary" onClick={onOpenCalculator}>回到生产计算</button>
                </div>
              ) : (
                <div
                  className={`layout-world is-${baseLayout.orientation} ${hasLinkFocus ? 'has-focus' : ''} ${panning ? 'is-panning' : ''}`}
                  style={{ width: baseLayout.width, height: baseLayout.height, transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.k})` }}
                >
                  <div className="lane-guides" aria-hidden="true">
                    {laneGuides.map((g) => (
                      <div key={g.id} className="lane-guide" style={{ left: g.x, top: g.y, width: g.w, ['--guide-color' as string]: g.color } as CSSProperties}>
                        <span className="guide-pip" />
                        <span className="guide-title">{g.title}</span>
                        <small>{g.sub}</small>
                        <i />
                      </div>
                    ))}
                  </div>
                  {showLinks && (
                    <svg className="flow-layer" width={baseLayout.width} height={baseLayout.height} viewBox={`0 0 ${baseLayout.width} ${baseLayout.height}`} aria-hidden="true">
                      <defs>
                        <linearGradient id="raw-fade" x1="0" y1="0" x2="1" y2="0">
                          <stop offset="0" stopColor="#7ff7e3" stopOpacity="0.3" />
                          <stop offset="1" stopColor="#7ff7e3" stopOpacity="1" />
                        </linearGradient>
                      </defs>
                      {geometries.map((g) => {
                        const { link, d } = g;
                        const color = link.spray ? '#ffd166' : itemColor(link.itemId);
                        const isActive = activeLinkIds.has(link.id);
                        const dim = hasLinkFocus && !isActive;
                        const isSelected = selection?.type === 'link' && selection.id === link.id;
                        return (
                          <g key={link.id} className={`flow-group ${isActive ? 'is-active' : ''} ${dim ? 'is-dim' : ''} ${isSelected ? 'is-selected' : ''} ${link.spray ? 'is-spray' : ''}`}>
                            <path className="flow-glow" d={d} stroke={color} />
                            <path
                              className="flow-link"
                              d={d}
                              stroke={color}
                              strokeDasharray={link.spray ? '2 6' : undefined}
                            />
                          </g>
                        );
                      })}
                    </svg>
                  )}

                  {showLinks && (
                    <svg className="flow-labels-layer" width={baseLayout.width} height={baseLayout.height} viewBox={`0 0 ${baseLayout.width} ${baseLayout.height}`} aria-hidden="true">
                      {geometries.map(({ link, mid }) => {
                        const isActive = activeLinkIds.has(link.id);
                        const selected = selection?.type === 'link' && selection.id === link.id;
                        const defaultLabel = showLabels && !link.spray && link.from.kind === 'module' && link.to.kind !== 'sink' && link.amount >= 0.05;
                        if (!isActive && !defaultLabel) return null;
                        const itemName = link.spray ? `${itemsById[link.itemId]?.name} 喷涂` : itemsById[link.itemId]?.name;
                        const text = isActive || selected
                          ? `${itemName} ${fmt(link.amount, link.amount < 1 ? 2 : 2)}/m`
                          : fmt(link.amount, link.amount < 10 ? 2 : 0);
                        const cjk = /[\u4e00-\u9fff]/.test(text);
                        const w = [...text].reduce((s, ch) => s + (/[\u4e00-\u9fff]/.test(ch) ? 10.2 : 6.1), 0) + 18;
                        const color = link.spray ? '#ffd166' : itemColor(link.itemId);
                        return (
                          <g key={link.id} className={`flow-label ${isActive ? 'is-active' : ''}`} transform={`translate(${mid.x - w / 2}, ${mid.y - 10})`}>
                            <rect width={w} height={20} rx={10} fill="#08121f" stroke={color} strokeOpacity={isActive ? 0.9 : 0.32} strokeWidth={1} />
                            <circle cx={9} cy={10} r={2.4} fill={color} />
                            <text x={15} y={13.8} fontSize={10.5} fontWeight={isActive ? 650 : 550} fill={isActive ? '#f2f8ff' : '#c6d7ec'} fontFamily={cjk ? 'Microsoft YaHei, PingFang SC, sans-serif' : 'Space Grotesk Variable, sans-serif'}>
                              {text}
                            </text>
                          </g>
                        );
                      })}
                    </svg>
                  )}

                  {/* invisible hit paths live above modules so belts can be clicked in gaps */}
                  {showLinks && (
                    <svg className="flow-hit-layer" width={baseLayout.width} height={baseLayout.height} viewBox={`0 0 ${baseLayout.width} ${baseLayout.height}`}>
                      {geometries.map(({ link, d }) => (
                        <path
                          key={link.id}
                          d={d}
                          className="flow-hit"
                          data-interactive="true"
                          data-link-id={link.id}
                          onPointerEnter={() => setHoverLink(link.id)}
                          onPointerLeave={() => setHoverLink((cur) => (cur === link.id ? null : cur))}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelection({ type: 'link', id: link.id });
                          }}
                        />
                      ))}
                    </svg>
                  )}

                  {baseLayout.rawNodes.map((n) => {
                    const active = selection?.type === 'raw' && selection.itemId === n.itemId;
                    const color = itemColor(n.itemId);
                    return (
                      <button
                        key={n.itemId}
                        type="button"
                        className={`raw-node ${active ? 'is-active' : ''}`}
                        style={{ left: n.x, top: n.y, width: n.w, height: n.h, ['--node-color' as string]: color } as CSSProperties}
                        onClick={(e) => { e.stopPropagation(); setSelection({ type: 'raw', itemId: n.itemId }); }}
                        data-interactive="true"
                        data-raw={n.itemId}
                      >
                        <ItemIcon itemId={n.itemId} size={30} />
                        <span className="raw-node-text">
                          <strong>{itemsById[n.itemId]?.name}</strong>
                          <small>{fmt(n.amount, n.amount >= 100 ? 0 : 2)} <em>/min</em></small>
                        </span>
                        <span className="raw-node-port" />
                      </button>
                    );
                  })}

                  {baseLayout.modules.map((m) => {
                    const pos = positions[m.id] ?? { x: m.x, y: m.y };
                    const isSelModule = selection && (selection.type === 'module' || selection.type === 'machine') && (selection.type === 'module' ? selection.id === m.id : selection.moduleId === m.id);
                    const step = m.step;
                    return (
                      <div
                        key={m.id}
                        className={`layout-module ${isSelModule ? 'is-selected' : ''} ${draggingId === m.id ? 'is-dragging' : ''}`}
                        style={{ left: pos.x, top: pos.y, width: m.width, height: m.height, ['--accent' as string]: m.accent.main, ['--accent-rgb' as string]: m.accent.rgb } as CSSProperties}
                        data-interactive="true"
                        data-module={m.id}
                        onClick={(e) => { e.stopPropagation(); setSelection({ type: 'module', id: m.id }); }}
                      >
                        <div
                          className="module-header"
                          onPointerDown={(e) => startModuleDrag(e, m)}
                          title={`拖动以调整「${m.title}」的位置`}
                        >
                          <span className="module-dot" />
                          <span className="module-title">{m.title}</span>
                          <span className="module-count">×{step.machinesBuilt}</span>
                          <GripVertical size={13} className="module-grip" />
                        </div>
                        {m.machines.map((machine) => {
                          const selected = selectedMachineId === machine.id;
                          const iconSize = Math.max(20, Math.min(machine.w, machine.h) - 10);
                          const showBar = machine.w >= 48 && step.machinesBuilt > 1;
                          return (
                            <button
                              key={machine.id}
                              type="button"
                              className={`machine-tile ${selected ? 'is-selected' : ''}`}
                              style={{ left: machine.relX, top: machine.relY, width: machine.w, height: machine.h }}
                              aria-label={`${m.title} 第 ${machine.index + 1} 台 ${step.machine.name}`}
                              title={`${m.title} · 设备 #${machine.index + 1} · 负载 ${fmt(step.utilization * 100, 0)}%`}
                              data-machine={machine.id}
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelection({ type: 'machine', moduleId: m.id, machineId: machine.id });
                              }}
                            >
                              <ItemIcon itemId={step.machineId} size={iconSize} tile={false} />
                              {showBar && (
                                <span className="tile-load" aria-hidden="true"><i style={{ width: `${clamp(step.utilization * 100, 0, 100)}%` }} /></span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    className={`sink-node ${selection && !selectedLink ? 'is-quiet' : ''}`}
                    style={{ left: baseLayout.sink.x, top: baseLayout.sink.y, width: SINK_W, height: SINK_H }}
                    onClick={(e) => { e.stopPropagation(); setSelection(null); }}
                    data-interactive="true"
                    data-sink="true"
                  >
                    <span className="sink-arrow" aria-hidden="true"><ArrowRight size={16} /></span>
                    <ItemIcon itemId={plan.target.id} size={40} />
                    <span className="sink-text">
                      <small>成品出口</small>
                      <strong>{plan.target.name}</strong>
                      <em>{fmt(plan.config.ratePerMin, 2)} /min</em>
                    </span>
                  </button>
                </div>
              )}
            </div>

            {baseLayout.modules.length > 0 && (
              <>
                <div className="viewport-badge">
                  <span className="live-dot" /> 布局沙盘 · {baseLayout.layerCount} 层料流
                </div>
                <div className="zoom-cluster">
                  <button type="button" onClick={() => zoomBy(1.2)} title="放大" aria-label="放大"><Plus size={15} /></button>
                  <span title="当前缩放">{Math.round(view.k * 100)}%</span>
                  <button type="button" onClick={() => zoomBy(1 / 1.2)} title="缩小" aria-label="缩小"><Minus size={15} /></button>
                  <i />
                  <button type="button" onClick={() => { autoFitRef.current = true; fitView(); }} title="适配视图" aria-label="适配视图"><Maximize2 size={14} /></button>
                </div>
                <div className="canvas-hint">
                  <Move size={13} /> 拖动工段
                  <span>·</span> 拖拽空白平移
                  <span>·</span> 滚轮缩放
                  <span>·</span> 点击查看
                </div>
              </>
            )}
          </div>
        </section>

        {/* --------------------------- inspector -------------------------- */}
        <aside className="inspector panel">
          <header className="inspector-head">
            <div className="panel-eyebrow"><Crosshair size={13} /> INSPECTOR</div>
            <div className="inspector-title-row">
              <h3>
                {selectedModule ? (selection?.type === 'machine' ? '设备检视' : '工段检视') : selectedLink ? '料流检视' : selectedRaw ? '原料入口' : '车间总览'}
              </h3>
              {(selection || selectedRaw) && (
                <button type="button" className="icon-btn small" onClick={() => setSelection(null)} title="返回总览" aria-label="返回总览">
                  <RotateCcw size={13} />
                </button>
              )}
            </div>
          </header>
          <div className="inspector-body">
            {selectedModule ? (
              <ModuleInspector module={selectedModule} machineIndex={selectedMachineIndex} plan={plan} />
            ) : selectedLink ? (
              <LinkInspector link={selectedLink} plan={plan} fromLabel={endLabel(selectedLink.from)} toLabel={endLabel(selectedLink.to)} />
            ) : selectedRaw ? (
              <RawInspector node={selectedRaw} plan={plan} consumers={rawConsumers(selectedRaw.itemId)} moduleById={moduleById} />
            ) : (
              <OverviewInspector plan={plan} layout={baseLayout} categoryStats={categoryStats} avgLoad={avgLoad} />
            )}
          </div>
        </aside>
      </div>
      <span className="sr-only" aria-live="polite" data-testid="layout-tick">{autoTick}</span>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Inspector sub-views                                                */
/* ------------------------------------------------------------------ */

function OverviewInspector({
  plan,
  layout,
  categoryStats,
  avgLoad,
}: {
  plan: PlanResult;
  layout: LayoutPlan;
  categoryStats: { label: string; color: string; built: number; modules: number }[];
  avgLoad: number;
}) {
  return (
    <div className="inspector-overview">
      <div className="inspector-target">
        <ItemIcon itemId={plan.target.id} size={46} />
        <div>
          <small>当前布局对象</small>
          <strong>{plan.target.name}</strong>
          <span>{fmt(plan.config.ratePerMin, 2)} 件/min · {plan.totalMachinesBuilt} 台设施</span>
        </div>
      </div>

      <div className="inspector-section-title">车间构成</div>
      <div className="category-list">
        {categoryStats.map((c) => (
          <div className="category-row" key={c.label}>
            <span className="category-swatch" style={{ background: c.color, boxShadow: `0 0 10px ${c.color}66` }} />
            <span className="category-name">{c.label}工段</span>
            <small>{c.modules} 组</small>
            <strong>{c.built} 台</strong>
          </div>
        ))}
      </div>

      <div className="inspector-section-title">沙盘指标</div>
      <div className="inspector-stats">
        <div><span>工段总数</span><strong>{layout.modules.length}</strong></div>
        <div><span>布局层数</span><strong>{layout.layerCount}</strong></div>
        <div><span>料流连线</span><strong>{layout.links.length}</strong></div>
        <div><span>平均负载</span><strong>{fmt(avgLoad * 100, 0)}%</strong></div>
        <div><span>实装设施</span><strong>{plan.totalMachinesBuilt}</strong></div>
        <div><span>预估功耗</span><strong>{fmtKw(plan.totalPowerKw)}</strong></div>
      </div>

      {plan.config.proliferator > 0 && (
        <div className="inspector-tip amber">
          <FlaskConical size={14} />
          <p>喷涂产线排在最前；喷涂流默认隐藏，可在工具栏打开。</p>
        </div>
      )}

      <div className="inspector-tip">
        <Info size={14} />
        <p>规划示意，非逐格蓝图。方块数 = 实装台数。</p>
      </div>
    </div>
  );
}

function ModuleInspector({ module: m, machineIndex, plan }: { module: LayoutModule; machineIndex: { index: number } | null; plan: PlanResult }) {
  const step = m.step;
  const primary = itemsById[step.primaryItemId];
  const primaryOut = step.outputs.find((o) => o.itemId === step.primaryItemId) ?? step.outputs[0];
  const info = plan.config.proliferator > 0 ? PROLIFERATORS[plan.config.proliferator as 1 | 2 | 3] : null;
  const tier = plan.config.proliferator;
  const footprint = footprintForMachine(step.machineId);
  return (
    <div className="inspector-module" style={{ ['--ins-accent' as string]: m.accent.main } as CSSProperties}>
      <div className="inspector-hero">
        <div className="inspector-icon-wrap">
          <ItemIcon itemId={step.primaryItemId} size={48} />
          <span className="inspector-accent-dot" />
        </div>
        <div>
          <span className="accent-pill" style={{ color: m.accent.main, borderColor: `${m.accent.main}55`, background: `${m.accent.main}16` }}>{m.accent.label}工段</span>
          <h4>{step.recipe.name}</h4>
          <p>{m.subtitle}</p>
        </div>
      </div>

      {machineIndex && (
        <div className="selected-machine-note">
          <Boxes size={14} /> 已选中设备 <strong>#{machineIndex.index + 1}</strong> / 共 {step.machinesBuilt} 台 · {step.machine.name}
        </div>
      )}

      <div className="inspector-rate-card">
        <div>
          <small>{primary?.name} 产出</small>
          <strong>{fmt(primaryOut.amount, 2)}<em>/min</em></strong>
        </div>
        <div className="rate-card-side">
          <span>每分钟 {fmt(step.cycles, 2)} 次循环</span>
          <span>单次 {fmt(step.recipe.time, 2)}s{step.effect.speedMul > 1 ? ` → ${fmt(step.effectiveTime, 2)}s` : ''}</span>
        </div>
      </div>

      <div className="inspector-section-title">设施与负载</div>
      <div className="facility-highlight">
        <ItemIcon itemId={step.machineId} size={36} />
        <div>
          <strong>{step.machine.name}</strong>
          <small>单机 {(60 / step.effectiveTime).toFixed(2)} 次/min · 额定 {fmtKw((step.machine.powerKw ?? 0) * (step.effect.powerMul || 1))}{step.effect.powerMul > 1 ? '（含喷涂）' : ''}</small>
        </div>
        <span className="facility-footprint">{Math.round(footprint.w / GRID)}×{Math.round(footprint.h / GRID)} 格</span>
      </div>
      <div className="load-block">
        <div className="load-line">
          <span>实装 <strong>{step.machinesBuilt}</strong> 台 <small>理论 {fmt(step.machinesRequired, 2)} 台</small></span>
          <strong>{fmt(step.utilization * 100, 1)}%</strong>
        </div>
        <div className="load-track"><span style={{ width: `${clamp(step.utilization * 100, 0, 100)}%`, background: m.accent.main }} /></div>
      </div>

      <div className="inspector-stats compact">
        <div><span>每分钟循环</span><strong>{fmt(step.cycles, 2)}</strong></div>
        <div><span>运行功耗</span><strong>{fmtKw(step.powerKw)}</strong></div>
        <div><span>投入合计</span><strong>{fmt(flowTotal(step.inputs), 2)}<small>/m</small></strong></div>
        <div><span>产出合计</span><strong>{fmt(flowTotal(step.outputs), 2)}<small>/m</small></strong></div>
      </div>

      {step.effect.active && info && (
        <div className={`inspector-tip ${step.effect.powerMul > 1 ? 'amber' : ''}`}>
          <Zap size={14} />
          <p>
            {plan.config.proliferatorMode === 'extra'
              ? `${info.shortName} 增产生效：全部产出 ×${info.extra}，设施功耗 ×${info.power}。`
              : `${info.shortName} 加速生效：单机提速 ×${info.speed}，设施功耗 ×${info.power}。`}
            {step.sprayedInputs > 0 && ` 本工段喷涂 ${fmt(step.sprayedInputs, 2)} 件/min。`}
          </p>
        </div>
      )}
      {tier > 0 && !step.effect.active && (
        <div className="inspector-tip amber">
          <Info size={14} />
          <p>{step.effect.reason === 'extra-not-allowed' ? '该配方不支持额外产出喷涂，因此保持原生速度与基础功耗。' : '该配方不支持当前喷涂模式，保持基础状态。'}</p>
        </div>
      )}

      <div className="inspector-section-title">物料进出</div>
      <div className="io-block">
        <div className="io-row">
          <span className="io-caption">投入</span>
          <div className="io-chips">
            {step.inputs.map((i) => (
              <span className="io-chip" key={i.itemId}>
                <ItemIcon itemId={i.itemId} size={20} tile={false} />
                {itemsById[i.itemId]?.name}<strong>{fmt(i.amount, 2)}<small>/m</small></strong>
              </span>
            ))}
          </div>
        </div>
        <div className="io-row">
          <span className="io-caption">产出</span>
          <div className="io-chips">
            {step.outputs.map((o) => (
              <span className={`io-chip output ${o.itemId === step.primaryItemId ? 'is-main' : ''}`} key={o.itemId}>
                <ItemIcon itemId={o.itemId} size={20} tile={false} />
                {itemsById[o.itemId]?.name}<strong>{fmt(o.amount, 2)}<small>/m</small></strong>
              </span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function LinkInspector({ link, plan, fromLabel, toLabel }: { link: LayoutLink; plan: PlanResult; fromLabel: string; toLabel: string }) {
  const item = itemsById[link.itemId];
  const color = link.spray ? '#ffd166' : itemColor(link.itemId);
  const balance = plan.balances.find((b) => b.itemId === link.itemId);
  return (
    <div className="inspector-link">
      <div className="link-hero">
        <ItemIcon itemId={link.itemId} size={48} />
        <div>
          <span className="accent-pill" style={{ color, borderColor: `${color}55`, background: `${color}16` }}>{link.spray ? '喷涂料流' : '物料流'}</span>
          <h4>{item?.name}</h4>
          <p>{link.spray ? '喷涂消耗' : '工段间物料流'}</p>
        </div>
      </div>
      <div className="link-amount-card" style={{ borderColor: `${color}55` }}>
        <small>本段料流流量</small>
        <strong style={{ color }}>{fmt(link.amount, 2)}<em>/min</em></strong>
        <span>{fmt(link.amount, 3)} 件/min</span>
      </div>
      <div className="link-route">
        <div className="route-node">
          <small>来源</small>
          <strong>{fromLabel}</strong>
        </div>
        <div className="route-arrow" style={{ color }}><ArrowRight size={15} /><span /></div>
        <div className="route-node">
          <small>去向</small>
          <strong>{toLabel}</strong>
        </div>
      </div>
      {link.spray && (
        <div className="inspector-tip amber">
          <Info size={14} />
          <p>增产剂不进入配方，仅在上料前喷涂。</p>
        </div>
      )}
      {balance && (
        <>
          <div className="inspector-section-title">物料全链账本</div>
          <div className="inspector-stats">
            <div><span>总产出</span><strong>{fmt(balance.produced + balance.raw, 2)}</strong></div>
            <div><span>总消耗</span><strong>{fmt(balance.consumed, 2)}</strong></div>
            <div><span>目标需求</span><strong>{fmt(balance.demand, 2)}</strong></div>
            <div><span>余量</span><strong style={{ color: balance.surplus > 1e-4 ? '#ffb454' : undefined }}>{fmt(balance.surplus, 2)}</strong></div>
          </div>
        </>
      )}
    </div>
  );
}

function RawInspector({
  node,
  plan,
  consumers,
  moduleById,
}: {
  node: { itemId: number; amount: number };
  plan: PlanResult;
  consumers: LayoutLink[];
  moduleById: Map<string, LayoutModule>;
}) {
  const item = itemsById[node.itemId];
  const meta = RAW_ITEMS[node.itemId];
  const color = itemColor(node.itemId);
  return (
    <div className="inspector-raw">
      <div className="link-hero">
        <ItemIcon itemId={node.itemId} size={48} />
        <div>
          <span className="accent-pill" style={{ color, borderColor: `${color}55`, background: `${color}16` }}>{meta?.label ?? '原始资源'}</span>
          <h4>{item?.name}</h4>
          <p>外部输入</p>
        </div>
      </div>
      <div className="link-amount-card" style={{ borderColor: `${color}55` }}>
        <small>需开采 / 采集</small>
        <strong style={{ color }}>{fmt(node.amount, 2)}<em>/min</em></strong>
        <span>件/min · 全链合计</span>
      </div>
      <div className="inspector-section-title">送往 {consumers.length} 个工段</div>
      <div className="raw-consumer-list">
        {consumers.map((l) => {
          const m = l.to.kind === 'module' ? moduleById.get(l.to.moduleId) : undefined;
          return (
            <div className="raw-consumer-row" key={l.id}>
              <span className="consumer-dot" style={{ background: m?.accent.main ?? color }} />
              <span>{m?.title ?? '其他'}</span>
              <strong>{fmt(l.amount, 2)}<small>/min</small></strong>
            </div>
          );
        })}
      </div>
      <div className="inspector-tip">
        <Info size={14} />
        <p>全链合计；副产物余量不冲减开采量。</p>
      </div>
      <div className="inspector-stats compact">
        <div><span>目标产物</span><strong style={{ fontSize: 13 }}>{plan.target.name}</strong></div>
        <div><span>目标产能</span><strong>{fmt(plan.config.ratePerMin, 2)}<small>/m</small></strong></div>
      </div>
    </div>
  );
}
