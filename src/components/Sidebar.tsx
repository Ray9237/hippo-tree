import { useEffect, useMemo, useState } from 'react';
import './Sidebar.css';

import SourcesModal from './SourcesModal';
import type { SourcesPayload } from './SourcesModal';

import { fetchSources, deleteSource, renameSource, type SourceRow } from '../lib/sourcesApi';

interface ChatSession {
  id: string;
  name: string;
  timestamp: number;
  messages: Array<{ role: string; content: string }>;
}

interface SidebarProps {
  isOpen: boolean;
  sessions: ChatSession[];
  currentSessionId: string | null;
  onNewSession: () => void;
  onSessionSelect: (sessionId: string) => void;
  onClose: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({
  isOpen,
  sessions,
  currentSessionId,
  onNewSession,
  onSessionSelect,
  onClose,
}) => {
  const [sourcesOpen, setSourcesOpen] = useState(false);  // modal
  const [panelOpen, setPanelOpen] = useState(true);       // dropdown panel

  // ---- Sources state ----
  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<SourceRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameVal, setRenameVal] = useState('');

  // ---- Multi-select state ----
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());

  const totalChunks = useMemo(
    () => rows.reduce((n, r) => n + (r.chunkCount || 0), 0),
    [rows]
  );

  async function loadSources() {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchSources();
      setRows(data);
    } catch (e: any) {
      setError(e.message || 'failed to load sources');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { loadSources(); }, []);

  // Refresh when ingest modal dispatches event
  useEffect(() => {
    const h = () => loadSources();
    window.addEventListener('sources:refresh', h);
    return () => window.removeEventListener('sources:refresh', h);
  }, []);

  async function handleDelete(id: string, name: string) {
    if (!confirm(`Delete "${name}" and all its chunks? This cannot be undone.`)) return;
    try {
      await deleteSource(id);
      setRows(s => s.filter(x => x.id !== id));
      setSelected(sel => {
        const copy = new Set(sel);
        copy.delete(id);
        return copy;
      });
    } catch (e: any) {
      alert(e.message || 'delete failed');
    }
  }

  async function handleBulkDelete() {
    if (selected.size === 0) return;
    if (!confirm(`Delete ${selected.size} sources and their chunks? This cannot be undone.`)) return;
    for (const id of Array.from(selected)) {
      try {
        await deleteSource(id);
      } catch {
        // ignore errors in bulk
      }
    }
    await loadSources();
    setSelected(new Set());
    setSelectMode(false);
  }

  function startRename(id: string, current: string) {
    setRenamingId(id);
    setRenameVal(current);
  }

  async function doRename() {
    if (!renamingId) return;
    const id = renamingId;
    const val = renameVal.trim();
    if (!val) return;
    try {
      await renameSource(id, val);
      setRows(s => s.map(x => x.id === id ? { ...x, name: val } : x));
    } catch (e: any) {
      alert(e.message || 'rename failed');
    } finally {
      setRenamingId(null);
      setRenameVal('');
    }
  }

  // Modal submit (when adding new sources)
  async function handleSourcesSubmit(_payload: SourcesPayload) {
    window.dispatchEvent(new Event('sources:refresh'));
    setSourcesOpen(false);
  }

  function toggleSelect(id: string) {
    setSelected(sel => {
      const copy = new Set(sel);
      if (copy.has(id)) copy.delete(id);
      else copy.add(id);
      return copy;
    });
  }

  return (
    <>
      {isOpen && <div className="sidebar-overlay" onClick={onClose} />}

      <div className={`sidebar ${isOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <h3>Chat Sessions</h3>
          <button className="new-session-btn" onClick={onNewSession}>+ New Chat</button>
        </div>

        {/* Add Context / Sources (opens modal for ingest) */}
        <div style={{ padding: '10px 12px' }}>
          <button onClick={() => setSourcesOpen(true)} className="new-session-btn" style={{ width: '100%' }}>
            + Add Context / Sources
          </button>
        </div>

        {/* Sources dropdown panel */}
        <div style={{ padding: '0 12px 8px' }}>
          <button
            className="dropdown-toggle"
            onClick={() => setPanelOpen(o => !o)}
            style={{
              width: '100%',
              padding: '8px 10px',
              borderRadius: 10,
              border: '1px solid #e5e7eb',
              background: 'rgba(255,255,255,0.7)',
              backdropFilter: 'blur(6px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              fontWeight: 600,
            }}
          >
            <span>Sources</span>
            <span style={{ fontSize: 12, color: '#6b7280' }}>
              {panelOpen ? '▼' : '▲'}
            </span>
          </button>

          {panelOpen && (
            <div style={{ marginTop: 8 }}>
              {loading && <div className="muted">Loading…</div>}
              {error && <div className="error">{error}</div>}
              {!loading && rows.length === 0 && (
                <div className="muted">No sources yet. Ingest a PDF or notes to see them here.</div>
              )}

              {/* Bulk delete toolbar */}
              {rows.length > 0 && (
                <div className="bulk-toolbar">
                  <button
                    className="chip"
                    onClick={() => setSelectMode(m => !m)}
                  >
                    {selectMode ? 'Cancel Select' : 'Select Multiple'}
                  </button>
                  {selectMode && selected.size > 0 && (
                    <button className="chip danger" onClick={handleBulkDelete}>
                      Delete {selected.size} Selected
                    </button>
                  )}
                </div>
              )}

              {/* Scrollable container for sources */}
              <div className="sources-scroll">
                {rows.map((s) => (
                  <div
                    key={s.id}
                    className={`source-card ${selected.has(s.id) ? 'selected' : ''}`}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {selectMode && (
                        <input
                          type="checkbox"
                          checked={selected.has(s.id)}
                          onChange={() => toggleSelect(s.id)}
                        />
                      )}

                      {renamingId === s.id ? (
                        <input
                          className="input"
                          value={renameVal}
                          onChange={(e) => setRenameVal(e.target.value)}
                          onKeyDown={(e) => { if (e.key === 'Enter') doRename(); if (e.key === 'Escape') setRenamingId(null); }}
                          autoFocus
                          style={{ flex: 1, fontSize: 13 }}
                        />
                      ) : (
                        <div className="truncate" title={s.name} style={{ fontSize: 13, fontWeight: 600, flex: 1 }}>
                          {s.name}
                        </div>
                      )}
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
                      <div style={{ fontSize: 12, color: '#6b7280', whiteSpace: 'nowrap' }}>
                        {s.chunkCount} chunks
                        {typeof s.bytes === 'number' ? ` • ${(s.bytes / 1_000_000).toFixed(1)} MB` : ''}
                      </div>

                      {!selectMode && (
                        <div style={{ display: 'flex', gap: 4 }}>
                          {renamingId === s.id ? (
                            <button className="chip primary" onClick={doRename}>Save</button>
                          ) : (
                            <button className="chip" onClick={() => startRename(s.id, s.name)}>Rename</button>
                          )}
                          <button
                            className="chip danger"
                            onClick={() => handleDelete(s.id, s.name)}
                            title="Delete source & all chunks"
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="muted" style={{ marginTop: 4, fontSize: 11 }}>
                      {s.createdAt ? new Date(s.createdAt).toLocaleString() : '—'}
                    </div>
                  </div>
                ))}
              </div>

              {rows.length > 0 && (
                <div className="muted" style={{ marginTop: 6, fontSize: 12 }}>
                  {rows.length} sources • {totalChunks} chunks total
                </div>
              )}

              <button
                onClick={loadSources}
                className="chip"
                style={{ width: '100%', marginTop: 8 }}
              >
                Refresh
              </button>
            </div>
          )}
        </div>

        {/* Sessions list */}
        <div className="sessions-list">
          {sessions.map((session) => (
            <div
              key={session.id}
              className={`session-item ${session.id === currentSessionId ? 'active' : ''}`}
              onClick={() => onSessionSelect(session.id)}
            >
              <div className="session-name">{session.name}</div>
              <div className="session-time">{new Date(session.timestamp).toLocaleDateString()}</div>
            </div>
          ))}
          {sessions.length === 0 && (
            <div className="empty-state">
              No chat sessions yet.<br />Start a new conversation!
            </div>
          )}
        </div>
      </div>

      <SourcesModal open={sourcesOpen} onClose={() => setSourcesOpen(false)} onSubmit={handleSourcesSubmit} />
    </>
  );
};

export default Sidebar;
