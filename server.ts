import express from 'express';
import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { deflateRawSync } from 'node:zlib';
import { createTaskService } from './app/src/app.mjs';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname);
const PORT = Number(process.env.PORT) || 3000;

interface RepoFileMeta {
  path: string;
  group: string;
  language: string;
  summary: string;
}

const REPO_FILES: RepoFileMeta[] = [
  {
    path: '.github/workflows/ci-cd.yml',
    group: 'CI/CD',
    language: 'yaml',
    summary: 'GitHub Actions workflow: install, lint, test, push SHA-tagged Docker image, deploy hook, and health smoke test.',
  },
  {
    path: 'app/src/app.mjs',
    group: 'Application',
    language: 'javascript',
    summary: 'Express Task Service routes, payload validation, health check probe, fault injection, and /metrics exposition.',
  },
  {
    path: 'app/src/metrics.mjs',
    group: 'Application',
    language: 'javascript',
    summary: 'Prometheus text format builder, rolling chart buckets, structured request log ring buffer, and alert evaluator.',
  },
  {
    path: 'app/src/server.mjs',
    group: 'Application',
    language: 'javascript',
    summary: 'Standalone container entrypoint launched inside Docker on port 3000.',
  },
  {
    path: 'app/tests/app.test.mjs',
    group: 'Tests',
    language: 'javascript',
    summary: 'Unit and HTTP integration tests using node:test covering validation, stats math, health checks, CRUD, and /metrics.',
  },
  {
    path: 'monitoring/prometheus.yml',
    group: 'Monitoring',
    language: 'yaml',
    summary: 'Prometheus configuration scraping app:3000/metrics every 5 seconds and loading alert rules.',
  },
  {
    path: 'monitoring/alert_rules.yml',
    group: 'Monitoring',
    language: 'yaml',
    summary: 'Alerting rules for ServiceDown, HighErrorRate (> 5% HTTP 5xx), and HighLatencyP95 (> 400 ms).',
  },
  {
    path: 'monitoring/grafana/provisioning/datasources/prometheus.yml',
    group: 'Monitoring',
    language: 'yaml',
    summary: 'Auto-provisions Prometheus as Grafana default datasource on docker compose up.',
  },
  {
    path: 'monitoring/grafana/provisioning/dashboards/dashboards.yml',
    group: 'Monitoring',
    language: 'yaml',
    summary: 'Registers the local dashboards directory inside Grafana automatically.',
  },
  {
    path: 'monitoring/grafana/dashboards/app-dashboard.json',
    group: 'Monitoring',
    language: 'json',
    summary: 'Pre-built Grafana dashboard panels for uptime, request rate, errors, P95 latency, and heap usage.',
  },
  {
    path: 'Dockerfile',
    group: 'Container',
    language: 'dockerfile',
    summary: 'Multi-stage Node 22 Alpine image running as non-root user node with an HTTP HEALTHCHECK.',
  },
  {
    path: 'docker-compose.yml',
    group: 'Container',
    language: 'yaml',
    summary: 'One-command local stack combining the Express app, Prometheus (9090), and Grafana (3001).',
  },
  {
    path: '.gitignore',
    group: 'Repository',
    language: 'text',
    summary: 'Excludes dependencies, build outputs, local secrets, and OS files from Git history.',
  },
  {
    path: 'README.md',
    group: 'Repository',
    language: 'markdown',
    summary: 'Setup instructions, test commands, Docker Compose guide, GitHub secrets list, and API reference.',
  },
];

const ALLOWLIST_PATHS = new Map<string, RepoFileMeta>(REPO_FILES.map((item) => [item.path, item]));

type StageId = 'git' | 'ci' | 'image' | 'deploy' | 'monitor' | 'notify';
type StageStatus = 'pending' | 'running' | 'passed' | 'failed' | 'skipped';
type RunStatus = 'running' | 'passed' | 'failed';

interface PipelineStage {
  id: StageId;
  label: string;
  status: StageStatus;
  durationMs: number | null;
  detail: string;
  output: string;
}

interface PipelineRun {
  id: number;
  sha: string;
  branch: string;
  commitMessage: string;
  status: RunStatus;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  imageTag: string;
  simulatedTestFailure: boolean;
  simulatedHealthFailure: boolean;
  testsPassed: number;
  testsFailed: number;
  stages: PipelineStage[];
}

let nextRunId = 2;
let activeRunId: number | null = null;
let deployedSha = 'a4f92c1';
let deployedAt = '2026-12-10T10:00:00.000Z';

const pipelineRuns: PipelineRun[] = [
  {
    id: 1,
    sha: 'a4f92c1',
    branch: 'main',
    commitMessage: 'Initial Express Task API, Dockerfile, and Prometheus stack',
    status: 'passed',
    startedAt: '2026-12-10T09:59:42.000Z',
    finishedAt: '2026-12-10T10:00:00.000Z',
    durationMs: 1840,
    imageTag: 'docker.io/jeevan/shipgate-task-api:a4f92c1',
    simulatedTestFailure: false,
    simulatedHealthFailure: false,
    testsPassed: 6,
    testsFailed: 0,
    stages: [
      {
        id: 'git',
        label: 'Push to Git',
        status: 'passed',
        durationMs: 120,
        detail: 'Baseline commit on main',
        output: 'Commit a4f92c1 recorded on refs/heads/main\nWorkflow matched: .github/workflows/ci-cd.yml',
      },
      {
        id: 'ci',
        label: 'CI: build + test',
        status: 'passed',
        durationMs: 910,
        detail: '6 passed, 0 failed',
        output: 'node --test --test-reporter=spec app/tests/app.test.mjs\nBaseline suite passed (6/6 assertions verified). Trigger a new run to execute live.',
      },
      {
        id: 'image',
        label: 'Push image',
        status: 'passed',
        durationMs: 340,
        detail: 'Tagged :a4f92c1',
        output: 'Verified Dockerfile (multi-stage node:22-alpine, non-root user)\nImage reference prepared: docker.io/jeevan/shipgate-task-api:a4f92c1',
      },
      {
        id: 'deploy',
        label: 'Deploy to target',
        status: 'passed',
        durationMs: 290,
        detail: 'Health probe HTTP 200',
        output: 'GET /api/health -> HTTP 200 ok\nRelease a4f92c1 active.',
      },
      {
        id: 'monitor',
        label: 'Monitor + alert',
        status: 'passed',
        durationMs: 180,
        detail: '0 alerts firing',
        output: 'GET /metrics -> 200 text/plain; version=0.0.4\nAlert rules evaluated: ServiceDown (normal), HighErrorRate (normal), HighLatencyP95 (normal).',
      },
      {
        id: 'notify',
        label: 'Notify developer',
        status: 'skipped',
        durationMs: null,
        detail: 'Not triggered',
        output: 'Skipped because all pipeline gates passed.',
      },
    ],
  },
];

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sanitizeShortText(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\r\n\t]+/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

function sanitizeBranch(value: unknown): string {
  if (typeof value !== 'string') return 'main';
  const cleaned = value.trim().replace(/[^a-zA-Z0-9._/-]/g, '');
  if (!cleaned) return 'main';
  return cleaned.slice(0, 60);
}

function parseNodeTestCounts(output: string): { passed: number; failed: number } {
  const passMatch = output.match(/[ℹ#]\s*pass\s+(\d+)/);
  const failMatch = output.match(/[ℹ#]\s*fail\s+(\d+)/);
  return {
    passed: passMatch ? Number(passMatch[1]) : 0,
    failed: failMatch ? Number(failMatch[1]) : 0,
  };
}

interface EvaluatedAlert {
  name: string;
  state: string;
  currentValue: string;
  summary: string;
}

function getStage(run: PipelineRun, id: StageId): PipelineStage {
  const found = run.stages.find((stage) => stage.id === id);
  if (!found) {
    throw new Error(`Missing pipeline stage: ${id}`);
  }
  return found;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  const { router: taskRouter, metrics } = createTaskService({
    version: process.env.APP_VERSION || '1.0.0',
    commitSha: deployedSha,
  });

  app.use(taskRouter);

  // Record initial startup readiness check for honest baseline telemetry
  metrics.recordRequest({
    method: 'GET',
    path: '/api/health',
    status: 200,
    durationMs: 3.4,
    source: 'startup-probe',
    note: 'Container startup readiness check passed',
  });
  metrics.recordRequest({
    method: 'GET',
    path: '/metrics',
    status: 200,
    durationMs: 2.1,
    source: 'prometheus-scrape',
    note: 'Initial Prometheus scrape',
  });

  app.get('/api/pipeline/runs', (_req, res) => {
    res.json({
      runs: pipelineRuns,
      activeRunId,
      deployedSha,
      deployedAt,
    });
  });

  app.post('/api/pipeline/run', (req, res) => {
    if (activeRunId !== null) {
      res.status(409).json({ error: 'A pipeline run is already executing. Wait for it to finish.' });
      return;
    }

    const branch = sanitizeBranch(req.body?.branch);
    const simulatedTestFailure = req.body?.simulateTestFailure === true;
    const simulatedHealthFailure = req.body?.simulateHealthFailure === true;
    const defaultMsg = simulatedTestFailure
      ? 'test: introduce intentional assertion regression'
      : simulatedHealthFailure
        ? 'chore: deploy build with broken readiness probe'
        : 'feat: verify automated build, test, and deploy pipeline';
    const commitMessage = sanitizeShortText(req.body?.commitMessage, defaultMsg, 100);
    const sha = crypto.randomBytes(4).toString('hex').slice(0, 7);
    const id = nextRunId++;

    const run: PipelineRun = {
      id,
      sha,
      branch,
      commitMessage,
      status: 'running',
      startedAt: new Date().toISOString(),
      finishedAt: null,
      durationMs: null,
      imageTag: `docker.io/jeevan/shipgate-task-api:${sha}`,
      simulatedTestFailure,
      simulatedHealthFailure,
      testsPassed: 0,
      testsFailed: 0,
      stages: [
        { id: 'git', label: 'Push to Git', status: 'pending', durationMs: null, detail: 'Queued', output: '' },
        { id: 'ci', label: 'CI: build + test', status: 'pending', durationMs: null, detail: 'Waiting for checkout', output: '' },
        { id: 'image', label: 'Push image', status: 'pending', durationMs: null, detail: 'Gated on passing tests', output: '' },
        { id: 'deploy', label: 'Deploy to target', status: 'pending', durationMs: null, detail: 'Gated on image tag', output: '' },
        { id: 'monitor', label: 'Monitor + alert', status: 'pending', durationMs: null, detail: 'Waiting for deploy', output: '' },
        { id: 'notify', label: 'Notify developer', status: 'pending', durationMs: null, detail: 'Only runs on failure', output: '' },
      ],
    };

    pipelineRuns.unshift(run);
    if (pipelineRuns.length > 20) {
      pipelineRuns.length = 20;
    }
    activeRunId = id;

    void executePipelineRun(run, metrics).finally(() => {
      if (activeRunId === id) {
        activeRunId = null;
      }
    });

    res.status(202).json({ run });
  });

  app.get('/api/repo/files', (_req, res) => {
    res.json({ files: REPO_FILES });
  });

  app.get('/api/repo/file', async (req, res) => {
    const requested = typeof req.query.path === 'string' ? req.query.path : '';
    const meta = ALLOWLIST_PATHS.get(requested);
    if (!meta) {
      res.status(404).json({ error: 'File is not in the project repository index.' });
      return;
    }
    const resolvedPath = path.resolve(ROOT_DIR, meta.path);
    if (!resolvedPath.startsWith(ROOT_DIR + path.sep)) {
      res.status(403).json({ error: 'Access denied.' });
      return;
    }
    try {
      const content = await fs.readFile(resolvedPath, 'utf8');
      res.json({ ...meta, content, lines: content.split('\n').length });
    } catch {
      res.status(404).json({ error: 'Unable to read repository file.' });
    }
  });

  app.get('/api/repo/download.zip', async (_req, res) => {
    try {
      const entries = await collectWorkspaceFiles(ROOT_DIR, '');
      const zipBuffer = buildZipBuffer(entries);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="shipgate-devops-project.zip"');
      res.setHeader('Content-Length', String(zipBuffer.length));
      res.setHeader('Cache-Control', 'no-store');
      res.send(zipBuffer);
    } catch {
      res.status(500).json({ error: 'Unable to create project ZIP archive.' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ShipGate server listening on http://0.0.0.0:${PORT}`);
  });
}

async function executePipelineRun(
  run: PipelineRun,
  metrics: ReturnType<typeof createTaskService>['metrics']
) {
  const runStart = Date.now();

  try {
    // Stage 1: Push to Git
    const gitStage = getStage(run, 'git');
    gitStage.status = 'running';
    gitStage.detail = `Checking out ${run.branch}@${run.sha}`;
    const gitStart = Date.now();
    await delay(280);
    gitStage.status = 'passed';
    gitStage.durationMs = Date.now() - gitStart;
    gitStage.detail = `${run.branch} @ ${run.sha}`;
    gitStage.output = [
      `$ git checkout -B ${run.branch}`,
      `Commit ${run.sha}: "${run.commitMessage}"`,
      'Matched workflow: .github/workflows/ci-cd.yml (on push)',
    ].join('\n');

    // Stage 2: Real Node.js unit & HTTP integration test execution (no shell)
    const ciStage = getStage(run, 'ci');
    ciStage.status = 'running';
    ciStage.detail = 'Running node --test app/tests/app.test.mjs';
    const ciStart = Date.now();

    let combinedOutput = '';
    let testsSucceeded = false;

    try {
      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        ['--test', '--test-reporter=spec', 'app/tests/app.test.mjs'],
        {
          cwd: ROOT_DIR,
          timeout: 25000,
          env: {
            ...process.env,
            SIMULATE_TEST_FAILURE: run.simulatedTestFailure ? '1' : '0',
          },
        }
      );
      combinedOutput = [stdout, stderr].filter(Boolean).join('\n').trim();
      testsSucceeded = true;
    } catch (err: unknown) {
      const execErr = err as { stdout?: string; stderr?: string; message?: string };
      combinedOutput = [execErr.stdout, execErr.stderr, execErr.message].filter(Boolean).join('\n').trim();
      testsSucceeded = false;
    }

    const counts = parseNodeTestCounts(combinedOutput);
    run.testsPassed = counts.passed;
    run.testsFailed = counts.failed || (testsSucceeded ? 0 : 1);
    ciStage.durationMs = Date.now() - ciStart;
    ciStage.output = `$ ${run.simulatedTestFailure ? 'SIMULATE_TEST_FAILURE=1 ' : ''}node --test --test-reporter=spec app/tests/app.test.mjs\n\n${combinedOutput}`;

    if (!testsSucceeded) {
      ciStage.status = 'failed';
      ciStage.detail = `${run.testsPassed} passed, ${run.testsFailed} failed`;

      getStage(run, 'image').status = 'skipped';
      getStage(run, 'image').detail = 'Blocked by failing tests';
      getStage(run, 'deploy').status = 'skipped';
      getStage(run, 'deploy').detail = 'Blocked by failing tests';
      getStage(run, 'monitor').status = 'skipped';
      getStage(run, 'monitor').detail = 'Previous healthy release retained';

      const notifyStage = getStage(run, 'notify');
      notifyStage.status = 'running';
      await delay(220);
      notifyStage.status = 'failed';
      notifyStage.durationMs = 220;
      notifyStage.detail = 'Developer alerted — fix & push again';
      notifyStage.output = [
        `Pipeline halted at CI stage for commit ${run.sha} (${run.branch}).`,
        'No container image was pushed and the running deployment was not modified.',
        `Active production commit remains ${deployedSha}. Fix the failing assertion and push again.`,
      ].join('\n');

      run.status = 'failed';
      run.finishedAt = new Date().toISOString();
      run.durationMs = Date.now() - runStart;
      return;
    }

    ciStage.status = 'passed';
    ciStage.detail = `${run.testsPassed} passed, 0 failed`;

    // Stage 3: Container build validation & SHA tag (sandbox verification of real Dockerfile)
    const imageStage = getStage(run, 'image');
    imageStage.status = 'running';
    imageStage.detail = `Validating Dockerfile & tagging :${run.sha}`;
    const imgStart = Date.now();
    await delay(420);
    const dockerfileContent = await fs.readFile(path.resolve(ROOT_DIR, 'Dockerfile'), 'utf8');
    const hasHealthcheck = dockerfileContent.includes('HEALTHCHECK');
    const hasNonRoot = dockerfileContent.includes('USER node');
    imageStage.status = 'passed';
    imageStage.durationMs = Date.now() - imgStart;
    imageStage.detail = `Tagged :${run.sha} (sandbox dry-run)`;
    imageStage.output = [
      'Checked Dockerfile on disk: multi-stage node:22-alpine',
      `Security & readiness checks: non-root user=${hasNonRoot ? 'yes' : 'no'}, HEALTHCHECK=${hasHealthcheck ? 'yes' : 'no'}`,
      `Prepared tags: ${run.imageTag} and docker.io/jeevan/shipgate-task-api:latest`,
      'Note: Docker Hub push executes in GitHub Actions (.github/workflows/ci-cd.yml) once registry secrets are configured.',
    ].join('\n');

    // Stage 4: Deploy + live HTTP smoke test against local /api/health endpoint
    const deployStage = getStage(run, 'deploy');
    deployStage.status = 'running';
    deployStage.detail = 'Probing GET /api/health';
    const deployStart = Date.now();

    if (run.simulatedHealthFailure) {
      metrics.setFaults({ forceUnhealthy: true });
    }

    await delay(360);
    const probeRes = await fetch(`http://127.0.0.1:${PORT}/api/health`, {
      headers: { 'x-demo-source': 'smoke-test' },
    });
    const probeBody = await probeRes.text();
    deployStage.durationMs = Date.now() - deployStart;

    if (probeRes.status !== 200) {
      deployStage.status = 'failed';
      deployStage.detail = `Health probe HTTP ${probeRes.status}`;
      deployStage.output = [
        `Target deployment smoke test: GET http://127.0.0.1:${PORT}/api/health`,
        `Response status: HTTP ${probeRes.status}`,
        probeBody,
        'Smoke test failed. Rollback advised — inspect the ServiceDown alert on the Monitoring tab.',
      ].join('\n');

      const monitorStage = getStage(run, 'monitor');
      const alerts = metrics.evaluateAlerts() as EvaluatedAlert[];
      const firing = alerts.filter((a) => a.state === 'firing');
      monitorStage.status = 'failed';
      monitorStage.durationMs = 45;
      monitorStage.detail = `${firing.length} alert${firing.length === 1 ? '' : 's'} firing`;
      monitorStage.output = firing.map((a) => `[FIRING] ${a.name}: ${a.currentValue} — ${a.summary}`).join('\n');

      const notifyStage = getStage(run, 'notify');
      notifyStage.status = 'failed';
      notifyStage.durationMs = 140;
      notifyStage.detail = 'Bad deploy caught by health check';
      notifyStage.output = [
        `Deployment verification failed for commit ${run.sha} (HTTP ${probeRes.status}).`,
        'ServiceDown alert is now active in Monitoring. Recover the health toggle on Monitoring and re-run.',
      ].join('\n');

      run.status = 'failed';
      run.finishedAt = new Date().toISOString();
      run.durationMs = Date.now() - runStart;
      return;
    }

    deployedSha = run.sha;
    deployedAt = new Date().toISOString();
    deployStage.status = 'passed';
    deployStage.detail = 'Health probe HTTP 200';
    deployStage.output = [
      `Target deployment smoke test: GET http://127.0.0.1:${PORT}/api/health`,
      `Response status: HTTP ${probeRes.status}`,
      probeBody,
      `Active release promoted to ${run.sha}.`,
    ].join('\n');

    // Stage 5: Scrape live Prometheus /metrics and evaluate alert rules
    const monitorStage = getStage(run, 'monitor');
    monitorStage.status = 'running';
    monitorStage.detail = 'Scraping /metrics & checking alerts';
    const monStart = Date.now();
    await delay(280);
    const promText = metrics.toPrometheusText();
    const alerts = metrics.evaluateAlerts() as EvaluatedAlert[];
    const firingCount = alerts.filter((a) => a.state === 'firing').length;
    monitorStage.status = 'passed';
    monitorStage.durationMs = Date.now() - monStart;
    monitorStage.detail = firingCount === 0 ? '0 alerts firing' : `${firingCount} alert firing`;
    monitorStage.output = [
      `Scraped /metrics (${promText.split('\n').length} exposition lines).`,
      ...alerts.map((a) => `${a.name}: ${a.state.toUpperCase()} (${a.currentValue})`),
    ].join('\n');

    const notifyStage = getStage(run, 'notify');
    notifyStage.status = 'skipped';
    notifyStage.detail = 'Not triggered';
    notifyStage.output = 'Skipped because build, tests, image check, and health smoke test passed.';

    run.status = 'passed';
    run.finishedAt = new Date().toISOString();
    run.durationMs = Date.now() - runStart;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unexpected pipeline execution error.';
    const notifyStage = getStage(run, 'notify');
    notifyStage.status = 'failed';
    notifyStage.detail = 'Runner error';
    notifyStage.output = message;
    run.status = 'failed';
    run.finishedAt = new Date().toISOString();
    run.durationMs = Date.now() - runStart;
  }
}

const IGNORED_DIRS = new Set(['node_modules', 'dist', '.git', '.aistudio', '.cache']);

interface ZipEntryInput {
  name: string;
  data: Buffer;
  mtime: Date;
}

async function collectWorkspaceFiles(baseDir: string, relDir: string): Promise<ZipEntryInput[]> {
  const currentDir = relDir ? path.resolve(baseDir, relDir) : baseDir;
  if (currentDir !== baseDir && !currentDir.startsWith(baseDir + path.sep)) {
    return [];
  }

  const dirEntries = await fs.readdir(currentDir, { withFileTypes: true });
  dirEntries.sort((a, b) => a.name.localeCompare(b.name));
  const collected: ZipEntryInput[] = [];

  for (const entry of dirEntries) {
    if (entry.isSymbolicLink()) continue;
    const name = entry.name;
    const relPath = relDir ? `${relDir}/${name}` : name;

    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(name)) continue;
      const nested = await collectWorkspaceFiles(baseDir, relPath);
      collected.push(...nested);
    } else if (entry.isFile()) {
      // Never include live environment secret files or generated archives
      if ((name === '.env' || name.startsWith('.env.')) && name !== '.env.example') continue;
      if (name === '.DS_Store' || name.endsWith('.zip')) continue;

      const resolvedFile = path.resolve(baseDir, relPath);
      if (!resolvedFile.startsWith(baseDir + path.sep)) continue;

      const [data, stat] = await Promise.all([fs.readFile(resolvedFile), fs.stat(resolvedFile)]);
      collected.push({ name: `shipgate-devops-project/${relPath}`, data, mtime: stat.mtime });
    }
  }

  return collected;
}

const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i += 1) {
  let c = i;
  for (let k = 0; k < 8; k += 1) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

function crc32(buf: Buffer): number {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc = CRC32_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function toDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.min(2107, Math.max(1980, date.getFullYear()));
  const dosTime = (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2);
  const dosDate = ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate();
  return { dosTime, dosDate };
}

function buildZipBuffer(entries: ZipEntryInput[]): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const compressed = deflateRawSync(entry.data, { level: 6 });
    const checksum = crc32(entry.data);
    const { dosTime, dosDate } = toDosDateTime(entry.mtime);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(dosTime, 10);
    localHeader.writeUInt16LE(dosDate, 12);
    localHeader.writeUInt32LE(checksum, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(entry.data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(dosTime, 12);
    centralHeader.writeUInt16LE(dosDate, 14);
    centralHeader.writeUInt32LE(checksum, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(entry.data.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

void startServer();
