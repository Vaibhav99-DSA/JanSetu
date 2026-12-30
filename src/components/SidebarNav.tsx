import {
  Activity,
  Database,
  GitMerge,
  Inbox,
  Lock,
  LogOut,
  MessageSquarePlus,
  RotateCcw,
  ShieldCheck,
  X,
} from 'lucide-react';
import { UI_STRINGS } from '../core/i18n';
import type { OverviewMetrics, SupportedLanguage } from '../core/types';

export type WorkspaceTab = 'citizen' | 'central' | 'officer' | 'map' | 'departments' | 'incidents' | 'traces' | 'data';

interface SidebarNavProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  lang: SupportedLanguage;
  metrics: OverviewMetrics | null;
  talukaCount: number;
  departmentCount: number;
  isOfficerAuthenticated: boolean;
  officerEmail?: string | null;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onResetDemo: () => void;
  onLogout: () => void;
  resetting: boolean;
}

export function SidebarNav({
  activeTab,
  onSelectTab,
  lang,
  metrics,
  talukaCount,
  departmentCount,
  isOfficerAuthenticated,
  officerEmail,
  mobileOpen,
  onCloseMobile,
  onResetDemo,
  onLogout,
  resetting,
}: SidebarNavProps) {
  const t = UI_STRINGS[lang];
  const items: Array<{
    id: WorkspaceTab;
    label: string;
    icon: typeof MessageSquarePlus;
    count?: number;
    protected?: boolean;
  }> = [
    { id: 'citizen', label: t.navCitizen, icon: MessageSquarePlus },
    {
      id: 'officer',
      label: t.navOfficer,
      icon: Inbox,
      protected: true,
      count: metrics
        ? metrics.human_review_count + metrics.open_count + metrics.disputed_count
        : undefined,
    },
    {
      id: 'incidents',
      label: t.navIncidents,
      icon: GitMerge,
      protected: true,
      count: metrics ? metrics.duplicate_group_count : undefined,
    },
    { id: 'traces', label: t.navTraces, icon: Activity, protected: true },
    { id: 'central', label: 'Central Admin', icon: Database, protected: true },
    { id: 'map', label: 'Grievance Map', icon: Activity, protected: true },
    { id: 'departments', label: 'Departments & Officers', icon: Database, protected: true },
    { id: 'data', label: t.navData, icon: Database, protected: true },
  ];

  const handleNav = (id: WorkspaceTab) => {
    onSelectTab(id);
    onCloseMobile();
  };

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-slate-900/30 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-60 flex-col border-r border-[var(--js-border)] bg-[var(--js-sidebar)] transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:shrink-0 lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
        aria-label="Workspace navigation"
      >
        <div className="flex h-16 items-center justify-between border-b border-[var(--js-border)] px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--js-btn-primary)] text-[var(--js-btn-primary-text)]">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap">
              JanSetu
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 lg:hidden"
            aria-label="Close navigation menu"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-5">
          {items.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNav(item.id)}
                className={`flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[var(--js-nav-active-bg)] text-[var(--js-nav-active-text)]'
                    : 'text-[var(--js-secondary-text)] hover:bg-[var(--js-surface-alt)] hover:text-[var(--js-text)]'
                }`}
                aria-current={active ? 'page' : undefined}
              >
                <span className="flex items-center gap-2.5 truncate">
                  <Icon
                    className={`h-4 w-4 shrink-0 ${active ? 'text-blue-800' : 'text-slate-400'}`}
                    aria-hidden="true"
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                {typeof item.count === 'number' ? (
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      active ? 'text-blue-900 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    {item.count}
                  </span>
                ) : item.protected && !isOfficerAuthenticated ? (
                  <Lock className="h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden="true" />
                ) : null}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-200 p-4 space-y-3">
          <div className="space-y-1 text-xs text-slate-500">
            <div className="font-medium text-slate-700">{t.brandSub}</div>
            <div className="tabular-nums">
              {talukaCount} Talukas · {departmentCount} Depts
            </div>
            {isOfficerAuthenticated && officerEmail && (
              <div className="truncate text-[11px] text-slate-500 pt-1">
                {officerEmail}
              </div>
            )}
          </div>

          {isOfficerAuthenticated && (
            <div className="space-y-2">
              <button
                type="button"
                onClick={onResetDemo}
                disabled={resetting}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 hover:text-slate-900 disabled:opacity-60 transition-colors whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{resetting ? 'Resetting…' : 'Reset Demo Data'}</span>
              </button>
              <button
                type="button"
                onClick={onLogout}
                className="flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t.logoutBtn}</span>
              </button>
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
