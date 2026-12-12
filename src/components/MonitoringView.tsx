import { useState, useEffect, useCallback } from 'react';
import { RefreshCw, Send, RotateCcw, Search, FileText } from 'lucide-react';
import type { FaultConfig, LogEntry, MetricPoint, MetricsSnapshot } from '../types';

interface MonitoringViewProps {
  snapshot: MetricsSnapshot | null;
  onRefresh: () => Promise<void>;
  onUpdateFaults: (patch: Partial<FaultConfig>) => Promise<void>;
  onSendBurst: (count: number) => Promise<void>;
  onResetMetrics: () => Promise<void>;
}

function formatUptime(seconds: number) {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;
  if (hrs > 0) return `${hrs}h ${mins}m ${secs}s`;
  if (mins > 0) return `${mins}m ${secs}s`;
  return `${secs}s`;
}

function RequestChart({ series }: { series: MetricPoint[] }) {
  const points = series.slice(-24);
  const maxVal = Math.max(4, ...points.map((p) => p.requests));
  const width = 520;
  const height = 168;
  const padLeft = 32;
  const padBottom = 24;
  const padTop = 12;
  const padRight = 10;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;
  const step = plotW / Math.max(1, points.length);
  const barW = Math.max(6, Math.floor(step * 0.62));

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto block" role="img" aria-label="Requests and HTTP 5xx errors per scrape window">
      {[0, 0.5, 1].map((ratio) => {
        const y = padTop + plotH * (1 - ratio);
        const label = Math.round(maxVal * ratio);
        return (
          <g key={ratio}>
            <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#E2E8F0" strokeWidth="1" />
            <text x={padLeft - 6} y={y + 3.5} textAnchor="end" fill="#64748B" fontSize="10" className="font-mono">
              {label}
            </text>
          </g>
        );
      })}

      {points.map((pt, idx) => {
        const okCount = Math.max(0, pt.requests - pt.errors);
        const totalH = (pt.requests / maxVal) * plotH;
        const okH = (okCount / maxVal) * plotH;
        const errH = (pt.errors / maxVal) * plotH;
        const x = padLeft + idx * step + (step - barW) / 2;
        const yTotal = padTop + plotH - totalH;
        const yOk = padTop + plotH - okH;
        const showLabel = idx === 0 || idx === Math.floor(points.length / 2) || idx === points.length - 1;

        return (
          <g key={`${pt.time}-${idx}`}>
            {okCount > 0 && (
              <rect x={x} y={yOk} width={barW} height={okH} fill="#0F172A" rx="1.5">
                <title>{`${pt.time}: ${okCount} ok, ${pt.errors} errors`}</title>
              </rect>
            )}
            {pt.errors > 0 && (
              <rect x={x} y={yTotal} width={barW} height={errH} fill="#DC2626" rx="1.5">
                <title>{`${pt.time}: ${pt.errors} HTTP 5xx errors`}</title>
              </rect>
            )}
            {pt.requests === 0 && (
              <rect x={x} y={padTop + plotH - 1.5} width={barW} height="1.5" fill="#CBD5E1" />
            )}
            {showLabel && (
              <text
                x={x + barW / 2}
                y={height - 6}
                textAnchor="middle"
                fill="#64748B"
                fontSize="9.5"
                className="font-mono"
              >
                {pt.time}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

function LatencyChart({ series }: { series: MetricPoint[] }) {
  const points = series.slice(-24);
  const maxVal = Math.max(500, ...points.map((p) => p.p95Ms + 40));
  const width = 520;
  const height = 168;
  const padLeft = 38;
  const padBottom = 24;
  const padTop = 12;
  const padRight = 10;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const coords = points.map((pt, idx) => {
    const x = padLeft + (points.length <= 1 ? 0 : (idx / (points.length - 1)) * plotW);
    const y = padTop + plotH - (pt.p95Ms / maxVal) * plotH;
    return { x, y, pt, idx };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const thresholdY = padTop + plotH - (400 / maxVal) * plotH;

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto block" role="img" aria-label="P95 response latency in milliseconds">
      {[0, 0.5, 1].map((ratio) => {
        const y = padTop + plotH * (1 - ratio);
        const label = Math.round(maxVal * ratio);
        return (
          <g key={ratio}>
            <line x1={padLeft} y1={y} x2={width - padRight} y2={y} stroke="#E2E8F0" strokeWidth="1" />
            <text x={padLeft - 6} y={y + 3.5} textAnchor="end" fill="#64748B" fontSize="10" className="font-mono">
              {label}
            </text>
          </g>
        );
      })}

      {/* 400 ms HighLatencyP95 alert rule threshold */}
      <line
        x1={padLeft}
        y1={thresholdY}
        x2={width - padRight}
        y2={thresholdY}
        stroke="#D97706"
        strokeWidth="1.25"
        strokeDasharray="4 3"
      />
      <text
        x={width - padRight}
        y={thresholdY - 4}
        textAnchor="end"
        fill="#B45309"
        fontSize="9.5"
        className="font-mono"
      >
        alert 400 ms
      </text>

      {coords.length > 1 && (
        <polyline fill="none" stroke="#2563EB" strokeWidth="2" strokeLinejoin="round" points={polyline} />
      )}

      {coords.map(({ x, y, pt, idx }) => {
        const showLabel = idx === 0 || idx === Math.floor(points.length / 2) || idx === points.length - 1;
        return (
          <g key={`${pt.time}-${idx}`}>
            {pt.p95Ms > 0 && (
              <circle cx={x} cy={y} r="2.75" fill={pt.p95Ms > 400 ? '#DC2626' : '#2563EB'}>
                <title>{`${pt.time}: ${pt.p95Ms} ms P95`}</title>
              </circle>
            )}
            {showLabel && (
              <text
                x={x}
                y={height - 6}
                textAnchor={idx === 0 ? 'start' : idx === points.length - 1 ? 'end' : 'middle'}
                fill="#64748B"
                fontSize="9.5"
                className="font-mono"
              >
                {pt.time}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

const ERROR_RATE_OPTIONS = [0, 25, 60, 100];
const LATENCY_OPTIONS = [0, 250, 550];

export function MonitoringView({
  snapshot,
  onRefresh,
  onUpdateFaults,
  onSendBurst,
  onResetMetrics,
}: MonitoringViewProps) {
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [levelFilter, setLevelFilter] = useState<'all' | 'info' | 'warn' | 'error'>('all');
  const [search, setSearch] = useState('');
  const [showRawMetrics, setShowRawMetrics] = useState(false);
  const [rawMetrics, setRawMetrics] = useState('');
  const [isBursting, setIsBursting] = useState(false);

  const fetchLogs = useCallback(async () => {
    const params = new URLSearchParams({ level: levelFilter, limit: '40' });
    if (search.trim()) params.set('search', search.trim());
    const res = await fetch(`/api/logs?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setLogs(data.logs || []);
    }
  }, [levelFilter, search]);

  const fetchRawMetrics = useCallback(async () => {
    const res = await fetch('/metrics');
    if (res.ok) {
      setRawMetrics(await res.text());
    }
  }, []);

  useEffect(() => {
    void fetchLogs();
    const timer = window.setInterval(() => {
      void fetchLogs();
      if (showRawMetrics) void fetchRawMetrics();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [fetchLogs, fetchRawMetrics, showRawMetrics]);

  const handleToggleRaw = async () => {
    const next = !showRawMetrics;
    setShowRawMetrics(next);
    if (next) {
      await fetchRawMetrics();
    }
  };

  const handleBurst = async () => {
    setIsBursting(true);
    try {
      await onSendBurst(12);
      await fetchLogs();
      if (showRawMetrics) await fetchRawMetrics();
    } finally {
      setIsBursting(false);
    }
  };

  if (!snapshot) {
    return (
      <div className="space-y-6">
        <div className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
        <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  const firingAlerts = snapshot.alerts.filter((a) => a.state === 'firing');

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Monitoring & Alerting
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Live metrics scraped from the running Express service at{' '}
            <span className="font-mono text-xs text-slate-800">/metrics</span>{' '}
            · Uptime{' '}
            <span className="font-mono tabular-nums text-xs text-slate-800">
              {formatUptime(snapshot.uptimeSeconds)}
            </span>{' '}
            · Heap{' '}
            <span className="font-mono tabular-nums text-xs text-slate-800">
              {snapshot.heapUsedMb.toFixed(1)} MB
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={handleToggleRaw}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            {showRawMetrics ? 'Hide /metrics' : 'View /metrics'}
          </button>
          <button
            type="button"
            onClick={() => {
              void onRefresh();
              void fetchLogs();
              if (showRawMetrics) void fetchRawMetrics();
            }}
            className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4 lg:p-5">
          <div className="text-xs text-slate-500">Service health</div>
          <div className={`mt-1 text-lg font-semibold ${snapshot.healthy ? 'text-emerald-700' : 'text-red-700'}`}>
            {snapshot.healthy ? 'Healthy (200)' : 'Unhealthy (503)'}
          </div>
          <div className="mt-0.5 text-xs text-slate-500">
            {firingAlerts.length === 0 ? 'All alert rules normal' : `${firingAlerts.length} alert rule firing`}
          </div>
        </div>
        <div className="p-4 lg:p-5">
          <div className="text-xs text-slate-500">Tracked requests</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
            {snapshot.totalRequests}
          </div>
          <div className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
            {snapshot.totalErrors} HTTP 5xx total
          </div>
        </div>
        <div className="p-4 lg:p-5">
          <div className="text-xs text-slate-500">Window error rate</div>
          <div
            className={`mt-1 text-lg font-semibold font-mono tabular-nums ${
              snapshot.recentErrorRate > 5 ? 'text-red-700' : 'text-slate-900'
            }`}
          >
            {snapshot.recentErrorRate.toFixed(1)}%
          </div>
          <div className="mt-0.5 text-xs text-slate-500">Budget threshold: 5.0%</div>
        </div>
        <div className="p-4 lg:p-5">
          <div className="text-xs text-slate-500">P95 latency</div>
          <div
            className={`mt-1 text-lg font-semibold font-mono tabular-nums ${
              snapshot.p95LatencyMs > 400 ? 'text-amber-700' : 'text-slate-900'
            }`}
          >
            {snapshot.p95LatencyMs.toFixed(1)} ms
          </div>
          <div className="mt-0.5 text-xs text-slate-500 font-mono tabular-nums">
            Avg {snapshot.avgLatencyMs.toFixed(1)} ms
          </div>
        </div>
      </section>

      {showRawMetrics && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-50">
            <span className="text-xs font-medium font-mono text-slate-700">
              GET /metrics · text/plain; version=0.0.4
            </span>
            <span className="text-xs text-slate-500">Scraped every 5s by Prometheus</span>
          </div>
          <pre className="bg-slate-950 text-slate-100 p-4 text-xs font-mono overflow-x-auto max-h-64 leading-relaxed">
            {rawMetrics || 'Loading metrics exposition...'}
          </pre>
        </section>
      )}

      {/* Time-series charts */}
      <section className="grid grid-cols-1 lg:grid-cols-2 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-slate-900">Requests and HTTP 5xx errors</h2>
            <span className="text-xs text-slate-500">Dark: 2xx/4xx · Red: 5xx</span>
          </div>
          <RequestChart series={snapshot.series} />
        </div>
        <div className="p-5">
          <div className="flex items-baseline justify-between gap-2 mb-3">
            <h2 className="text-sm font-semibold text-slate-900">P95 latency (ms)</h2>
            <span className="text-xs text-slate-500">5-second buckets</span>
          </div>
          <LatencyChart series={snapshot.series} />
        </div>
      </section>

      {/* Fault injection controls for Demo Step 5 / Build Step 8 */}
      <section className="bg-white border border-slate-200 rounded-lg p-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Failure injection (live alert demo)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Inject downtime, HTTP 5xx errors, or response delay, then send a traffic burst to watch Prometheus alert rules flip from Normal to Firing.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleBurst}
              disabled={isBursting}
              className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              {isBursting ? 'Sending...' : 'Send 12 requests'}
            </button>
            <button
              type="button"
              onClick={async () => {
                await onUpdateFaults({ forceUnhealthy: false, errorRatePercent: 0, latencyMs: 0 });
                await onResetMetrics();
                await fetchLogs();
              }}
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Recover all
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4">
          <div>
            <div className="text-xs font-medium text-slate-700 mb-2">Health probe (/api/health)</div>
            <div className="inline-flex p-1 bg-slate-100 rounded-md">
              <button
                type="button"
                onClick={() => void onUpdateFaults({ forceUnhealthy: false })}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  !snapshot.faults.forceUnhealthy
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                HTTP 200 ok
              </button>
              <button
                type="button"
                onClick={() => void onUpdateFaults({ forceUnhealthy: true })}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  snapshot.faults.forceUnhealthy
                    ? 'bg-red-600 text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                HTTP 503 down
              </button>
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-700 mb-2">Injected HTTP 5xx rate</div>
            <div className="inline-flex p-1 bg-slate-100 rounded-md">
              {ERROR_RATE_OPTIONS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => void onUpdateFaults({ errorRatePercent: pct })}
                  className={`px-3 py-1.5 text-xs font-medium font-mono tabular-nums rounded transition-colors whitespace-nowrap cursor-pointer ${
                    snapshot.faults.errorRatePercent === pct
                      ? pct > 0
                        ? 'bg-red-600 text-white'
                        : 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs font-medium text-slate-700 mb-2">Injected latency delay</div>
            <div className="inline-flex p-1 bg-slate-100 rounded-md">
              {LATENCY_OPTIONS.map((ms) => (
                <button
                  key={ms}
                  type="button"
                  onClick={() => void onUpdateFaults({ latencyMs: ms })}
                  className={`px-3 py-1.5 text-xs font-medium font-mono tabular-nums rounded transition-colors whitespace-nowrap cursor-pointer ${
                    snapshot.faults.latencyMs === ms
                      ? ms >= 400
                        ? 'bg-amber-600 text-white'
                        : 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {ms} ms
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Alert rules table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Prometheus alert rules</h2>
          <span className="text-xs text-slate-500 font-mono">monitoring/alert_rules.yml</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-5 whitespace-nowrap">Rule</th>
                <th className="py-2.5 px-4 whitespace-nowrap">State</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Threshold</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Current value</th>
                <th className="py-2.5 px-5 whitespace-nowrap">Severity</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {snapshot.alerts.map((alert) => {
                const firing = alert.state === 'firing';
                return (
                  <tr key={alert.name} className={firing ? 'bg-red-50/70' : undefined}>
                    <td className="py-3 px-5">
                      <div className="font-mono text-xs font-semibold text-slate-900">{alert.name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">{alert.summary}</div>
                    </td>
                    <td className={`py-3 px-4 text-xs font-semibold whitespace-nowrap ${firing ? 'text-red-700' : 'text-emerald-700'}`}>
                      {firing ? 'Firing' : 'Normal'}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {alert.threshold}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs tabular-nums text-slate-800 whitespace-nowrap">
                      {alert.currentValue}
                    </td>
                    <td className="py-3 px-5 text-xs text-slate-600 capitalize whitespace-nowrap">
                      {alert.severity}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Structured request logs */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">Structured HTTP logs</h2>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter path or status"
                aria-label="Filter HTTP logs"
                className="h-9 pl-8 pr-3 text-xs bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="inline-flex p-1 bg-slate-100 rounded-md">
              {(['all', 'info', 'warn', 'error'] as const).map((lvl) => (
                <button
                  key={lvl}
                  type="button"
                  onClick={() => setLevelFilter(lvl)}
                  className={`px-2.5 py-1 text-xs font-medium capitalize rounded transition-colors cursor-pointer ${
                    levelFilter === lvl
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {lvl}
                </button>
              ))}
            </div>
          </div>
        </div>

        {logs.length === 0 ? (
          <div className="px-5 py-10 text-center text-sm text-slate-500">
            No matching requests logged yet. Send a traffic burst above or interact with the Live App endpoints.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs font-mono">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-600 font-sans font-medium">
                  <th className="py-2.5 px-5 whitespace-nowrap">Timestamp</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Method</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Path</th>
                  <th className="py-2.5 px-4 whitespace-nowrap">Note</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-5 text-right whitespace-nowrap">Latency</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {logs.map((entry) => {
                  const statusTone =
                    entry.status >= 500
                      ? 'text-red-700 font-semibold'
                      : entry.status >= 400
                        ? 'text-amber-700 font-semibold'
                        : 'text-emerald-700';
                  return (
                    <tr key={entry.id} className="hover:bg-slate-50">
                      <td className="py-2.5 px-5 text-slate-500 tabular-nums whitespace-nowrap">
                        {entry.timestamp.slice(11, 23)}
                      </td>
                      <td className="py-2.5 px-4 text-slate-900 font-medium whitespace-nowrap">
                        {entry.method}
                      </td>
                      <td className="py-2.5 px-4 text-slate-800 whitespace-nowrap">{entry.path}</td>
                      <td className="py-2.5 px-4 font-sans text-slate-500 max-w-xs truncate">
                        {entry.note || entry.source}
                      </td>
                      <td className={`py-2.5 px-4 text-right tabular-nums whitespace-nowrap ${statusTone}`}>
                        {entry.status}
                      </td>
                      <td className="py-2.5 px-5 text-right tabular-nums text-slate-600 whitespace-nowrap">
                        {entry.durationMs.toFixed(1)} ms
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
