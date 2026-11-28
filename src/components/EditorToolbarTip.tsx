import { Info } from 'lucide-react';
import type { Pt } from '../lib/geom';
import type { Tool } from './Viewport';

export default function EditorToolbarTip({ tool, draft }: { tool: Tool; draft: Pt[] }) {
  const hints: Record<string, string> = {
    line: 'Click start point, then end point.',
    circle: 'Click centre, then a point on the circumference.',
    arc: 'Click start, end, then a point on the arc.',
    ellipse: 'Click centre, major-axis endpoint, then minor-axis extent.',
    spline: 'Click control points. Double-click or press Enter to finish.',
    polyline: 'Click vertices. Double-click or press Enter to finish.',
    point: 'Click to place a POINT entity.',
  };
  if (!hints[tool]) return null;
  return (
    <div className="pointer-events-none absolute left-1/2 top-3 -translate-x-1/2 rounded-lg border border-amber-800/60 bg-amber-950/80 px-3 py-1.5 text-[11px] text-amber-200">
      <Info className="mr-1.5 inline h-3 w-3" />{hints[tool]} {draft.length > 0 && <span className="font-mono text-amber-300/70">({draft.length} point{draft.length === 1 ? '' : 's'})</span>}
    </div>
  );
}
