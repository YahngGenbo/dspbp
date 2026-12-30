import { BookOpen, Calculator, Info, LayoutDashboard, Moon, RotateCcw, Sun } from 'lucide-react';

export type TabId = 'calculator' | 'layout' | 'codex';
export type Theme = 'light' | 'dark';

interface Props {
  tab: TabId;
  theme: Theme;
  onTab: (tab: TabId) => void;
  onReset: () => void;
  onInfo: () => void;
  onToggleTheme: () => void;
}

export function Header({ tab, theme, onTab, onReset, onInfo, onToggleTheme }: Props) {
  return (
    <header className="app-header">
      <div className="header-inner">
        <button type="button" className="brand" onClick={() => onTab('calculator')} aria-label="星环工坊 · 回到生产计算">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 44 44" fill="none">
              <defs>
                <linearGradient id="brand-grad" x1="4" y1="4" x2="40" y2="40" gradientUnits="userSpaceOnUse">
                  <stop stopColor="#7ff7e3" />
                  <stop offset="1" stopColor="#4a9eff" />
                </linearGradient>
                <radialGradient id="brand-core" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(22 22) rotate(90) scale(6)">
                  <stop stopColor="#ffe6ae" />
                  <stop offset="1" stopColor="#ffb454" />
                </radialGradient>
              </defs>
              <circle cx="22" cy="22" r="6.5" fill="url(#brand-core)" />
              <ellipse cx="22" cy="22" rx="19" ry="7.2" transform="rotate(-28 22 22)" stroke="url(#brand-grad)" strokeWidth="1.8" />
              <ellipse cx="22" cy="22" rx="18" ry="6.4" transform="rotate(36 22 22)" stroke="url(#brand-grad)" strokeOpacity="0.55" strokeWidth="1.5" />
              <circle cx="37.3" cy="12.8" r="2.2" fill="#7ff7e3" />
              <path d="M22 3.5v4M22 36.5v4M3.5 22h4M36.5 22h4" stroke="#b9d7ff" strokeOpacity="0.4" strokeWidth="1.2" strokeLinecap="round" />
            </svg>
          </span>
          <span className="brand-text">
            <strong>星环工坊</strong>
            <small>DYSON FORGE</small>
          </span>
        </button>

        <nav className="main-nav" aria-label="主导航">
          <button
            type="button"
            className={`nav-item ${tab === 'calculator' ? 'is-active' : ''}`}
            onClick={() => onTab('calculator')}
            aria-current={tab === 'calculator' ? 'page' : undefined}
            data-testid="nav-calculator"
          >
            <Calculator size={16} />
            <span>生产计算</span>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'layout' ? 'is-active' : ''}`}
            onClick={() => onTab('layout')}
            aria-current={tab === 'layout' ? 'page' : undefined}
            data-testid="nav-layout"
          >
            <LayoutDashboard size={16} />
            <span>布局规划</span>
            <em>DEMO</em>
          </button>
          <button
            type="button"
            className={`nav-item ${tab === 'codex' ? 'is-active' : ''}`}
            onClick={() => onTab('codex')}
            aria-current={tab === 'codex' ? 'page' : undefined}
            data-testid="nav-codex"
          >
            <BookOpen size={16} />
            <span>配方图鉴</span>
          </button>
        </nav>

        <div className="header-actions">
          <span className="data-chip" title="原版游戏数据，含黑雾相关配方">
            <span className="pulse-dot" />
            原版数据 · 含黑雾
          </span>
          <button
            type="button"
            className="header-btn theme-toggle"
            onClick={onToggleTheme}
            title={theme === 'light' ? '切换到夜间模式' : '切换到亮色模式'}
            aria-label={theme === 'light' ? '切换到夜间模式' : '切换到亮色模式'}
            data-testid="theme-toggle"
          >
            {theme === 'light' ? <Moon size={15} /> : <Sun size={15} />}
            <span>{theme === 'light' ? '夜间' : '亮色'}</span>
          </button>
          <button type="button" className="header-btn" onClick={onInfo} data-testid="open-info">
            <Info size={15} />
            <span>计算口径</span>
          </button>
          <button type="button" className="header-btn icon-only" onClick={onReset} title="重置为默认蓝图" aria-label="重置为默认蓝图">
            <RotateCcw size={15} />
          </button>
        </div>
      </div>
    </header>
  );
}
