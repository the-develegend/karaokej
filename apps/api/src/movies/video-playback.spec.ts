import { describe, expect, it } from 'vitest';
import {
  decideVideoPlaybackMode,
  mimeForPlaybackMode,
  parseFfprobeJson,
} from './video-playback';

describe('decideVideoPlaybackMode', () => {
  it('plays browser-native mp4 directly', () => {
    expect(
      decideVideoPlaybackMode('mp4', {
        container: 'mov',
        videoCodec: 'h264',
        audioCodec: 'aac',
      }),
    ).toBe('direct');
  });

  it('remuxes h264/aac mkv', () => {
    expect(
      decideVideoPlaybackMode('mkv', {
        container: 'matroska',
        videoCodec: 'h264',
        audioCodec: 'aac',
      }),
    ).toBe('remux');
  });

  it('transcodes avi, mpeg, hevc, and ac3', () => {
    expect(
      decideVideoPlaybackMode('avi', {
        container: 'avi',
        videoCodec: 'mpeg4',
        audioCodec: 'mp3',
      }),
    ).toBe('transcode');
    expect(
      decideVideoPlaybackMode('mpg', {
        container: 'mpeg',
        videoCodec: 'mpeg2video',
        audioCodec: 'mp2',
      }),
    ).toBe('transcode');
    expect(
      decideVideoPlaybackMode('mkv', {
        container: 'matroska',
        videoCodec: 'hevc',
        audioCodec: 'aac',
      }),
    ).toBe('transcode');
    expect(
      decideVideoPlaybackMode('mp4', {
        container: 'mov',
        videoCodec: 'h264',
        audioCodec: 'ac3',
      }),
    ).toBe('transcode');
  });
});

describe('parseFfprobeJson', () => {
  it('reads the first video and audio codecs', () => {
    expect(
      parseFfprobeJson(
        JSON.stringify({
          format: { format_name: 'matroska,webm' },
          streams: [
            { index: 0, codec_type: 'video', codec_name: 'h264' },
            { index: 1, codec_type: 'audio', codec_name: 'aac' },
          ],
        }),
      ),
    ).toEqual({
      container: 'matroska',
      videoCodec: 'h264',
      audioCodec: 'aac',
      videoIndex: 0,
      audioStreams: [
        {
          index: 1,
          codec: 'aac',
          language: null,
          title: null,
          channels: null,
          default: false,
        },
      ],
      subtitleStreams: [],
    });
  });

  it('reads audio and subtitle stream metadata', () => {
    const probe = parseFfprobeJson(
      JSON.stringify({
        format: { format_name: 'matroska' },
        streams: [
          { index: 0, codec_type: 'video', codec_name: 'h264' },
          {
            index: 1,
            codec_type: 'audio',
            codec_name: 'dts',
            channels: 6,
            tags: { language: 'jpn' },
            disposition: { default: 1 },
          },
          {
            index: 2,
            codec_type: 'subtitle',
            codec_name: 'subrip',
            tags: { language: 'eng', title: 'English' },
            disposition: { default: 1, forced: 1 },
          },
        ],
      }),
    );
    expect(probe.audioStreams?.[0]).toMatchObject({
      index: 1,
      codec: 'dts',
      language: 'jpn',
      default: true,
    });
    expect(probe.subtitleStreams?.[0]).toMatchObject({
      index: 2,
      kind: 'text',
      title: 'English',
      default: true,
    });
  });
});

describe('decideVideoPlaybackMode burn-in', () => {
  it('transcodes when image subtitles must be burned in', () => {
    expect(
      decideVideoPlaybackMode(
        'mp4',
        {
          container: 'mov',
          videoCodec: 'h264',
          audioCodec: 'aac',
          videoIndex: 0,
          audioStreams: [],
          subtitleStreams: [],
        },
        { burnIn: true },
      ),
    ).toBe('transcode');
  });
});

describe('mimeForPlaybackMode', () => {
  it('keeps webm for direct webm and mp4 otherwise', () => {
    expect(mimeForPlaybackMode('direct', 'webm')).toBe('video/webm');
    expect(mimeForPlaybackMode('direct', 'mp4')).toBe('video/mp4');
    expect(mimeForPlaybackMode('transcode', 'avi')).toBe('video/mp4');
  });
});
