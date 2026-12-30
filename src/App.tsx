/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Menu, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { CitizenPortal } from './components/CitizenPortal';
import { IncidentGroupsView } from './components/IncidentGroupsView';
import { MasterDataView } from './components/MasterDataView';
import { OfficerLoginPanel } from './components/OfficerLoginPanel';
import { OfficerQueue } from './components/OfficerQueue';
import { SidebarNav, type WorkspaceTab } from './components/SidebarNav';
import { TracesAuditView } from './components/TracesAuditView';
import { UI_STRINGS } from './core/i18n';
import type {
  AppStatePayload,
  PublicBootstrapPayload,
  SupportedLanguage,
} from './core/types';
import {
  ApiError,
  fetchAppState,
  fetchPublicBootstrap,
  getOfficerToken,
  logoutOfficer,
  resetDemoState,
  setOfficerToken,
} from './utils/api';

const PROTECTED_TABS = new Set<WorkspaceTab>(['officer', 'incidents', 'traces', 'data']);

export default function App() {
  const [bootstrap, setBootstrap] = useState<PublicBootstrapPayload | null>(null);
  const [appState, setAppState] = useState<AppStatePayload | null>(null);
  const [officerEmail, setOfficerEmail] = useState<string | null>(null);
  const [lang, setLang] = useState<SupportedLanguage>('en');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [officerLoadError, setOfficerLoadError] = useState('');
  const [officerLoading, setOfficerLoading] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('citizen');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [selectedQueueRef, setSelectedQueueRef] = useState<string | undefined>(undefined);
  const [selectedTraceId, setSelectedTraceId] = useState<string | undefined>(undefined);

  const loadBootstrap = useCallback(async (opts?: { retryColdStart?: boolean }) => {
    const maxAttempts = opts?.retryColdStart ? 6 : 1;
    setLoadError('');

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 15_000);
      try {
        const data = await fetchPublicBootstrap(controller.signal);
        window.clearTimeout(timeoutId);
        setBootstrap(data);
        setLoading(false);
        return;
      } catch (err) {
        window.clearTimeout(timeoutId);
        const isTransient =
          !(err instanceof ApiError) || [502, 503, 504].includes(err.status);
        if (attempt < maxAttempts && isTransient) {
          await new Promise((resolve) => window.setTimeout(resolve, 2500));
          continue;
        }
        setLoadError(
          err instanceof Error
            ? err.name === 'AbortError'
              ? 'Backend server took too long to respond.'
              : err.message
            : 'Unable to reach grievance backend.',
        );
        setLoading(false);
        return;
      }
    }
  }, []);

  const loadOfficerState = useCallback(async () => {
    if (!getOfficerToken()) return;
    setOfficerLoading(true);
    setOfficerLoadError('');
    try {
      const data = await fetchAppState();
      setAppState(data);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setOfficerToken(null);
        setOfficerEmail(null);
        setAppState(null);
      } else {
        setOfficerLoadError(
          err instanceof Error ? err.message : 'Unable to load officer queue.',
        );
      }
    } finally {
      setOfficerLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBootstrap({ retryColdStart: true });
  }, [loadBootstrap]);

  useEffect(() => {
    if (!loading) {
      setElapsedSec(0);
      return;
    }
    const started = Date.now();
    const id = window.setInterval(() => {
      setElapsedSec(Math.floor((Date.now() - started) / 1000));
    }, 1000);
    return () => window.clearInterval(id);
  }, [loading]);

  const handleAuthenticated = useCallback(
    (payload: {
      token: string;
      email: string;
      officerAuth?: { needs_setup: boolean; env_configured: boolean };
    }) => {
      setOfficerToken(payload.token);
      setOfficerEmail(payload.email);
      if (payload.officerAuth) {
        setBootstrap((prev) =>
          prev ? { ...prev, officer_auth: payload.officerAuth! } : prev,
        );
      }
      void loadOfficerState();
    },
    [loadOfficerState],
  );

  const handleLogout = async () => {
    await logoutOfficer();
    setOfficerEmail(null);
    setAppState(null);
    setSelectedQueueRef(undefined);
    setSelectedTraceId(undefined);
    setActiveTab('citizen');
  };

  const handleTicketSubmitted = useCallback(() => {
    if (getOfficerToken()) {
      void loadOfficerState();
    }
  }, [loadOfficerState]);

  const handleOpenTrace = (traceId: string) => {
    setSelectedTraceId(traceId);
    setActiveTab('traces');
  };

  const handleOpenTicketInQueue = (refNumber: string) => {
    setSelectedQueueRef(refNumber);
    setActiveTab('officer');
  };

  const handleResetDemo = async () => {
    setResetting(true);
    setOfficerLoadError('');
    try {
      const next = await resetDemoState();
      setAppState(next);
      setSelectedQueueRef(undefined);
      setSelectedTraceId(undefined);
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setOfficerToken(null);
        setOfficerEmail(null);
        setAppState(null);
      } else {
        setOfficerLoadError(
          err instanceof Error ? err.message : 'Failed to reset demo state.',
        );
      }
    } finally {
      setResetting(false);
    }
  };

  const t = UI_STRINGS[lang];
  const isOfficerAuthenticated = Boolean(officerEmail && getOfficerToken());

  const tabTitles: Record<WorkspaceTab, string> = {
    citizen: t.navCitizen,
    officer: t.navOfficer,
    incidents: t.navIncidents,
    traces: t.navTraces,
    data: t.navData,
  };

  if (loading) {
    return (
      <div
        className="flex min-h-screen items-center justify-center bg-[#F6F7F9] p-6"
        role="status"
        aria-live="polite"
        aria-label="Loading JanSetu"
      >
        <div className="w-full max-w-[560px] rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="mb-[18px] flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] bg-blue-900 text-white">
              <ShieldCheck className="h-[18px] w-[18px]" aria-hidden="true" />
            </span>
            <div>
              <h1 className="font-display text-lg font-bold leading-tight tracking-tight text-slate-900">
                JanSetu
              </h1>
              <p className="mt-0.5 text-xs text-slate-500">
                Public Grievance Redressal Portal
              </p>
            </div>
          </div>

          <div className="mb-[18px] aspect-video w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100">
            <img
              src="/src/assets/images/jansetu_preview_1798465044571.jpg"
              alt="JanSetu civic governance bridge connecting citizens and municipal offices"
              width={1280}
              height={720}
              className="h-full w-full object-cover"
              decoding="async"
            />
          </div>

          <div className="mb-3 h-1 w-full overflow-hidden rounded-full bg-slate-200" aria-hidden="true">
            <div className="h-full w-[38%] rounded-full bg-gradient-to-r from-blue-900 to-blue-500 animate-boot-slide motion-reduce:w-3/5 motion-reduce:animate-none" />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
            <strong className="font-semibold text-slate-900">
              {elapsedSec >= 4 ? 'Waking up backend server…' : 'Loading JanSetu…'}
            </strong>
            <span className="text-slate-500 tabular-nums">
              {elapsedSec >= 4
                ? `${elapsedSec}s elapsed · Render free tier usually wakes within 30–60s.`
                : 'First load may take a moment while the server wakes up.'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (loadError || !bootstrap) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F7F9] px-6">
        <div className="max-w-md rounded-xl border border-slate-200 bg-white p-6 space-y-3 text-center">
          <h1 className="font-display text-lg font-bold text-slate-900">Unable to load JanSetu</h1>
          <p className="text-xs text-slate-600">{loadError || 'Backend API did not respond.'}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadBootstrap({ retryColdStart: true });
            }}
            className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800"
          >
            Retry Connection
          </button>
        </div>
      </div>
    );
  }

  const needsOfficerAuth = PROTECTED_TABS.has(activeTab) && !isOfficerAuthenticated;

  return (
    <div className="flex min-h-screen bg-[#F6F7F9] text-slate-900">
      <SidebarNav
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        lang={lang}
        metrics={appState?.metrics ?? null}
        talukaCount={bootstrap.talukas.length}
        departmentCount={bootstrap.departments.length}
        isOfficerAuthenticated={isOfficerAuthenticated}
        officerEmail={officerEmail}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
        onResetDemo={handleResetDemo}
        onLogout={() => void handleLogout()}
        resetting={resetting}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white/95 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="hidden text-slate-400 sm:inline whitespace-nowrap">JanSetu</span>
              <span className="hidden text-slate-300 sm:inline" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 truncate whitespace-nowrap">
                {tabTitles[activeTab]}
              </span>
            </div>
          </div>

          <div className="shrink-0">
            {activeTab === 'citizen' ? (
              <button
                type="button"
                onClick={() => setActiveTab('officer')}
                className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
              >
                {isOfficerAuthenticated ? t.navOfficer : t.officerPortalBtn}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveTab('citizen')}
                className="rounded-lg bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 transition-colors whitespace-nowrap"
              >
                {t.fileComplaintBtn}
              </button>
            )}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 py-5 sm:px-6 lg:px-8 lg:py-7">
          {activeTab === 'citizen' && (
            <CitizenPortal
              lang={lang}
              onChangeLang={setLang}
              categories={bootstrap.categories}
              talukas={bootstrap.talukas}
              demoScenarios={bootstrap.demo_scenarios}
              activePolicy={bootstrap.active_policy}
              onTicketSubmitted={handleTicketSubmitted}
            />
          )}

          {needsOfficerAuth && (
            <OfficerLoginPanel
              needsSetup={bootstrap.officer_auth.needs_setup}
              envConfigured={bootstrap.officer_auth.env_configured}
              onAuthenticated={handleAuthenticated}
              onBackToCitizen={() => setActiveTab('citizen')}
            />
          )}

          {!needsOfficerAuth && PROTECTED_TABS.has(activeTab) && (
            <>
              {officerLoadError && (
                <div
                  className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800"
                  role="alert"
                >
                  {officerLoadError}
                </div>
              )}

              {officerLoading && !appState ? (
                <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
                  Loading officer workspace…
                </div>
              ) : appState ? (
                <>
                  {activeTab === 'officer' && (
                    <OfficerQueue
                      tickets={appState.tickets}
                      incidentGroups={appState.incident_groups}
                      auditLogs={appState.audit_logs}
                      metrics={appState.metrics}
                      initialSelectedRef={selectedQueueRef}
                      onRefreshState={loadOfficerState}
                      onOpenTrace={handleOpenTrace}
                    />
                  )}

                  {activeTab === 'incidents' && (
                    <IncidentGroupsView
                      incidentGroups={appState.incident_groups}
                      tickets={appState.tickets}
                      onOpenTicket={handleOpenTicketInQueue}
                    />
                  )}

                  {activeTab === 'traces' && (
                    <TracesAuditView
                      traces={appState.traces}
                      auditLogs={appState.audit_logs}
                      webhooks={appState.webhooks}
                      notifications={appState.notifications}
                      langfuseConfigured={appState.langfuse_configured}
                      langfuseConfigIssue={appState.langfuse_config_issue}
                      initialTraceId={selectedTraceId}
                      onRefreshState={loadOfficerState}
                    />
                  )}

                  {activeTab === 'data' && (
                    <MasterDataView
                      categories={appState.categories}
                      departments={appState.departments}
                      talukas={appState.talukas}
                      totalHistory={appState.metrics.total_historical_cases}
                    />
                  )}
                </>
              ) : null}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
