import { useRef, useState } from 'react';
import type { PointerEvent as RP, WheelEvent as RW } from 'react';
import type { CadModel, Entity } from '../lib/types';
import { dist, entityDistance, pointInPolygon, type Pt } from '../lib/geom';

export interface View { x: number; y: number; w: number; h: number }
export type Tool = 'select' | 'pan' | 'line' | 'circle' | 'arc' | 'ellipse' | 'spline' | 'polyline' | 'point' | 'calibrate';

interface Props {
  model: CadModel;
  imageUrl: string | null;
  tool: Tool;
  selectedIds: string[];
  onSelect: (ids: string[]) => void;
  onPoint: (p: Pt, finished?: boolean) => void;
  onMove: (ids: string[], dx: number, dy: number) => void;
  onVertexMove: (id: string, index: number, p: Pt) => void;
  onCommit: () => void;
  view: View;
  setView: (v: View) => void;
  opacity: number;
  showImage: boolean;
  showVectors: boolean;
  sideBySide: boolean;
  layers: Record<string, boolean>;
  showFills: boolean;
  showBoundaries: boolean;
  showConfidence: boolean;
  grid: boolean;
  snap: boolean;
  draft: Pt[];
  calibrationPoints: Pt[];
  onCursor: (p: Pt) => void;
  compact?: boolean;
}

function arcPath(e: Entity): string {
  const d = e.data as any;
  const a = d.startAngle * Math.PI / 180, b = d.endAngle * Math.PI / 180;
  const x1 = d.center[0] + d.radius * Math.cos(a), y1 = d.center[1] + d.radius * Math.sin(a);
  const x2 = d.center[0] + d.radius * Math.cos(b), y2 = d.center[1] + d.radius * Math.sin(b);
  const large = ((d.endAngle - d.startAngle + 360) % 360) > 180 ? 1 : 0;
  return `M ${x1} ${y1} A ${d.radius} ${d.radius} 0 ${large} 1 ${x2} ${y2}`;
}

function splinePath(cps: Pt[]): string {
  if (cps.length < 2) return '';
  let path = `M ${cps[0][0]} ${cps[0][1]}`;
  for (let i = 1; i < cps.length; i += 3) {
    const a = cps[i], b = cps[i + 1] || a, c = cps[i + 2] || b;
    path += ` C ${a[0]} ${a[1]} ${b[0]} ${b[1]} ${c[0]} ${c[1]}`;
  }
  return path;
}

function renderEntity(e: Entity, selected: boolean, low: boolean, showFills: boolean, showBoundaries: boolean) {
  const d = e.data as any;
  const color = low ? '#fb7185' : e.color || '#22d3ee';
  const common = {
    stroke: color, fill: 'none', strokeWidth: selected ? 2.4 : 1.2,
    strokeDasharray: low ? '6 3' : undefined, vectorEffect: 'non-scaling-stroke' as const,
    opacity: selected ? 1 : 0.92,
  };
  if (e.type === 'HATCH') {
    if (!showFills) return null;
    return <path key={e.id} d={d.loops.map((loop: Pt[]) => `M ${loop.map(p => `${p[0]} ${p[1]}`).join(' L ')} Z`).join(' ')} fill={color} fillRule="evenodd" fillOpacity={selected ? 0.65 : 0.45} stroke={selected ? '#fff' : 'none'} strokeWidth={selected ? 1 : 0} />;
  }
  if (e.layer === 'CAD_REGION_BOUNDARIES' && !showBoundaries) return null;
  if (e.type === 'LINE') return <line key={e.id} x1={d.start[0]} y1={d.start[1]} x2={d.end[0]} y2={d.end[1]} {...common} />;
  if (e.type === 'POINT') return <circle key={e.id} cx={d.point[0]} cy={d.point[1]} r={selected ? 5 : 3.2} fill={color} stroke="#0f172a" strokeWidth={1} />;
  if (e.type === 'CIRCLE') return <circle key={e.id} cx={d.center[0]} cy={d.center[1]} r={d.radius} {...common} />;
  if (e.type === 'ARC') return <path key={e.id} d={arcPath(e)} {...common} />;
  if (e.type === 'ELLIPSE') {
    const a = Math.hypot(d.majorEnd[0] - d.center[0], d.majorEnd[1] - d.center[1]);
    const angle = Math.atan2(d.majorEnd[1] - d.center[1], d.majorEnd[0] - d.center[0]) * 180 / Math.PI;
    return <ellipse key={e.id} cx={d.center[0]} cy={d.center[1]} rx={a} ry={a * d.ratio} transform={`rotate(${angle} ${d.center[0]} ${d.center[1]})`} {...common} />;
  }
  if (e.type === 'LWPOLYLINE') {
    const pts: Pt[] = d.vertices || [];
    return <polyline key={e.id} points={pts.map(p => `${p[0]},${p[1]}`).join(' ')} {...(d.closed ? { fill: selected ? 'rgba(34,211,238,0.08)' : 'none' } : {})} {...common} />;
  }
  if (e.type === 'SPLINE') return <path key={e.id} d={splinePath(d.controlPoints || [])} {...common} />;
  return null;
}

export default function Viewport(props: Props) {
  const { model, imageUrl, tool, selectedIds, onSelect, onPoint, onMove: onMoveEntities, onVertexMove, onCommit, view, setView, opacity,
    showImage, showVectors, sideBySide, layers, showFills, showBoundaries, showConfidence, grid, snap, draft, calibrationPoints, onCursor, compact } = props;
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ mode: 'pan' | 'entity' | 'vertex'; last: Pt; id?: string; index?: number } | null>(null);
  const [hover, setHover] = useState<string | null>(null);

  function toPoint(e: RP<SVGSVGElement>): Pt {
    const svg = svgRef.current;
    if (!svg) return [0, 0];
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()?.inverse());
    let x = p.x, y = p.y;
    if (snap) { x = Math.round(x / 10) * 10; y = Math.round(y / 10) * 10; }
    return [Number(x.toFixed(2)), Number(y.toFixed(2))];
  }

  function onDown(e: RP<SVGSVGElement>) {
    const p = toPoint(e);
    onCursor(p);
    if (tool === 'calibrate') { onPoint(p); return; }
    if (tool === 'pan' || e.button === 1 || e.shiftKey) {
      dragRef.current = { mode: 'pan', last: [e.clientX, e.clientY] };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (tool !== 'select') { onPoint(p); return; }
    const rect = svgRef.current?.getBoundingClientRect();
    const tol = rect ? 9 * view.w / rect.width : 6;
    let best: Entity | null = null, bestD = tol;
    for (const ent of model.entities) {
      if (!layers[ent.layer]) continue;
      const d = entityDistance(ent, p);
      if (d < bestD) { bestD = d; best = ent; }
    }
    if (best) {
      const ids = e.ctrlKey || e.metaKey ? (selectedIds.includes(best.id) ? selectedIds.filter(i => i !== best.id) : [...selectedIds, best.id]) : [best.id];
      onSelect(ids);
      dragRef.current = { mode: 'entity', last: p, id: best.id };
      e.currentTarget.setPointerCapture(e.pointerId);
    } else onSelect([]);
  }

  function onMove(e: RP<SVGSVGElement>) {
    const p = toPoint(e);
    onCursor(p);
    const drag = dragRef.current;
    if (!drag) {
      if (tool === 'select') {
        const rect = svgRef.current?.getBoundingClientRect();
        const tol = rect ? 9 * view.w / rect.width : 6;
        let h: string | null = null, bd = tol;
        for (const ent of model.entities) { if (!layers[ent.layer]) continue; const d = entityDistance(ent, p); if (d < bd) { bd = d; h = ent.id; } }
        setHover(h);
      }
      return;
    }
    if (drag.mode === 'pan') {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return;
      const dx = (e.clientX - drag.last[0]) * view.w / rect.width;
      const dy = (e.clientY - drag.last[1]) * view.h / rect.height;
      drag.last = [e.clientX, e.clientY];
      setView({ ...view, x: view.x - dx, y: view.y - dy });
    } else if (drag.mode === 'entity') {
      const dx = p[0] - drag.last[0], dy = p[1] - drag.last[1];
      drag.last = p;
      if (dx || dy) onMoveEntities(selectedIds.length ? selectedIds : [drag.id!], dx, dy);
    } else if (drag.mode === 'vertex' && drag.id && drag.index !== undefined) {
      onVertexMove(drag.id, drag.index, p);
    }
  }

  function onUp() {
    if (dragRef.current?.mode === 'entity' || dragRef.current?.mode === 'vertex') onCommit();
    dragRef.current = null;
  }

  function onWheel(e: RW<SVGSVGElement>) {
    e.preventDefault();
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = (e.clientX - rect.left) / rect.width, py = (e.clientY - rect.top) / rect.height;
    const factor = e.deltaY > 0 ? 1.18 : 0.85;
    const w = Math.max(8, Math.min(model.image.width * 6, view.w * factor));
    const h = w * view.h / view.w;
    setView({ x: view.x + (view.w - w) * px, y: view.y + (view.h - h) * py, w, h });
  }

  const vb = `${view.x} ${view.y} ${view.w} ${view.h}`;
  const gridStep = view.w > 1600 ? 100 : view.w > 600 ? 50 : 20;
  const gridLines: React.ReactNode[] = [];
  if (grid) {
    for (let x = Math.floor(view.x / gridStep) * gridStep; x < view.x + view.w; x += gridStep) gridLines.push(<line key={`gx${x}`} x1={x} y1={view.y} x2={x} y2={view.y + view.h} stroke="#1e293b" strokeWidth={0.5} vectorEffect="non-scaling-stroke" />);
    for (let y = Math.floor(view.y / gridStep) * gridStep; y < view.y + view.h; y += gridStep) gridLines.push(<line key={`gy${y}`} x1={view.x} y1={y} x2={view.x + view.w} y2={y} stroke="#1e293b" strokeWidth={0.5} vectorEffect="non-scaling-stroke" />);
  }

  const vectorLayer = (
    <g>
      {gridLines}
      {showImage && imageUrl && <image href={imageUrl} x={0} y={0} width={model.image.width} height={model.image.height} opacity={opacity} style={{ pointerEvents: 'none' }} />}
      {showVectors && model.entities.map(e => layers[e.layer] !== false ? renderEntity(e, selectedIds.includes(e.id), showConfidence && e.confidence < 0.65, showFills, showBoundaries) : null)}
      {draft.length > 0 && <polyline points={draft.map(p => `${p[0]},${p[1]}`).join(' ')} fill="none" stroke="#fbbf24" strokeWidth={1.6} strokeDasharray="5 3" vectorEffect="non-scaling-stroke" />}
      {draft.map((p, i) => <circle key={`d${i}`} cx={p[0]} cy={p[1]} r={3} fill="#fbbf24" />)}
      {calibrationPoints.map((p, i) => <g key={`c${i}`}><circle cx={p[0]} cy={p[1]} r={5} fill="none" stroke="#a78bfa" strokeWidth={2} vectorEffect="non-scaling-stroke" /><text x={p[0] + 8} y={p[1] - 8} fill="#c4b5fd" fontSize={12}>P{i + 1}</text></g>)}
      {selectedIds.map(id => {
        const e = model.entities.find(x => x.id === id);
        if (!e || (e.type !== 'LWPOLYLINE' && e.type !== 'SPLINE')) return null;
        const pts: Pt[] = (e.data as any)[e.type === 'SPLINE' ? 'controlPoints' : 'vertices'] || [];
        return pts.map((p, idx) => <circle key={`${id}-${idx}`} cx={p[0]} cy={p[1]} r={4} fill="#0f172a" stroke="#67e8f9" strokeWidth={1.5} vectorEffect="non-scaling-stroke" className="cursor-move" onPointerDown={ev => { ev.stopPropagation(); dragRef.current = { mode: 'vertex', last: p, id, index: idx }; ev.currentTarget.ownerSVGElement?.setPointerCapture(ev.pointerId); }} />);
      })}
    </g>
  );

  const svg = (variant: 'both' | 'image' | 'vector') => (
    <svg
      ref={variant === 'both' || variant === 'vector' ? svgRef : undefined}
      viewBox={vb}
      preserveAspectRatio="xMidYMid meet"
      className={`h-full w-full touch-none ${tool === 'pan' ? 'cursor-grab' : tool === 'select' ? 'cursor-crosshair' : 'cursor-cell'}`}
      onPointerDown={variant === 'image' ? undefined : onDown}
      onPointerMove={variant === 'image' ? undefined : onMove}
      onPointerUp={variant === 'image' ? undefined : onUp}
      onPointerLeave={variant === 'image' ? undefined : onUp}
      onWheel={variant === 'image' ? undefined : onWheel}
      onDoubleClick={variant === 'image' ? undefined : () => { if (tool === 'spline' || tool === 'polyline') onPoint([0, 0], true); }}
      role="img"
      aria-label="CAD vector and image viewport"
    >
      <rect x={view.x} y={view.y} width={view.w} height={view.h} fill="#0b1120" />
      {variant === 'image' ? (
        <>{gridLines}{imageUrl && <image href={imageUrl} x={0} y={0} width={model.image.width} height={model.image.height} />}
          {model.entities.filter(e => e.type === 'HATCH' && layers[e.layer] !== false).map(e => {
            const d = e.data as any;
            return <path key={e.id} d={d.loops.map((loop: Pt[]) => `M ${loop.map(p => `${p[0]} ${p[1]}`).join(' L ')} Z`).join(' ')} fill={e.color} fillOpacity={0.38} fillRule="evenodd" />;
          })}
        </>
      ) : vectorLayer}
    </svg>
  );

  if (sideBySide) return (
    <div className="grid h-full min-h-0 grid-cols-2 gap-px bg-slate-800">
      <div className="relative bg-slate-950"><div className="absolute left-2 top-2 z-10 rounded bg-slate-900/80 px-2 py-1 text-[10px] uppercase tracking-wider text-slate-400">Source + fills</div>{svg('image')}</div>
      <div className="relative bg-slate-950"><div className="absolute left-2 top-2 z-10 rounded bg-slate-900/80 px-2 py-1 text-[10px] uppercase tracking-wider text-slate-400">Vector geometry</div>{svg('vector')}</div>
    </div>
  );
  return <div className={`relative h-full min-h-0 bg-slate-950 ${compact ? '' : ''}`}>{svg('both')}{hover && tool === 'select' && <div className="pointer-events-none absolute bottom-2 left-2 rounded bg-slate-900/90 px-2 py-1 text-[10px] font-mono text-cyan-300">{hover}</div>}</div>;
}
