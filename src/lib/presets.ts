export const PRESETS = {
  lineArt: { label: 'Line art / technical', mode: 'centerline', settings: { thresholdMode: 'otsu', speckle: 3, simplify: 1.2, detectCircles: true, detectEllipses: true, fitSplines: true } },
  sketch: { label: 'Hand sketch', mode: 'centerline', settings: { thresholdMode: 'adaptive', adaptiveBlock: 41, simplify: 2.2, gapTolerance: 6, fitSplines: true, speckle: 5 } },
  logo: { label: 'Logo / silhouette', mode: 'boundary', settings: { thresholdMode: 'otsu', morphClose: 1, simplify: 1, speckle: 6, boundaryOnly: true } },
  color: { label: 'Colour image', mode: 'color', settings: { thresholdMode: 'none', grayscale: false, maxColors: 10, colorTolerance: 14, minArea: 60, showBoundaries: true } },
  scan: { label: 'Scanned plan', mode: 'centerline', settings: { thresholdMode: 'adaptive', adaptiveBlock: 51, denoise: 1, deskew: true, speckle: 8, simplify: 1.8 } },
} as const;
