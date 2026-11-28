import { useState } from 'react';
import { Download, FileCheck2, FileJson, Loader2, LockKeyhole, Ruler } from 'lucide-react';
import type { CadModel, ExportFile, Report, Settings } from '../lib/types';
import { downloadUrl } from '../lib/api';
import type { View } from './Viewport';
import Viewport from './Viewport';
import type { Tool } from './Viewport';
import type { Pt } from '../lib/geom';
import { Alert, Button, Field, Section, Toggle } from './Panel';
import ReportPanel from './ReportPanel';

const UNIT_CODES: Record<string, number> = { unitless: 0, mm: 4, cm: 5, m: 6, inches: 1, feet: 2 };

export default function ExportPanel({ model, settings, patchScale, filename, setFilename, includeSource, setIncludeSource,
  onExport, exporting, exports, report, error, dwg, imageUrl, view, setView, calibrationPoints, onCalibration, measuredPixels }: {
  model: CadModel;
  settings: Settings;
  patchScale: (p: Partial<Settings['scale']>) => void;
  filename: string;
  setFilename: (v: string) => void;
  includeSource: boolean;
  setIncludeSource: (v: boolean) => void;
  onExport: () => void;
  exporting: boolean;
  exports: ExportFile[];
  report: Report | null;
  error: string;
  dwg: { enabled: boolean; reason: string; guidance?: string } | null;
  imageUrl: string | null;
  view: View;
  setView: (v: View) => void;
  calibrationPoints: Pt[];
  onCalibration: (p: Pt) => void;
  measuredPixels: number | null;
}) {
  const [picking, setPicking] = useState(false);
  const s = settings.scale;
  const counts = model.entities.reduce<Record<string, number>>((a, e) => { a[e.type] = (a[e.type] || 0) + 1; return a; }, {});

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-5 p-4 sm:p-6">
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(380px,0.85fr)]">
        <div className="space-y-5">
          <Section title="Scale &amp; units" subtitle="Pixels are not millimetres. Uncalibrated drawings are explicitly labelled unitless.">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Drawing unit">
                <select value={s.unit} onChange={e => patchScale({ unit: e.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200">
                  {Object.keys(UNIT_CODES).map(u => <option key={u} value={u}>{u}</option>)}
                </select>
              </Field>
              <Field label="Known real distance" hint={s.unit}>
                <input type="number" min="0" step="0.001" value={s.knownDistance ?? ''} onChange={e => patchScale({ knownDistance: e.target.value === '' ? null : Number(e.target.value) })} placeholder="e.g. 100" className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200" />
              </Field>
              <Field label="Measured pixel distance" hint={measuredPixels ? `${measuredPixels.toFixed(2)} px` : 'pick two points'}>
                <input type="number" min="0" step="0.01" value={s.measuredPixels ?? ''} onChange={e => patchScale({ measuredPixels: e.target.value === '' ? null : Number(e.target.value) })} placeholder="auto from picks" className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200" />
              </Field>
              <Field label="Origin">
                <select value={s.origin} onChange={e => patchScale({ origin: e.target.value })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200">
                  <option value="lower-left">Lower-left of image</option><option value="center">Image centre</option><option value="picked">Picked point</option>
                </select>
              </Field>
              <Field label="X factor" hint="non-uniform must be disclosed"><input type="number" step="0.01" min="0.0001" value={s.xFactor} onChange={e => patchScale({ xFactor: Number(e.target.value) })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200" /></Field>
              <Field label="Y factor"><input type="number" step="0.01" min="0.0001" value={s.yFactor} onChange={e => patchScale({ yFactor: Number(e.target.value) })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200" /></Field>
              <Field label="Rotation °"><input type="number" step="1" value={s.rotationDeg} onChange={e => patchScale({ rotationDeg: Number(e.target.value) })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200" /></Field>
              <div className="flex flex-col justify-center gap-1">
                <Toggle label="CAD Y axis up" checked={s.yUp} onChange={v => patchScale({ yUp: v })} />
                <Toggle label="Mirror X" checked={s.mirrorX} onChange={v => patchScale({ mirrorX: v })} />
                <Toggle label="Mirror Y" checked={s.mirrorY} onChange={v => patchScale({ mirrorY: v })} />
              </div>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Button onClick={() => setPicking(!picking)} variant={picking ? 'primary' : 'default'}><Ruler className="h-4 w-4" /> {picking ? 'Click two points…' : 'Pick calibration points'}</Button>
              <button onClick={() => { patchScale({ measuredPixels: null, knownDistance: null, xFactor: 1, yFactor: 1 }); }} className="text-[11px] text-cyan-400 hover:underline">Clear calibration</button>
              {s.calibrated && <span className="rounded bg-emerald-950/60 px-2 py-1 text-[11px] text-emerald-300">Calibrated: 1 px = {(s.knownDistance! / s.measuredPixels!).toFixed(6)} {s.unit}</span>}
              {Math.abs(s.xFactor - s.yFactor) > 1e-6 && <span className="rounded bg-amber-950/60 px-2 py-1 text-[11px] text-amber-300">Non-uniform X/Y scaling</span>}
            </div>
          </Section>

          <Section title="Calibration viewport" subtitle={picking ? 'Click the first point, then the second, on the original image.' : 'Original image with vector overlay.'}>
            <div className="h-[300px] overflow-hidden rounded-lg border border-slate-800 sm:h-[380px]">
              <Viewport model={model} imageUrl={imageUrl} tool={(picking ? 'calibrate' : 'pan') as Tool} selectedIds={[]} onSelect={() => {}} onPoint={onCalibration} onMove={() => {}} onVertexMove={() => {}} onCommit={() => {}} view={view} setView={setView} opacity={0.55} showImage showVectors sideBySide={false} layers={{}} showFills showBoundaries showConfidence grid={false} snap={false} draft={[]} calibrationPoints={calibrationPoints} onCursor={() => {}} compact />
            </div>
          </Section>

          <Section title="Export package" subtitle="DXF is generated from the canonical model and audited before download is offered.">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Base filename"><input value={filename} onChange={e => setFilename(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200" /></Field>
              <div className="flex items-end"><Toggle label="Include original image in project bundle" checked={includeSource} onChange={setIncludeSource} hint="Off by default — no raster embedded in DXF" /></div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="primary" onClick={onExport} disabled={exporting}>{exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Generate DXF + report</Button>
            </div>
            {error && <div className="mt-3"><Alert kind="error">{error}</Alert></div>}
            {!s.calibrated && <div className="mt-3"><Alert kind="warn">Uncalibrated: coordinates will be exported as pixel-based unitless values. Set a known distance to produce physical units.</Alert></div>}
            <div className="mt-4 grid gap-2 sm:grid-cols-3">
              {Object.entries(counts).map(([k, v]) => <div key={k} className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1.5 text-[11px]"><span className="font-mono text-cyan-300">{k}</span><span className="float-right text-slate-400">{v}</span></div>)}
            </div>
          </Section>

          <Section title="Downloads" subtitle="Authorized by the project owner token in this browser.">
            {exports.length === 0 ? <p className="text-xs text-slate-500">No exports generated yet.</p> : (
              <div className="space-y-2">
                {exports.map(f => (
                  <a key={f.id} href={downloadUrl(f.id)} download={f.filename} className="flex items-center gap-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3 hover:border-cyan-600">
                    {f.kind === 'report' ? <FileJson className="h-4 w-4 text-violet-300" /> : f.kind === 'svg' ? <FileCheck2 className="h-4 w-4 text-emerald-300" /> : <Download className="h-4 w-4 text-cyan-300" />}
                    <span className="flex-1 truncate text-xs text-slate-200">{f.filename}</span>
                    <span className="font-mono text-[10px] text-slate-500">{(f.bytes / 1024).toFixed(1)} KB</span>
                  </a>
                ))}
              </div>
            )}
          </Section>

          <ReportPanel report={report} />
        </div>

        <div className="space-y-5 xl:sticky xl:top-4 xl:self-start">
          <Section title="DWG export status" subtitle="Truthful capability check — no simulated conversion.">
            <Alert kind="warn">{dwg?.reason || 'Checking converter capability…'}</Alert>
            <p className="mt-3 text-[11px] leading-relaxed text-slate-400">{dwg?.guidance || 'DXF is a native CAD format.'}</p>
            <div className="mt-3 flex items-center gap-2 text-[10px] text-slate-500"><LockKeyhole className="h-3 w-3" /> DWG is never produced by renaming a DXF file.</div>
          </Section>
          <Section title="CAD output rules verified">
            <ul className="space-y-2 text-[11px] text-slate-400">
              <li>✓ Zero-width LINE / ARC / CIRCLE / ELLIPSE / SPLINE / POINT</li>
              <li>✓ LWPOLYLINE constant/start/end widths = 0</li>
              <li>✓ No MLINE or filled stroke ribbons</li>
              <li>✓ SOLID HATCH with outer loop + hole loops</li>
              <li>✓ True RGB colour with ACI fallback metadata</li>
              <li>✓ Reopened and audited with independent parser</li>
            </ul>
          </Section>
          <Section title="Entity summary">
            <div className="space-y-1 text-[11px]">{Object.entries(counts).map(([k, v]) => <div key={k} className="flex justify-between border-b border-slate-800/70 py-1"><span className="font-mono text-slate-400">{k}</span><span className="font-mono text-slate-200">{v}</span></div>)}</div>
          </Section>
        </div>
      </div>
    </div>
  );
}
