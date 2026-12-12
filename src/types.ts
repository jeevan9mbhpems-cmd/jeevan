export type ActiveSection = 'pipeline' | 'monitoring' | 'app' | 'repository' | 'report';

export type StageId = 'git' | 'ci' | 'image' | 'deploy' | 'monitor' | 'notify';
export type StageStatus = 'pending' | 'running' | 'passed' | 'failed' | 'skipped';
export type RunStatus = 'running' | 'passed' | 'failed';

export interface PipelineStage {
  id: StageId;
  label: string;
  status: StageStatus;
  durationMs: number | null;
  detail: string;
  output: string;
}

export interface PipelineRun {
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

export interface PipelineRunsResponse {
  runs: PipelineRun[];
  activeRunId: number | null;
  deployedSha: string;
  deployedAt: string;
}

export interface FaultConfig {
  forceUnhealthy: boolean;
  errorRatePercent: number;
  latencyMs: number;
}

export interface AlertRule {
  name: string;
  severity: 'critical' | 'warning';
  expression: string;
  threshold: string;
  currentValue: string;
  state: 'normal' | 'firing';
  summary: string;
}

export interface MetricPoint {
  time: string;
  requests: number;
  errors: number;
  errorRate: number;
  p95Ms: number;
  memoryMb: number;
}

export interface RouteCounter {
  method: string;
  route: string;
  status: number;
  count: number;
}

export interface MetricsSnapshot {
  uptimeSeconds: number;
  healthy: boolean;
  totalRequests: number;
  totalErrors: number;
  recentErrorRate: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  heapUsedMb: number;
  rssMb: number;
  faults: FaultConfig;
  alerts: AlertRule[];
  series: MetricPoint[];
  routes: RouteCounter[];
}

export interface LogEntry {
  id: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error';
  method: string;
  path: string;
  status: number;
  durationMs: number;
  source: string;
  note: string;
}

export type TaskPriority = 'low' | 'medium' | 'high';
export type TaskStatus = 'todo' | 'in_progress' | 'done';

export interface TaskItem {
  id: string;
  title: string;
  priority: TaskPriority;
  status: TaskStatus;
  createdAt: string;
}

export interface TaskSummary {
  total: number;
  byStatus: Record<TaskStatus, number>;
  byPriority: Record<TaskPriority, number>;
  completionRate: number;
}

export interface RepoFileMeta {
  path: string;
  group: string;
  language: string;
  summary: string;
}

export interface RepoFileContent extends RepoFileMeta {
  content: string;
  lines: number;
}
