/**
 * In-memory Prometheus-compatible metrics collector, ring-buffer logger,
 * rolling time-series store, and alert rule evaluator for ShipGate.
 */

const MAX_LATENCY_SAMPLES = 300;
const MAX_LOGS = 120;
const MAX_SERIES_POINTS = 36;

export function createMetricsStore(options = {}) {
  const startedAt = Date.now();
  const routeCounters = new Map();
  const recentLatencies = [];
  const logs = [];
  const series = [];

  let totalRequests = 0;
  let totalErrors = 0;
  let bucketRequests = 0;
  let bucketErrors = 0;
  let bucketLatencies = [];

  const faults = {
    forceUnhealthy: false,
    errorRatePercent: 0,
    latencyMs: 0,
  };

  function normalizeRoute(rawPath) {
    const clean = (rawPath || '/').split('?')[0];
    if (/^\/api\/tasks\/[^/]+$/.test(clean) && clean !== '/api/tasks/summary') {
      return '/api/tasks/:id';
    }
    return clean;
  }

  function escapeLabel(value) {
    return String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n');
  }

  function percentile(values, p) {
    if (!values.length) return 0;
    const sorted = [...values].sort((a, b) => a - b);
    const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
    return Number(sorted[index].toFixed(1));
  }

  function recordRequest({ method, path, status, durationMs, source = 'client', note = '' }) {
    const route = normalizeRoute(path);
    const key = `${method}|${route}|${status}`;
    routeCounters.set(key, (routeCounters.get(key) || 0) + 1);

    totalRequests += 1;
    bucketRequests += 1;

    if (status >= 500) {
      totalErrors += 1;
      bucketErrors += 1;
    }

    const roundedDuration = Number(Math.max(0, durationMs).toFixed(1));
    recentLatencies.push(roundedDuration);
    if (recentLatencies.length > MAX_LATENCY_SAMPLES) {
      recentLatencies.shift();
    }
    bucketLatencies.push(roundedDuration);

    const entry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: new Date().toISOString(),
      level: status >= 500 ? 'error' : status >= 400 ? 'warn' : 'info',
      method,
      path: (path || '/').split('?')[0],
      status,
      durationMs: roundedDuration,
      source,
      note,
    };

    logs.unshift(entry);
    if (logs.length > MAX_LOGS) {
      logs.length = MAX_LOGS;
    }
  }

  function flushBucket() {
    const now = new Date();
    const label = now.toISOString().slice(11, 19);
    const errorRate = bucketRequests > 0 ? Number(((bucketErrors / bucketRequests) * 100).toFixed(1)) : 0;
    const p95 = percentile(bucketLatencies, 95);
    const memMb = Number((process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(1));

    series.push({
      time: label,
      requests: bucketRequests,
      errors: bucketErrors,
      errorRate,
      p95Ms: p95,
      memoryMb: memMb,
    });

    if (series.length > MAX_SERIES_POINTS) {
      series.shift();
    }

    bucketRequests = 0;
    bucketErrors = 0;
    bucketLatencies = [];
  }

  // Seed initial zero baseline points so charts have a stable time window on boot
  const seedIntervalMs = options.bucketIntervalMs || 5000;
  const nowMs = Date.now();
  const baseMem = Number((process.memoryUsage().heapUsed / (1024 * 1024)).toFixed(1));
  for (let i = 11; i >= 1; i -= 1) {
    series.push({
      time: new Date(nowMs - i * seedIntervalMs).toISOString().slice(11, 19),
      requests: 0,
      errors: 0,
      errorRate: 0,
      p95Ms: 0,
      memoryMb: baseMem,
    });
  }

  let timer = null;
  if (options.enableTicker !== false) {
    timer = setInterval(flushBucket, seedIntervalMs);
    if (typeof timer.unref === 'function') {
      timer.unref();
    }
  }

  function getRecentErrorRate() {
    const windowBuckets = series.slice(-6);
    const windowReqs = windowBuckets.reduce((sum, pt) => sum + pt.requests, 0) + bucketRequests;
    const windowErrs = windowBuckets.reduce((sum, pt) => sum + pt.errors, 0) + bucketErrors;
    if (windowReqs === 0) return 0;
    return Number(((windowErrs / windowReqs) * 100).toFixed(1));
  }

  function evaluateAlerts() {
    const recentErrorRate = getRecentErrorRate();
    const windowBuckets = series.slice(-6);
    const windowReqs = windowBuckets.reduce((sum, pt) => sum + pt.requests, 0) + bucketRequests;
    const p95Ms = percentile(recentLatencies.slice(-40), 95);

    return [
      {
        name: 'ServiceDown',
        severity: 'critical',
        expression: 'up{job="shipgate-app"} == 0',
        threshold: 'Health probe returns HTTP 503',
        currentValue: faults.forceUnhealthy ? 'HTTP 503 (down)' : 'HTTP 200 (up)',
        state: faults.forceUnhealthy ? 'firing' : 'normal',
        summary: 'Application health endpoint is failing automated readiness checks.',
      },
      {
        name: 'HighErrorRate',
        severity: 'critical',
        expression: 'sum(rate(http_requests_total{status=~"5.."}[1m])) / sum(rate(http_requests_total[1m])) > 0.05',
        threshold: '> 5.0% HTTP 5xx (min 5 reqs)',
        currentValue: `${recentErrorRate.toFixed(1)}% (${windowReqs} reqs)`,
        state: windowReqs >= 5 && recentErrorRate > 5 ? 'firing' : 'normal',
        summary: 'Server error rate exceeded the 5% reliability budget over the active window.',
      },
      {
        name: 'HighLatencyP95',
        severity: 'warning',
        expression: 'histogram_quantile(0.95, rate(http_request_duration_ms_bucket[1m])) > 400',
        threshold: '> 400 ms P95 latency',
        currentValue: `${p95Ms.toFixed(1)} ms`,
        state: p95Ms > 400 ? 'firing' : 'normal',
        summary: '95th-percentile HTTP latency rose above the 400 ms response target.',
      },
    ];
  }

  function getSnapshot() {
    const mem = process.memoryUsage();
    const uptimeSeconds = Math.floor((Date.now() - startedAt) / 1000);
    const p95Ms = percentile(recentLatencies.slice(-40), 95);
    const avgMs = recentLatencies.length
      ? Number((recentLatencies.reduce((a, b) => a + b, 0) / recentLatencies.length).toFixed(1))
      : 0;

    // Include live in-progress bucket at the right edge for immediate chart feedback
    const liveErrorRate = bucketRequests > 0 ? Number(((bucketErrors / bucketRequests) * 100).toFixed(1)) : 0;
    const livePoint = {
      time: new Date().toISOString().slice(11, 19),
      requests: bucketRequests,
      errors: bucketErrors,
      errorRate: liveErrorRate,
      p95Ms: percentile(bucketLatencies, 95),
      memoryMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
    };

    const routes = [];
    for (const [key, count] of routeCounters.entries()) {
      const [method, route, status] = key.split('|');
      routes.push({ method, route, status: Number(status), count });
    }
    routes.sort((a, b) => b.count - a.count);

    return {
      uptimeSeconds,
      healthy: !faults.forceUnhealthy,
      totalRequests,
      totalErrors,
      recentErrorRate: getRecentErrorRate(),
      avgLatencyMs: avgMs,
      p95LatencyMs: p95Ms,
      heapUsedMb: Number((mem.heapUsed / (1024 * 1024)).toFixed(1)),
      rssMb: Number((mem.rss / (1024 * 1024)).toFixed(1)),
      faults: { ...faults },
      alerts: evaluateAlerts(),
      series: [...series.slice(-(MAX_SERIES_POINTS - 1)), livePoint],
      routes: routes.slice(0, 12),
    };
  }

  function getLogs({ level = 'all', search = '', limit = 50 } = {}) {
    const safeLimit = Math.min(MAX_LOGS, Math.max(1, Number(limit) || 50));
    const q = String(search || '').trim().toLowerCase();
    return logs
      .filter((item) => {
        if (level !== 'all' && item.level !== level) return false;
        if (!q) return true;
        return (
          item.path.toLowerCase().includes(q) ||
          item.method.toLowerCase().includes(q) ||
          String(item.status).includes(q) ||
          item.note.toLowerCase().includes(q)
        );
      })
      .slice(0, safeLimit);
  }

  function setFaults(patch = {}) {
    if (typeof patch.forceUnhealthy === 'boolean') {
      faults.forceUnhealthy = patch.forceUnhealthy;
    }
    if (patch.errorRatePercent !== undefined) {
      const num = Number(patch.errorRatePercent);
      if (Number.isFinite(num)) {
        faults.errorRatePercent = Math.min(100, Math.max(0, Math.round(num)));
      }
    }
    if (patch.latencyMs !== undefined) {
      const num = Number(patch.latencyMs);
      if (Number.isFinite(num)) {
        faults.latencyMs = Math.min(2500, Math.max(0, Math.round(num)));
      }
    }
    return { ...faults };
  }

  function resetMetrics() {
    routeCounters.clear();
    recentLatencies.length = 0;
    logs.length = 0;
    totalRequests = 0;
    totalErrors = 0;
    bucketRequests = 0;
    bucketErrors = 0;
    bucketLatencies = [];
    for (const point of series) {
      point.requests = 0;
      point.errors = 0;
      point.errorRate = 0;
      point.p95Ms = 0;
    }
  }

  function toPrometheusText() {
    const mem = process.memoryUsage();
    const uptimeSeconds = ((Date.now() - startedAt) / 1000).toFixed(2);
    const p95Ms = percentile(recentLatencies.slice(-40), 95);
    const lines = [
      '# HELP shipgate_app_up 1 if the application health endpoint is healthy, 0 otherwise.',
      '# TYPE shipgate_app_up gauge',
      `shipgate_app_up ${faults.forceUnhealthy ? 0 : 1}`,
      '# HELP shipgate_uptime_seconds Total uptime of the Node.js application process in seconds.',
      '# TYPE shipgate_uptime_seconds counter',
      `shipgate_uptime_seconds ${uptimeSeconds}`,
      '# HELP shipgate_process_heap_bytes Process V8 heap used in bytes.',
      '# TYPE shipgate_process_heap_bytes gauge',
      `shipgate_process_heap_bytes ${mem.heapUsed}`,
      '# HELP shipgate_http_requests_total Total number of tracked HTTP requests.',
      '# TYPE shipgate_http_requests_total counter',
    ];

    for (const [key, count] of routeCounters.entries()) {
      const [method, route, status] = key.split('|');
      lines.push(
        `shipgate_http_requests_total{method="${escapeLabel(method)}",route="${escapeLabel(route)}",status="${escapeLabel(status)}"} ${count}`
      );
    }

    lines.push(
      '# HELP shipgate_http_errors_total Total number of HTTP 5xx responses.',
      '# TYPE shipgate_http_errors_total counter',
      `shipgate_http_errors_total ${totalErrors}`,
      '# HELP shipgate_http_request_duration_p95_ms Rolling 95th-percentile request duration in milliseconds.',
      '# TYPE shipgate_http_request_duration_p95_ms gauge',
      `shipgate_http_request_duration_p95_ms ${p95Ms}`
    );

    const alerts = evaluateAlerts();
    lines.push(
      '# HELP shipgate_alert_firing 1 if the named alert rule is currently firing, 0 otherwise.',
      '# TYPE shipgate_alert_firing gauge'
    );
    for (const alert of alerts) {
      lines.push(`shipgate_alert_firing{alertname="${escapeLabel(alert.name)}",severity="${escapeLabel(alert.severity)}"} ${alert.state === 'firing' ? 1 : 0}`);
    }

    return `${lines.join('\n')}\n`;
  }

  function close() {
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  }

  return {
    recordRequest,
    flushBucket,
    getSnapshot,
    getLogs,
    getFaults: () => ({ ...faults }),
    setFaults,
    evaluateAlerts,
    resetMetrics,
    toPrometheusText,
    close,
  };
}
