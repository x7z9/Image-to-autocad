import { ArrowRight, Crop, Image as ImageIcon, RotateCcw, Sparkles } from 'lucide-react';
import type { Mode, Project, Quality, Settings } from '../lib/types';
import { PRESETS } from '../lib/presets';
import { Alert, Button, Field, Section, Slider, Toggle } from './Panel';

const MODES: Array<{ id: Mode; title: string; desc: string }> = [
  { id: 'centerline', title: 'Centreline', desc: 'One path per stroke. Technical lines, sketches, signatures.' },
  { id: 'boundary', title: 'Boundary', desc: 'Outer contours and holes. Logos, silhouettes, symbols.' },
  { id: 'color', title: 'Colour regions', desc: 'Segmented closed regions with real SOLID HATCH fills.' },
  { id: 'mixed', title: 'Mixed', desc: 'Per-region strategy with editable classification.' },
];

export default function SetupPanel({ project, mode, setMode, settings, patch, preview, quality, loading, error, onRun, onBack }: {
  project: Project;
  mode: Mode;
  setMode: (m: Mode) => void;
  settings: Settings;
  patch: (p: Partial<Settings>) => void;
  preview: string | null;
  quality: Quality | null;
  loading: boolean;
  error: string;
  onRun: () => void;
  onBack: () => void;
}) {
  const applyPreset = (key: keyof typeof PRESETS) => {
    const p = PRESETS[key];
    setMode(p.mode);
    patch(p.settings as Partial<Settings>);
  };

  return (
    <div className="mx-auto w-full max-w-[1500px] space-y-5 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-slate-100">Configure conversion</h1>
          <p className="mt-1 text-xs text-slate-400">{project.source_name} · {project.width}×{project.height} px · {(project.source_size / 1024).toFixed(0)} KB · SHA256 {project.checksum.slice(0, 12)}…</p>
        </div>
        <div className="flex gap-2">
          <Button onClick={onBack}>Replace image</Button>
          <Button variant="primary" onClick={onRun}><Sparkles className="h-4 w-4" /> Run conversion <ArrowRight className="h-4 w-4" /></Button>
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(360px,0.9fr)]">
        <div className="space-y-5">
          <Section title="1 · Conversion mode" subtitle="Choose what the pixels represent. This cannot be inferred reliably from every image.">
            <div className="grid gap-2 sm:grid-cols-2">
              {MODES.map(m => (
                <button key={m.id} onClick={() => setMode(m.id)} className={`rounded-lg border p-3 text-left transition ${mode === m.id ? 'border-cyan-400 bg-cyan-500/10 ring-1 ring-cyan-400/40' : 'border-slate-800 bg-slate-950/50 hover:border-slate-600'}`}>
                  <div className="text-xs font-semibold text-slate-100">{m.title}</div>
                  <div className="mt-1 text-[11px] leading-snug text-slate-400">{m.desc}</div>
                </button>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {Object.entries(PRESETS).map(([key, p]) => (
                <button key={key} onClick={() => applyPreset(key as keyof typeof PRESETS)} className="rounded-full border border-slate-700 bg-slate-800/60 px-3 py-1.5 text-[11px] text-slate-300 hover:border-cyan-500 hover:text-cyan-200">{p.label}</button>
              ))}
            </div>
          </Section>

          <Section title="2 · Preprocessing" subtitle="All operations are non-destructive and applied to a derived copy.">
            <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <Field label="Foreground polarity">
                <select value={settings.polarity} onChange={e => patch({ polarity: e.target.value as Settings['polarity'] })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200">
                  <option value="auto">Auto detect</option><option value="dark">Dark on light</option><option value="light">Light on dark</option>
                </select>
              </Field>
              <Field label="Threshold method">
                <select value={settings.thresholdMode} onChange={e => patch({ thresholdMode: e.target.value as Settings['thresholdMode'] })} className="w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200">
                  <option value="otsu">Otsu (automatic)</option><option value="global">Global</option><option value="adaptive">Adaptive</option><option value="edge">Edge magnitude</option><option value="none">None (colour mode)</option>
                </select>
              </Field>
              <Slider label="Brightness" value={settings.brightness} min={-100} max={100} onChange={v => patch({ brightness: v })} />
              <Slider label="Contrast" value={settings.contrast} min={0.2} max={3} step={0.05} onChange={v => patch({ contrast: v })} />
              <Slider label="Gamma" value={settings.gamma} min={0.2} max={3} step={0.05} onChange={v => patch({ gamma: v })} />
              <Slider label="Denoise (median)" value={settings.denoise} min={0} max={9} step={2} onChange={v => patch({ denoise: v })} hint="0 disables median filtering" />
              {settings.thresholdMode === 'global' && <Slider label="Global threshold" value={settings.threshold} min={0} max={255} onChange={v => patch({ threshold: v })} />}
              {settings.thresholdMode === 'adaptive' && <>
                <Slider label="Adaptive block" value={settings.adaptiveBlock} min={11} max={101} step={2} onChange={v => patch({ adaptiveBlock: v })} />
                <Slider label="Adaptive offset" value={settings.adaptiveC} min={0} max={30} onChange={v => patch({ adaptiveC: v })} />
              </>}
              <Slider label="Morphological open" value={settings.morphOpen} min={0} max={4} onChange={v => patch({ morphOpen: v })} />
              <Slider label="Morphological close" value={settings.morphClose} min={0} max={4} onChange={v => patch({ morphClose: v })} />
              <Slider label="Speckle removal (px²)" value={settings.speckle} min={1} max={60} onChange={v => patch({ speckle: v })} />
              <Slider label="Rotation" value={settings.rotateDeg} min={-180} max={180} onChange={v => patch({ rotateDeg: v })} suffix="°" />
            </div>
            <div className="mt-3 grid gap-x-6 sm:grid-cols-2">
              <Toggle label="Grayscale working copy" checked={settings.grayscale} onChange={v => patch({ grayscale: v })} hint="Disabled automatically for colour workflows" />
              <Toggle label="Invert" checked={settings.invert} onChange={v => patch({ invert: v })} />
              <Toggle label="Deskew (EXIF/rotation assist)" checked={settings.deskew} onChange={v => patch({ deskew: v })} />
              <Toggle label="Fill enclosed holes before tracing" checked={settings.fillHoles} onChange={v => patch({ fillHoles: v })} />
            </div>
            <div className="mt-4 rounded-lg border border-slate-800 bg-slate-950/60 p-3">
              <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400"><Crop className="h-3.5 w-3.5" /> Crop region (image pixels)</div>
              <div className="grid grid-cols-4 gap-2">
                {(['x', 'y', 'w', 'h'] as const).map(k => (
                  <Field key={k} label={k.toUpperCase()}>
                    <input type="number" min={0} value={settings.crop?.[k] ?? (k === 'w' ? project.width : k === 'h' ? project.height : 0)} onChange={e => {
                      const base = settings.crop || { x: 0, y: 0, w: project.width, h: project.height };
                      patch({ crop: { ...base, [k]: Number(e.target.value) } });
                    }} className="w-full rounded border border-slate-700 bg-slate-950 px-2 py-1.5 text-xs text-slate-200" />
                  </Field>
                ))}
              </div>
              <button onClick={() => patch({ crop: null })} className="mt-2 text-[11px] text-cyan-400 hover:underline">Use full image</button>
            </div>
          </Section>

          <Section title="3 · Recognition &amp; geometry fitting" subtitle="Weak fits fall back to tolerance-bounded polylines and are reported, never silently substituted.">
            <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <Slider label="Simplify tolerance" value={settings.simplify} min={0.2} max={12} step={0.2} onChange={v => patch({ simplify: v })} suffix=" px" />
              <Slider label="Min branch length" value={settings.minBranch} min={1} max={40} onChange={v => patch({ minBranch: v })} suffix=" px" />
              <Slider label="Gap bridge tolerance" value={settings.gapTolerance} min={0} max={30} onChange={v => patch({ gapTolerance: v })} suffix=" px" />
              <Slider label="Endpoint snap tolerance" value={settings.snapTolerance} min={0} max={15} onChange={v => patch({ snapTolerance: v })} suffix=" px" />
              <Slider label="Min region area" value={settings.minArea} min={1} max={2000} onChange={v => patch({ minArea: v })} suffix=" px²" />
              <Slider label="Max palette colours" value={settings.maxColors} min={2} max={48} onChange={v => patch({ maxColors: v })} />
              <Slider label="Colour tolerance (Lab)" value={settings.colorTolerance} min={2} max={60} onChange={v => patch({ colorTolerance: v })} />
            </div>
            <div className="mt-3 grid gap-x-6 sm:grid-cols-2">
              <Toggle label="Keep branches" checked={settings.keepBranches} onChange={v => patch({ keepBranches: v })} />
              <Toggle label="Detect circles" checked={settings.detectCircles} onChange={v => patch({ detectCircles: v })} />
              <Toggle label="Detect ellipses" checked={settings.detectEllipses} onChange={v => patch({ detectEllipses: v })} />
              <Toggle label="Fit splines to freeform paths" checked={settings.fitSplines} onChange={v => patch({ fitSplines: v })} />
              <Toggle label="Merge collinear segments" checked={settings.mergeCollinear} onChange={v => patch({ mergeCollinear: v })} />
              <Toggle label="Show region boundaries" checked={settings.showBoundaries} onChange={v => patch({ showBoundaries: v })} hint="Boundary entities stay zero-width and independently editable" />
            </div>
          </Section>
        </div>

        <div className="space-y-5 xl:sticky xl:top-4 xl:self-start">
          <Section title="Live preprocessing preview" subtitle="Derived binary view — the original is unchanged." right={loading ? <span className="text-[11px] text-cyan-300">Updating…</span> : null}>
            <div className="flex items-center justify-center overflow-hidden rounded-lg border border-slate-800 bg-slate-950 p-3">
              {preview ? <img src={`data:image/png;base64,${preview}`} alt="Processed binary preview" className="max-h-[420px] w-auto max-w-full object-contain" /> : <div className="flex h-56 items-center gap-2 text-xs text-slate-500"><ImageIcon className="h-4 w-4" /> {loading ? 'Processing preview…' : 'Preview unavailable'}</div>}
            </div>
            {error && <div className="mt-3"><Alert kind="error">{error}</Alert></div>}
          </Section>

          {quality && (
            <Section title="Image quality analysis" subtitle="Heuristic estimates, not guarantees.">
              <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                {[
                  ['Dimensions', `${quality.width}×${quality.height}`],
                  ['Format', quality.format],
                  ['Foreground', `${(quality.foregroundCoverage * 100).toFixed(1)}%`],
                  ['Contrast σ', quality.contrastEstimate.toFixed(1)],
                  ['Blur estimate', quality.blurEstimate.toFixed(1)],
                  ['Noise estimate', quality.noiseEstimate.toFixed(1)],
                  ['Components', String(quality.components)],
                  ['Polarity', quality.polarity],
                ].map(([k, v]) => <div key={k} className="flex justify-between gap-2 border-b border-slate-800/70 py-1"><dt className="text-slate-500">{k}</dt><dd className="font-mono text-slate-200">{v}</dd></div>)}
              </dl>
              {quality.warnings.length > 0 && <div className="mt-3 space-y-1">{quality.warnings.map((w, i) => <Alert key={i} kind="warn">{w}</Alert>)}</div>}
              <div className="mt-3 flex items-center gap-2 text-[10px] text-slate-500"><RotateCcw className="h-3 w-3" /> Reversible: source bytes preserved, checksum {quality.checksum.slice(0, 10)}…</div>
            </Section>
          )}
        </div>
      </div>
    </div>
  );
}
