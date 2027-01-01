import type { VideoFormat, VideoPlaybackMode } from '@karaokej/shared';

export interface VideoProbe {
  container: string | null;
  videoCodec: string | null;
  audioCodec: string | null;
}

const DIRECT_CONTAINERS = new Set(['mp4', 'm4v', 'mov', 'webm', 'isom']);
const BROWSER_VIDEO = new Set(['h264', 'avc1', 'vp8', 'vp9', 'av1']);
const BROWSER_AUDIO = new Set([
  'aac',
  'mp3',
  'mp4a',
  'opus',
  'vorbis',
  'flac',
]);

function normalizeCodec(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  return value.trim().toLowerCase();
}

export function decideVideoPlaybackMode(
  format: VideoFormat | string,
  probe: VideoProbe,
): VideoPlaybackMode {
  const container = (probe.container ?? format).toLowerCase();
  const video = normalizeCodec(probe.videoCodec);
  const audio = normalizeCodec(probe.audioCodec);
  const videoOk = video != null && BROWSER_VIDEO.has(video);
  const audioOk = audio == null || BROWSER_AUDIO.has(audio);
  if (!videoOk || !audioOk) {
    return 'transcode';
  }
  if (
    DIRECT_CONTAINERS.has(container) ||
    format === 'mp4' ||
    format === 'm4v' ||
    format === 'webm' ||
    format === 'mov'
  ) {
    return 'direct';
  }
  return 'remux';
}

export function mimeForPlaybackMode(
  mode: VideoPlaybackMode,
  format: string,
): string {
  if (mode === 'direct') {
    if (format === 'webm') {
      return 'video/webm';
    }
    return 'video/mp4';
  }
  return 'video/mp4';
}

export function parseFfprobeJson(raw: string): VideoProbe {
  try {
    const parsed = JSON.parse(raw) as {
      format?: { format_name?: string };
      streams?: Array<{ codec_type?: string; codec_name?: string }>;
    };
    const streams = parsed.streams ?? [];
    const video = streams.find((stream) => stream.codec_type === 'video');
    const audio = streams.find((stream) => stream.codec_type === 'audio');
    const formatName = parsed.format?.format_name?.split(',')[0] ?? null;
    return {
      container: formatName,
      videoCodec: video?.codec_name ?? null,
      audioCodec: audio?.codec_name ?? null,
    };
  } catch {
    return { container: null, videoCodec: null, audioCodec: null };
  }
}
