export type Mode = 'centerline' | 'boundary' | 'color' | 'mixed';
export type EntityType = 'LINE' | 'ARC' | 'CIRCLE' | 'ELLIPSE' | 'SPLINE' | 'LWPOLYLINE' | 'POINT' | 'HATCH';

export interface Entity {
  id: string;
  type: EntityType;
  layer: string;
  color: string;
  source: string;
  fitMethod: string;
  confidence: number;
  residual: number;
  tolerance: number;
  pointCount: number;
  warnings: string[];
  closed?: boolean;
  data: Record<string, unknown>;
}

export interface Region {
  id: number | string;
  hex?: string;
  area?: number;
  holes?: number;
  strategy?: 'solid' | 'boundary' | 'centerline' | 'ignore' | 'manual';
  confidence?: number;
}

export interface Transform {
  unit: string;
  unitCode: number;
  calibrated: boolean;
  scaleX: number;
  scaleY: number;
  nonUniform: boolean;
  knownDistance: number | null;
  measuredPixels: number | null;
  origin: string;
  originPoint: [number, number];
  yUp: boolean;
  rotationDeg: number;
  mirrorX: boolean;
  mirrorY: boolean;
}

export interface CadModel {
  schemaVersion: string;
  modelId: string;
  projectId: string;
  mode: Mode;
  createdAt: string;
  image: { width: number; height: number; checksum: string; name: string };
  transform: Transform;
  settings: Record<string, unknown>;
  layers: string[];
  entities: Entity[];
  regions: Region[];
  removedRegions: Array<Record<string, unknown>>;
  palette: Array<{ id: number; hex: string; count?: number }>;
  warnings: string[];
  stats: Record<string, unknown>;
}

export interface Project {
  id: string;
  token?: string;
  name: string;
  source_name: string;
  source_mime: string;
  source_size: number;
  width: number;
  height: number;
  checksum: string;
  settings?: Record<string, unknown>;
  model?: CadModel | null;
  version?: number;
  created_at?: string;
  updated_at?: string;
}

export interface Job {
  id: string;
  project_id: string;
  mode: Mode;
  settings: Record<string, unknown>;
  status: 'queued' | 'running' | 'done' | 'failed' | 'cancelled';
  stage: string;
  progress: number;
  error: string | null;
  result: {
    quality?: Quality;
    preview?: string;
    palette?: Array<{ id: number; hex: string; count?: number }>;
    regions?: Region[];
    removedRegions?: Array<Record<string, unknown>>;
    paths?: Array<{ points: [number, number][]; closed?: boolean }>;
    traced?: Record<string, unknown>;
    model?: CadModel;
    validation?: { valid: boolean; errors: string[]; warnings: string[] };
  };
}

export interface Quality {
  width: number;
  height: number;
  format: string;
  checksum: string;
  foregroundCoverage: number;
  contrastEstimate: number;
  blurEstimate: number;
  noiseEstimate: number;
  components: number;
  threshold: number;
  polarity: string;
  transparent: boolean;
  warnings: string[];
}

export interface Settings {
  polarity: 'auto' | 'dark' | 'light';
  grayscale: boolean;
  invert: boolean;
  brightness: number;
  contrast: number;
  gamma: number;
  denoise: number;
  thresholdMode: 'otsu' | 'global' | 'adaptive' | 'edge' | 'none';
  threshold: number;
  adaptiveBlock: number;
  adaptiveC: number;
  morphOpen: number;
  morphClose: number;
  fillHoles: boolean;
  speckle: number;
  edge: boolean;
  crop: { x: number; y: number; w: number; h: number } | null;
  rotateDeg: number;
  deskew: boolean;
  background: string;
  transparency: 'white' | 'black';
  simplify: number;
  minBranch: number;
  gapTolerance: number;
  snapTolerance: number;
  keepBranches: boolean;
  detectCircles: boolean;
  detectEllipses: boolean;
  fitSplines: boolean;
  mergeCollinear: boolean;
  closeGaps: boolean;
  minArea: number;
  maxColors: number;
  colorTolerance: number;
  boundaryOnly: boolean;
  showBoundaries: boolean;
  scale: {
    unit: string;
    calibrated: boolean;
    measuredPixels: number | null;
    knownDistance: number | null;
    xFactor: number;
    yFactor: number;
    origin: string;
    originPoint: [number, number];
    yUp: boolean;
    rotationDeg: number;
    mirrorX: boolean;
    mirrorY: boolean;
  };
}

export interface ExportFile {
  id: string;
  kind: string;
  filename: string;
  bytes: number;
  created_at: string;
  audit?: Record<string, unknown> | null;
}

export interface Report {
  generatedAt: string;
  counts: Record<string, number>;
  entityCount: number;
  meanConfidence: number;
  warnings: string[];
  validation: { valid: boolean; errors: string[]; warnings: string[] };
  dxf: { version: string; audit: { passed: boolean; errors: string[]; warnings: string[]; entityCount: number } };
  transform: Transform;
  fitSummary: Record<string, number>;
  [key: string]: unknown;
}
