import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { applyEvidenceFromSearch } from '../lib/applyEvidence';

export type SourcesPayload = {
  pdfFiles: File[];
  youtubeUrl?: string;
  notes?: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  onSubmit: (payload: SourcesPayload) => void | Promise<void>;
};

const API_BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:5175';

const ytRegex =
  /^(https?:\/\/)?(www\.)?(youtube\.com\/watch\?v=|youtu\.be\/)[\w\-]{6,}$/i;

type Step = 'form' | 'confirm';

type IngestResult = {
  sourceId: string;
  chunks: number;
  kind: 'notes' | 'pdf' | 'youtube';
  title?: string;
};

type PreviewRow = { id: string; text: string };

export default function SourcesModal({ open, onClose, onSubmit }: Props) {
  const [activeTab, setActiveTab] = useState<'pdf' | 'youtube' | 'notes'>('pdf');
  const [dragging, setDragging] = useState(false);
  const [pdfFiles, setPdfFiles] = useState<File[]>([]);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<Step>('form');
  const [error, setError] = useState<string | null>(null);

  const [ingested, setIngested] = useState<IngestResult[]>([]);
  const [previews, setPreviews] = useState<Record<string, { count: number; preview: PreviewRow[] }>>({});

  const validYt = useMemo(() => (youtubeUrl ? ytRegex.test(youtubeUrl) : false), [youtubeUrl]);

  useEffect(() => {
    if (!open) return;
    const onEsc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onEsc);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onEsc);
    };
  }, [open, onClose]);

  useEffect(() => {
    if (!open) {
      setStep('form');
      setError(null);
      setLoading(false);
      setIngested([]);
      setPreviews({});
      setPdfFiles([]);
      setYoutubeUrl('');
      setNotes('');
      setActiveTab('pdf');
    }
  }, [open]);

  const onDropFiles = useCallback((files: FileList | null) => {
    if (!files) return;
    const arr = Array.from(files).filter(
      (f) => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf')
    );
    if (arr.length) setPdfFiles((prev) => [...prev, ...arr]);
  }, []);

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(true);
  };
  const handleDragLeave = () => setDragging(false);
  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    onDropFiles(e.dataTransfer.files);
  };

  async function fileToBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result).split(',')[1] ?? '');
      fr.onerror = reject;
      fr.readAsDataURL(file);
    });
  }

  async function ingestNotes(text: string, title = 'Notes'): Promise<IngestResult> {
    const r = await fetch(`${API_BASE}/api/ingest/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, text }),
    });
    if (!r.ok) throw new Error(await r.text());
    const j = (await r.json()) as { ok: boolean; sourceId: string; chunks: number };
    return { sourceId: j.sourceId, chunks: j.chunks, kind: 'notes', title };
  }

  async function ingestPdf(file: File): Promise<IngestResult> {
    const pdfBase64 = await fileToBase64(file);
    const r = await fetch(`${API_BASE}/api/ingest/pdf`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: file.name, pdfBase64 }),
    });
    if (!r.ok) throw new Error(await r.text());
    const j = (await r.json()) as { ok: boolean; sourceId: string; chunks: number };
    return { sourceId: j.sourceId, chunks: j.chunks, kind: 'pdf', title: file.name };
  }

  function extractVideoIdOrUrl(v: string): { videoId?: string; url?: string } {
    const trimmed = v.trim();
    if (!trimmed) return {};
    if (trimmed.startsWith('http')) return { url: trimmed };
    return { videoId: trimmed };
  }

  async function ingestYouTube(v: string): Promise<IngestResult> {
    const body = extractVideoIdOrUrl(v);
    if (!body.videoId && !body.url) throw new Error('URL or videoId required');
    const r = await fetch(`${API_BASE}/api/ingest/youtube`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!r.ok) throw new Error(await r.text());
    const j = (await r.json()) as { ok: boolean; sourceId: string; chunks: number };
    return { sourceId: j.sourceId, chunks: j.chunks, kind: 'youtube', title: v };
  }

  async function loadPreview(sourceId: string) {
    const r = await fetch(`${API_BASE}/api/source/${sourceId}/chunks?limit=6`);
    if (!r.ok) return;
    const j = (await r.json()) as { count: number; preview: PreviewRow[] };
    setPreviews((prev) => ({ ...prev, [sourceId]: j }));
  }

  const submit = async () => {
    setError(null);
    setLoading(true);
    try {
      const results: IngestResult[] = [];

      if (activeTab === 'pdf') {
        if (!pdfFiles.length) throw new Error('Please add at least one PDF');
        for (const f of pdfFiles) {
          const res = await ingestPdf(f);
          results.push(res);
        }
      } else if (activeTab === 'youtube') {
        if (!youtubeUrl || !validYt) throw new Error('Please provide a valid YouTube URL');
        results.push(await ingestYouTube(youtubeUrl));
      } else if (activeTab === 'notes') {
        if (!notes.trim()) throw new Error('Please paste some notes');
        results.push(await ingestNotes(notes.trim()));
      }

      setIngested(results);
      await Promise.all(results.map((r) => loadPreview(r.sourceId)));
      await onSubmit({ pdfFiles, youtubeUrl: youtubeUrl || undefined, notes: notes || undefined });
      window.dispatchEvent(new Event('sources:refresh'));
      setStep('confirm');
    } catch (e: any) {
      setError(e?.message || 'Failed to ingest');
    } finally {
      setLoading(false);
    }
  };

  // ----- Apply Evidence now (Confirm step) -----
  const [applying, setApplying] = useState(false);
  const [applyMsg, setApplyMsg] = useState<string | null>(null);

  async function handleApplyEvidenceNow() {
    try {
      setApplying(true);
      setApplyMsg(null);

      const flatPreview = ingested
        .flatMap(it => (previews[it.sourceId]?.preview ?? []))
        .map(p => p.text)
        .join(' ')
        .slice(0, 500);

      const fallback = [youtubeUrl, notes?.slice(0, 200), ingested[0]?.title]
        .filter(Boolean)
        .join(' ');

      const query = flatPreview || fallback || 'clinical symptoms';
      await applyEvidenceFromSearch(query);

      setApplyMsg('Evidence applied to engine ✅');
    } catch (err: any) {
      setApplyMsg(`Failed to apply evidence: ${err?.message || String(err)}`);
    } finally {
      setApplying(false);
    }
  }

  if (!open) return null;

  return (
    <div role="dialog" aria-modal="true" style={{ position: 'fixed', inset: 0, zIndex: 9999 }}>
      <div
        onClick={onClose}
        style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(4px)' }}
      />
      <div
        style={{
          position: 'fixed',
          left: '50%',
          top: '50%',
          transform: 'translate(-50%,-50%)',
          width: 'min(760px, 95vw)',
          maxHeight: '85vh',
          overflow: 'auto',
          background: '#fff',
          color: '#111',
          borderRadius: 16,
          boxShadow: '0 20px 50px rgba(0,0,0,.35), 0 6px 20px rgba(0,0,0,.2)',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '12px 16px',
            borderBottom: '1px solid #e5e7eb',
            position: 'sticky',
            top: 0,
            background: '#fff',
            zIndex: 1,
          }}
        >
          <h3 style={{ fontSize: 18, fontWeight: 600 }}>
            {step === 'form' ? 'Add Context / Sources' : 'Confirm Source Ingestion'}
          </h3>
          <button
            aria-label="Close"
            onClick={onClose}
            style={{ padding: 8, borderRadius: 8, border: 'none', background: 'transparent', cursor: 'pointer' }}
          >
            <svg width="18" height="18" viewBox="0 0 24 24">
              <path d="M18 6L6 18M6 6l12 12" stroke="currentColor" strokeWidth="2" fill="none" />
            </svg>
          </button>
        </div>

        {step === 'form' && (
          <div style={{ padding: '12px 16px 0 16px' }}>
            <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
              <TabBtn id="pdf" active={activeTab === 'pdf'} onClick={() => setActiveTab('pdf')}>
                PDFs
              </TabBtn>
              <TabBtn id="youtube" active={activeTab === 'youtube'} onClick={() => setActiveTab('youtube')}>
                YouTube Link
              </TabBtn>
              <TabBtn id="notes" active={activeTab === 'notes'} onClick={() => setActiveTab('notes')}>
                Notes Text
              </TabBtn>
            </div>

            {activeTab === 'pdf' && (
              <div>
                <div
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  style={{
                    border: '2px dashed',
                    borderColor: dragging ? '#2563eb' : '#d1d5db',
                    background: dragging ? '#eff6ff' : 'transparent',
                    borderRadius: 14,
                    padding: 24,
                    textAlign: 'center',
                  }}
                >
                  <p style={{ fontWeight: 600, marginBottom: 6 }}>Drag & drop PDF files here</p>
                  <p style={{ fontSize: 13, color: '#6b7280', marginBottom: 12 }}>or click to select</p>
                  <input
                    type="file"
                    accept="application/pdf"
                    multiple
                    onChange={(e) => onDropFiles(e.target.files)}
                    style={{ display: 'block', margin: '0 auto' }}
                  />
                </div>
                {pdfFiles.length > 0 && (
                  <ul style={{ marginTop: 12, maxHeight: 160, overflow: 'auto', fontSize: 13 }}>
                    {pdfFiles.map((f, i) => (
                      <li key={i} style={{ display: 'flex', justifyContent: 'space-between', padding: '4px 2px' }}>
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            maxWidth: '75%',
                          }}
                        >
                          {f.name}
                        </span>
                        <span style={{ color: '#6b7280' }}>{(f.size / 1024 / 1024).toFixed(2)} MB</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {activeTab === 'youtube' && (
              <div style={{ display: 'grid', gap: 8 }}>
                <label style={{ fontSize: 13, fontWeight: 600 }}>YouTube URL</label>
                <input
                  type="url"
                  placeholder="https://www.youtube.com/watch?v=..."
                  value={youtubeUrl}
                  onChange={(e) => setYoutubeUrl(e.target.value)}
                  style={{ width: '100%', border: '1px solid #d1d5db', borderRadius: 10, padding: '8px 10px' }}
                />
                {youtubeUrl && !validYt && (
                  <div style={{ fontSize: 12, color: '#dc2626' }}>That doesn’t look like a valid YouTube link.</div>
                )}
                <p style={{ fontSize: 12, color: '#6b7280' }}>
                  We’ll fetch the transcript and ingest the text into your knowledge store.
                </p>
              </div>
            )}

            {activeTab === 'notes' && (
              <div style={{ display: 'grid', gap: 8 }}>
                <label style={{ fontSize: 13, fontWeight: 600 }}>Paste notes / lecture text</label>
                <textarea
                  rows={8}
                  placeholder="Paste your notes here..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  style={{
                    width: '100%',
                    border: '1px solid #d1d5db',
                    borderRadius: 10,
                    padding: '8px 10px',
                    resize: 'vertical',
                  }}
                />
                <div style={{ fontSize: 12, color: '#6b7280' }}>We’ll chunk & embed this for relevance.</div>
              </div>
            )}

            {error && (
              <div style={{ color: '#dc2626', fontSize: 13, paddingTop: 8 }}>
                {String(error).replace(/^Error:\s*/i, '')}
              </div>
            )}

            <div
              style={{
                display: 'flex',
                justifyContent: 'flex-end',
                gap: 8,
                padding: '12px 16px',
                borderTop: '1px solid #e5e7eb',
                marginTop: 8,
                position: 'sticky',
                bottom: 0,
                background: '#fff',
                borderBottomLeftRadius: 16,
                borderBottomRightRadius: 16,
              }}
            >
              <button
                onClick={onClose}
                style={{ padding: '8px 12px', borderRadius: 8, background: '#e5e7eb', border: 'none', cursor: 'pointer' }}
                disabled={loading}
              >
                Cancel
              </button>
              <button
                onClick={submit}
                disabled={
                  loading
                    ? true
                    : activeTab === 'pdf'
                    ? pdfFiles.length === 0
                    : activeTab === 'youtube'
                    ? !validYt
                    : activeTab === 'notes'
                    ? notes.trim().length === 0
                    : true
                }
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  background: '#2563eb',
                  color: '#fff',
                  border: 'none',
                  cursor: 'pointer',
                  opacity:
                    activeTab === 'pdf'
                      ? pdfFiles.length
                        ? 1
                        : 0.6
                      : activeTab === 'youtube'
                      ? validYt
                        ? 1
                        : 0.6
                      : activeTab === 'notes'
                      ? notes.trim().length
                        ? 1
                        : 0.6
                      : 0.6,
                }}
              >
                {loading ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        )}

        {step === 'confirm' && (
          <div style={{ padding: 16 }}>
            <h4 style={{ margin: '4px 0 12px 0', fontSize: 16, fontWeight: 600 }}>Source Added ✅</h4>

            {ingested.map((item) => {
              const pv = previews[item.sourceId];
              return (
                <div
                  key={item.sourceId}
                  style={{
                    border: '1px solid #e5e7eb',
                    borderRadius: 12,
                    padding: 12,
                    marginBottom: 12,
                    background: '#fafafa',
                  }}
                >
                  <div style={{ marginBottom: 6 }}>
                    <strong>{item.kind.toUpperCase()}</strong>{' '}
                    {item.title ? <span style={{ color: '#6b7280' }}>— {item.title}</span> : null}
                  </div>
                  <div style={{ fontSize: 13 }}>
                    <div><strong>Source ID:</strong> {item.sourceId}</div>
                    <div><strong>Total chunks:</strong> {pv?.count ?? item.chunks}</div>
                  </div>

                  <div style={{ marginTop: 8 }}>
                    <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 6 }}>Preview chunks:</div>
                    <div style={{ display: 'grid', gap: 8 }}>
                      {(pv?.preview ?? []).map((row) => (
                        <pre
                          key={row.id}
                          style={{
                            whiteSpace: 'pre-wrap',
                            background: '#fff',
                            border: '1px solid #e5e7eb',
                            borderRadius: 8,
                            padding: 8,
                            fontSize: 12,
                          }}
                        >
                          {row.text}
                        </pre>
                      ))}
                      {!pv && <div style={{ fontSize: 12, color: '#6b7280' }}>Loading preview…</div>}
                    </div>
                  </div>
                </div>
              );
            })}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12, alignItems: 'center' }}>
              {applyMsg && (
                <span style={{ fontSize: 12, color: applyMsg.includes('Failed') ? '#dc2626' : '#16a34a' }}>
                  {applyMsg}
                </span>
              )}

              <button
                onClick={() => setStep('form')}
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  background: '#e5e7eb',
                  border: 'none',
                  cursor: 'pointer',
                }}
                disabled={applying}
              >
                Back
              </button>

              <button
                onClick={handleApplyEvidenceNow}
                disabled={applying}
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  background: '#2563eb',
                  color: '#fff',
                  border: 'none',
                  cursor: 'pointer',
                  opacity: applying ? 0.7 : 1,
                }}
                title="Run extraction on the ingested content and update the diagnosis engine"
              >
                {applying ? 'Applying…' : 'Apply Evidence now'}
              </button>

              <button
                onClick={onClose}
                style={{
                  padding: '8px 12px',
                  borderRadius: 8,
                  background: '#16a34a',
                  color: '#fff',
                  border: 'none',
                  cursor: 'pointer',
                }}
                disabled={applying}
              >
                Next →
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function TabBtn({
  id,
  active,
  onClick,
  children,
}: {
  id: string;
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      role="tab"
      id={`tab-${id}`}
      aria-selected={active}
      style={{
        padding: '6px 10px',
        borderRadius: 8,
        border: 'none',
        cursor: 'pointer',
        background: active ? '#111' : '#f3f4f6',
        color: active ? '#fff' : '#111',
        fontSize: 13,
      }}
    >
      {children}
    </button>
  );
}
