import { useState, useEffect } from 'react';
import { Copy, Check, Download } from 'lucide-react';
import type { RepoFileContent, RepoFileMeta } from '../types';

export function RepositoryView() {
  const [files, setFiles] = useState<RepoFileMeta[]>([]);
  const [selectedPath, setSelectedPath] = useState<string>('.github/workflows/ci-cd.yml');
  const [fileContent, setFileContent] = useState<RepoFileContent | null>(null);
  const [loadingFile, setLoadingFile] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch('/api/repo/files');
        if (!res.ok) throw new Error('Unable to load repository file list.');
        const data = await res.json();
        setFiles(data.files || []);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load repository files.');
      }
    })();
  }, []);

  useEffect(() => {
    if (!selectedPath) return;
    let cancelled = false;
    setLoadingFile(true);
    setError(null);
    setCopied(false);

    void (async () => {
      try {
        const res = await fetch(`/api/repo/file?path=${encodeURIComponent(selectedPath)}`);
        if (!res.ok) throw new Error('Unable to read selected file.');
        const data: RepoFileContent = await res.json();
        if (!cancelled) setFileContent(data);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to read selected file.');
        }
      } finally {
        if (!cancelled) setLoadingFile(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedPath]);

  const grouped = files.reduce<Record<string, RepoFileMeta[]>>((acc, item) => {
    if (!acc[item.group]) acc[item.group] = [];
    acc[item.group].push(item);
    return acc;
  }, {});

  const handleCopy = async () => {
    if (!fileContent) return;
    await navigator.clipboard.writeText(fileContent.content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    if (!fileContent) return;
    const blob = new Blob([fileContent.content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileContent.path.split('/').pop() || 'file.txt';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const codeLines = fileContent ? fileContent.content.split('\n') : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Repository & Pipeline as Code
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Every workflow, Dockerfile, Prometheus rule, Grafana dashboard, service module, and unit test exists directly in this workspace ready to push to GitHub.
          </p>
        </div>
        <a
          href="/api/repo/download.zip"
          download="shipgate-devops-project.zip"
          className="h-9 px-4 inline-flex items-center gap-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 self-start sm:self-end"
        >
          <Download className="w-3.5 h-3.5" />
          Download project (.zip)
        </a>
      </div>

      <section className="grid grid-cols-1 lg:grid-cols-12 bg-white border border-slate-200 rounded-lg overflow-hidden min-h-[540px]">
        {/* File tree sidebar */}
        <aside className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-slate-200 bg-slate-50/70 p-4 space-y-5">
          {Object.entries(grouped).map(([group, items]) => (
            <div key={group}>
              <div className="px-2 mb-1.5 text-xs font-semibold text-slate-500">{group}</div>
              <ul className="space-y-0.5">
                {items.map((item) => {
                  const active = item.path === selectedPath;
                  return (
                    <li key={item.path}>
                      <button
                        type="button"
                        onClick={() => setSelectedPath(item.path)}
                        className={`w-full text-left px-2.5 py-2 rounded-md text-xs font-mono truncate transition-colors cursor-pointer ${
                          active
                            ? 'bg-slate-900 text-white font-medium'
                            : 'text-slate-700 hover:bg-slate-200/70 hover:text-slate-900'
                        }`}
                        title={item.path}
                      >
                        {item.path}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </aside>

        {/* File code viewer */}
        <div className="lg:col-span-8 flex flex-col min-w-0">
          <div className="px-5 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-mono text-sm font-semibold text-slate-900 truncate">
                {selectedPath}
              </div>
              {fileContent && (
                <div className="text-xs text-slate-500 mt-0.5">
                  {fileContent.group} · {fileContent.lines} lines — {fileContent.summary}
                </div>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => void handleCopy()}
                disabled={!fileContent}
                className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleDownload}
                disabled={!fileContent}
                className="h-9 px-3 inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
            </div>
          </div>

          {error ? (
            <div className="p-6 text-sm text-red-700">{error}</div>
          ) : loadingFile || !fileContent ? (
            <div className="p-6 text-sm text-slate-500">Reading file from repository...</div>
          ) : (
            <div className="flex-1 bg-slate-950 text-slate-100 overflow-auto max-h-[620px] p-4 font-mono text-xs leading-6">
              <table className="w-full border-collapse">
                <tbody>
                  {codeLines.map((line, index) => (
                    <tr key={index}>
                      <td className="select-none pr-4 text-right text-slate-600 tabular-nums align-top w-10">
                        {index + 1}
                      </td>
                      <td className="whitespace-pre text-slate-100">{line || ' '}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
