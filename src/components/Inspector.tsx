import { Copy, GitMerge, RotateCw, Scissors, Trash2, WandSparkles } from 'lucide-react';
import type { CadModel, Entity } from '../lib/types';
import { Alert, Button, Field, Section } from './Panel';

export type EditorAction = 'delete' | 'duplicate' | 'merge' | 'split' | 'join' | 'convert' | 'rotate' | 'mirror' | 'scale' | 'close' | 'align';

export default function Inspector({ model, selectedIds, onPatch, onData, onAction, message }: {
  model: CadModel;
  selectedIds: string[];
  onPatch: (id: string, patch: Partial<Entity>) => void;
  onData: (id: string, data: Record<string, unknown>) => void;
  onAction: (action: EditorAction, value?: number) => void;
  message: string;
}) {
  const entities = model.entities.filter(e => selectedIds.includes(e.id));
  const e = entities[0];
  const d = (e?.data || {}) as any;
  const num = (v: number) => Number(Number(v).toFixed(2));

  const setPoint = (key: string, index: number, value: number) => {
    const p = [...(d[key] as number[])]; p[index] = value;
    onData(e!.id, { ...d, [key]: p });
  };

  return (
    <div className="space-y-3 overflow-y-auto">
      {message && <Alert kind="info">{message}</Alert>}
      {!e ? (
        <Section title="Entity inspector" subtitle="Select geometry in the viewport to inspect fit evidence.">
          <p className="text-xs leading-relaxed text-slate-500">Click any line, curve, boundary or fill. The inspector shows the fitting method, measured residual, source path, layer and confidence. Drag selected geometry to move it; drag cyan vertex handles to edit vertices.</p>
          <div className="mt-3 rounded-lg border border-slate-800 bg-slate-950/60 p-3 text-[11px] text-slate-400">
            <div className="mb-1 font-semibold text-slate-300">Keyboard</div>
            <div>Del — delete · Ctrl+Z / Ctrl+Y — undo/redo · Enter — finish path · Esc — cancel draft</div>
          </div>
        </Section>
      ) : (
        <>
          <Section title={entities.length > 1 ? `${entities.length} entities selected` : e.type} subtitle={e.id}>
            <dl className="space-y-1.5 text-[11px]">
              {[
                ['Source', e.source], ['Fit method', e.fitMethod],
                ['Confidence', `${(e.confidence * 100).toFixed(1)}%`],
                ['Residual', `${e.residual.toFixed(3)} px`],
                ['Tolerance', `${e.tolerance.toFixed(2)} px`],
                ['Source points', String(e.pointCount)],
              ].map(([k, v]) => <div key={k} className="flex justify-between gap-3 border-b border-slate-800/70 py-1"><dt className="text-slate-500">{k}</dt><dd className="truncate font-mono text-slate-200">{v}</dd></div>)}
            </dl>
            {e.confidence < 0.65 && <div className="mt-3"><Alert kind="warn">Low-confidence fit — highlighted in the viewport. Review before export.</Alert></div>}
            {e.warnings?.map((w, i) => <div key={i} className="mt-1 text-[10px] text-amber-300/80">• {w}</div>)}
          </Section>

          <Section title="Properties">
            <div className="space-y-3">
              <Field label="Layer">
                <select value={e.layer} onChange={ev => onPatch(e.id, { layer: ev.target.value })} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200">
                  {model.layers.map(l => <option key={l} value={l}>{l}</option>)}
                </select>
              </Field>
              <Field label="Colour (true RGB)">
                <div className="flex items-center gap-2">
                  <input type="color" value={e.color} onChange={ev => onPatch(e.id, { color: ev.target.value })} className="h-8 w-10 cursor-pointer rounded border border-slate-700 bg-slate-950" />
                  <span className="font-mono text-[11px] text-slate-400">{e.color.toUpperCase()}</span>
                </div>
              </Field>
              {e.type === 'LINE' && <div className="grid grid-cols-2 gap-2">
                {(['start', 'end'] as const).map(k => <div key={k}><div className="mb-1 text-[10px] uppercase text-slate-500">{k}</div>{[0, 1].map(i => <input key={i} type="number" step="0.1" value={d[k]?.[i] ?? 0} onChange={ev => setPoint(k, i, Number(ev.target.value))} className="mb-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200" />)}</div>)}
              </div>}
              {(e.type === 'CIRCLE' || e.type === 'ARC' || e.type === 'ELLIPSE') && <div className="grid grid-cols-2 gap-2">
                <div><div className="mb-1 text-[10px] uppercase text-slate-500">center X / Y</div>{[0, 1].map(i => <input key={i} type="number" step="0.1" value={d.center?.[i] ?? 0} onChange={ev => setPoint('center', i, Number(ev.target.value))} className="mb-1 w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200" />)}</div>
                {e.type !== 'ELLIPSE' ? <Field label="Radius px"><input type="number" step="0.1" value={d.radius ?? 0} onChange={ev => onData(e.id, { ...d, radius: Number(ev.target.value) })} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200" /></Field> : <Field label="Minor/major ratio"><input type="number" step="0.01" min="0.01" max="1" value={d.ratio ?? 0.5} onChange={ev => onData(e.id, { ...d, ratio: Number(ev.target.value) })} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200" /></Field>}
                {e.type === 'ARC' && <><Field label="Start angle °"><input type="number" value={d.startAngle ?? 0} onChange={ev => onData(e.id, { ...d, startAngle: Number(ev.target.value) })} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200" /></Field><Field label="End angle °"><input type="number" value={d.endAngle ?? 0} onChange={ev => onData(e.id, { ...d, endAngle: Number(ev.target.value) })} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px] text-slate-200" /></Field></>}
              </div>}
              {(e.type === 'LWPOLYLINE' || e.type === 'HATCH') && <div className="text-[11px] text-slate-400">
                {e.type === 'LWPOLYLINE' ? `${d.vertices?.length || 0} vertices · ${d.closed ? 'closed' : 'open'}` : `${d.loops?.length || 0} loops · solid fill`}
                {e.type === 'LWPOLYLINE' && <label className="mt-2 flex items-center gap-2"><input type="checkbox" checked={Boolean(d.closed)} onChange={ev => onData(e.id, { ...d, closed: ev.target.checked })} className="accent-cyan-500" /> Closed boundary</label>}
              </div>}
            </div>
          </Section>

          <Section title="Operations">
            <div className="grid grid-cols-2 gap-2">
              <Button onClick={() => onAction('duplicate')}><Copy className="h-3.5 w-3.5" /> Duplicate</Button>
              <Button variant="danger" onClick={() => onAction('delete')}><Trash2 className="h-3.5 w-3.5" /> Delete</Button>
              <Button onClick={() => onAction('convert')}><WandSparkles className="h-3.5 w-3.5" /> Convert</Button>
              <Button onClick={() => onAction('merge')}><GitMerge className="h-3.5 w-3.5" /> Merge collinear</Button>
              <Button onClick={() => onAction('split')}><Scissors className="h-3.5 w-3.5" /> Split</Button>
              <Button onClick={() => onAction('join')} disabled={selectedIds.length !== 2}>Join ends</Button>
              <Button onClick={() => onAction('close')}>Close / open</Button>
              <Button onClick={() => onAction('align')}>Align to grid</Button>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <Field label="Rotate °"><input type="number" defaultValue={0} id="rot-val" className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px]" /></Field>
              <Field label="Scale ×"><input type="number" defaultValue={1} step="0.1" id="scale-val" className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1 text-[11px]" /></Field>
              <div className="flex items-end gap-1"><Button onClick={() => onAction('rotate', Number((document.getElementById('rot-val') as HTMLInputElement)?.value || 0))} title="Rotate"><RotateCw className="h-3.5 w-3.5" /></Button><Button onClick={() => onAction('scale', Number((document.getElementById('scale-val') as HTMLInputElement)?.value || 1))} title="Scale">S</Button><Button onClick={() => onAction('mirror')} title="Mirror X">M</Button></div>
            </div>
          </Section>
        </>
      )}
    </div>
  );
}
