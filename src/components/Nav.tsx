import {
  ArrowUpRight,
  KeyRound,
  MessageCircle,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import type { SourceLike, Tab } from '../types';
import { cx } from '../lib/utils';
import { Logo, Wordmark } from './Logo';
import { ProviderMark } from './ProviderMark';

export const NAV_ITEMS: Array<{ id: Tab; label: string; icon: LucideIcon }> = [
  { id: 'chat', label: 'Chat', icon: MessageCircle },
  { id: 'models', label: 'Models', icon: Sparkles },
  { id: 'pool', label: 'Pool', icon: KeyRound },
  { id: 'settings', label: 'Settings', icon: SlidersHorizontal },
];

export function Sidebar({
  tab,
  onNavigate,
  readySources,
}: {
  tab: Tab;
  onNavigate: (tab: Tab) => void;
  readySources: SourceLike[];
}) {
  return (
    <aside className="sidebar">
      <button type="button" className="brand brand--side" onClick={() => onNavigate('chat')} aria-label="Kora home">
        <Logo size={38} />
        <Wordmark className="wordmark--lg" />
      </button>
      <p className="side-tagline">Free AI, pooled. One calm chat.</p>

      <nav className="side-nav" aria-label="Main navigation">
        <span className="side-label">Workspace</span>
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={cx('side-nav-item', active && 'side-nav-item--active')}
              onClick={() => onNavigate(item.id)}
              aria-current={active ? 'page' : undefined}
            >
              <Icon size={19} strokeWidth={active ? 2.2 : 1.8} />
              <span>{item.label}</span>
              {item.id === 'models' ? <span className="side-nav-hint">14 free</span> : null}
              {item.id === 'pool' && readySources.length > 0 ? <span className="side-nav-dot" aria-hidden="true" /> : null}
            </button>
          );
        })}
      </nav>

      <div className="side-spacer" />

      <section className="side-pool" aria-label="Live pool summary">
        <div className="side-pool-top">
          <span className="side-pool-eyebrow">Live pool</span>
          <Sparkles size={16} />
        </div>
        <div className="side-pool-count">
          {readySources.length} <span>{readySources.length === 1 ? 'source ready' : 'sources ready'}</span>
        </div>
        <div className="side-pool-marks">
          {readySources.slice(0, 5).map((source) => (
            <ProviderMark key={source.id} provider={source} size={26} />
          ))}
          {readySources.length === 0 ? <span className="side-pool-empty">No sources on yet</span> : null}
        </div>
        <p>No signup. No card. Auto failover included.</p>
        <button type="button" className="side-pool-link" onClick={() => onNavigate('pool')}>
          Manage pool <ArrowUpRight size={14} />
        </button>
      </section>

      <div className="side-foot">
        <ShieldCheck size={14} />
        <span>Chats stay on this device</span>
      </div>
    </aside>
  );
}

export function MobileTopBar({
  readyCount,
  onHome,
}: {
  readyCount: number;
  onHome: () => void;
}) {
  return (
    <header className="mobile-topbar">
      <button type="button" className="brand" onClick={onHome} aria-label="Kora home">
        <Logo size={30} />
        <Wordmark />
      </button>
      <span className={cx('topbar-pill', readyCount === 0 && 'topbar-pill--empty')}>
        <span className={cx('live-dot', readyCount > 0 && 'live-dot--pulse')} />
        {readyCount} live
      </span>
    </header>
  );
}

export function BottomNav({
  tab,
  onNavigate,
}: {
  tab: Tab;
  onNavigate: (tab: Tab) => void;
}) {
  return (
    <div className="bottom-nav-wrap">
      <nav className="bottom-nav" aria-label="Main navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={cx('nav-item', active && 'nav-item--active')}
              onClick={() => onNavigate(item.id)}
              aria-current={active ? 'page' : undefined}
            >
              <Icon size={20} strokeWidth={active ? 2.3 : 1.9} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
