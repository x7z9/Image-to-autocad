import sharp from 'sharp';
import { sha256 } from './util.js';

export const MAX_FILE_BYTES = 2_500_000;
export const MAX_PIXELS = 24_000_000;
export const MAX_DIMENSION = 6000;

const signatures = [
  { mime: 'image/png', test: b => b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a },
  { mime: 'image/jpeg', test: b => b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: 'image/webp', test: b => b.length >= 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' },
  { mime: 'image/bmp', test: b => b.length >= 2 && b[0] === 0x42 && b[1] === 0x4d },
  { mime: 'image/tiff', test: b => b.length >= 4 && ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 0x2a && b[3] === 0x00) || (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0x00 && b[3] === 0x2a)) },
  { mime: 'image/gif', test: b => b.length >= 6 && ['GIF87a', 'GIF89a'].includes(b.toString('ascii', 0, 6)) },
];

export async function decodeUpload(buffer, declaredType = '') {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length < 8) throw new Error('File is empty or too small');
  if (buffer.length > MAX_FILE_BYTES) throw new Error(`File exceeds ${Math.round(MAX_FILE_BYTES / 1e6)} MB limit`);
  const sig = signatures.find(s => s.test(buffer));
  if (!sig) throw new Error('Unsupported or corrupt image signature');
  if (declaredType && declaredType.startsWith('image/') && declaredType !== sig.mime && !declaredType.includes('tif')) {
    // Content signature wins; keep the detected type but note mismatch later.
  }
  let metadata;
  try { metadata = await sharp(buffer, { limitInputPixels: MAX_PIXELS, failOn: 'error' }).metadata(); }
  catch { throw new Error('Image could not be decoded (corrupt or truncated)'); }
  const width = metadata.width || 0, height = metadata.height || 0;
  if (!width || !height) throw new Error('Image has no readable dimensions');
  if (width > MAX_DIMENSION || height > MAX_DIMENSION) throw new Error(`Dimensions exceed ${MAX_DIMENSION}px limit`);
  if (width * height > MAX_PIXELS) throw new Error('Decoded image exceeds pixel safety limit (possible decompression bomb)');
  let raw;
  try {
    raw = await sharp(buffer, { limitInputPixels: MAX_PIXELS, failOn: 'error' })
      .rotate()
      .toColourspace('srgb')
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
  } catch { throw new Error('Pixel data could not be decoded safely'); }
  if (raw.data.length !== width * height * 3) {
    // EXIF rotation can swap dimensions
    const swapped = metadata.orientation >= 5 && metadata.orientation <= 8;
    if (swapped && raw.data.length === height * width * 3) {
      return { buffer, mime: sig.mime, width: height, height: width, pixels: raw.data, channels: 3, metadata, checksum: sha256(buffer), declaredType };
    }
    throw new Error('Decoded pixel count does not match image dimensions');
  }
  return { buffer, mime: sig.mime, width, height, pixels: raw.data, channels: 3, metadata, checksum: sha256(buffer), declaredType };
}
