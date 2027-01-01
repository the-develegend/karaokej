import { spawnBinary } from '../external/spawn-binary';
import { readImageSize } from './image-size';
import {
  assertRenderedCover,
  type CoverFormat,
} from './cover-thumbnails';

export const FANART_LONG_EDGE = 640;

export function buildFanartScaleFilter(longEdge: number): string {
  return `scale=${longEdge}:${longEdge}:force_original_aspect_ratio=decrease:flags=lanczos`;
}

export function buildFanartFfmpegArgs(
  longEdge: number,
  format: CoverFormat,
): string[] {
  const codec =
    format === 'webp'
      ? ['-c:v', 'libwebp', '-quality', '82']
      : ['-c:v', 'mjpeg', '-q:v', '3'];
  return [
    '-v',
    'error',
    '-i',
    'pipe:0',
    '-vf',
    buildFanartScaleFilter(longEdge),
    '-frames:v',
    '1',
    '-an',
    ...codec,
    '-f',
    'image2',
    '-update',
    '1',
    'pipe:1',
  ];
}

export async function renderFanart(
  input: Buffer,
  options: { ffmpegPath: string; timeoutMs: number; format: CoverFormat },
): Promise<Buffer> {
  readImageSize(input);
  const result = await spawnBinary(
    options.ffmpegPath,
    buildFanartFfmpegArgs(FANART_LONG_EDGE, options.format),
    input,
    options.timeoutMs,
    'ffmpeg fanart render',
  );
  if (result.code !== 0 || result.stdout.length === 0) {
    throw new Error(
      `ffmpeg failed to render fanart: ${result.stderr.trim() || `exit ${result.code}`}`,
    );
  }
  assertRenderedCover(result.stdout, options.format);
  return result.stdout;
}
