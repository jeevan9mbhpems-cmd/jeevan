import type { PipelineStage, StageId, StageStatus } from '../types';

interface PipelineFlowDiagramProps {
  stages: PipelineStage[];
  selectedStage: StageId;
  onSelectStage: (id: StageId) => void;
}

function getNodePalette(status: StageStatus, isSelected: boolean, isDeployNode = false) {
  if (status === 'failed') {
    return {
      fill: '#FEF2F2',
      stroke: isSelected ? '#991B1B' : '#DC2626',
      strokeWidth: isSelected ? 2 : 1.5,
      title: '#991B1B',
      sub: '#B91C1C',
      statusText: 'Failed',
    };
  }
  if (status === 'running') {
    return {
      fill: '#EFF6FF',
      stroke: '#2563EB',
      strokeWidth: 2,
      title: '#1E3A8A',
      sub: '#1D4ED8',
      statusText: 'Running',
    };
  }
  if (status === 'passed') {
    return {
      fill: isDeployNode ? '#EFF6FF' : '#F8FAFC',
      stroke: isSelected ? '#0F172A' : isDeployNode ? '#2563EB' : '#16A34A',
      strokeWidth: isSelected || isDeployNode ? 1.85 : 1.25,
      title: '#0F172A',
      sub: isDeployNode ? '#1D4ED8' : '#15803D',
      statusText: 'Passed',
    };
  }
  if (status === 'skipped') {
    return {
      fill: '#F8FAFC',
      stroke: isSelected ? '#475569' : '#CBD5E1',
      strokeWidth: isSelected ? 1.75 : 1,
      title: '#64748B',
      sub: '#94A3B8',
      statusText: 'Skipped',
    };
  }
  return {
    fill: '#FFFFFF',
    stroke: isSelected ? '#0F172A' : isDeployNode ? '#3B82F6' : '#CBD5E1',
    strokeWidth: isSelected ? 1.85 : 1.25,
    title: '#0F172A',
    sub: '#64748B',
    statusText: 'Pending',
  };
}

export function PipelineFlowDiagram({
  stages,
  selectedStage,
  onSelectStage,
}: PipelineFlowDiagramProps) {
  const byId = new Map(stages.map((s) => [s.id, s]));
  const git = byId.get('git');
  const ci = byId.get('ci');
  const image = byId.get('image');
  const deploy = byId.get('deploy');
  const monitor = byId.get('monitor');
  const notify = byId.get('notify');

  const ciStatus: StageStatus = ci?.status ?? 'pending';
  const diamondFill =
    ciStatus === 'failed'
      ? '#FEF2F2'
      : ciStatus === 'passed'
        ? '#F0FDF4'
        : ciStatus === 'running'
          ? '#EFF6FF'
          : '#FFFFFF';
  const diamondStroke =
    ciStatus === 'failed'
      ? '#DC2626'
      : ciStatus === 'passed'
        ? '#16A34A'
        : ciStatus === 'running'
          ? '#2563EB'
          : '#94A3B8';

  const yesColor = ciStatus === 'passed' ? '#16A34A' : '#94A3B8';
  const noColor = ciStatus === 'failed' ? '#DC2626' : '#94A3B8';

  const renderBox = (
    id: StageId,
    x: number,
    y: number,
    w: number,
    h: number,
    stage: PipelineStage | undefined,
    isDeploy = false
  ) => {
    const status = stage?.status ?? 'pending';
    const isSelected = selectedStage === id;
    const palette = getNodePalette(status, isSelected, isDeploy);
    const rx = id === 'git' ? 10 : 8;
    const subLabel =
      stage?.durationMs !== null && stage?.durationMs !== undefined
        ? `${palette.statusText} · ${stage.durationMs} ms`
        : palette.statusText;

    return (
      <g
        key={id}
        role="button"
        tabIndex={0}
        aria-label={`${stage?.label ?? id}: ${palette.statusText}`}
        onClick={() => onSelectStage(id)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onSelectStage(id);
          }
        }}
        className="cursor-pointer outline-none"
      >
        <rect
          x={x}
          y={y}
          width={w}
          height={h}
          rx={rx}
          fill={palette.fill}
          stroke={palette.stroke}
          strokeWidth={palette.strokeWidth}
        />
        <text
          x={x + w / 2}
          y={y + h / 2 - 4}
          textAnchor="middle"
          fill={palette.title}
          fontSize="13.5"
          fontWeight="600"
          className="font-sans select-none"
        >
          {stage?.label ?? id}
        </text>
        <text
          x={x + w / 2}
          y={y + h / 2 + 14}
          textAnchor="middle"
          fill={palette.sub}
          fontSize="11"
          className="font-mono select-none"
        >
          {subLabel}
        </text>
      </g>
    );
  };

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox="0 0 920 278"
        className="w-full min-w-[680px] h-auto block"
        role="img"
        aria-label="Automated commit-to-monitor DevOps pipeline flow diagram"
      >
        <defs>
          <marker id="arrow-muted" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#94A3B8" />
          </marker>
          <marker id="arrow-pass" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#16A34A" />
          </marker>
          <marker id="arrow-fail" viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
            <path d="M 1 1.5 L 8.5 5 L 1 8.5 z" fill="#DC2626" />
          </marker>
        </defs>

        {/* Push to Git -> CI */}
        <line
          x1="192"
          y1="56"
          x2="236"
          y2="56"
          stroke={git?.status === 'passed' ? '#16A34A' : '#94A3B8'}
          strokeWidth="1.5"
          markerEnd={git?.status === 'passed' ? 'url(#arrow-pass)' : 'url(#arrow-muted)'}
        />

        {/* CI -> Tests pass? */}
        <line
          x1="428"
          y1="56"
          x2="466"
          y2="56"
          stroke={ciStatus === 'passed' ? '#16A34A' : ciStatus === 'failed' ? '#DC2626' : '#94A3B8'}
          strokeWidth="1.5"
          markerEnd={
            ciStatus === 'passed'
              ? 'url(#arrow-pass)'
              : ciStatus === 'failed'
                ? 'url(#arrow-fail)'
                : 'url(#arrow-muted)'
          }
        />

        {/* Tests pass? -> yes -> Push image */}
        <line
          x1="628"
          y1="56"
          x2="696"
          y2="56"
          stroke={yesColor}
          strokeWidth="1.5"
          markerEnd={ciStatus === 'passed' ? 'url(#arrow-pass)' : 'url(#arrow-muted)'}
        />
        <text x="662" y="45" textAnchor="middle" fill={yesColor} fontSize="11.5" fontWeight="500" className="font-sans">
          yes
        </text>

        {/* Tests pass? -> no -> Notify developer */}
        <line
          x1="548"
          y1="96"
          x2="548"
          y2="134"
          stroke={noColor}
          strokeWidth="1.5"
          markerEnd={ciStatus === 'failed' ? 'url(#arrow-fail)' : 'url(#arrow-muted)'}
        />
        <text x="564" y="119" textAnchor="start" fill={noColor} fontSize="11.5" fontWeight="500" className="font-sans">
          no
        </text>

        {/* Notify developer -> fix and push again -> Push to Git */}
        <path
          d="M 452 164 L 106 164 L 106 90"
          fill="none"
          stroke={notify?.status === 'failed' ? '#DC2626' : '#94A3B8'}
          strokeWidth="1.5"
          strokeDasharray={notify?.status === 'failed' ? undefined : '4 3'}
          markerEnd={notify?.status === 'failed' ? 'url(#arrow-fail)' : 'url(#arrow-muted)'}
        />
        <text
          x="279"
          y="154"
          textAnchor="middle"
          fill={notify?.status === 'failed' ? '#B91C1C' : '#64748B'}
          fontSize="11.5"
          className="font-sans"
        >
          fix and push again
        </text>

        {/* Push image -> passes health check -> Deploy to target */}
        <line
          x1="796"
          y1="86"
          x2="796"
          y2="134"
          stroke={image?.status === 'passed' ? '#16A34A' : '#94A3B8'}
          strokeWidth="1.5"
          markerEnd={image?.status === 'passed' ? 'url(#arrow-pass)' : 'url(#arrow-muted)'}
        />
        <text x="784" y="114" textAnchor="end" fill="#64748B" fontSize="11" className="font-sans">
          passes health check
        </text>

        {/* Deploy to target -> Monitor + alert */}
        <line
          x1="796"
          y1="194"
          x2="796"
          y2="218"
          stroke={
            deploy?.status === 'passed'
              ? '#16A34A'
              : deploy?.status === 'failed'
                ? '#DC2626'
                : '#94A3B8'
          }
          strokeWidth="1.5"
          markerEnd={
            deploy?.status === 'passed'
              ? 'url(#arrow-pass)'
              : deploy?.status === 'failed'
                ? 'url(#arrow-fail)'
                : 'url(#arrow-muted)'
          }
        />

        {/* Nodes */}
        {renderBox('git', 20, 26, 172, 60, git)}
        {renderBox('ci', 238, 26, 190, 60, ci)}

        {/* Decision diamond: Tests pass? */}
        <g>
          <polygon
            points="548,16 628,56 548,96 468,56"
            fill={diamondFill}
            stroke={diamondStroke}
            strokeWidth="1.5"
          />
          <text
            x="548"
            y="60"
            textAnchor="middle"
            fill="#0F172A"
            fontSize="12.5"
            fontWeight="600"
            className="font-sans select-none"
          >
            Tests pass?
          </text>
        </g>

        {renderBox('image', 698, 26, 196, 60, image)}
        {renderBox('notify', 452, 134, 192, 60, notify)}
        {renderBox('deploy', 698, 134, 196, 60, deploy, true)}
        {renderBox('monitor', 698, 220, 196, 52, monitor)}
      </svg>
    </div>
  );
}
