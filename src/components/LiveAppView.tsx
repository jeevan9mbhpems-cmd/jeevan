import { useState, useEffect, useCallback } from 'react';
import { Plus, Trash2, ArrowUpRight } from 'lucide-react';
import type { TaskItem, TaskPriority, TaskStatus, TaskSummary } from '../types';

interface LiveAppViewProps {
  deployedSha: string;
  onApiActivity: () => void;
}

interface ProbeResult {
  endpoint: string;
  status: number;
  durationMs: number;
  body: string;
  contentType: string;
}

const STATUS_LABELS: Record<TaskStatus, string> = {
  todo: 'To do',
  in_progress: 'In progress',
  done: 'Done',
};

const NEXT_STATUS: Record<TaskStatus, TaskStatus> = {
  todo: 'in_progress',
  in_progress: 'done',
  done: 'todo',
};

const PROBE_ENDPOINTS = ['/api/health', '/api/info', '/api/tasks/summary', '/metrics'];

export function LiveAppView({ deployedSha, onApiActivity }: LiveAppViewProps) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [summary, setSummary] = useState<TaskSummary | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | TaskStatus>('all');
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const [probe, setProbe] = useState<ProbeResult | null>(null);
  const [probingEndpoint, setProbingEndpoint] = useState<string | null>(null);

  const loadTasks = useCallback(
    async (filter: 'all' | TaskStatus) => {
      setErrorMsg(null);
      try {
        const query = filter === 'all' ? '' : `?status=${filter}`;
        const res = await fetch(`/api/tasks${query}`);
        const data = await res.json();
        if (!res.ok) {
          setErrorMsg(`HTTP ${res.status}: ${data.error || 'Request failed.'}`);
          return;
        }
        setTasks(data.tasks || []);
        setSummary(data.summary || null);
      } catch {
        setErrorMsg('Unable to reach the Task Service endpoint.');
      } finally {
        setLoading(false);
        onApiActivity();
      }
    },
    [onApiActivity]
  );

  useEffect(() => {
    void loadTasks(statusFilter);
  }, [statusFilter, loadTasks]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      setErrorMsg('Enter a task title before submitting.');
      return;
    }
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: title.trim(), priority }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(`HTTP ${res.status}: ${data.error || 'Could not create task.'}`);
        return;
      }
      setTitle('');
      await loadTasks(statusFilter);
    } catch {
      setErrorMsg('Network error creating task.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCycleStatus = async (task: TaskItem) => {
    setErrorMsg(null);
    const next = NEXT_STATUS[task.status];
    const res = await fetch(`/api/tasks/${task.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: next }),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(`HTTP ${res.status}: ${data.error || 'Update failed.'}`);
      onApiActivity();
      return;
    }
    await loadTasks(statusFilter);
  };

  const handleDelete = async (id: string) => {
    setErrorMsg(null);
    const res = await fetch(`/api/tasks/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(`HTTP ${res.status}: ${data.error || 'Delete failed.'}`);
      onApiActivity();
      return;
    }
    await loadTasks(statusFilter);
  };

  const handleProbe = async (endpoint: string) => {
    setProbingEndpoint(endpoint);
    const started = performance.now();
    try {
      const res = await fetch(endpoint);
      const elapsed = performance.now() - started;
      const contentType = res.headers.get('content-type') || 'text/plain';
      const raw = await res.text();
      let formatted = raw;
      if (contentType.includes('application/json')) {
        try {
          formatted = JSON.stringify(JSON.parse(raw), null, 2);
        } catch {
          formatted = raw;
        }
      }
      setProbe({
        endpoint,
        status: res.status,
        durationMs: Number(elapsed.toFixed(1)),
        body: formatted,
        contentType,
      });
    } finally {
      setProbingEndpoint(null);
      onApiActivity();
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Deployed Task Service
        </h1>
        <p className="text-sm text-slate-600 mt-1">
          Live Node.js/Express microservice (<span className="font-mono text-xs text-slate-800">app/src/app.mjs</span>) running release{' '}
          <span className="font-mono text-xs text-slate-800">{deployedSha}</span>. Every action below sends a real HTTP request captured in Monitoring.
        </p>
      </div>

      {/* Summary row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-lg divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-4 lg:p-5">
          <div className="text-xs text-slate-500">Total tasks</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
            {summary?.total ?? 0}
          </div>
        </div>
        <div className="p-4 lg:p-5">
          <div className="text-xs text-slate-500">To do</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
            {summary?.byStatus.todo ?? 0}
          </div>
        </div>
        <div className="p-4 lg:p-5">
          <div className="text-xs text-slate-500">In progress</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
            {summary?.byStatus.in_progress ?? 0}
          </div>
        </div>
        <div className="p-4 lg:p-5">
          <div className="text-xs text-slate-500">Completion rate</div>
          <div className="mt-1 text-lg font-semibold font-mono tabular-nums text-slate-900">
            {summary?.completionRate ?? 0}%
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Task CRUD */}
        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900 mb-3">
              Release checklist items (REST CRUD)
            </h2>
            <form onSubmit={handleCreate} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Add a task via POST /api/tasks"
                aria-label="New task title"
                maxLength={120}
                className="flex-1 h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                aria-label="Task priority"
                className="h-10 px-3 text-sm bg-white border border-slate-300 rounded-md text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                <option value="low">Low priority</option>
                <option value="medium">Medium priority</option>
                <option value="high">High priority</option>
              </select>
              <button
                type="submit"
                disabled={submitting}
                className="h-10 px-4 inline-flex items-center justify-center gap-1.5 text-sm font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add task
              </button>
            </form>
            {errorMsg && (
              <p className="mt-2.5 text-xs text-red-700" role="alert">
                {errorMsg}
              </p>
            )}
          </div>

          <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <div className="inline-flex p-0.5 bg-slate-200/70 rounded-md">
              {(['all', 'todo', 'in_progress', 'done'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`px-2.5 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                    statusFilter === key
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {key === 'all' ? 'All' : STATUS_LABELS[key]}
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-500 hidden sm:inline">
              Click status to update via PATCH
            </span>
          </div>

          {loading ? (
            <div className="p-6 text-sm text-slate-500">Loading tasks...</div>
          ) : tasks.length === 0 ? (
            <div className="p-8 text-center text-sm text-slate-500">
              No tasks match this filter. Add a task above to test POST /api/tasks.
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {tasks.map((task) => {
                const statusColor =
                  task.status === 'done'
                    ? 'text-emerald-700 hover:text-emerald-900'
                    : task.status === 'in_progress'
                      ? 'text-blue-700 hover:text-blue-900'
                      : 'text-slate-700 hover:text-slate-900';
                return (
                  <li
                    key={task.id}
                    className="px-5 py-3 flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors"
                  >
                    <div className="min-w-0">
                      <p
                        className={`text-sm truncate ${
                          task.status === 'done' ? 'line-through text-slate-500' : 'text-slate-900'
                        }`}
                      >
                        {task.title}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 font-mono">
                        {task.id} · {task.priority} priority
                      </p>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleCycleStatus(task)}
                        className={`text-xs font-semibold underline-offset-2 hover:underline whitespace-nowrap cursor-pointer min-h-8 px-1 ${statusColor}`}
                      >
                        {STATUS_LABELS[task.status]}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(task.id)}
                        aria-label={`Delete ${task.title}`}
                        className="p-2 text-slate-400 hover:text-red-700 transition-colors rounded cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right: Endpoint inspector */}
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="p-5 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">Endpoint inspector</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Send live GET requests during your demo to verify response payloads and HTTP status codes.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              {PROBE_ENDPOINTS.map((endpoint) => (
                <button
                  key={endpoint}
                  type="button"
                  onClick={() => void handleProbe(endpoint)}
                  disabled={probingEndpoint !== null}
                  className="h-9 px-3 inline-flex items-center justify-between gap-2 text-xs font-mono text-slate-800 bg-slate-50 border border-slate-200 rounded-md hover:border-slate-400 hover:bg-white transition-colors whitespace-nowrap cursor-pointer"
                >
                  <span className="truncate">{endpoint}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>

          <div className="px-5 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between text-xs font-mono">
            <span className="text-slate-700">{probe ? `GET ${probe.endpoint}` : 'Response'}</span>
            {probe && (
              <span className={probe.status >= 500 ? 'text-red-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                HTTP {probe.status} · {probe.durationMs} ms
              </span>
            )}
          </div>

          <pre className="bg-slate-950 text-slate-100 p-4 text-xs font-mono overflow-x-auto min-h-60 max-h-88 leading-relaxed whitespace-pre-wrap">
            {probe ? probe.body : 'Choose an endpoint above to inspect its live response.'}
          </pre>
        </section>
      </div>
    </div>
  );
}
