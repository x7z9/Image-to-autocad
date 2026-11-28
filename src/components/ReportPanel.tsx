import { Alert, Section } from './Panel';
import type { Report } from '../lib/types';

export default function ReportPanel({ report }: { report: Report | null }) {
  if (!report) return null;
  const audit = report.dxf?.audit;
  return (
    <div className="space-y-4">
      <Section title="Validation &amp; audit report" subtitle="Generated from the actual exported DXF, reopened with an independent parser.">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {[
            ['DXF version', report.dxf?.version || '—'],
            ['Entities', String(report.entityCount ?? 0)],
            ['Mean confidence', `${((report.meanConfidence || 0) * 100).toFixed(1)}%`],
            ['Audit', audit?.passed ? 'PASSED' : 'FAILED'],
          ].map(([k, v]) => <div key={k} className="rounded-lg border border-slate-800 bg-slate-950/60 p-3"><div className="text-[10px] uppercase tracking-wider text-slate-500">{k}</div><div className="mt-1 font-mono text-sm text-slate-100">{v}</div></div>)}
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="py-2">Entity type</th><th>Count</th></tr></thead>
            <tbody>{Object.entries(report.counts || {}).map(([k, v]) => <tr key={k} className="border-t border-slate-800"><td className="py-1.5 font-mono text-cyan-300">{k}</td><td className="font-mono text-slate-200">{v}</td></tr>)}</tbody>
          </table>
        </div>
        {audit?.errors?.length ? <div className="mt-3"><Alert kind="error">{audit.errors.join(' · ')}</Alert></div> : null}
        {audit?.warnings?.length ? <div className="mt-3"><Alert kind="warn">{audit.warnings.join(' · ')}</Alert></div> : null}
        {report.warnings?.length ? <div className="mt-3 space-y-1">{report.warnings.slice(0, 12).map((w, i) => <Alert key={i} kind="warn">{w}</Alert>)}</div> : null}
        <p className="mt-4 text-[11px] leading-relaxed text-slate-500">Fit confidence is derived from measured residuals and coverage. It is an estimate, not a claim of accuracy. Review low-confidence entities in the editor before use. AutoCAD interoperability was not tested in this environment; DXF was reopened and audited programmatically.</p>
      </Section>
    </div>
  );
}
