/**
 * Sample Node.js/Express Task Service for the DevOps Pipeline Mini-Project.
 * Mounted both by server.ts (live studio preview) and app/src/server.mjs (standalone Docker image).
 */

import express from 'express';
import { createMetricsStore } from './metrics.mjs';

export const VALID_PRIORITIES = new Set(['low', 'medium', 'high']);
export const VALID_STATUSES = new Set(['todo', 'in_progress', 'done']);

export function validateNewTask(payload) {
  if (!payload || typeof payload !== 'object') {
    return { valid: false, error: 'Request body must be a JSON object.' };
  }
  const title = typeof payload.title === 'string' ? payload.title.trim() : '';
  if (!title) {
    return { valid: false, error: 'Task title is required.' };
  }
  if (title.length > 120) {
    return { valid: false, error: 'Task title must be 120 characters or fewer.' };
  }
  const priority = payload.priority === undefined ? 'medium' : String(payload.priority);
  if (!VALID_PRIORITIES.has(priority)) {
    return { valid: false, error: 'Priority must be low, medium, or high.' };
  }
  const status = payload.status === undefined ? 'todo' : String(payload.status);
  if (!VALID_STATUSES.has(status)) {
    return { valid: false, error: 'Status must be todo, in_progress, or done.' };
  }
  return { valid: true, value: { title, priority, status } };
}

export function calculateTaskStats(tasks) {
  const summary = {
    total: tasks.length,
    byStatus: { todo: 0, in_progress: 0, done: 0 },
    byPriority: { low: 0, medium: 0, high: 0 },
    completionRate: 0,
  };
  for (const task of tasks) {
    if (summary.byStatus[task.status] !== undefined) {
      summary.byStatus[task.status] += 1;
    }
    if (summary.byPriority[task.priority] !== undefined) {
      summary.byPriority[task.priority] += 1;
    }
  }
  summary.completionRate =
    tasks.length > 0 ? Math.round((summary.byStatus.done / tasks.length) * 100) : 0;
  return summary;
}

const INITIAL_TASKS = [
  {
    id: 'tsk-101',
    title: 'Protect main branch and require pull request checks',
    priority: 'high',
    status: 'done',
    createdAt: '2026-12-08T09:15:00.000Z',
  },
  {
    id: 'tsk-102',
    title: 'Automate lint and unit test workflow in GitHub Actions',
    priority: 'high',
    status: 'done',
    createdAt: '2026-12-09T11:30:00.000Z',
  },
  {
    id: 'tsk-103',
    title: 'Tag multi-stage Docker image with Git commit SHA',
    priority: 'medium',
    status: 'in_progress',
    createdAt: '2026-12-10T14:05:00.000Z',
  },
  {
    id: 'tsk-104',
    title: 'Capture firing alert screenshot during live demo rehearsal',
    priority: 'medium',
    status: 'todo',
    createdAt: '2026-12-10T16:40:00.000Z',
  },
];

// Paths excluded from self-observing HTTP request inflation so dashboard polling stays honest
const OBSERVABILITY_POLL_PATHS = new Set([
  '/api/metrics/snapshot',
  '/api/logs',
  '/api/pipeline/runs',
  '/api/faults',
]);

export function createTaskService(options = {}) {
  const router = express.Router();
  const metrics = options.metrics || createMetricsStore({ enableTicker: options.enableTicker });
  const version = options.version || process.env.APP_VERSION || '1.0.0';
  const commitSha = options.commitSha || process.env.GIT_SHA || 'a4f92c1';

  let nextId = 105;
  const tasks = INITIAL_TASKS.map((t) => ({ ...t }));

  // Record latency, status codes, and optional fault delay on service endpoints
  router.use((req, res, next) => {
    const pathOnly = req.path;
    const shouldTrack = !OBSERVABILITY_POLL_PATHS.has(pathOnly) && !pathOnly.startsWith('/api/repo');
    if (!shouldTrack) {
      next();
      return;
    }

    const start = process.hrtime.bigint();
    res.on('finish', () => {
      const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
      const source = req.headers['x-demo-source'] === 'smoke-test' ? 'smoke-test' : 'http';
      metrics.recordRequest({
        method: req.method,
        path: pathOnly,
        status: res.statusCode,
        durationMs: elapsedMs,
        source,
        note: res.locals.logNote || '',
      });
    });

    const isTaskEndpoint = pathOnly.startsWith('/api/tasks');
    const activeFaults = metrics.getFaults();
    const finishMiddleware = () => {
      if (isTaskEndpoint && activeFaults.errorRatePercent > 0) {
        const roll = Math.random() * 100;
        if (roll < activeFaults.errorRatePercent) {
          res.locals.logNote = `Injected fault (${activeFaults.errorRatePercent}% error rate)`;
          res.status(500).json({
            error: 'Simulated upstream failure triggered for monitoring demo.',
            code: 'INJECTED_FAULT',
          });
          return;
        }
      }
      next();
    };

    if (isTaskEndpoint && activeFaults.latencyMs > 0) {
      setTimeout(finishMiddleware, activeFaults.latencyMs);
    } else {
      finishMiddleware();
    }
  });

  // Health probe endpoint used by Docker HEALTHCHECK and post-deploy smoke tests
  router.get('/api/health', (_req, res) => {
    const activeFaults = metrics.getFaults();
    if (activeFaults.forceUnhealthy) {
      res.locals.logNote = 'Readiness check failed (simulated downtime)';
      res.status(503).json({
        status: 'unhealthy',
        service: 'shipgate-task-api',
        version,
        commitSha,
        uptimeSeconds: metrics.getSnapshot().uptimeSeconds,
        timestamp: new Date().toISOString(),
      });
      return;
    }

    res.status(200).json({
      status: 'ok',
      service: 'shipgate-task-api',
      version,
      commitSha,
      uptimeSeconds: metrics.getSnapshot().uptimeSeconds,
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/api/info', (_req, res) => {
    res.json({
      service: 'shipgate-task-api',
      description: 'Containerized Node.js/Express microservice with automated CI/CD and Prometheus metrics.',
      version,
      commitSha,
      nodeVersion: process.version,
      environment: process.env.NODE_ENV || 'development',
      endpoints: [
        'GET /api/health',
        'GET /api/info',
        'GET /api/tasks',
        'GET /api/tasks/summary',
        'POST /api/tasks',
        'PATCH /api/tasks/:id',
        'DELETE /api/tasks/:id',
        'GET /metrics',
      ],
    });
  });

  router.get('/api/tasks', (req, res) => {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'all';
    const filtered =
      statusFilter !== 'all' && VALID_STATUSES.has(statusFilter)
        ? tasks.filter((t) => t.status === statusFilter)
        : tasks;
    res.json({ tasks: filtered, summary: calculateTaskStats(tasks) });
  });

  router.get('/api/tasks/summary', (_req, res) => {
    res.json(calculateTaskStats(tasks));
  });

  router.post('/api/tasks', (req, res) => {
    const result = validateNewTask(req.body);
    if (!result.valid) {
      res.status(400).json({ error: result.error });
      return;
    }
    const created = {
      id: `tsk-${nextId++}`,
      title: result.value.title,
      priority: result.value.priority,
      status: result.value.status,
      createdAt: new Date().toISOString(),
    };
    tasks.unshift(created);
    res.status(201).json({ task: created, summary: calculateTaskStats(tasks) });
  });

  router.patch('/api/tasks/:id', (req, res) => {
    const id = String(req.params.id || '');
    if (!/^[a-zA-Z0-9-]+$/.test(id)) {
      res.status(400).json({ error: 'Invalid task identifier.' });
      return;
    }
    const task = tasks.find((t) => t.id === id);
    if (!task) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    if (req.body && req.body.title !== undefined) {
      const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
      if (!title || title.length > 120) {
        res.status(400).json({ error: 'Task title must be between 1 and 120 characters.' });
        return;
      }
      task.title = title;
    }
    if (req.body && req.body.status !== undefined) {
      const nextStatus = String(req.body.status);
      if (!VALID_STATUSES.has(nextStatus)) {
        res.status(400).json({ error: 'Status must be todo, in_progress, or done.' });
        return;
      }
      task.status = nextStatus;
    }
    if (req.body && req.body.priority !== undefined) {
      const nextPriority = String(req.body.priority);
      if (!VALID_PRIORITIES.has(nextPriority)) {
        res.status(400).json({ error: 'Priority must be low, medium, or high.' });
        return;
      }
      task.priority = nextPriority;
    }
    res.json({ task, summary: calculateTaskStats(tasks) });
  });

  router.delete('/api/tasks/:id', (req, res) => {
    const id = String(req.params.id || '');
    if (!/^[a-zA-Z0-9-]+$/.test(id)) {
      res.status(400).json({ error: 'Invalid task identifier.' });
      return;
    }
    const index = tasks.findIndex((t) => t.id === id);
    if (index === -1) {
      res.status(404).json({ error: 'Task not found.' });
      return;
    }
    const [removed] = tasks.splice(index, 1);
    res.json({ deleted: removed, summary: calculateTaskStats(tasks) });
  });

  // Prometheus scrape endpoint (text exposition format 0.0.4)
  router.get('/metrics', (_req, res) => {
    res.set('Content-Type', 'text/plain; version=0.0.4; charset=utf-8');
    res.send(metrics.toPrometheusText());
  });

  // Dashboard telemetry endpoints
  router.get('/api/metrics/snapshot', (_req, res) => {
    res.json(metrics.getSnapshot());
  });

  router.get('/api/logs', (req, res) => {
    const level = typeof req.query.level === 'string' ? req.query.level : 'all';
    const search = typeof req.query.search === 'string' ? req.query.search : '';
    const limit = Number(req.query.limit) || 50;
    res.json({ logs: metrics.getLogs({ level, search, limit }) });
  });

  router.get('/api/faults', (_req, res) => {
    res.json({ faults: metrics.getFaults() });
  });

  router.post('/api/faults', (req, res) => {
    const updated = metrics.setFaults(req.body || {});
    res.json({ faults: updated, snapshot: metrics.getSnapshot() });
  });

  router.post('/api/metrics/reset', (_req, res) => {
    metrics.resetMetrics();
    res.json({ snapshot: metrics.getSnapshot() });
  });

  // Bounded synthetic traffic burst processed in-process against current fault config
  router.post('/api/traffic/burst', (req, res) => {
    const requested = Number(req.body?.count);
    const count = Number.isFinite(requested) ? Math.min(25, Math.max(1, Math.round(requested))) : 12;
    const activeFaults = metrics.getFaults();
    const endpoints = [
      { method: 'GET', path: '/api/tasks' },
      { method: 'GET', path: '/api/tasks/summary' },
      { method: 'GET', path: '/api/health' },
      { method: 'GET', path: '/api/info' },
    ];

    let succeeded = 0;
    let failed = 0;

    for (let i = 0; i < count; i += 1) {
      const target = endpoints[i % endpoints.length];
      let status = 200;
      let note = 'Traffic generator sample';
      let durationMs = 4 + Math.random() * 18;

      if (target.path === '/api/health' && activeFaults.forceUnhealthy) {
        status = 503;
        note = 'Health check failed (simulated downtime)';
      } else if (target.path.startsWith('/api/tasks')) {
        if (activeFaults.latencyMs > 0) {
          durationMs += activeFaults.latencyMs + Math.random() * 60;
        }
        if (activeFaults.errorRatePercent > 0 && Math.random() * 100 < activeFaults.errorRatePercent) {
          status = 500;
          note = `Injected fault (${activeFaults.errorRatePercent}% error rate)`;
        }
      }

      if (status >= 500) failed += 1;
      else succeeded += 1;

      metrics.recordRequest({
        method: target.method,
        path: target.path,
        status,
        durationMs,
        source: 'load-burst',
        note,
      });
    }

    metrics.flushBucket();
    res.json({ sent: count, succeeded, failed, snapshot: metrics.getSnapshot() });
  });

  return { router, metrics };
}

export function createStandaloneApp(options = {}) {
  const app = express();
  app.use(express.json({ limit: '64kb' }));
  const { router, metrics } = createTaskService(options);
  app.use(router);
  return { app, metrics };
}
