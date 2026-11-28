import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft, ArrowRight, Boxes, CheckCircle2, CloudUpload, Download, Layers3,
  Loader2, MousePointer2, Move, Redo2, Save, Settings2, SlidersHorizontal,
  Spline, Square, Undo2, ZoomIn, Circle, CircleDot, PenTool, Ruler, Grid3X3,
  ScanLine, GitBranch, Eye, EyeOff, Info, Trash2, Magnet,
} from 'lucide-react';
import { api, getToken } from './lib/api';
import { DEFAULT_SETTINGS, DEFAULT_SCALE } from './lib/defaults';
import type { CadModel, Entity, ExportFile, Job, Mode, Project, Quality, Region, Report, Settings } from './lib/types';
import { clone, convertPolyline, deleteEntities, duplicateEntities, joinPolylines, mergeCollinear, mirrorEntities, moveEntities, moveVertex, rotateEntities, scaleEntities, splitPolyline, splitRegion, updateEntity } from './lib/editor';
import { dist, entityPoints, modelBounds, type Pt } from './lib/geom';
import UploadPanel from './components/UploadPanel';
import SetupPanel from './components/SetupPanel';
import ConvertPanel from './components/ConvertPanel';
import EditorToolbarTip from './components/EditorToolbarTip';
import Viewport, { type Tool, type View } from './components/Viewport';
import Inspector, { type EditorAction } from './components/Inspector';
import LayersPanel, { type RegionAction } from './components/LayersPanel';
import ExportPanel from './components/ExportPanel';
import { Alert, Button, Section } from './components/Panel';

const STEPS = [
  { label: 'Upload', icon: CloudUpload },
  { label: 'Configure', icon: SlidersHorizontal },
  { label: 'Convert', icon: Settings2 },
  { label: 'Edit', icon: PenTool },
  { label: 'Export', icon: Download },
];

const TOOLS: Array<{ id: Tool; label: string; icon: typeof MousePointer2; hint: string }> = [
  { id: 'select', label: 'Select / move', icon: MousePointer2, hint: 'Select, drag and edit vertices' },
  { id: 'pan', label: 'Pan', icon: Move, hint: 'Drag to pan (or hold Shift)' },
  { id: 'line', label: 'Line', icon: Square, hint: 'Click start and end' },
  { id: 'circle', label: 'Circle', icon: Circle, hint: 'Click centre, then radius point' },
  { id: 'arc', label: 'Arc', icon: CircleDot, hint: 'Click start, end, then through point' },
  { id: 'ellipse', label: 'Ellipse', icon: Circle, hint: 'Click centre, major endpoint, minor point' },
  { id: 'spline', label: 'Spline', icon: Spline, hint: 'Click points, double-click or Enter to finish' },
  { id: 'polyline', label: 'Polyline', icon: GitBranch, hint: 'Click points, double-click or Enter to finish' },
  { id: 'point', label: 'Point', icon: CircleDot, hint: 'Click to place a POINT entity' },
];

function computeTransform(scale: Settings['scale'], image: { width: number; height: number }) {
  const base = scale.knownDistance && scale.measuredPixels ? scale.knownDistance / scale.measuredPixels : 1;
  return {
    unit: scale.unit,
    unitCode: { unitless: 0, mm: 4, cm: 5, m: 6, inches: 1, feet: 2 }[scale.unit] ?? 0,
    calibrated: Boolean(scale.knownDistance && scale.measuredPixels),
    scaleX: base * scale.xFactor,
    scaleY: base * scale.yFactor,
    nonUniform: Math.abs(scale.xFactor - scale.yFactor) > 1e-6,
    knownDistance: scale.knownDistance,
    measuredPixels: scale.measuredPixels,
    origin: scale.origin,
    originPoint: scale.originPoint,
    yUp: scale.yUp,
    rotationDeg: scale.rotationDeg,
    mirrorX: scale.mirrorX,
    mirrorY: scale.mirrorY,
  };
}

export default function App() {
  const [step, setStep] = useState(0);
  const [project, setProject] = useState<Project | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [mode, setMode] = useState<Mode>('centerline');
  const [settings, setSettings] = useState<Settings>(clone(DEFAULT_SETTINGS));
  const [preview, setPreview] = useState<string | null>(null);
  const [quality, setQuality] = useState<Quality | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState('');
  const [job, setJob] = useState<Job | null>(null);
  const [jobError, setJobError] = useState('');
  const [model, setModel] = useState<CadModel | null>(null);
  const modelRef = useRef<CadModel | null>(null);
  const [past, setPast] = useState<CadModel[]>([]);
  const [future, setFuture] = useState<CadModel[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [tool, setTool] = useState<Tool>('select');
  const [draft, setDraft] = useState<Pt[]>([]);
  const [view, setView] = useState<View>({ x: 0, y: 0, w: 1000, h: 700 });
  const [opacity, setOpacity] = useState(0.55);
  const [showImage, setShowImage] = useState(true);
  const [showVectors, setShowVectors] = useState(true);
  const [sideBySide, setSideBySide] = useState(false);
  const [visibleLayers, setVisibleLayers] = useState<Record<string, boolean>>({});
  const [showFills, setShowFills] = useState(true);
  const [showBoundaries, setShowBoundaries] = useState(true);
  const [showConfidence, setShowConfidence] = useState(true);
  const [grid, setGrid] = useState(false);
  const [snap, setSnap] = useState(false);
  const [cursor, setCursor] = useState<Pt>([0, 0]);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const [message, setMessage] = useState('');
  const [calibrationPoints, setCalibrationPoints] = useState<Pt[]>([]);
  const [filename, setFilename] = useState('drawing');
  const [includeSource, setIncludeSource] = useState(false);
  const [exports, setExports] = useState<ExportFile[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  const [dwg, setDwg] = useState<{ enabled: boolean; reason: string; guidance: string } | null>(null);
  const [globalError, setGlobalError] = useState('');
  const dragSnapshot = useRef<CadModel | null>(null);

  useEffect(() => { modelRef.current = model; }, [model]);

  useEffect(() => {
    api.projects().then(setProjects).catch(() => {});
    api.dwgStatus().then(setDwg).catch(() => {});
  }, []);

  useEffect(() => {
    if (!project) { setImageUrl(null); return; }
    let url = '';
    api.source(project.id).then(u => { url = u; setImageUrl(u); }).catch(() => setImageUrl(null));
    return () => { if (url) URL.revokeObjectURL(url); };
  }, [project?.id]);

  useEffect(() => {
    if (!unsaved) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [unsaved]);

  useEffect(() => {
    if (step !== 1 || !project) return;
    setPreviewLoading(true); setPreviewError('');
    const timer = setTimeout(() => {
      api.preview(project.id, mode, settings).then(r => { setPreview(r.preview); setQuality(r.quality); })
        .catch(e => setPreviewError(e instanceof Error ? e.message : 'Preview failed'))
        .finally(() => setPreviewLoading(false));
    }, 320);
    return () => clearTimeout(timer);
  }, [step, project?.id, mode, JSON.stringify(settings)]);

  useEffect(() => {
    if (!job || (job.status !== 'queued' && job.status !== 'running')) return;
    const timer = setInterval(async () => {
      try {
        const next = await api.step(job.id);
        setJob(next);
        if (next.status === 'done' && next.result.model) {
          modelRef.current = next.result.model;
          setModel(next.result.model);
          setPast([]); setFuture([]);
          setFilename(project?.name || 'drawing');
        }
      } catch (e) {
        setJobError(e instanceof Error ? e.message : 'Processing failed');
        clearInterval(timer);
      }
    }, 420);
    return () => clearInterval(timer);
  }, [job?.id, job?.status, project?.name]);

  function openProject(p: Project) {
    setProject(p);
    setMode('centerline');
    setSettings({ ...clone(DEFAULT_SETTINGS), ...(p.settings || {}) });
    setModel(p.model || null);
    modelRef.current = p.model || null;
    setPast([]); setFuture([]); setSelected([]); setJob(null); setReport(null); setExports([]);
    setUnsaved(false); setStep(1);
    if (p.model) setView(fitView(p.model));
    api.exports(p.id).then(setExports).catch(() => {});
  }

  function fitView(m: CadModel): View {
    const b = modelBounds(m);
    const w = Math.max(40, b.maxX - b.minX + 40);
    const h = Math.max(40, b.maxY - b.minY + 40);
    const aspect = w / h;
    return aspect > 1.4 ? { x: b.minX - 20, y: b.minY - (w / 1.4 - h) / 2 - 20, w, h: w / 1.4 } : { x: b.minX - 20, y: b.minY - 20, w: h * aspect, h };
  }

  const push = useCallback((next: CadModel) => {
    if (!modelRef.current) return;
    setPast(p => [...p.slice(-49), modelRef.current!]);
    setFuture([]);
    modelRef.current = next; setModel(next); setUnsaved(true);
  }, []);

  function undo() {
    if (!past.length || !modelRef.current) return;
    const prev = past[past.length - 1];
    setPast(p => p.slice(0, -1)); setFuture(f => [modelRef.current!, ...f]);
    modelRef.current = prev; setModel(prev); setUnsaved(true);
  }
  function redo() {
    if (!future.length || !modelRef.current) return;
    const next = future[0];
    setFuture(f => f.slice(1)); setPast(p => [...p, modelRef.current!]);
    modelRef.current = next; setModel(next); setUnsaved(true);
  }

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      if (step === 3 && (e.key === 'Delete' || e.key === 'Backspace') && selected.length) { e.preventDefault(); push(deleteEntities(modelRef.current!, selected)); setSelected([]); }
      if (e.key === 'Enter' && draft.length) finishDraft();
      if (e.key === 'Escape') { setDraft([]); setTool('select'); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  });

  function finishDraft() {
    const m = modelRef.current;
    if (!m || draft.length < 2) { setDraft([]); return; }
    const id = `manual-${Date.now().toString(36)}`;
    let e: Entity;
    if (tool === 'line' && draft.length >= 2) {
      e = { id, type: 'LINE', layer: 'CAD_CENTERLINES', color: '#1d4ed8', source: 'manual trace', fitMethod: 'manual', confidence: 1, residual: 0, tolerance: 0, pointCount: 2, warnings: [], data: { start: draft[0], end: draft[1] } };
    } else if (tool === 'polyline') {
      e = { id, type: 'LWPOLYLINE', layer: 'CAD_OUTLINES', color: '#1f2937', source: 'manual trace', fitMethod: 'manual', confidence: 1, residual: 0, tolerance: 0, pointCount: draft.length, warnings: [], data: { vertices: draft, closed: false } };
    } else if (tool === 'spline') {
      e = { id, type: 'SPLINE', layer: 'CAD_CURVES', color: '#1d4ed8', source: 'manual trace', fitMethod: 'manual', confidence: 1, residual: 0, tolerance: 0, pointCount: draft.length, warnings: [], data: { controlPoints: draft, degree: 3, closed: false } };
    } else { setDraft([]); return; }
    push({ ...m, entities: [...m.entities, e] });
    setSelected([id]); setDraft([]);
  }

  function handlePoint(p: Pt, finished?: boolean) {
    if (step === 4) { setCalibrationPoints(prev => prev.length >= 2 ? [p] : [...prev, p]); return; }
    if (tool === 'line') {
      if (draft.length === 0) setDraft([p]);
      else { const m = modelRef.current!; const id = `manual-${Date.now().toString(36)}`;
        push({ ...m, entities: [...m.entities, { id, type: 'LINE', layer: 'CAD_CENTERLINES', color: '#1d4ed8', source: 'manual trace', fitMethod: 'manual', confidence: 1, residual: 0, tolerance: 0, pointCount: 2, warnings: [], data: { start: draft[0], end: p } }] });
        setDraft([]); setSelected([id]); }
      return;
    }
    if (tool === 'point') {
      const m = modelRef.current!; const id = `manual-${Date.now().toString(36)}`;
      push({ ...m, entities: [...m.entities, { id, type: 'POINT', layer: 'CAD_CENTERLINES', color: '#1d4ed8', source: 'manual trace', fitMethod: 'manual', confidence: 1, residual: 0, tolerance: 0, pointCount: 1, warnings: [], data: { point: p } }] });
      setSelected([id]); return;
    }
    if (tool === 'circle') {
      if (!draft.length) setDraft([p]);
      else { const r = dist(draft[0], p); if (r < 0.5) return; const m = modelRef.current!; const id = `manual-${Date.now().toString(36)}`;
        push({ ...m, entities: [...m.entities, { id, type: 'CIRCLE', layer: 'CAD_CURVES', color: '#1d4ed8', source: 'manual trace', fitMethod: 'manual', confidence: 1, residual: 0, tolerance: 0, pointCount: 2, warnings: [], data: { center: draft[0], radius: Number(r.toFixed(2)) } }] });
        setDraft([]); setSelected([id]); }
      return;
    }
    if (tool === 'arc') {
      if (draft.length < 2) setDraft([...draft, p]);
      else {
        const [a, b] = draft;
        const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2;
        const r = dist(a, b) / 2;
        const startAngle = Math.atan2(a[1] - cy, a[0] - cx) * 180 / Math.PI;
        const endAngle = Math.atan2(b[1] - cy, b[0] - cx) * 180 / Math.PI;
        const m = modelRef.current!; const id = `manual-${Date.now().toString(36)}`;
        push({ ...m, entities: [...m.entities, { id, type: 'ARC', layer: 'CAD_CURVES', color: '#1d4ed8', source: 'manual trace', fitMethod: 'manual-three-point', confidence: 0.95, residual: 0, tolerance: 0, pointCount: 3, warnings: [], data: { center: [cx, cy], radius: Number(r.toFixed(2)), startAngle: Number(startAngle.toFixed(2)), endAngle: Number(endAngle.toFixed(2)) } }] });
        setDraft([]); setSelected([id]);
      }
      return;
    }
    if (tool === 'ellipse') {
      if (draft.length < 2) setDraft([...draft, p]);
      else {
        const [c, major] = draft;
        const a = Math.max(1, dist(c, major));
        const minor = Math.max(1, Math.abs(p[1] - c[1]));
        const m = modelRef.current!; const id = `manual-${Date.now().toString(36)}`;
        push({ ...m, entities: [...m.entities, { id, type: 'ELLIPSE', layer: 'CAD_CURVES', color: '#1d4ed8', source: 'manual trace', fitMethod: 'manual', confidence: 0.95, residual: 0, tolerance: 0, pointCount: 3, warnings: [], data: { center: c, majorEnd: major, ratio: Number(Math.min(1, minor / Math.max(1, a)).toFixed(3)), startParam: 0, endParam: Math.PI * 2 } }] });
        setDraft([]); setSelected([id]);
      }
      return;
    }
    if (tool === 'polyline' || tool === 'spline') { if (finished) finishDraft(); else setDraft(prev => [...prev, p]); }
  }

  function handleEditorAction(action: EditorAction, value?: number) {
    const m = modelRef.current;
    if (!m || !selected.length) return;
    setMessage('');
    switch (action) {
      case 'delete': push(deleteEntities(m, selected)); setSelected([]); break;
      case 'duplicate': push(duplicateEntities(m, selected)); break;
      case 'merge': push(mergeCollinear(m, selected[0])); setMessage('Collinear vertices merged where detected.'); break;
      case 'split': { const next = splitPolyline(m, selected[0]); if (next !== m) { push(next); setMessage('Polyline split into two editable entities.'); } break; }
      case 'join': { const next = joinPolylines(m, selected); if (next !== m) { push(next); setSelected([]); setMessage('Polylines joined at matching endpoints.'); } else setMessage('Endpoints are not within snap tolerance.'); break; }
      case 'convert': { const r = convertPolyline(m, selected[0]); if (r.model !== m) push(r.model); setMessage(r.message); break; }
      case 'rotate': push(rotateEntities(m, selected, value || 0)); break;
      case 'scale': push(scaleEntities(m, selected, value || 1)); break;
      case 'mirror': push(mirrorEntities(m, selected, 'x')); break;
      case 'close': {
        const e = m.entities.find(x => x.id === selected[0]);
        if (e && (e.type === 'LWPOLYLINE' || e.type === 'SPLINE')) push(updateEntity(m, e.id, { data: { ...e.data, closed: !(e.data as any).closed } }));
        break;
      }
      case 'align': {
        const next = clone(m);
        for (const ent of next.entities.filter(x => selected.includes(x.id))) {
          const d = ent.data as any;
          const snapPt = (p: [number, number]): [number, number] => [Math.round(p[0] / 10) * 10, Math.round(p[1] / 10) * 10];
          if (ent.type === 'LINE') { d.start = snapPt(d.start); d.end = snapPt(d.end); }
          else if (ent.type === 'POINT') d.point = snapPt(d.point);
          else if (['CIRCLE', 'ARC', 'ELLIPSE'].includes(ent.type)) { d.center = snapPt(d.center); if (d.majorEnd) d.majorEnd = snapPt(d.majorEnd); }
          else if (ent.type === 'LWPOLYLINE' || ent.type === 'SPLINE') d[ent.type === 'SPLINE' ? 'controlPoints' : 'vertices'] = d[ent.type === 'SPLINE' ? 'controlPoints' : 'vertices'].map(snapPt);
          else if (ent.type === 'HATCH') d.loops = d.loops.map((l: [number, number][]) => l.map(snapPt));
        }
        push(next); setMessage('Selected geometry aligned to 10 px grid.');
        break;
      }
    }
  }

  function handleRegionAction(a: RegionAction) {
    const m = modelRef.current;
    if (!m) return;
    const next = clone(m);
    const region = next.regions.find(r => String(r.id) === String(a.id));
    if (!region) return;
    const hatch = next.entities.find(e => e.type === 'HATCH' && (e.id === `hatch-${a.id}` || String(e.source).includes(`region:${a.id}`)));
    const boundary = next.entities.find(e => e.type === 'LWPOLYLINE' && e.layer === 'CAD_REGION_BOUNDARIES' && String(e.source).includes(`region:${a.id}`));
    if (a.type === 'strategy' || a.type === 'ignore') {
      const strategy = a.type === 'ignore' ? 'ignore' : (a.value as Region['strategy']);
      region.strategy = strategy;
      if (strategy === 'ignore') {
        next.entities = next.entities.filter(e => e.id !== hatch?.id && e.id !== boundary?.id);
      } else if (strategy === 'boundary') {
        next.entities = next.entities.filter(e => e.id !== hatch?.id);
      } else if (strategy === 'solid' && !hatch && boundary) {
        const loops = [(boundary.data as any).vertices as [number, number][]];
        next.entities.push({ id: `hatch-${a.id}`, type: 'HATCH', layer: 'CAD_COLOR_FILLS', color: region.hex || '#ffffff', source: `region:${a.id}`, fitMethod: 'editor-region-restore', confidence: region.confidence || 0.9, residual: 0, tolerance: 0, pointCount: loops[0].length, warnings: [], data: { loops } });
      }
    } else if (a.type === 'color' && a.value) {
      region.hex = a.value;
      if (hatch) hatch.color = a.value;
      if (boundary) boundary.color = '#333333';
    } else if (a.type === 'merge') {
      const index = next.regions.findIndex(r => String(r.id) === String(a.id));
      const other = next.regions[index + 1];
      if (other) { other.hex = region.hex; const oh = next.entities.find(e => e.type === 'HATCH' && String(e.source).includes(`region:${other.id}`)); if (oh) oh.color = region.hex || '#ffffff'; }
    } else if (a.type === 'split') {
      const split = splitRegion(next, a.id);
      if (split !== next) { push(split); setMessage('Region split into two independently editable fills.'); return; }
      setMessage('Region is too small to split safely.'); return;
    }
    push(next);
  }

  function patchScale(p: Partial<Settings['scale']>) {
    const scale = { ...settings.scale, ...p };
    if (p.measuredPixels !== undefined || p.knownDistance !== undefined) {
      if (p.measuredPixels !== undefined) scale.measuredPixels = p.measuredPixels;
      else if (scale.measuredPixels === null && calibrationPoints.length === 2) scale.measuredPixels = Number(dist(calibrationPoints[0], calibrationPoints[1]).toFixed(3));
      scale.calibrated = Boolean(scale.knownDistance && scale.measuredPixels);
    }
    setSettings(s => ({ ...s, scale }));
    if (model) {
      const next = { ...model, settings: { ...model.settings, scale }, transform: computeTransform(scale, model.image) as CadModel['transform'] };
      modelRef.current = next; setModel(next); setUnsaved(true);
    }
  }

  function handleCalibration(p: Pt) {
    setCalibrationPoints(prev => {
      const next = prev.length >= 2 ? [p] : [...prev, p];
      if (next.length === 2) {
        const d = dist(next[0], next[1]);
        patchScale({ measuredPixels: Number(d.toFixed(3)) });
      }
      return next;
    });
  }

  async function save() {
    if (!project || !model) return;
    try { await api.saveModel(project.id, model); setUnsaved(false); setMessage('Model version saved to the project.'); }
    catch (e) { setGlobalError(e instanceof Error ? e.message : 'Save failed'); }
  }

  async function runExport() {
    if (!project || !model) return;
    setExporting(true); setExportError('');
    try {
      const r = await api.createExport(project.id, model, filename, includeSource);
      setExports(r.files); setReport(r.report);
      api.exports(project.id).then(setExports).catch(() => {});
    } catch (e) { setExportError(e instanceof Error ? e.message : 'Export failed'); }
    finally { setExporting(false); }
  }

  async function deleteProject(id: string) {
    try { await api.deleteProject(id); setProjects(p => p.filter(x => x.id !== id)); if (project?.id === id) { setProject(null); setStep(0); } }
    catch (e) { setGlobalError(e instanceof Error ? e.message : 'Delete failed'); }
  }

  const measuredPixels = calibrationPoints.length === 2 ? dist(calibrationPoints[0], calibrationPoints[1]) : settings.scale.measuredPixels;
  const lowConfidence = model?.entities.filter(e => e.confidence < 0.65).length || 0;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200">
      <header className="sticky top-0 z-30 border-b border-slate-800 bg-slate-950/95 backdrop-blur">
        <div className="flex h-14 items-center gap-4 px-3 sm:px-5">
          <button onClick={() => setStep(0)} className="flex shrink-0 items-center gap-2.5">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 text-slate-950"><Boxes className="h-5 w-5" strokeWidth={2.2} /></span>
            <span className="hidden text-left sm:block"><span className="block text-xs font-bold tracking-[0.14em] text-slate-100">IMAGE → CAD</span><span className="block text-[9px] uppercase tracking-[0.28em] text-cyan-400/80">Studio</span></span>
          </button>
          <nav className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto">
            {STEPS.map((s, i) => {
              const Icon = s.icon;
              const enabled = i === 0 || Boolean(project) || (i <= 1 && Boolean(project));
              return (
                <button key={s.label} disabled={!enabled} onClick={() => { if (i <= 1 || model || job) setStep(i); }} className={`flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition ${step === i ? 'bg-cyan-500/15 text-cyan-300 ring-1 ring-cyan-500/30' : enabled ? 'text-slate-400 hover:bg-slate-800 hover:text-slate-200' : 'text-slate-700'}`}>
                  <Icon className="h-3.5 w-3.5" /><span className="hidden md:inline">{s.label}</span>
                </button>
              );
            })}
          </nav>
          {project && <div className="hidden min-w-0 items-center gap-2 lg:flex"><span className="max-w-[180px] truncate text-[11px] text-slate-400">{project.name}</span>{unsaved && <span className="rounded bg-amber-950/70 px-1.5 py-0.5 text-[9px] text-amber-300">UNSAVED</span>}</div>}
          {model && <Button onClick={save} title="Save model version"><Save className="h-3.5 w-3.5" /><span className="hidden sm:inline">Save</span></Button>}
          {model && <Button variant="primary" onClick={() => setStep(4)}><Download className="h-3.5 w-3.5" /><span className="hidden sm:inline">Export</span></Button>}
        </div>
      </header>

      {globalError && <div className="mx-4 mt-3"><Alert kind="error">{globalError}<button className="ml-3 underline" onClick={() => setGlobalError('')}>dismiss</button></Alert></div>}

      <main className="pb-16">
        {step === 0 && <UploadPanel projects={projects} onOpen={openProject} onDelete={deleteProject} onProject={p => openProject(p)} />}

        {step === 1 && project && <SetupPanel project={project} mode={mode} setMode={m => { setMode(m); setSettings(s => ({ ...s, grayscale: m === 'color' || m === 'mixed' ? false : s.grayscale, thresholdMode: m === 'color' ? 'none' : s.thresholdMode === 'none' ? 'otsu' : s.thresholdMode })); }} settings={settings} patch={p => setSettings(s => ({ ...s, ...p }))} preview={preview} quality={quality} loading={previewLoading} error={previewError} onBack={() => setStep(0)} onRun={async () => {
          try { setJobError(''); const j = await api.createJob(project.id, mode, settings); setJob(j); setStep(2); }
          catch (e) { setGlobalError(e instanceof Error ? e.message : 'Could not start conversion'); }
        }} />}

        {step === 2 && <ConvertPanel job={job} error={jobError} onCancel={async () => { if (!job) return; try { setJob(await api.cancelJob(job.id)); } catch (e) { setJobError(e instanceof Error ? e.message : 'Cancel failed'); } }} onRetry={async () => { if (!job) return; try { setJob(await api.retryJob(job.id)); } catch (e) { setJobError(e instanceof Error ? e.message : 'Retry failed'); } }} onOpenEditor={() => { if (model) { setView(fitView(model)); setStep(3); } }} />}

        {step === 3 && model && (
          <div className="flex h-[calc(100vh-3.5rem)] min-h-[600px] flex-col">
            <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-800 bg-slate-900/60 px-3 py-2">
              {TOOLS.map(t => { const Icon = t.icon; return <button key={t.id} title={t.hint} onClick={() => { setTool(t.id); setDraft([]); }} className={`flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] ${tool === t.id ? 'bg-cyan-500/20 text-cyan-300 ring-1 ring-cyan-500/40' : 'text-slate-400 hover:bg-slate-800 hover:text-slate-200'}`}><Icon className="h-3.5 w-3.5" /><span className="hidden xl:inline">{t.label}</span></button>; })}
              <span className="mx-1 h-5 w-px bg-slate-700" />
              <button title="Undo (Ctrl+Z)" onClick={undo} disabled={!past.length} className="rounded p-1.5 text-slate-400 hover:bg-slate-800 disabled:opacity-30"><Undo2 className="h-4 w-4" /></button>
              <button title="Redo (Ctrl+Y)" onClick={redo} disabled={!future.length} className="rounded p-1.5 text-slate-400 hover:bg-slate-800 disabled:opacity-30"><Redo2 className="h-4 w-4" /></button>
              <span className="mx-1 h-5 w-px bg-slate-700" />
              <button title="Fit to drawing" onClick={() => setView(fitView(model))} className="rounded p-1.5 text-slate-400 hover:bg-slate-800"><ZoomIn className="h-4 w-4" /></button>
              <button title="Toggle grid" onClick={() => setGrid(!grid)} className={`rounded p-1.5 ${grid ? 'text-cyan-300' : 'text-slate-400'} hover:bg-slate-800`}><Grid3X3 className="h-4 w-4" /></button>
              <button title="Toggle snap" onClick={() => setSnap(!snap)} className={`rounded p-1.5 ${snap ? 'text-cyan-300' : 'text-slate-400'} hover:bg-slate-800`}><Magnet className="h-4 w-4" /></button>
              <button title="Side-by-side comparison" onClick={() => setSideBySide(!sideBySide)} className={`rounded px-2 py-1.5 text-[11px] ${sideBySide ? 'bg-cyan-500/20 text-cyan-300' : 'text-slate-400 hover:bg-slate-800'}`}>Split view</button>
              <div className="ml-auto flex items-center gap-3">
                <label className="flex items-center gap-1.5 text-[10px] text-slate-400"><input type="checkbox" checked={showImage} onChange={e => setShowImage(e.target.checked)} className="accent-cyan-500" /> Image</label>
                <label className="flex items-center gap-1.5 text-[10px] text-slate-400"><input type="checkbox" checked={showVectors} onChange={e => setShowVectors(e.target.checked)} className="accent-cyan-500" /> Vectors</label>
                <label className="flex items-center gap-1.5 text-[10px] text-slate-400"><input type="checkbox" checked={showConfidence} onChange={e => setShowConfidence(e.target.checked)} className="accent-cyan-500" /> Low confidence</label>
                <input type="range" min={0} max={100} value={Math.round(opacity * 100)} onChange={e => setOpacity(Number(e.target.value) / 100)} className="w-20 accent-cyan-400" title="Image opacity" />
              </div>
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)_300px]">
              <aside className="hidden min-h-0 overflow-y-auto border-r border-slate-800 bg-slate-900/40 p-3 lg:block"><LayersPanel model={model} visible={visibleLayers} setVisible={setVisibleLayers} onRegionAction={handleRegionAction} /></aside>
              <div className="relative min-h-[420px] border-b border-slate-800 lg:border-b-0">
                <Viewport model={model} imageUrl={imageUrl} tool={tool} selectedIds={selected} onSelect={setSelected} onPoint={handlePoint}
                  onMove={(ids, dx, dy) => { if (!dragSnapshot.current) dragSnapshot.current = modelRef.current; const next = moveEntities(modelRef.current!, ids, dx, dy); modelRef.current = next; setModel(next); }}
                  onVertexMove={(id, i, p) => { if (!dragSnapshot.current) dragSnapshot.current = modelRef.current; const next = moveVertex(modelRef.current!, id, i, p); modelRef.current = next; setModel(next); }}
                  onCommit={() => { if (dragSnapshot.current) { const snap = dragSnapshot.current; dragSnapshot.current = null; setPast(p => [...p, snap]); setFuture([]); setUnsaved(true); } }}
                  view={view} setView={setView} opacity={opacity} showImage={showImage} showVectors={showVectors} sideBySide={sideBySide}
                  layers={visibleLayers} showFills={showFills} showBoundaries={showBoundaries} showConfidence={showConfidence} grid={grid} snap={snap}
                  draft={draft} calibrationPoints={[]} onCursor={setCursor} />
                <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-slate-950/85 px-2 py-1 font-mono text-[10px] text-cyan-300">{cursor[0].toFixed(1)}, {cursor[1].toFixed(1)} px · zoom {(1000 / view.w).toFixed(2)}×</div>
                {lowConfidence > 0 && <div className="pointer-events-none absolute right-2 top-2 rounded bg-rose-950/80 px-2 py-1 text-[10px] text-rose-200">{lowConfidence} low-confidence entit{lowConfidence === 1 ? 'y' : 'ies'}</div>}
                <EditorToolbarTip tool={tool} draft={draft} />
              </div>
              <aside className="min-h-0 overflow-y-auto border-l border-slate-800 bg-slate-900/40 p-3"><Inspector model={model} selectedIds={selected} onPatch={(id, patch) => push(updateEntity(modelRef.current!, id, patch))} onData={(id, data) => push(updateEntity(modelRef.current!, id, { data }))} onAction={handleEditorAction} message={message} /></aside>
            </div>
            <div className="flex flex-wrap items-center gap-4 border-t border-slate-800 bg-slate-900/60 px-3 py-2 text-[10px] text-slate-500">
              <span>{model.entities.length} entities</span><span>{model.regions.length} regions</span>
              <span>{model.transform.calibrated ? `${model.transform.unit} calibrated` : 'uncalibrated pixels'}</span>
              <span className="flex items-center gap-1"><Eye className="h-3 w-3" /> zoom/pan with wheel + Shift-drag</span>
              <button onClick={() => setShowFills(!showFills)} className="flex items-center gap-1 hover:text-cyan-300">{showFills ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />} fills</button>
              <button onClick={() => setShowBoundaries(!showBoundaries)} className="flex items-center gap-1 hover:text-cyan-300">{showBoundaries ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />} boundaries</button>
              <button onClick={() => setStep(4)} className="ml-auto flex items-center gap-1 text-cyan-400 hover:underline"><ArrowRight className="h-3 w-3" /> Export</button>
            </div>
          </div>
        )}

        {step === 4 && model && project && <ExportPanel model={model} settings={settings} patchScale={patchScale} filename={filename} setFilename={setFilename} includeSource={includeSource} setIncludeSource={setIncludeSource} onExport={runExport} exporting={exporting} exports={exports} report={report} error={exportError} dwg={dwg} imageUrl={imageUrl} view={view} setView={setView} calibrationPoints={calibrationPoints} onCalibration={handleCalibration} measuredPixels={measuredPixels} />}

        {!model && step > 2 && <div className="p-8 text-center"><Alert kind="info">No model is available yet. <button className="underline" onClick={() => setStep(1)}>Configure a conversion</button>.</Alert></div>}
      </main>

      <footer className="fixed bottom-0 z-20 flex w-full items-center justify-between border-t border-slate-800 bg-slate-950/95 px-4 py-1.5 text-[10px] text-slate-600">
        <span>Zero-width CAD geometry · private self-hosted processing · no fabricated scale or accuracy</span>
        <span className="flex items-center gap-2"><CheckCircle2 className="h-3 w-3 text-emerald-600" /> DXF 2013 · SOLID HATCH · true RGB</span>
      </footer>
    </div>
  );
}
