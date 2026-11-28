import type { ReactNode } from 'react';

export function Section({ title, subtitle, children, right }: { title: string; subtitle?: string; children: ReactNode; right?: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-800 bg-slate-900/60 p-4 shadow-lg shadow-black/20">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold tracking-wide text-slate-100">{title}</h3>
          {subtitle && <p className="mt-1 text-xs leading-relaxed text-slate-400">{subtitle}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 flex items-center justify-between text-[11px] font-medium uppercase tracking-wider text-slate-400">
        {label}{hint && <span className="normal-case tracking-normal text-slate-500">{hint}</span>}
      </span>
      {children}
    </label>
  );
}

export function Slider({ label, value, min, max, step = 1, onChange, suffix = '', hint }: {
  label: string; value: number; min: number; max: number; step?: number; onChange: (v: number) => void; suffix?: string; hint?: string;
}) {
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-[11px] font-medium text-slate-300">
        <span>{label}</span><span className="font-mono text-cyan-300">{value}{suffix}</span>
      </div>
      <input type="range" min={min} max={max} step={step} value={value} onChange={e => onChange(Number(e.target.value))} className="w-full accent-cyan-400" aria-label={label} />
      {hint && <p className="mt-1 text-[10px] text-slate-500">{hint}</p>}
    </div>
  );
}

export function Toggle({ label, checked, onChange, hint }: { label: string; checked: boolean; onChange: (v: boolean) => void; hint?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-2.5 py-1.5">
      <input type="checkbox" checked={checked} onChange={e => onChange(e.target.checked)} className="mt-0.5 h-4 w-4 rounded border-slate-600 bg-slate-800 accent-cyan-500" />
      <span>
        <span className="block text-xs text-slate-200">{label}</span>
        {hint && <span className="block text-[10px] leading-snug text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}

export function Button({ children, onClick, variant = 'default', disabled, title, className = '', type = 'button' }: {
  children: ReactNode; onClick?: () => void; variant?: 'default' | 'primary' | 'danger' | 'ghost'; disabled?: boolean; title?: string; className?: string; type?: 'button' | 'submit';
}) {
  const styles = {
    default: 'border-slate-700 bg-slate-800 text-slate-200 hover:border-slate-500 hover:bg-slate-700',
    primary: 'border-cyan-400 bg-cyan-500 text-slate-950 hover:bg-cyan-400 shadow-[0_0_20px_-6px_rgba(34,211,238,0.7)]',
    danger: 'border-rose-800 bg-rose-950/60 text-rose-200 hover:bg-rose-900/60',
    ghost: 'border-transparent bg-transparent text-slate-400 hover:bg-slate-800 hover:text-slate-100',
  }[variant];
  return (
    <button type={type} title={title} disabled={disabled} onClick={onClick} className={`inline-flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${styles} ${className}`}>
      {children}
    </button>
  );
}

export function Alert({ kind = 'info', children }: { kind?: 'info' | 'warn' | 'error' | 'success'; children: ReactNode }) {
  const styles = {
    info: 'border-sky-900 bg-sky-950/40 text-sky-200',
    warn: 'border-amber-900 bg-amber-950/40 text-amber-200',
    error: 'border-rose-900 bg-rose-950/40 text-rose-200',
    success: 'border-emerald-900 bg-emerald-950/40 text-emerald-200',
  }[kind];
  return <div className={`rounded-lg border px-3 py-2 text-xs leading-relaxed ${styles}`}>{children}</div>;
}
