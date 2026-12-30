import { useMemo, useState } from 'react';
import { ArrowRight, BookOpen, Clock3, Factory, Search, X } from 'lucide-react';
import { ItemIcon } from './ItemIcon';
import { game, fmt, itemsById, primaryOutputOf, recipesById, type Recipe } from '../lib/engine';
import { ALL_RECIPE_TYPES, itemSubtitle, recipeTypeLabel } from '../lib/catalog';

interface Props {
  onUseTarget: (itemId: number) => void;
}

function normalize(s: string): string {
  return s.replace(/\s+/g, '').toLowerCase();
}

export function CodexView({ onUseTarget }: Props) {
  const [query, setQuery] = useState('');
  const [type, setType] = useState(0);

  const recipes = useMemo(() => {
    const q = normalize(query);
    const relevance = (r: Recipe): number => {
      if (!q) return 0;
      const name = normalize(r.name);
      if (name === q) return 0;
      if (name.includes(q)) return 1;
      if (r.outputs.some((o) => normalize(itemsById[o.item]?.name ?? '').includes(q))) return 2;
      if (r.inputs.some((i) => normalize(itemsById[i.item]?.name ?? '').includes(q))) return 3;
      return 4;
    };
    return game.recipes
      .filter((r) => (type === 0 ? true : r.type === type))
      .filter((r) => {
        if (!q) return true;
        const names = [r.name, ...r.inputs.map((i) => itemsById[i.item]?.name), ...r.outputs.map((o) => itemsById[o.item]?.name)];
        return names.some((n) => normalize(n ?? '').includes(q));
      })
      .sort((a, b) => relevance(a) - relevance(b) || a.type - b.type || a.id - b.id);
  }, [query, type]);

  const countByType = useMemo(() => {
    const map = new Map<number, number>();
    map.set(0, game.recipes.length);
    for (const r of game.recipes) map.set(r.type, (map.get(r.type) ?? 0) + 1);
    return map;
  }, []);

  return (
    <div className="page codex-page">
      <section className="codex-hero">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-pip" />
            RECIPE CODEX
          </div>
          <h1>
            配方<span className="text-glow">图鉴</span>
          </h1>
        </div>
        <div className="codex-stats">
          <div><strong>{game.recipes.length}</strong><small>核心配方</small></div>
          <span className="codex-stat-divider" />
          <div><strong>{game.items.length}</strong><small>物品条目</small></div>
          <span className="codex-stat-divider" />
          <div><strong>{game.items.filter((i) => i.powerKw !== undefined).length}</strong><small>生产设施</small></div>
        </div>
      </section>

      <section className="codex-toolbar panel">
        <div className="codex-search">
          <Search size={17} />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索配方、原料或产物"
            aria-label="搜索配方"
            data-testid="codex-search"
          />
          {query && (
            <button type="button" className="icon-ghost" onClick={() => setQuery('')} aria-label="清空搜索">
              <X size={15} />
            </button>
          )}
        </div>
        <div className="codex-filters" role="group" aria-label="按配方类型筛选">
          {ALL_RECIPE_TYPES.map((t) => (
            <button
              key={t.type}
              type="button"
              className={`filter-pill ${type === t.type ? 'is-active' : ''}`}
              onClick={() => setType(t.type)}
            >
              {t.label}
              <small>{countByType.get(t.type) ?? 0}</small>
            </button>
          ))}
        </div>
      </section>

      <div className="codex-result-line">
        <span><BookOpen size={14} /> 共 <strong>{recipes.length}</strong> 条配方</span>
        {(query || type !== 0) && (
          <button type="button" className="btn-ghost sm" onClick={() => { setQuery(''); setType(0); }}>
            <X size={12} /> 清除筛选
          </button>
        )}
      </div>

      {recipes.length === 0 ? (
        <div className="panel codex-empty">
          <div className="empty-orbit"><Search size={26} /></div>
          <h3>没有匹配的配方</h3>
          <p>换个关键词或清除筛选。</p>
          <button type="button" className="btn-ghost" onClick={() => { setQuery(''); setType(0); }}>显示全部 {game.recipes.length} 条配方</button>
        </div>
      ) : (
        <div className="recipe-grid">
          {recipes.map((r) => (
            <RecipeCard key={r.id} recipe={r} onUseTarget={onUseTarget} />
          ))}
        </div>
      )}
    </div>
  );
}

function RecipeCard({ recipe, onUseTarget }: { recipe: Recipe; onUseTarget: (id: number) => void }) {
  const primary = itemsById[primaryOutputOf(recipe)];
  const facilities = recipe.factories.map((id) => itemsById[id]?.name).filter(Boolean);
  // Compress very long building lists.
  const facilityText = facilities.length > 2 ? `${facilities[0]} / ${facilities[facilities.length - 1]} 等 ${facilities.length} 种` : facilities.join(' / ');
  return (
    <article className={`recipe-card panel type-${recipe.type}`} data-recipe={recipe.id}>
      <header className="recipe-head">
        <ItemIcon itemId={primaryOutputOf(recipe)} size={44} />
        <div className="recipe-title">
          <h3>{recipe.name}</h3>
          <div className="recipe-meta">
            <span className="recipe-type">{recipeTypeLabel(recipe.type)}</span>
            <span><Clock3 size={12} /> {fmt(recipe.time, 2)} s / 次</span>
          </div>
        </div>
        <span className="recipe-id">#{recipe.id}</span>
      </header>

      <div className="recipe-formula">
        <div className="formula-col">
          <span className="formula-caption">投入</span>
          <div className="formula-chips">
            {recipe.inputs.map((inp) => (
              <span className="formula-chip" key={inp.item}>
                <ItemIcon itemId={inp.item} size={24} tile={false} />
                <span>{itemsById[inp.item]?.name}</span>
                <strong>×{inp.count}</strong>
              </span>
            ))}
          </div>
        </div>
        <span className="formula-arrow"><ArrowRight size={15} /></span>
        <div className="formula-col">
          <span className="formula-caption">产出</span>
          <div className="formula-chips">
            {recipe.outputs.map((out) => (
              <span className={`formula-chip output ${out.item === recipe.outputs[0].item ? 'is-main' : ''}`} key={out.item}>
                <ItemIcon itemId={out.item} size={24} tile={false} />
                <span>{itemsById[out.item]?.name}</span>
                <strong>×{out.count}</strong>
              </span>
            ))}
          </div>
        </div>
      </div>

      <footer className="recipe-foot">
        <div className="recipe-facility">
          <Factory size={13} />
          <span>{facilityText || '—'}</span>
        </div>
        <button type="button" className="recipe-use" onClick={() => onUseTarget(primaryOutputOf(recipe))} title={`以 ${primary?.name} 为目标打开计算器`}>
          去计算 <ArrowRight size={13} />
        </button>
      </footer>
    </article>
  );
}
