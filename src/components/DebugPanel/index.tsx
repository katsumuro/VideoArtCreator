import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useProjectStore } from '../../store/useProjectStore';

// ─── Types ────────────────────────────────────────────────────────────────────

type LogLevel = 'info' | 'warn' | 'error';

interface LogEntry {
  id: string;
  level: LogLevel;
  message: string;
  timestamp: string;
}

interface BackendStatus {
  reachable: boolean;
  rembgAvailable: boolean;
  checking: boolean;
}

// ─── Log store (module-level so it persists across renders) ──────────────────

const LOG_BUFFER: LogEntry[] = [];
const LOG_LISTENERS = new Set<() => void>();
const MAX_LOGS = 20;

function pushLog(level: LogLevel, message: string) {
  const entry: LogEntry = {
    id: crypto.randomUUID(),
    level,
    message,
    timestamp: new Date().toLocaleTimeString('en-US', { hour12: false }),
  };
  LOG_BUFFER.unshift(entry);
  if (LOG_BUFFER.length > MAX_LOGS) LOG_BUFFER.length = MAX_LOGS;
  LOG_LISTENERS.forEach((cb) => cb());
}

// Intercept console methods to feed the log viewer
const _origLog = console.log.bind(console);
const _origWarn = console.warn.bind(console);
const _origError = console.error.bind(console);
console.log = (...args: unknown[]) => { _origLog(...args); pushLog('info', args.map(String).join(' ')); };
console.warn = (...args: unknown[]) => { _origWarn(...args); pushLog('warn', args.map(String).join(' ')); };
console.error = (...args: unknown[]) => { _origError(...args); pushLog('error', args.map(String).join(' ')); };

// ─── Sub-components ───────────────────────────────────────────────────────────

const StatusDot: React.FC<{ ok: boolean; label: string }> = ({ ok, label }) => (
  <div className="form-row" style={{ padding: '2px 0' }}>
    <span
      style={{
        width: 8,
        height: 8,
        borderRadius: '50%',
        background: ok ? 'var(--success)' : 'var(--danger)',
        flexShrink: 0,
        boxShadow: ok ? '0 0 4px #00C85380' : '0 0 4px #F4433680',
      }}
    />
    <span style={{ fontSize: 12, color: 'var(--text)' }}>{label}</span>
  </div>
);

interface SectionProps {
  title: string;
  children: React.ReactNode;
}

const Section: React.FC<SectionProps> = ({ title, children }) => (
  <div
    style={{
      marginBottom: 8,
      border: '1px solid var(--border)',
      borderRadius: 'var(--radius)',
      overflow: 'hidden',
    }}
  >
    <div
      style={{
        background: 'var(--surface2)',
        padding: '5px 10px',
        fontSize: 10,
        fontWeight: 600,
        textTransform: 'uppercase',
        letterSpacing: '0.06em',
        color: 'var(--text-muted)',
        borderBottom: '1px solid var(--border)',
      }}
    >
      {title}
    </div>
    <div style={{ padding: '6px 10px' }}>{children}</div>
  </div>
);

interface InfoRowProps {
  label: string;
  value: string | number;
  mono?: boolean;
}

const InfoRow: React.FC<InfoRowProps> = ({ label, value, mono }) => (
  <div className="form-row" style={{ padding: '2px 0' }}>
    <span className="form-label" style={{ minWidth: 90, fontSize: 11 }}>{label}</span>
    <span
      style={{
        fontSize: 12,
        color: 'var(--text)',
        fontVariantNumeric: 'tabular-nums',
        fontFamily: mono ? 'monospace' : undefined,
      }}
    >
      {value}
    </span>
  </div>
);

// ─── Main Component ───────────────────────────────────────────────────────────

export const DebugPanel: React.FC = () => {
  const { project, playbackFrame, totalFrames, isPlaying } = useProjectStore();

  const [fps, setFps] = useState(0);
  const [memUsed, setMemUsed] = useState<string>('N/A');
  const [memTotal, setMemTotal] = useState<string>('N/A');
  const [backendStatus, setBackendStatus] = useState<BackendStatus>({
    reachable: false,
    rembgAvailable: false,
    checking: true,
  });
  const [logs, setLogs] = useState<LogEntry[]>([...LOG_BUFFER]);

  // FPS counter via requestAnimationFrame
  const frameCountRef = useRef(0);
  const lastFpsTimeRef = useRef(performance.now());
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    const tick = () => {
      frameCountRef.current++;
      const now = performance.now();
      const elapsed = now - lastFpsTimeRef.current;
      if (elapsed >= 1000) {
        setFps(Math.round((frameCountRef.current * 1000) / elapsed));
        frameCountRef.current = 0;
        lastFpsTimeRef.current = now;
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, []);

  // Memory polling
  useEffect(() => {
    const update = () => {
      const mem = (performance as { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
      if (mem) {
        setMemUsed(`${(mem.usedJSHeapSize / 1024 / 1024).toFixed(1)} MB`);
        setMemTotal(`${(mem.jsHeapSizeLimit / 1024 / 1024).toFixed(0)} MB`);
      }
    };
    update();
    const interval = setInterval(update, 2000);
    return () => clearInterval(interval);
  }, []);

  // Backend health check
  const checkBackend = useCallback(async () => {
    setBackendStatus((prev) => ({ ...prev, checking: true }));
    try {
      const res = await fetch('http://127.0.0.1:5050/health', { signal: AbortSignal.timeout(3000) });
      if (res.ok) {
        let rembgAvailable = false;
        try {
          const json = await res.json() as { rembg?: boolean };
          rembgAvailable = json.rembg === true;
        } catch { /* ignore */ }
        setBackendStatus({ reachable: true, rembgAvailable, checking: false });
      } else {
        setBackendStatus({ reachable: false, rembgAvailable: false, checking: false });
      }
    } catch {
      setBackendStatus({ reachable: false, rembgAvailable: false, checking: false });
    }
  }, []);

  useEffect(() => {
    checkBackend();
    const interval = setInterval(checkBackend, 10000);
    return () => clearInterval(interval);
  }, [checkBackend]);

  // Log subscription
  useEffect(() => {
    const listener = () => setLogs([...LOG_BUFFER]);
    LOG_LISTENERS.add(listener);
    return () => { LOG_LISTENERS.delete(listener); };
  }, []);

  const clearLogs = () => {
    LOG_BUFFER.length = 0;
    setLogs([]);
  };

  const exportLogs = useCallback(async () => {
    const text = logs
      .slice()
      .reverse()
      .map((l) => `[${l.timestamp}] [${l.level.toUpperCase()}] ${l.message}`)
      .join('\n');
    const path = await window.electronAPI.saveFile(
      [{ name: 'Log File', extensions: ['log', 'txt'] }],
      'debug.log'
    );
    if (path) {
      await window.electronAPI.writeText(path, text);
    }
  }, [logs]);

  const assetCount = project.assets.length;
  const enabledAssetCount = project.assets.filter((a) => a.enabled).length;

  const timePos = project.renderSettings.fps > 0
    ? `${(playbackFrame / project.renderSettings.fps).toFixed(2)}s`
    : `${playbackFrame}f`;

  const isDev = typeof process !== 'undefined' && process.env?.NODE_ENV === 'development';

  const LOG_LEVEL_COLORS: Record<LogLevel, string> = {
    info: 'var(--text-muted)',
    warn: 'var(--warning)',
    error: 'var(--danger)',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
      {/* Header */}
      <div className="panel-header">
        <h3>Debug</h3>
        <span
          className="tag"
          style={{
            background: isDev ? '#FFF3E0' : '#E8F5E9',
            color: isDev ? '#E65100' : '#2E7D32',
            fontSize: 9,
          }}
        >
          {isDev ? 'DEV' : 'PROD'}
        </span>
        <button
          className="btn-icon"
          title="Refresh backend status"
          onClick={checkBackend}
          style={{ marginLeft: 'auto' }}
        >
          ↺
        </button>
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: '8px 12px' }}>

        {/* Performance */}
        <Section title="Performance">
          <div className="form-row" style={{ padding: '2px 0' }}>
            <span className="form-label" style={{ minWidth: 90, fontSize: 11 }}>FPS</span>
            <span
              style={{
                fontSize: 16,
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                color: fps >= 55 ? 'var(--success)' : fps >= 30 ? 'var(--warning)' : 'var(--danger)',
              }}
            >
              {fps}
            </span>
          </div>
          <InfoRow label="Memory Used" value={memUsed} />
          <InfoRow label="Memory Limit" value={memTotal} />
        </Section>

        {/* Frame info */}
        <Section title="Playback">
          <InfoRow label="Frame" value={`${playbackFrame} / ${totalFrames}`} mono />
          <InfoRow label="Time" value={timePos} mono />
          <InfoRow label="Playing" value={isPlaying ? 'Yes' : 'No'} />
          <InfoRow label="FPS Setting" value={`${project.renderSettings.fps} fps`} />
        </Section>

        {/* Assets */}
        <Section title="Assets">
          <InfoRow label="Total Assets" value={assetCount} />
          <InfoRow label="Enabled" value={enabledAssetCount} />
          <InfoRow label="Transitions" value={project.transitions.length} />
        </Section>

        {/* Backend */}
        <Section title="Backend">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4 }}>
            {backendStatus.checking && <span className="spinner" style={{ width: 10, height: 10 }} />}
            <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
              {backendStatus.checking ? 'Checking...' : 'http://127.0.0.1:5050'}
            </span>
          </div>
          <StatusDot ok={backendStatus.reachable} label="Python backend" />
          <StatusDot ok={backendStatus.rembgAvailable} label="rembg available" />
        </Section>

        {/* Log viewer */}
        <div
          style={{
            border: '1px solid var(--border)',
            borderRadius: 'var(--radius)',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              background: 'var(--surface2)',
              padding: '5px 10px',
              display: 'flex',
              alignItems: 'center',
              borderBottom: '1px solid var(--border)',
            }}
          >
            <span
              style={{
                fontSize: 10,
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                color: 'var(--text-muted)',
                flex: 1,
              }}
            >
              Log ({logs.length})
            </span>
            <button
              className="btn-icon"
              onClick={exportLogs}
              title="Export log"
              style={{ fontSize: 12 }}
            >
              ↓
            </button>
            <button
              className="btn-icon"
              onClick={clearLogs}
              title="Clear log"
              style={{ fontSize: 12 }}
            >
              ✕
            </button>
          </div>

          <div
            style={{
              height: 120,
              overflowY: 'auto',
              padding: '4px 6px',
              background: '#FAFAFA',
              fontFamily: 'monospace',
            }}
          >
            {logs.length === 0 ? (
              <div
                style={{
                  color: 'var(--text-light)',
                  fontSize: 11,
                  padding: '8px 0',
                  textAlign: 'center',
                }}
              >
                No log entries.
              </div>
            ) : (
              logs.map((entry) => (
                <div
                  key={entry.id}
                  style={{
                    fontSize: 10,
                    lineHeight: 1.6,
                    color: LOG_LEVEL_COLORS[entry.level],
                    whiteSpace: 'pre-wrap',
                    wordBreak: 'break-all',
                    borderBottom: '1px solid var(--border)',
                    paddingBottom: 2,
                    marginBottom: 2,
                  }}
                >
                  <span style={{ color: 'var(--text-light)', marginRight: 6 }}>
                    {entry.timestamp}
                  </span>
                  <span
                    style={{
                      marginRight: 6,
                      fontWeight: 600,
                      fontSize: 9,
                      textTransform: 'uppercase',
                    }}
                  >
                    {entry.level}
                  </span>
                  {entry.message}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default DebugPanel;
