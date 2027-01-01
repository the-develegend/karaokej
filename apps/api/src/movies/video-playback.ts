import type { VideoFormat, VideoPlaybackMode } from '@karaokej/shared';

export interface ProbedAudioStream {
  index: number;
  codec: string | null;
  language: string | null;
  title: string | null;
  channels: number | null;
  default: boolean;
}

export interface ProbedSubtitleStream {
  index: number;
  codec: string | null;
  language: string | null;
  title: string | null;
  default: boolean;
  forced: boolean;
  kind: 'text' | 'image';
}

export interface VideoProbe {
  container: string | null;
  videoCodec: string | null;
  audioCodec: string | null;
  videoIndex?: number | null;
  audioStreams?: ProbedAudioStream[];
  subtitleStreams?: ProbedSubtitleStream[];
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
const TEXT_SUBTITLE_CODECS = new Set([
  'subrip',
  'srt',
  'ass',
  'ssa',
  'webvtt',
  'mov_text',
  'text',
  'ttml',
  'microdvd',
]);

function normalizeCodec(value: string | null | undefined): string | null {
  if (!value) {
    return null;
  }
  return value.trim().toLowerCase();
}

export function emptyVideoProbe(): VideoProbe {
  return {
    container: null,
    videoCodec: null,
    audioCodec: null,
    videoIndex: null,
    audioStreams: [],
    subtitleStreams: [],
  };
}

export function subtitleKindForCodec(
  codec: string | null | undefined,
): 'text' | 'image' {
  const normalized = normalizeCodec(codec);
  return normalized != null && TEXT_SUBTITLE_CODECS.has(normalized)
    ? 'text'
    : 'image';
}

export function decideVideoPlaybackMode(
  format: VideoFormat | string,
  probe: VideoProbe,
  options?: { audioCodec?: string | null; burnIn?: boolean },
): VideoPlaybackMode {
  if (options?.burnIn) {
    return 'transcode';
  }
  const container = (probe.container ?? format).toLowerCase();
  const video = normalizeCodec(probe.videoCodec);
  const audio = normalizeCodec(
    options?.audioCodec !== undefined ? options.audioCodec : probe.audioCodec,
  );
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
      streams?: Array<{
        index?: number;
        codec_type?: string;
        codec_name?: string;
        channels?: number;
        tags?: { language?: string; title?: string };
        disposition?: { default?: number; forced?: number };
      }>;
    };
    const streams = parsed.streams ?? [];
    const video = streams.find((stream) => stream.codec_type === 'video');
    const audioStreams: ProbedAudioStream[] = [];
    const subtitleStreams: ProbedSubtitleStream[] = [];
    for (const stream of streams) {
      const index = stream.index;
      if (index == null) {
        continue;
      }
      if (stream.codec_type === 'audio') {
        audioStreams.push({
          index,
          codec: stream.codec_name ?? null,
          language: stream.tags?.language ?? null,
          title: stream.tags?.title ?? null,
          channels: stream.channels ?? null,
          default: stream.disposition?.default === 1,
        });
      } else if (stream.codec_type === 'subtitle') {
        subtitleStreams.push({
          index,
          codec: stream.codec_name ?? null,
          language: stream.tags?.language ?? null,
          title: stream.tags?.title ?? null,
          default: stream.disposition?.default === 1,
          forced: stream.disposition?.forced === 1,
          kind: subtitleKindForCodec(stream.codec_name),
        });
      }
    }
    const defaultAudio =
      audioStreams.find((stream) => stream.default) ?? audioStreams[0] ?? null;
    const formatName = parsed.format?.format_name?.split(',')[0] ?? null;
    return {
      container: formatName,
      videoCodec: video?.codec_name ?? null,
      audioCodec: defaultAudio?.codec ?? null,
      videoIndex: video?.index ?? null,
      audioStreams,
      subtitleStreams,
    };
  } catch {
    return emptyVideoProbe();
  }
}
