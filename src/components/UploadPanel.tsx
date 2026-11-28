import { useRef, useState } from 'react';
import { ClipboardPaste, FileImage, FolderOpen, Loader2, LockKeyhole, ShieldCheck, Sparkles, Trash2, UploadCloud } from 'lucide-react';
import { api, saveToken } from '../lib/api';
import type { Project } from '../lib/types';
import { Alert, Button, Section } from './Panel';

const ACCEPT = '.png,.jpg,.jpeg,.webp,.bmp,.tif,.tiff,.gif';

export default function UploadPanel({ onProject, projects, onOpen, onDelete }: {
  onProject: (p: Project) => void;
  projects: Project[];
  onOpen: (p: Project) => void;
  onDelete: (id: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function handleFile(file?: File) {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const project = await api.upload(file);
      onProject(project);
    } catch (err) { setError(err instanceof Error ? err.message : 'Upload failed'); }
    finally { setBusy(false); }
  }

  async function openSample() {
    setBusy(true); setError('');
    try {
      saveToken('demo-fixture-token');
      const p = await api.project('demo-fixture-0001');
      onOpen(p);
    } catch (err) { setError(err instanceof Error ? err.message : 'Sample fixture unavailable'); }
    finally { setBusy(false); }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 p-4 sm:p-8">
      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <div
          onDragOver={e => { e.preventDefault(); setDrag(true); }}
          onDragLeave={() => setDrag(false)}
          onDrop={e => { e.preventDefault(); setDrag(false); void handleFile(e.dataTransfer.files[0]); }}
          className={`relative flex min-h-[340px] flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition ${drag ? 'border-cyan-400 bg-cyan-500/10' : 'border-slate-700 bg-slate-900/50 hover:border-slate-500'}`}
        >
          <div className="mb-5 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-blue-600/10 p-5 ring-1 ring-cyan-500/30">
            <UploadCloud className="h-10 w-10 text-cyan-300" strokeWidth={1.5} />
          </div>
          <h2 className="text-xl font-semibold text-slate-100">Drop an image to begin</h2>
          <p className="mt-2 max-w-md text-sm text-slate-400">PNG, JPEG, WebP, BMP, TIFF and GIF. Files are validated by signature and decoded pixel data before processing.</p>
          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <Button variant="primary" onClick={() => inputRef.current?.click()} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FolderOpen className="h-4 w-4" />} Browse file</Button>
            <Button onClick={async () => {
              try {
                const items = await navigator.clipboard.read();
                for (const item of items) { const t = item.types.find(x => x.startsWith('image/')); if (t) { const blob = await item.getType(t); void handleFile(new File([blob], 'pasted-image.png', { type: t })); return; } }
                setError('No image found on clipboard');
              } catch { setError('Clipboard access was denied by the browser'); }
            }}><ClipboardPaste className="h-4 w-4" /> Paste</Button>
            <Button onClick={openSample} disabled={busy}><Sparkles className="h-4 w-4" /> Try sample</Button>
          </div>
          <input ref={inputRef} type="file" accept={ACCEPT} className="hidden" onChange={e => void handleFile(e.target.files?.[0])} />
          <p className="mt-5 text-[11px] text-slate-500">Max 2.5 MB · 6000 px per side · 24 MP decoded · private server-side storage</p>
        </div>

        <div className="space-y-4">
          <Section title="Privacy by design" subtitle="Your image never leaves this deployment.">
            <div className="space-y-3 text-xs text-slate-400">
              <div className="flex gap-3"><LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" /><span>Images are stored in a private database row, addressed by a generated ID and an owner token held only in this browser.</span></div>
              <div className="flex gap-3"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" /><span>No third-party AI or image service is used. Conversion is deterministic, local library code.</span></div>
              <div className="flex gap-3"><FileImage className="mt-0.5 h-4 w-4 shrink-0 text-cyan-400" /><span>The original bytes are preserved; preprocessing works on derived copies only.</span></div>
            </div>
          </Section>
          <Section title="Supported workflows">
            <ul className="space-y-2 text-xs text-slate-300">
              <li><span className="font-semibold text-cyan-300">Centreline</span> — one zero-width path per stroke.</li>
              <li><span className="font-semibold text-cyan-300">Boundary</span> — contours and holes, no skeleton.</li>
              <li><span className="font-semibold text-cyan-300">Colour regions</span> — solid HATCH fills with true RGB.</li>
              <li><span className="font-semibold text-cyan-300">Mixed</span> — per-region strategy with confidence.</li>
            </ul>
          </Section>
        </div>
      </div>

      {error && <Alert kind="error">{error}</Alert>}

      <Section title="Recent projects" subtitle="Stored in this browser's private workspace" right={<span className="text-[11px] text-slate-500">{projects.length} project{projects.length === 1 ? '' : 's'}</span>}>
        {projects.length === 0 ? <p className="text-xs text-slate-500">No projects yet. Upload an image to create one.</p> : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {projects.map(p => (
              <div key={p.id} className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
                <FileImage className="h-5 w-5 shrink-0 text-slate-500" />
                <button className="min-w-0 flex-1 text-left" onClick={() => onOpen(p)}>
                  <div className="truncate text-xs font-medium text-slate-200">{p.name}</div>
                  <div className="mt-0.5 font-mono text-[10px] text-slate-500">{p.width}×{p.height} · {(p.source_size / 1024).toFixed(0)} KB</div>
                </button>
                <button title="Delete project" onClick={() => onDelete(p.id)} className="rounded p-1.5 text-slate-500 hover:bg-rose-950/50 hover:text-rose-300"><Trash2 className="h-4 w-4" /></button>
              </div>
            ))}
          </div>
        )}
      </Section>
    </div>
  );
}
