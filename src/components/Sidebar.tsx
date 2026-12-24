import React from 'react';
import {
  LayoutGrid,
  Clock,
  Star,
  FileEdit,
  Keyboard,
  Info,
  Search,
  ChevronRight,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
} from 'lucide-react';
import type { AppView } from '../types';
import { TOOL_CATEGORIES, getToolsByCategory, type ToolCategoryId } from '../data/toolsCatalog';

interface SidebarProps {
  activeView: AppView;
  activeCategory: ToolCategoryId | 'all';
  onNavigate: (view: AppView) => void;
  onSelectCategory: (cat: ToolCategoryId) => void;
  openDocCount: number;
  starredCount: number;
  darkMode: boolean;
  onToggleDark: () => void;
  onOpenPalette: () => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeView,
  activeCategory,
  onNavigate,
  onSelectCategory,
  openDocCount,
  starredCount,
  darkMode,
  onToggleDark,
  onOpenPalette,
  collapsed,
  onToggleCollapse,
}) => {
  return (
    <>
      <aside
        className={`no-print hidden md:flex flex-col border-r border-line bg-surface transition-all duration-200 shrink-0 ${
          collapsed ? 'w-[68px]' : 'w-[244px]'
        }`}
      >
        {/* Brand */}
        <div className={`flex h-14 items-center border-b border-line px-3.5 ${collapsed ? 'justify-center' : 'justify-between'}`}>
          <button onClick={() => onNavigate('home')} className="flex items-center gap-2.5 text-left focus:outline-none group">
            <svg
              viewBox="0 0 36 36"
              className="h-8 w-8 shrink-0 shadow-sm transition-transform group-hover:scale-[1.03]"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="ofLogoGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#0f766e" />
                  <stop offset="100%" stopColor="#0d9488" />
                </linearGradient>
              </defs>
              <rect x="0" y="0" width="36" height="36" rx="10" fill="url(#ofLogoGrad)" />
              <path
                d="M11 8.5A2.5 2.5 0 0 1 13.5 6h6.7l6.3 6.3V27.5A2.5 2.5 0 0 1 24 30H13.5A2.5 2.5 0 0 1 11 27.5v-19z"
                fill="#ffffff"
              />
              <path d="M20.2 6v4.8a1.5 1.5 0 0 0 1.5 1.5h4.8L20.2 6z" fill="#99f6e4" />
              <rect x="14.5" y="16" width="8.5" height="2" rx="1" fill="#0f766e" />
              <rect x="14.5" y="20" width="6.5" height="2" rx="1" fill="#0d9488" opacity="0.7" />
              <rect x="14.5" y="24" width="4.5" height="2" rx="1" fill="#14b8a6" opacity="0.55" />
            </svg>
            {!collapsed && (
              <span className="text-[16px] font-semibold tracking-tight text-ink">
                Open<span className="text-accent">Folio</span>
              </span>
            )}
          </button>
          {!collapsed && (
            <button onClick={onToggleCollapse} className="rounded-md p-1 text-ink-muted hover:bg-subtle hover:text-ink" title="Collapse sidebar">
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Search Trigger */}
        <div className="px-2.5 pt-3 pb-2">
          <button
            onClick={onOpenPalette}
            className={`flex w-full items-center gap-2 rounded-lg border border-line bg-canvas px-2.5 py-1.5 text-xs text-ink-muted transition hover:border-line-strong hover:text-ink ${
              collapsed ? 'justify-center' : 'justify-between'
            }`}
          >
            <span className="flex items-center gap-2">
              <Search className="h-3.5 w-3.5" />
              {!collapsed && <span>Search Tools</span>}
            </span>
            {!collapsed && (
              <kbd className="rounded border border-line bg-surface px-1 py-0.5 text-[10px] font-medium">
                Ctrl K
              </kbd>
            )}
          </button>
        </div>

        {/* Scrollable Nav */}
        <nav className="flex-1 overflow-y-auto px-2.5 pb-2 space-y-0.5">
          {[
            { id: 'home' as AppView, label: 'Dashboard', icon: LayoutGrid },
            { id: 'recent' as AppView, label: 'Recent files', icon: Clock },
            { id: 'starred' as AppView, label: 'Starred', icon: Star, badge: starredCount || undefined },
            { id: 'editor' as AppView, label: 'Document Editor', icon: FileEdit, badge: openDocCount || undefined },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id && (item.id !== 'home' || activeCategory === 'all');
            return (
              <button
                key={item.id}
                onClick={() => onNavigate(item.id)}
                title={collapsed ? item.label : undefined}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition ${
                  active ? 'bg-subtle text-ink font-semibold' : 'text-ink-secondary hover:bg-subtle/60 hover:text-ink'
                } ${collapsed ? 'justify-center' : ''}`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-accent' : 'text-ink-muted'}`} />
                {!collapsed && <span className="flex-1 truncate text-left">{item.label}</span>}
                {!collapsed && item.badge ? (
                  <span className="rounded-full bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold text-accent leading-none">
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}

          {!collapsed && (
            <>
              <div className="px-2.5 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                Tools
              </div>
              {TOOL_CATEGORIES.map((cat) => {
                const count = getToolsByCategory(cat.id).length;
                const isAct = activeView === 'home' && activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    onClick={() => onSelectCategory(cat.id)}
                    className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] transition ${
                      isAct ? 'bg-accent-soft text-accent font-medium' : 'text-ink-secondary hover:bg-subtle/60 hover:text-ink'
                    }`}
                  >
                    <span className="truncate text-left">{cat.label}</span>
                    <span className="flex shrink-0 items-center gap-1 text-[11px] text-ink-muted tabular-nums">
                      {count}
                      <ChevronRight className="h-3 w-3 opacity-60" />
                    </span>
                  </button>
                );
              })}

              <div className="px-2.5 pt-4 pb-1 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                Help
              </div>
              <button
                onClick={() => onNavigate('shortcuts')}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[12.5px] transition ${
                  activeView === 'shortcuts' ? 'bg-subtle text-ink font-medium' : 'text-ink-secondary hover:bg-subtle/60 hover:text-ink'
                }`}
              >
                <Keyboard className="h-3.5 w-3.5 text-ink-muted" />
                <span>Shortcuts &amp; Tips</span>
              </button>
              <button
                onClick={() => onNavigate('about')}
                className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-[12.5px] transition ${
                  activeView === 'about' ? 'bg-subtle text-ink font-medium' : 'text-ink-secondary hover:bg-subtle/60 hover:text-ink'
                }`}
              >
                <Info className="h-3.5 w-3.5 text-ink-muted" />
                <span>About OpenFolio</span>
              </button>
            </>
          )}
        </nav>

        {/* Bottom Theme & Collapse Controls */}
        <div className="border-t border-line px-2.5 py-2.5">
          <div className={`flex items-center gap-1 ${collapsed ? 'flex-col' : ''}`}>
            <button
              onClick={onToggleDark}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-xs font-medium text-ink-secondary hover:bg-subtle hover:text-ink"
              title={darkMode ? 'Light mode' : 'Dark mode'}
            >
              {darkMode ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
              {!collapsed && <span>{darkMode ? 'Light mode' : 'Dark mode'}</span>}
            </button>
            {collapsed && (
              <button onClick={onToggleCollapse} className="rounded-lg p-1.5 text-ink-muted hover:bg-subtle hover:text-ink" title="Expand sidebar">
                <PanelLeftOpen className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </aside>

      {/* Mobile Bottom Nav */}
      <nav className="no-print fixed inset-x-0 bottom-0 z-40 flex items-center justify-around border-t border-line bg-surface/95 px-1 py-1.5 backdrop-blur md:hidden">
        {[
          { id: 'home' as AppView, label: 'Tools', icon: LayoutGrid },
          { id: 'recent' as AppView, label: 'Recent', icon: Clock },
          { id: 'starred' as AppView, label: 'Starred', icon: Star },
          { id: 'editor' as AppView, label: 'Editor', icon: FileEdit },
        ].map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button key={item.id} onClick={() => onNavigate(item.id)} className={`flex flex-col items-center gap-0.5 rounded-lg px-3 py-1 text-[10px] font-medium ${active ? 'text-accent' : 'text-ink-muted'}`}>
              <Icon className="h-4 w-4" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </>
  );
};
