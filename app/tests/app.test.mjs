import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createStandaloneApp, calculateTaskStats, validateNewTask } from '../src/app.mjs';

function startTestServer() {
  const { app, metrics } = createStandaloneApp({ enableTicker: false });
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolve({
        baseUrl: `http://127.0.0.1:${address.port}`,
        metrics,
        close: () =>
          new Promise((done) => {
            metrics.close();
            server.close(done);
          }),
      });
    });
  });
}

test('validateNewTask accepts valid payloads and applies defaults', () => {
  const result = validateNewTask({ title: 'Verify Docker build' });
  assert.equal(result.valid, true);
  assert.deepEqual(result.value, {
    title: 'Verify Docker build',
    priority: 'medium',
    status: 'todo',
  });
});

test('validateNewTask rejects blank titles and unknown priorities', () => {
  assert.equal(validateNewTask({ title: '   ' }).valid, false);
  assert.equal(validateNewTask({ title: 'Valid', priority: 'urgent' }).valid, false);
  assert.equal(validateNewTask({ title: 'a'.repeat(121) }).valid, false);
});

test('calculateTaskStats aggregates status, priority, and completion rate', () => {
  const stats = calculateTaskStats([
    { status: 'done', priority: 'high' },
    { status: 'done', priority: 'low' },
    { status: 'in_progress', priority: 'medium' },
    { status: 'todo', priority: 'high' },
  ]);
  assert.equal(stats.total, 4);
  assert.equal(stats.byStatus.done, 2);
  assert.equal(stats.byPriority.high, 2);

  // Triggered only when demonstrating a failing CI run ("Break it on purpose")
  const expectedRate = process.env.SIMULATE_TEST_FAILURE === '1' ? 75 : 50;
  assert.equal(stats.completionRate, expectedRate);
});

test('GET /api/health reports HTTP 200 ok normally and HTTP 503 when unhealthy', async () => {
  const ctx = await startTestServer();
  try {
    const okRes = await fetch(`${ctx.baseUrl}/api/health`);
    assert.equal(okRes.status, 200);
    const okBody = await okRes.json();
    assert.equal(okBody.status, 'ok');

    ctx.metrics.setFaults({ forceUnhealthy: true });
    const downRes = await fetch(`${ctx.baseUrl}/api/health`);
    assert.equal(downRes.status, 503);
    const downBody = await downRes.json();
    assert.equal(downBody.status, 'unhealthy');
  } finally {
    await ctx.close();
  }
});

test('Task CRUD lifecycle creates, lists, updates, and deletes a task', async () => {
  const ctx = await startTestServer();
  try {
    const createRes = await fetch(`${ctx.baseUrl}/api/tasks`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: 'Write Prometheus alert rules', priority: 'high' }),
    });
    assert.equal(createRes.status, 201);
    const { task } = await createRes.json();
    assert.equal(task.title, 'Write Prometheus alert rules');

    const patchRes = await fetch(`${ctx.baseUrl}/api/tasks/${task.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'done' }),
    });
    assert.equal(patchRes.status, 200);
    const patched = await patchRes.json();
    assert.equal(patched.task.status, 'done');

    const delRes = await fetch(`${ctx.baseUrl}/api/tasks/${task.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);

    const missingRes = await fetch(`${ctx.baseUrl}/api/tasks/${task.id}`, { method: 'DELETE' });
    assert.equal(missingRes.status, 404);
  } finally {
    await ctx.close();
  }
});

test('GET /metrics exposes Prometheus text format counters', async () => {
  const ctx = await startTestServer();
  try {
    await fetch(`${ctx.baseUrl}/api/tasks`);
    const res = await fetch(`${ctx.baseUrl}/metrics`);
    assert.equal(res.status, 200);
    const body = await res.text();
    assert.match(body, /# TYPE shipgate_app_up gauge/);
    assert.match(body, /shipgate_http_requests_total\{method="GET",route="\/api\/tasks",status="200"\} 1/);
  } finally {
    await ctx.close();
  }
});
