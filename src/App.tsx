import { useState, useEffect, useCallback } from 'react';
import {
  GitBranch,
  Activity,
  Server,
  FolderGit2,
  BookOpen,
  Play,
  Menu,
  X,
} from 'lucide-react';
import type {
  ActiveSection,
  FaultConfig,
  MetricsSnapshot,
  PipelineRunsResponse,
} from './types';
import { PipelineView } from './components/PipelineView';
import { MonitoringView } from './components/MonitoringView';
import { LiveAppView } from './components/LiveAppView';
import { RepositoryView } from './components/RepositoryView';
import { ReportGuideView } from './components/ReportGuideView';

const NAV_ITEMS: Array<{
  id: ActiveSection;
  label: string;
  icon: typeof GitBranch;
}> = [
  { id: 'pipeline', label: 'Pipeline', icon: GitBranch },
  { id: 'monitoring', label: 'Monitoring', icon: Activity },
  { id: 'app', label: 'Live App', icon: Server },
  { id: 'repository', label: 'Repository', icon: FolderGit2 },
  { id: 'report', label: 'Report & Demo', icon: BookOpen },
];

export default function App() {
  const [activeSection, setActiveSection] = useState<ActiveSection>('pipeline');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [pipelineData, setPipelineData] = useState<PipelineRunsResponse>({
    runs: [],
    activeRunId: null,
    deployedSha: 'a4f92c1',
    deployedAt: '2026-12-10T10:00:00.000Z',
  });
  const [loadingPipeline, setLoadingPipeline] = useState(true);
  const [triggerError, setTriggerError] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<MetricsSnapshot | null>(null);

  const fetchPipeline = useCallback(async () => {
    try {
      const res = await fetch('/api/pipeline/runs');
      if (res.ok) {
        const data: PipelineRunsResponse = await res.json();
        setPipelineData(data);
      }
    } finally {
      setLoadingPipeline(false);
    }
  }, []);

  const fetchMetrics = useCallback(async () => {
    const res = await fetch('/api/metrics/snapshot');
    if (res.ok) {
      const data: MetricsSnapshot = await res.json();
      setSnapshot(data);
    }
  }, []);

  useEffect(() => {
    void fetchPipeline();
    void fetchMetrics();
  }, [fetchPipeline, fetchMetrics]);

  // Poll rapidly only while a pipeline run is executing
  useEffect(() => {
    const intervalMs = pipelineData.activeRunId !== null ? 450 : 4000;
    const timer = window.setInterval(() => {
      void fetchPipeline();
      void fetchMetrics();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [pipelineData.activeRunId, fetchPipeline, fetchMetrics]);

  const handleTriggerRun = async (options: {
    branch: string;
    commitMessage: string;
    simulateTestFailure: boolean;
    simulateHealthFailure: boolean;
  }) => {
    setTriggerError(null);
    const res = await fetch('/api/pipeline/run', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options),
    });
    const data = await res.json();
    if (!res.ok) {
      setTriggerError(data.error || 'Could not start pipeline run.');
      return;
    }
    await fetchPipeline();
  };

  const handleQuickRun = async () => {
    setActiveSection('pipeline');
    await handleTriggerRun({
      branch: 'main',
      commitMessage: 'feat: verify automated build, test, and deploy pipeline',
      simulateTestFailure: false,
      simulateHealthFailure: false,
    });
  };

  const handleUpdateFaults = async (patch: Partial<FaultConfig>) => {
    const res = await fetch('/api/faults', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
    }
  };

  const handleSendBurst = async (count: number) => {
    const res = await fetch('/api/traffic/burst', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ count }),
    });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
    }
  };

  const handleResetMetrics = async () => {
    const res = await fetch('/api/metrics/reset', { method: 'POST' });
    if (res.ok) {
      const data = await res.json();
      setSnapshot(data.snapshot);
    }
  };

  const handleNavigate = (section: ActiveSection) => {
    setActiveSection(section);
    setMobileMenuOpen(false);
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === activeSection) ?? NAV_ITEMS[0];
  const firingCount = snapshot ? snapshot.alerts.filter((a) => a.state === 'firing').length : 0;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-60 lg:shrink-0 bg-white border-r border-slate-200 sticky top-0 h-screen">
        <div className="h-14 px-5 flex items-center border-b border-slate-200">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            ShipGate
          </span>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = item.id === activeSection;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavigate(item.id)}
                className={`w-full h-10 px-3 rounded-md flex items-center justify-between text-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-slate-100 text-slate-900 font-semibold'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50 font-normal'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'monitoring' && firingCount > 0 && (
                  <span className="text-xs font-mono font-semibold text-red-700 tabular-nums">
                    {firingCount} firing
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500">
          <div className="text-slate-700 font-medium">DevOps Mini-Project</div>
          <div className="mt-0.5">Jeevan · Dec 2026</div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] bg-white h-full border-r border-slate-200 flex flex-col z-50">
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-lg font-bold tracking-tight text-slate-900">
                ShipGate
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1" aria-label="Mobile navigation">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = item.id === activeSection;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavigate(item.id)}
                    className={`w-full h-11 px-3 rounded-md flex items-center justify-between text-sm transition-colors whitespace-nowrap cursor-pointer ${
                      isActive
                        ? 'bg-slate-100 text-slate-900 font-semibold'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2.5">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </span>
                    {item.id === 'monitoring' && firingCount > 0 && (
                      <span className="text-xs font-mono font-semibold text-red-700 tabular-nums">
                        {firingCount} firing
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-500 whitespace-nowrap">ShipGate</span>
              <span className="text-slate-300" aria-hidden="true">/</span>
              <span className="font-semibold text-slate-900 whitespace-nowrap truncate">
                {currentNav.label}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void handleQuickRun()}
            disabled={pipelineData.activeRunId !== null}
            className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            {pipelineData.activeRunId !== null ? 'Running...' : 'Run Pipeline'}
          </button>
        </header>

        <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
          {activeSection === 'pipeline' && (
            <PipelineView
              runs={pipelineData.runs}
              activeRunId={pipelineData.activeRunId}
              deployedSha={pipelineData.deployedSha}
              deployedAt={pipelineData.deployedAt}
              isLoading={loadingPipeline}
              triggerError={triggerError}
              onTriggerRun={handleTriggerRun}
              onNavigate={handleNavigate}
            />
          )}

          {activeSection === 'monitoring' && (
            <MonitoringView
              snapshot={snapshot}
              onRefresh={fetchMetrics}
              onUpdateFaults={handleUpdateFaults}
              onSendBurst={handleSendBurst}
              onResetMetrics={handleResetMetrics}
            />
          )}

          {activeSection === 'app' && (
            <LiveAppView
              deployedSha={pipelineData.deployedSha}
              onApiActivity={() => void fetchMetrics()}
            />
          )}

          {activeSection === 'repository' && <RepositoryView />}

          {activeSection === 'report' && (
            <ReportGuideView
              runs={pipelineData.runs}
              snapshot={snapshot}
              onNavigate={handleNavigate}
            />
          )}
        </main>
      </div>
    </div>
  );
}
