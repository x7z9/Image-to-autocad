import type { Settings } from './types';

export const DEFAULT_SCALE: Settings['scale'] = {
  unit: 'unitless',
  calibrated: false,
  measuredPixels: null,
  knownDistance: null,
  xFactor: 1,
  yFactor: 1,
  origin: 'lower-left',
  originPoint: [0, 0],
  yUp: true,
  rotationDeg: 0,
  mirrorX: false,
  mirrorY: false,
};

export const DEFAULT_SETTINGS: Settings = {
  polarity: 'auto', grayscale: true, invert: false, brightness: 0, contrast: 1, gamma: 1,
  denoise: 0, thresholdMode: 'otsu', threshold: 128, adaptiveBlock: 31, adaptiveC: 6,
  morphOpen: 0, morphClose: 0, fillHoles: false, speckle: 3, edge: false,
  crop: null, rotateDeg: 0, deskew: false, background: '#ffffff', transparency: 'white',
  simplify: 1.4, minBranch: 4, gapTolerance: 0, snapTolerance: 0,
  keepBranches: true, detectCircles: true, detectEllipses: true, fitSplines: true,
  mergeCollinear: true, closeGaps: false, minArea: 40, maxColors: 10, colorTolerance: 14,
  boundaryOnly: false, showBoundaries: true, scale: DEFAULT_SCALE,
};
