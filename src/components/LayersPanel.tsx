import { Eye, EyeOff } from 'lucide-react';
import type { CadModel, Region } from '../lib/types';
import { Button, Field, Section } from './Panel';

export type RegionAction = { type: 'strategy' | 'color' | 'ignore' | 'merge' | 'split'; id: string | number; value?: string };

export default function LayersPanel({ model, visible, setVisible, onRegionAction }: {
  model: CadModel;
  visible: Record<string, boolean>;
  setVisible: (v: Record<string, boolean>) => void;
  onRegionAction: (a: RegionAction) => void;
}) {
  const counts = model.layers.map(l => ({ name: l, count: model.entities.filter(e => e.layer === l).length }));
  return (
    <div className="space-y-3 overflow-y-auto">
      <Section title="Layers" subtitle="Zero-width CAD geometry only">
        <div className="space-y-1">
          {counts.map(({ name, count }) => (
            <button key={name} onClick={() => setVisible({ ...visible, [name]: visible[name] === false })} className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[11px] hover:bg-slate-800/70">
              {visible[name] === false ? <EyeOff className="h-3.5 w-3.5 text-slate-600" /> : <Eye className="h-3.5 w-3.5 text-cyan-400" />}
              <span className={`flex-1 font-mono ${visible[name] === false ? 'text-slate-600' : 'text-slate-300'}`}>{name}</span>
              <span className="font-mono text-slate-500">{count}</span>
            </button>
          ))}
        </div>
      </Section>

      {model.regions.length > 0 && (
        <Section title="Regions &amp; palette" subtitle="Reclassify, recolour, merge or split before export">
          <div className="space-y-2">
            {model.regions.map((r: Region) => (
              <div key={String(r.id)} className="rounded-lg border border-slate-800 bg-slate-950/60 p-2.5">
                <div className="flex items-center gap-2">
                  <input type="color" value={r.hex || '#ffffff'} onChange={ev => onRegionAction({ type: 'color', id: r.id, value: ev.target.value })} className="h-7 w-8 cursor-pointer rounded border border-slate-700 bg-transparent" />
                  <span className="flex-1 font-mono text-[10px] text-slate-300">#{String(r.id).slice(0, 14)}</span>
                  <span className="font-mono text-[10px] text-slate-500">{Math.round(r.area || 0)} px²</span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Field label="Strategy">
                    <select value={r.strategy || 'solid'} onChange={ev => onRegionAction({ type: 'strategy', id: r.id, value: ev.target.value })} className="w-full rounded border border-slate-700 bg-slate-950 px-1.5 py-1 text-[10px] text-slate-200">
                      <option value="solid">Solid region</option><option value="boundary">Boundary only</option><option value="centerline">Centreline</option><option value="manual">Manual trace</option><option value="ignore">Ignore</option>
                    </select>
                  </Field>
                  <div className="flex items-end gap-1">
                    <Button onClick={() => onRegionAction({ type: 'split', id: r.id })} title="Split region">Split</Button>
                    <Button variant="danger" onClick={() => onRegionAction({ type: 'ignore', id: r.id })} title="Ignore region">×</Button>
                  </div>
                </div>
                {r.confidence !== undefined && <div className="mt-1.5 text-[10px] text-slate-500">Confidence {(r.confidence * 100).toFixed(0)}% · {r.holes || 0} hole(s)</div>}
              </div>
            ))}
          </div>
          {model.regions.length > 1 && <p className="mt-2 text-[10px] text-slate-500">Use “Merge with next” in the region action menu to combine adjacent palette colours.</p>}
        </Section>
      )}

      {model.removedRegions.length > 0 && (
        <Section title="Removed small regions" subtitle="Filtered by minimum area; undo restores the previous model version.">
          {model.removedRegions.slice(0, 12).map((r, i) => <div key={i} className="font-mono text-[10px] text-amber-300/70">region {String(r.id)} · {String(r.area)} px² · {String(r.hex)}</div>)}
        </Section>
      )}
    </div>
  );
}
