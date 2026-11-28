import { Check, CircleAlert, Loader2, RotateCw, X } from 'lucide-react';
import type { Job } from '../lib/types';
import { Alert, Button, Section } from './Panel';

const STAGES = [
  ['decode', 'Decode & validate source', 'Signature, EXIF, pixel limits, checksum'],
  ['preprocess', 'Preprocess & threshold', 'Derived copy, morphology, speckle filtering'],
  ['trace', 'Trace topology', 'Skeleton graph, contours or Lab colour regions'],
  ['fit', 'Fit CAD entities', 'LINE / ARC / CIRCLE / ELLIPSE / SPLINE / LWPOLYLINE / HATCH'],
  ['validate', 'Validate canonical model', 'Finite geometry, closures, confidence and warnings'],
];

export default function ConvertPanel({ job, error, onCancel, onRetry, onOpenEditor }: {
  job: Job | null;
  error: string;
  onCancel: () => void;
  onRetry: () => void;
  onOpenEditor: () => void;
}) {
  if (!job) return <div className="p-8 text-center text-sm text-slate-400">Starting job…</div>;
  const pct = Math.round(job.progress / STAGES.length * 100);
  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 p-4 sm:p-8">
      <Section title="Conversion pipeline" subtitle="Progress reflects completed server-side stages, not a simulated timer." right={<span className="font-mono text-sm text-cyan-300">{pct}%</span>}>
        <div className="mb-5 h-2 overflow-hidden rounded-full bg-slate-800"><div className="h-full bg-gradient-to-r from-cyan-500 to-blue-500 transition-all duration-300" style={{ width: `${pct}%` }} /></div>
        <ol className="space-y-3">
          {STAGES.map(([id, title, desc], i) => {
            const done = i < job.progress;
            const active = i === job.progress && job.status !== 'done';
            return (
              <li key={id} className={`flex gap-3 rounded-lg border p-3 ${active ? 'border-cyan-700 bg-cyan-950/30' : done ? 'border-emerald-900/60 bg-emerald-950/20' : 'border-slate-800 bg-slate-950/40'}`}>
                <div className="mt-0.5">
                  {done ? <Check className="h-4 w-4 text-emerald-400" /> : active ? <Loader2 className="h-4 w-4 animate-spin text-cyan-300" /> : <span className="block h-4 w-4 rounded-full border border-slate-600" />}
                </div>
                <div className="min-w-0">
                  <div className={`text-xs font-semibold ${done ? 'text-emerald-200' : active ? 'text-cyan-200' : 'text-slate-400'}`}>{title}</div>
                  <div className="mt-0.5 text-[11px] text-slate-500">{desc}</div>
                </div>
              </li>
            );
          })}
        </ol>
        <div className="mt-5 flex flex-wrap gap-2">
          {(job.status === 'queued' || job.status === 'running') && <Button variant="danger" onClick={onCancel}><X className="h-4 w-4" /> Cancel</Button>}
          {job.status === 'failed' && <Button onClick={onRetry}><RotateCw className="h-4 w-4" /> Retry</Button>}
          {job.status === 'done' && <Button variant="primary" onClick={onOpenEditor}>Open CAD editor →</Button>}
        </div>
      </Section>

      {job.error && <Alert kind="error">{job.error}</Alert>}
      {error && <Alert kind="error">{error}</Alert>}
      {job.status === 'cancelled' && <Alert kind="warn">Job cancelled by user. Temporary processing state was not saved as a model.</Alert>}
      {job.status === 'done' && job.result.validation && (
        <Section title="Validation summary">
          <Alert kind={job.result.validation.valid ? 'success' : 'warn'}>
            {job.result.validation.valid ? 'Canonical model passed structural validation.' : 'Model validation reported errors.'} {job.result.validation.warnings.length} warning(s).
          </Alert>
          {job.result.validation.errors.map((e, i) => <div key={i} className="mt-2 text-xs text-rose-300">{e}</div>)}
        </Section>
      )}
      {job.status === 'failed' && <div className="flex items-center gap-2 text-xs text-rose-300"><CircleAlert className="h-4 w-4" /> No export is offered for a failed job.</div>}
    </div>
  );
}
