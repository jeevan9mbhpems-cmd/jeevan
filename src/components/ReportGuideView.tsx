import { useState, useEffect, useMemo } from 'react';
import { Copy, Check, Download, ArrowRight, FileText } from 'lucide-react';
import type { ActiveSection, MetricsSnapshot, PipelineRun } from '../types';

interface ReportGuideViewProps {
  runs: PipelineRun[];
  snapshot: MetricsSnapshot | null;
  onNavigate: (section: ActiveSection) => void;
}

const CHECKLIST_STORAGE_KEY = 'shipgate_submission_checklist_v1';

const CHECKLIST_ITEMS = [
  { id: 'git-history', label: 'Repo has a clear commit history with meaningful messages' },
  { id: 'ci-auto', label: 'CI runs automatically on every push or pull request, and fails on a broken test' },
  { id: 'dockerized', label: 'App is fully containerized — the Dockerfile builds and runs standalone' },
  { id: 'cd-auto', label: 'Deployment is automated, with no manual copy-paste step' },
  { id: 'monitoring-live', label: 'Monitoring dashboard shows live metrics' },
  { id: 'alert-firing', label: 'At least one alert rule is configured and has been demonstrated firing' },
  { id: 'report-evidence', label: 'Report covers all five pipeline stages with evidence (screenshots or logs)' },
  { id: 'demo-rehearsed', label: 'Full demo has been rehearsed end-to-end at least once before presenting' },
];

const TECH_STACK = [
  {
    stage: 'Application',
    tool: 'Node.js / Express',
    alternative: 'Python / Flask',
    why: 'Small, quick to test with node:test, and straightforward to containerize.',
  },
  {
    stage: 'Version control',
    tool: 'GitHub',
    alternative: 'GitLab',
    why: 'Free, familiar branching and pull requests, pairs natively with Actions.',
  },
  {
    stage: 'CI/CD',
    tool: 'GitHub Actions',
    alternative: 'GitLab CI or Jenkins',
    why: 'Workflow YAML lives directly in the repository with no runner server to manage.',
  },
  {
    stage: 'Containerization',
    tool: 'Docker + Docker Hub',
    alternative: 'GHCR',
    why: 'Industry standard packaging; SHA-tagged images guarantee reproducible builds.',
  },
  {
    stage: 'Deployment target',
    tool: 'Render or Railway (PaaS)',
    alternative: 'Local Minikube / Kubernetes',
    why: 'Deploys in minutes via webhook with a curl smoke test against /api/health.',
  },
  {
    stage: 'Monitoring',
    tool: 'Prometheus + Grafana (Docker)',
    alternative: 'Health check + Grafana Cloud',
    why: 'Demonstrates scraping /metrics, time-series dashboards, and firing alert rules.',
  },
];

const DEMO_STEPS: Array<{
  step: number;
  title: string;
  timing: string;
  note: string;
  target?: ActiveSection;
  cta?: string;
}> = [
  {
    step: 1,
    title: 'Problem & objective',
    timing: '0:00 – 1:00',
    note: 'One slide summarizing why manual build/test/deploy invites error and how the pipeline automates commit to monitored release.',
  },
  {
    step: 2,
    title: 'Architecture overview',
    timing: '1:00 – 3:00',
    note: 'Walk through the commit-to-monitor diagram and show .github/workflows/ci-cd.yml plus Dockerfile in the repository.',
    target: 'repository',
    cta: 'Open Repository',
  },
  {
    step: 3,
    title: 'Live demo: a real push',
    timing: '3:00 – 6:00',
    note: 'Trigger a clean pipeline run so examiners watch node:test pass, the image tag prepare, the smoke test return HTTP 200, and the release promote.',
    target: 'pipeline',
    cta: 'Open Pipeline',
  },
  {
    step: 4,
    title: 'Show the deployed app',
    timing: '6:00 – 8:00',
    note: 'Create and update a task and inspect GET /api/health and GET /api/info live to confirm the deployed revision responds cleanly.',
    target: 'app',
    cta: 'Open Live App',
  },
  {
    step: 5,
    title: 'Show monitoring, then break something',
    timing: '8:00 – 11:30',
    note: 'Show live metrics and logs, then trigger either a broken CI test or HTTP 503 / 60% error burst so the alert flips to Firing.',
    target: 'monitoring',
    cta: 'Open Monitoring',
  },
  {
    step: 6,
    title: 'Lessons learned & future work',
    timing: '11:30 – 12:30',
    note: 'One slide highlighting real bugs fixed and scoped future work: security scanning, autoscaling, multi-region deployment, and service mesh.',
  },
  {
    step: 7,
    title: 'Q&A',
    timing: '12:30 – 15:00',
    note: 'Keep the Pipeline stage logs and Monitoring dashboard open in case examiners ask to replay a failing test or inspect /metrics.',
  },
];

export function ReportGuideView({ runs, snapshot, onNavigate }: ReportGuideViewProps) {
  const [checked, setChecked] = useState<Record<string, boolean>>(() => {
    try {
      const saved = localStorage.getItem(CHECKLIST_STORAGE_KEY);
      if (saved) return JSON.parse(saved) as Record<string, boolean>;
    } catch {
      // Ignore storage errors
    }
    return {
      'ci-auto': true,
      dockerized: true,
      'monitoring-live': true,
    };
  });

  const [reportTitle, setReportTitle] = useState('Automated CI/CD Pipeline for a Containerized Node.js Microservice');
  const [authorName, setAuthorName] = useState('Jeevan');
  const [courseName, setCourseName] = useState('DevOps Engineering Mini-Project');
  const [reportDate, setReportDate] = useState('December 10, 2026');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(checked));
    } catch {
      // Ignore storage errors
    }
  }, [checked]);

  const toggleItem = (id: string) => {
    setChecked((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const completedCount = CHECKLIST_ITEMS.filter((item) => checked[item.id]).length;

  const passedRuns = runs.filter((r) => r.status === 'passed').length;
  const failedRuns = runs.filter((r) => r.status === 'failed').length;

  const markdownReport = useMemo(() => {
    return `# ${reportTitle}

- **Author:** ${authorName}
- **Course:** ${courseName}
- **Date:** ${reportDate}
- **Repository Project:** ShipGate Task API

## 1. Problem Statement & Objectives

Manual build, test, and deployment steps slow software releases and introduce human error. This project automates the full path from a Git commit to a containerized, running, observable deployment with no manual steps in between.

**Objectives:**
1. Version-control both application code and pipeline configuration (Git, branching, pull requests).
2. Trigger an automated lint, build, and unit test run on every push and pull request (CI).
3. Package the application as a reproducible, non-root Docker container image tagged with the Git commit SHA.
4. Deploy the image automatically and verify availability with a health-check smoke test (CD).
5. Collect live metrics and structured HTTP logs on a dashboard with active alert rules (monitoring).

## 2. Architecture & Tech Stack

**Pipeline flow:** \`Push to Git -> CI: build + test -> Tests pass?\`
- If **no**: notify developer, keep the previous healthy deployment untouched, fix and push again.
- If **yes**: build and push SHA-tagged container image -> deploy to target -> verify \`GET /api/health\` -> scrape \`GET /metrics\` and evaluate alerts.

| Pipeline stage | Selected tool | Lighter alternative | Why chosen |
| --- | --- | --- | --- |
${TECH_STACK.map((row) => `| ${row.stage} | ${row.tool} | ${row.alternative} | ${row.why} |`).join('\n')}

## 3. Implementation Walkthrough

### 3.1 Git & Repository Hygiene
Application source (\`app/src/\`), unit/integration tests (\`app/tests/\`), workflow YAML (\`.github/workflows/ci-cd.yml\`), container files (\`Dockerfile\`, \`docker-compose.yml\`), and observability configuration (\`monitoring/\`) are version-controlled together in one repository with a \`.gitignore\` excluding dependencies and secrets.

### 3.2 Continuous Integration (GitHub Actions)
The \`build-and-test\` job runs on every push and pull request to \`main\`. It checks out the code, installs dependencies via \`npm ci\`, runs \`npm run lint\`, executes \`npm test\` (\`node --test app/tests/app.test.mjs\`), and builds the frontend bundle. Any failing test terminates the workflow before packaging begins.

### 3.3 Containerization (Docker)
A multi-stage \`node:22-alpine\` \`Dockerfile\` separates production dependency installation from the minimal runtime image, drops privileges to the non-root \`node\` user, and configures a built-in \`HEALTHCHECK\` querying \`http://127.0.0.1:3000/api/health\`.

### 3.4 Continuous Deployment
When \`build-and-test\` succeeds on \`main\`, the \`push-and-deploy\` job pushes the image tagged with both \`\${{ github.sha }}\` and \`latest\` to Docker Hub, invokes the PaaS deploy webhook (\`DEPLOY_HOOK_URL\`), and loops a post-deploy \`curl\` smoke test against \`/api/health\` until it returns HTTP 200.

### 3.5 Monitoring & Alerting
The service exposes Prometheus text exposition format metrics at \`GET /metrics\` (\`shipgate_app_up\`, \`shipgate_http_requests_total\`, \`shipgate_http_errors_total\`, \`shipgate_http_request_duration_p95_ms\`, \`shipgate_process_heap_bytes\`). \`docker-compose.yml\` launches Prometheus scraping every 5 seconds, Grafana with an auto-provisioned dashboard, and three alert rules (\`ServiceDown\`, \`HighErrorRate\`, \`HighLatencyP95\`).

## 4. Results

- **Recorded pipeline runs in current session:** ${runs.length} total (${passedRuns} passed, ${failedRuns} failed/blocked).
- **Tracked HTTP requests observed:** ${snapshot?.totalRequests ?? 0} total (${snapshot?.totalErrors ?? 0} HTTP 5xx errors).
- **Rolling P95 latency:** ${(snapshot?.p95LatencyMs ?? 0).toFixed(1)} ms.
- **Evidence to attach:** screenshot of a green pipeline run, a blocked failing-test run, \`GET /api/health\` returning HTTP 200, and the Monitoring dashboard with \`ServiceDown\` or \`HighErrorRate\` firing.

## 5. Challenges & Fixes

1. **Preventing monitoring dashboard polling from skewing HTTP request counts.** Polling \`/api/metrics/snapshot\` and \`/api/logs\` every few seconds initially risked inflating service request counters and diluting the error rate during fault tests. *Fix:* Excluded internal observability polling routes inside the metrics middleware so counters reflect genuine API and health-probe traffic only.
2. **Keeping container execution secure and testable outside production.** Running containers as root or without readiness probes masks startup failures during rollouts. *Fix:* Switched to a multi-stage Alpine image running as user \`node\` with a native \`HEALTHCHECK\`, paired with a controlled \`SIMULATE_TEST_FAILURE\` switch so CI failure handling can be verified repeatably without committing broken code.

## 6. Future Work (Out of Scope)

- Container image vulnerability scanning (e.g., Trivy) and static security checks in CI.
- Horizontal autoscaling under load and multi-environment staging/production promotion.
- Multi-region deployment and service mesh observability.
- Alertmanager notifications routed to Slack or email.

## 7. References

- GitHub Actions Documentation — https://docs.github.com/actions
- Docker Multi-Stage Builds & HEALTHCHECK — https://docs.docker.com/build/building/multi-stage/
- Node.js Built-in Test Runner (\`node:test\`) — https://nodejs.org/api/test.html
- Prometheus Exposition Format & Alerting Rules — https://prometheus.io/docs/
- Grafana Provisioning Documentation — https://grafana.com/docs/grafana/latest/administration/provisioning/
`;
  }, [reportTitle, authorName, courseName, reportDate, runs.length, passedRuns, failedRuns, snapshot]);

  const handleCopyReport = async () => {
    await navigator.clipboard.writeText(markdownReport);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownloadReport = () => {
    const blob = new Blob([markdownReport], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'devops-pipeline-report.md';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Report & Live Demo Guide
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Submission self-check, milestone gates, tech stack rationale, 15-minute presentation script, and exportable report draft from your project guide.
          </p>
        </div>
        <a
          href="/assets/aistudio/DevOps_Pipeline_Mini-Project___Plan___Report_Guide_f1ddb247.pdf"
          download="DevOps_Pipeline_Mini-Project_Plan_Report_Guide.pdf"
          className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <FileText className="w-3.5 h-3.5" />
          Download source PDF
        </a>
      </div>

      {/* 3-Week Milestone Roadmap SVG (Page 5 of PDF) */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 lg:p-6">
        <div className="mb-4">
          <h2 className="text-base font-semibold text-slate-900">
            Three one-week phases gate the pipeline toward a live demo
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Each phase closes with a visible pass/fail check rather than just a calendar date.
          </p>
        </div>
        <div className="w-full overflow-x-auto">
          <svg viewBox="0 0 880 142" className="w-full min-w-[620px] h-auto block" role="img" aria-label="Three weekly milestone phases separated by build and response gates">
            <defs>
              <marker id="rm-arrow" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto">
                <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#94A3B8" />
              </marker>
            </defs>

            <line x1="210" y1="62" x2="246" y2="62" stroke="#94A3B8" strokeWidth="1.5" markerEnd="url(#rm-arrow)" />
            <line x1="322" y1="62" x2="352" y2="62" stroke="#94A3B8" strokeWidth="1.5" markerEnd="url(#rm-arrow)" />
            <line x1="538" y1="62" x2="568" y2="62" stroke="#94A3B8" strokeWidth="1.5" markerEnd="url(#rm-arrow)" />
            <line x1="644" y1="62" x2="674" y2="62" stroke="#94A3B8" strokeWidth="1.5" markerEnd="url(#rm-arrow)" />

            <rect x="20" y="20" width="190" height="84" rx="8" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.25" />
            <text x="115" y="47" textAnchor="middle" fill="#0F172A" fontSize="13.5" fontWeight="600">Week 1</text>
            <text x="115" y="67" textAnchor="middle" fill="#475569" fontSize="12">Git + CI</text>
            <text x="115" y="85" textAnchor="middle" fill="#64748B" fontSize="11">CI job runs green</text>

            <polygon points="284,26 322,62 284,98 246,62" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.25" />
            <text x="284" y="66" textAnchor="middle" fill="#0F172A" fontSize="11.5" fontWeight="600">Gate</text>
            <text x="284" y="122" textAnchor="middle" fill="#64748B" fontSize="11">Build passes</text>

            <rect x="354" y="20" width="184" height="84" rx="8" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.25" />
            <text x="446" y="47" textAnchor="middle" fill="#0F172A" fontSize="13.5" fontWeight="600">Week 2</text>
            <text x="446" y="67" textAnchor="middle" fill="#475569" fontSize="12">Docker + deploy</text>
            <text x="446" y="85" textAnchor="middle" fill="#64748B" fontSize="11">Image build + deploy</text>

            <polygon points="606,26 644,62 606,98 568,62" fill="#FFFFFF" stroke="#94A3B8" strokeWidth="1.25" />
            <text x="606" y="66" textAnchor="middle" fill="#0F172A" fontSize="11.5" fontWeight="600">Gate</text>
            <text x="606" y="122" textAnchor="middle" fill="#64748B" fontSize="11">App responds</text>

            <rect x="676" y="20" width="184" height="84" rx="8" fill="#F8FAFC" stroke="#CBD5E1" strokeWidth="1.25" />
            <text x="768" y="47" textAnchor="middle" fill="#0F172A" fontSize="13.5" fontWeight="600">Week 3</text>
            <text x="768" y="67" textAnchor="middle" fill="#475569" fontSize="12">Monitoring + report</text>
            <text x="768" y="85" textAnchor="middle" fill="#64748B" fontSize="11">Dashboard, alerts</text>
          </svg>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Submission Self-Check */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Self-check before submission</h2>
            <span className="text-xs font-mono tabular-nums text-slate-600">
              {completedCount}/{CHECKLIST_ITEMS.length} done
            </span>
          </div>
          <ul className="divide-y divide-slate-200">
            {CHECKLIST_ITEMS.map((item) => {
              const isDone = Boolean(checked[item.id]);
              return (
                <li key={item.id}>
                  <label className="flex items-start gap-3 px-5 py-3 hover:bg-slate-50 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isDone}
                      onChange={() => toggleItem(item.id)}
                      className="mt-0.5 w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-slate-900"
                    />
                    <span className={`text-sm leading-snug ${isDone ? 'line-through text-slate-500' : 'text-slate-800'}`}>
                      {item.label}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        </section>

        {/* 10-15 Min Live Demo Runsheet */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-baseline justify-between gap-2">
            <h2 className="text-base font-semibold text-slate-900">Presentation & demo runsheet</h2>
            <span className="text-xs text-slate-500 font-mono">10–15 minutes</span>
          </div>
          <ol className="divide-y divide-slate-200">
            {DEMO_STEPS.map((item) => (
              <li key={item.step} className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-baseline gap-2 text-sm">
                    <span className="font-mono text-xs text-slate-400 tabular-nums">0{item.step}.</span>
                    <span className="font-semibold text-slate-900">{item.title}</span>
                    <span className="text-xs text-slate-500 font-mono tabular-nums">· {item.timing}</span>
                  </div>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">{item.note}</p>
                </div>
                {item.target && item.cta && (
                  <button
                    type="button"
                    onClick={() => onNavigate(item.target!)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 hover:text-blue-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer sm:mt-0.5"
                  >
                    {item.cta}
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ol>
        </section>
      </div>

      {/* Recommended Tech Stack Table */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">Architecture & tech stack rationale</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-2.5 px-5 whitespace-nowrap">Pipeline stage</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Tool used</th>
                <th className="py-2.5 px-4 whitespace-nowrap">Lighter alternative</th>
                <th className="py-2.5 px-5 whitespace-nowrap">Why chosen</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {TECH_STACK.map((row) => (
                <tr key={row.stage}>
                  <td className="py-2.5 px-5 font-medium text-slate-900 whitespace-nowrap">{row.stage}</td>
                  <td className="py-2.5 px-4 text-slate-800 whitespace-nowrap">{row.tool}</td>
                  <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{row.alternative}</td>
                  <td className="py-2.5 px-5 text-slate-600">{row.why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Exportable Report Draft */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Exportable report draft (Markdown)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Pre-populated with your architecture, live session results, two concrete challenges & fixes, future work, and references.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyReport()}
              className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy Markdown'}
            </button>
            <button
              type="button"
              onClick={handleDownloadReport}
              className="h-9 px-3.5 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download .md
            </button>
          </div>
        </div>

        <div className="p-5 border-b border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50/70">
          <div className="sm:col-span-2 lg:col-span-1">
            <label htmlFor="rep-title" className="block text-xs font-medium text-slate-700 mb-1">
              Report title
            </label>
            <input
              id="rep-title"
              type="text"
              value={reportTitle}
              onChange={(e) => setReportTitle(e.target.value)}
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="rep-author" className="block text-xs font-medium text-slate-700 mb-1">
              Student name
            </label>
            <input
              id="rep-author"
              type="text"
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="rep-course" className="block text-xs font-medium text-slate-700 mb-1">
              Course
            </label>
            <input
              id="rep-course"
              type="text"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
            />
          </div>
          <div>
            <label htmlFor="rep-date" className="block text-xs font-medium text-slate-700 mb-1">
              Date
            </label>
            <input
              id="rep-date"
              type="text"
              value={reportDate}
              onChange={(e) => setReportDate(e.target.value)}
              className="w-full h-9 px-3 text-xs bg-white border border-slate-300 rounded-md text-slate-900"
            />
          </div>
        </div>

        <pre className="p-5 text-xs font-mono leading-relaxed text-slate-800 bg-white overflow-auto max-h-96 whitespace-pre-wrap">
          {markdownReport}
        </pre>
      </section>
    </div>
  );
}
