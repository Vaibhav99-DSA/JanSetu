/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { Menu } from 'lucide-react';
import { GovLoadingScreen } from './components/GovLoadingScreen';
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
    return <GovLoadingScreen elapsedSec={elapsedSec} />;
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

      <div className="flex min-w-0 flex-1 flex-col bg-[#F5F7FA] text-[#202124]">
        {/* Top Tricolour Accent */}
        <div className="grid h-1 w-full grid-cols-3" aria-hidden="true">
          <div className="bg-[#FF9933]" />
          <div className="bg-white" />
          <div className="bg-[#138808]" />
        </div>

        {/* Top Government Information Bar */}
        <div className="bg-[#17365D] px-4 py-1.5 text-[11px] text-white sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1280px] flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-4">
              <a href="#citizen-services" className="hover:underline">Citizen Services</a>
              <a href="#how-it-works" className="hover:underline">Help</a>
              <a href="#portal-footer" className="hover:underline">Accessibility</a>
              <a href="#portal-footer" className="hover:underline">Contact Us</a>
            </div>
            <div className="flex items-center gap-2" role="group" aria-label="Language selection">
              {(['en', 'hi', 'mr'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`px-1.5 py-0.5 text-[11px] font-medium ${
                    lang === code ? 'bg-white text-[#17365D]' : 'text-slate-200 hover:text-white'
                  }`}
                >
                  {code === 'en' ? 'English' : code === 'hi' ? 'हिन्दी' : 'मराठी'}
                </button>
              ))}
            </div>
          </div>
        </div>

        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-slate-200 bg-white px-4 sm:px-6 lg:px-8">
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
            <>
              <section className="mb-6 border border-slate-200 bg-white p-6 sm:p-8" aria-labelledby="hero-heading">
                <div className="max-w-3xl">
                  <div className="mb-2 inline-block border-l-4 border-[#FF9933] pl-2.5 text-xs font-semibold uppercase tracking-wide text-[#17365D]">
                    JanSetu – Citizen Grievance Redressal Platform
                  </div>
                  <h1 id="hero-heading" className="text-2xl font-bold tracking-tight text-[#17365D] sm:text-3xl">
                    Your Voice. Your Rights. Our Responsibility.
                  </h1>
                  <p className="mt-2 text-sm text-slate-700">
                    A transparent digital platform to submit, track and resolve civic grievances efficiently.
                  </p>
                  <div className="mt-5 flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => document.getElementById('complaint-input')?.focus()}
                      className="bg-[#17365D] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-900"
                    >
                      Register a Complaint
                    </button>
                    <button
                      type="button"
                      onClick={() => document.getElementById('track-ref-input')?.focus()}
                      className="border border-[#17365D] bg-white px-4 py-2 text-xs font-semibold text-[#17365D] hover:bg-slate-50"
                    >
                      Track Your Complaint
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveTab('officer')}
                      className="border border-[#138808] bg-white px-4 py-2 text-xs font-semibold text-[#138808] hover:bg-emerald-50"
                    >
                      Officer Portal
                    </button>
                  </div>
                </div>
              </section>

              <CitizenPortal
                lang={lang}
                onChangeLang={setLang}
                categories={bootstrap.categories}
                talukas={bootstrap.talukas}
                demoScenarios={bootstrap.demo_scenarios}
                activePolicy={bootstrap.active_policy}
                onTicketSubmitted={handleTicketSubmitted}
              />

              {/* Citizen Services */}
              <section id="citizen-services" className="mt-8 border border-slate-200 bg-white p-6">
                <h2 className="text-base font-bold text-[#17365D]">Citizen Services</h2>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  {[
                    'Water Supply',
                    'Electricity',
                    'Roads and Infrastructure',
                    'Sanitation and Waste Management',
                    'Public Health',
                    'Drainage',
                    'Street Lighting',
                    'Other Civic Issues',
                  ].map((svc) => (
                    <button
                      key={svc}
                      type="button"
                      onClick={() => document.getElementById('complaint-input')?.focus()}
                      className="border border-slate-200 bg-[#F5F7FA] p-3 text-left text-xs font-semibold text-[#17365D] hover:border-[#17365D] hover:bg-white"
                    >
                      {svc}
                    </button>
                  ))}
                </div>
              </section>

              {/* How It Works */}
              <section id="how-it-works" className="mt-6 border border-slate-200 bg-white p-6">
                <h2 className="text-base font-bold text-[#17365D]">How It Works</h2>
                <div className="mt-4 grid gap-3 sm:grid-cols-4">
                  {[
                    '1. Submit your grievance.',
                    '2. Complaint is assigned to the concerned department.',
                    '3. Responsible officers take action.',
                    '4. Track resolution and provide feedback.',
                  ].map((step) => (
                    <div key={step} className="border-t-2 border-[#17365D] bg-[#F5F7FA] p-3 text-xs font-medium text-[#202124]">
                      {step}
                    </div>
                  ))}
                </div>
              </section>

              {/* Transparency Section (Real Platform Counts) */}
              <section className="mt-6 border border-slate-200 bg-white p-6">
                <h2 className="text-base font-bold text-[#17365D]">Platform Transparency</h2>
                <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="border border-slate-200 bg-[#F5F7FA] p-3">
                    <div className="text-[11px] text-slate-600">Departments Connected</div>
                    <div className="mt-1 text-lg font-bold text-[#17365D] tabular-nums">{bootstrap.departments.length}</div>
                  </div>
                  <div className="border border-slate-200 bg-[#F5F7FA] p-3">
                    <div className="text-[11px] text-slate-600">Grievance Categories</div>
                    <div className="mt-1 text-lg font-bold text-[#17365D] tabular-nums">{bootstrap.categories.length}</div>
                  </div>
                  <div className="border border-slate-200 bg-[#F5F7FA] p-3">
                    <div className="text-[11px] text-slate-600">Talukas Covered</div>
                    <div className="mt-1 text-lg font-bold text-[#17365D] tabular-nums">{bootstrap.talukas.length}</div>
                  </div>
                  <div className="border border-slate-200 bg-[#F5F7FA] p-3">
                    <div className="text-[11px] text-slate-600">Active Policy Version</div>
                    <div className="mt-1 text-lg font-bold text-[#138808] tabular-nums">V{bootstrap.active_policy?.version ?? 1}</div>
                  </div>
                </div>
              </section>
            </>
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

        <footer id="portal-footer" className="border-t border-slate-200 bg-[#17365D] px-4 py-6 text-xs text-slate-200 sm:px-6 lg:px-8">
          <div className="mx-auto flex max-w-[1280px] flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="font-semibold text-white">JanSetu – Citizen Grievance Redressal Platform</div>
              <div className="mt-0.5 text-[11px] text-slate-300">
                Civic grievance management platform · Connecting Citizens. Empowering Governance.
              </div>
            </div>
            <div className="flex flex-wrap gap-4 text-[11px]">
              <span>About JanSetu</span>
              <span>Citizen Charter</span>
              <span>Help &amp; Support</span>
              <span>Privacy Policy</span>
              <span>Terms &amp; Conditions</span>
              <span>Accessibility</span>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
