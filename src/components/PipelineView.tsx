import { useState, useEffect } from 'react';
import { Play, AlertTriangle, Check, X, Clock, ArrowRight, Download } from 'lucide-react';
import type { ActiveSection, PipelineRun, StageId, StageStatus } from '../types';
import { PipelineFlowDiagram } from './PipelineFlowDiagram';

interface PipelineViewProps {
  runs: PipelineRun[];
  activeRunId: number | null;
  deployedSha: string;
  deployedAt: string;
  isLoading: boolean;
  triggerError: string | null;
  onTriggerRun: (options: {
    branch: string;
    commitMessage: string;
    simulateTestFailure: boolean;
    simulateHealthFailure: boolean;
  }) => Promise<void>;
  onNavigate: (section: ActiveSection) => void;
}

function formatStatusLabel(status: StageStatus | PipelineRun['status']) {
  switch (status) {
    case 'passed':
      return { text: 'Passed', className: 'text-emerald-700' };
    case 'failed':
      return { text: 'Failed', className: 'text-red-700' };
    case 'running':
      return { text: 'Running', className: 'text-blue-700' };
    case 'skipped':
      return { text: 'Skipped', className: 'text-slate-400' };
    default:
      return { text: 'Pending', className: 'text-slate-500' };
  }
}

function formatShortTime(iso: string | null) {
  if (!iso) return 'In progress';
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function PipelineView({
  runs,
  activeRunId,
  deployedSha,
  deployedAt,
  isLoading,
  triggerError,
  onTriggerRun,
  onNavigate,
}: PipelineViewProps) {
  const [selectedRunId, setSelectedRunId] = useState<number>(runs[0]?.id ?? 1);
  const [selectedStage, setSelectedStage] = useState<StageId>('ci');
  const [branch, setBranch] = useState('main');
  const [commitMessage, setCommitMessage] = useState('');
  const [simulateTestFailure, setSimulateTestFailure] = useState(false);
  const [simulateHealthFailure, setSimulateHealthFailure] = useState(false);

  // Follow newly started runs automatically
  useEffect(() => {
    if (activeRunId !== null) {
      setSelectedRunId(activeRunId);
    } else if (runs.length > 0 && !runs.some((r) => r.id === selectedRunId)) {
      setSelectedRunId(runs[0].id);
    }
  }, [activeRunId, runs, selectedRunId]);

  const currentRun = runs.find((r) => r.id === selectedRunId) ?? runs[0];

  // Jump log tab to the failed stage when a live run fails
  useEffect(() => {
    if (!currentRun) return;
    if (currentRun.status === 'failed') {
      const failed = currentRun.stages.find((s) => s.status === 'failed');
      if (failed) setSelectedStage(failed.id);
    }
  }, [currentRun?.id, currentRun?.status]);

  const activeStage = currentRun?.stages.find((s) => s.id === selectedStage) ?? currentRun?.stages[0];
  const isBusy = activeRunId !== null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await onTriggerRun({
      branch,
      commitMessage,
      simulateTestFailure,
      simulateHealthFailure,
    });
  };

  if (isLoading && !currentRun) {
    return (
      <div className="space-y-6">
        <div className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
        <div className="h-80 bg-white border border-slate-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  const runBadge = currentRun ? formatStatusLabel(currentRun.status) : { text: 'Idle', className: 'text-slate-500' };

  return (
    <div className="space-y-6">
      {/* Page intro */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Automated CI/CD Pipeline
          </h1>
          <p className="text-sm text-slate-600 max-w-2xl">
            Every run executes the real Node.js test suite on the server, verifies the Dockerfile, probes the live health endpoint, and scrapes Prometheus metrics before promoting a release.
          </p>
        </div>
        <a
          href="/api/repo/download.zip"
          download="shipgate-devops-project.zip"
          className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 self-start sm:self-end"
        >
          <Download className="w-3.5 h-3.5" />
          Download ZIP
        </a>
      </div>

      {/* Summary stat strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4 lg:p-5">
          <div className="text-xs text-slate-500">Active release</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
            {deployedSha}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
            Promoted {formatShortTime(deployedAt)}
          </div>
        </div>
        <div className="p-4 lg:p-5">
          <div className="text-xs text-slate-500">Selected run</div>
          <div className={`mt-1 text-lg font-semibold ${runBadge.className}`}>
            {currentRun ? `Run #${currentRun.id} · ${runBadge.text}` : 'No runs'}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 font-mono truncate">
            {currentRun ? `${currentRun.branch} @ ${currentRun.sha}` : '—'}
          </div>
        </div>
        <div className="p-4 lg:p-5">
          <div className="text-xs text-slate-500">Unit test suite</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
            {currentRun
              ? `${currentRun.testsPassed} passed / ${currentRun.testsFailed} failed`
              : '0 passed'}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">node --test app/tests/app.test.mjs</div>
        </div>
        <div className="p-4 lg:p-5">
          <div className="text-xs text-slate-500">Total duration</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
            {currentRun?.durationMs != null ? `${(currentRun.durationMs / 1000).toFixed(2)} s` : 'Running'}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
            {runs.length} recorded {runs.length === 1 ? 'run' : 'runs'}
          </div>
        </div>
      </section>

      {/* Main focal anchor: Pipeline flow diagram */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 lg:p-6">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:justify-between gap-2 mb-5">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              A failing test never reaches a monitored deployment
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select any stage in the flow to inspect its live command output below.
            </p>
          </div>
          {currentRun && (
            <div className="text-xs text-slate-500 font-mono truncate max-w-md">
              {currentRun.commitMessage}
            </div>
          )}
        </div>

        {currentRun && (
          <PipelineFlowDiagram
            stages={currentRun.stages}
            selectedStage={selectedStage}
            onSelectStage={setSelectedStage}
          />
        )}

        {/* Inline failure callout linking straight to Monitoring when a bad deploy fires ServiceDown */}
        {currentRun?.status === 'failed' && currentRun.simulatedHealthFailure && (
          <div className="mt-4 pt-4 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
            <div className="flex items-center gap-2 text-red-700">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>
                The readiness smoke test returned HTTP 503 and triggered the ServiceDown alert.
              </span>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('monitoring')}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-900 hover:text-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Inspect alert in Monitoring
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </section>

      {/* Trigger commit form */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 lg:p-6">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-slate-900">Trigger a pipeline run</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Run a clean build or enable an intentional failure to demonstrate how CI and health checks block broken releases.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
            <div className="md:col-span-3">
              <label htmlFor="pipeline-branch" className="block text-xs font-medium text-slate-700 mb-1">
                Branch
              </label>
              <input
                id="pipeline-branch"
                type="text"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
                placeholder="main"
                className="w-full h-10 px-3 text-sm font-mono bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>
            <div className="md:col-span-6">
              <label htmlFor="pipeline-message" className="block text-xs font-medium text-slate-700 mb-1">
                Commit message
              </label>
              <input
                id="pipeline-message"
                type="text"
                value={commitMessage}
                onChange={(e) => setCommitMessage(e.target.value)}
                placeholder={
                  simulateTestFailure
                    ? 'test: introduce intentional assertion regression'
                    : simulateHealthFailure
                      ? 'chore: deploy build with broken readiness probe'
                      : 'feat: verify automated build, test, and deploy pipeline'
                }
                className="w-full h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
              />
            </div>
            <div className="md:col-span-3 flex items-end">
              <button
                type="submit"
                disabled={isBusy}
                className="w-full h-10 px-4 inline-flex items-center justify-center gap-2 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                {isBusy ? 'Running tests...' : 'Start run'}
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1 text-xs text-slate-700">
            <label className="inline-flex items-center gap-2 cursor-pointer select-none min-h-8">
              <input
                type="checkbox"
                checked={simulateTestFailure}
                onChange={(e) => {
                  setSimulateTestFailure(e.target.checked);
                  if (e.target.checked) setSimulateHealthFailure(false);
                }}
                className="w-4 h-4 rounded border-slate-300 text-red-600 focus:ring-red-600"
              />
              <span>Break unit test on purpose (fails CI gate)</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer select-none min-h-8">
              <input
                type="checkbox"
                checked={simulateHealthFailure}
                onChange={(e) => {
                  setSimulateHealthFailure(e.target.checked);
                  if (e.target.checked) setSimulateTestFailure(false);
                }}
                className="w-4 h-4 rounded border-slate-300 text-red-600 focus:ring-red-600"
              />
              <span>Fail health smoke test (returns HTTP 503 & fires alert)</span>
            </label>
          </div>

          {triggerError && (
            <p className="text-xs text-red-700" role="alert">
              {triggerError}
            </p>
          )}
        </form>
      </section>

      {/* Stage console output */}
      {currentRun && activeStage && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 px-3 pt-2 bg-slate-50">
            {currentRun.stages.map((stage) => {
              const isActive = stage.id === activeStage.id;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => setSelectedStage(stage.id)}
                  className={`px-3 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer inline-flex items-center gap-1.5 ${
                    isActive
                      ? 'border-slate-900 text-slate-900 bg-white rounded-t-md'
                      : 'border-transparent text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {stage.status === 'passed' && <Check className="w-3.5 h-3.5 text-emerald-700" />}
                  {stage.status === 'failed' && <X className="w-3.5 h-3.5 text-red-700" />}
                  {stage.status === 'running' && <Clock className="w-3.5 h-3.5 text-blue-700" />}
                  <span>{stage.label}</span>
                </button>
              );
            })}
          </div>

          <div className="px-5 py-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>{activeStage.detail}</span>
            <span className="font-mono tabular-nums text-slate-500">
              {activeStage.durationMs !== null ? `${activeStage.durationMs} ms` : 'Not executed'}
            </span>
          </div>

          <pre className="bg-slate-950 text-slate-100 p-5 text-xs leading-relaxed font-mono overflow-x-auto max-h-80 whitespace-pre-wrap">
            {activeStage.output || 'Waiting for stage output...'}
          </pre>
        </section>
      )}

      {/* Run history table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Run history</h2>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            Showing {runs.length} {runs.length === 1 ? 'run' : 'runs'}
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-5 whitespace-nowrap">Run</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Commit</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Branch</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Result</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Tests</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Duration</th>
                <th className="py-2.5 px-5 text-right whitespace-nowrap">Started</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {runs.map((run) => {
                const isSelected = currentRun?.id === run.id;
                const badge = formatStatusLabel(run.status);
                return (
                  <tr
                    key={run.id}
                    onClick={() => setSelectedRunId(run.id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected ? 'bg-blue-50/60' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2.5 px-5 font-mono text-xs tabular-nums text-slate-900 font-medium whitespace-nowrap">
                      #{run.id} · {run.sha}
                    </td>
                    <td className="py-2.5 px-4 text-slate-700 max-w-sm truncate">
                      {run.commitMessage}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {run.branch}
                    </td>
                    <td className={`py-2.5 px-4 text-xs font-semibold whitespace-nowrap ${badge.className}`}>
                      {badge.text}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {run.testsPassed}/{run.testsPassed + run.testsFailed}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
                      {run.durationMs !== null ? `${(run.durationMs / 1000).toFixed(2)} s` : '—'}
                    </td>
                    <td className="py-2.5 px-5 text-right font-mono text-xs tabular-nums text-slate-500 whitespace-nowrap">
                      {formatShortTime(run.startedAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
