export const MP3_QUALITIES = [128, 192, 320];
const MAX_HEIGHT = 4320;

export function isValidRequest({ format, quality } = {}) {
  if (!Number.isInteger(quality)) return false;
  if (format === 'mp3') return MP3_QUALITIES.includes(quality);
  if (format === 'mp4') return quality >= 144 && quality <= MAX_HEIGHT;
  return false;
}

// yt-dlp.exe writes to pipes in the Windows code page unless told otherwise.
export const ENCODING = ['--encoding', 'utf-8'];

const COMMON = [
  ...ENCODING, '--no-playlist', '--no-warnings', '--newline', '--progress',
  '--progress-template', 'download:PROG %(progress._percent_str)s',
  '--print', 'after_move:FILE %(filepath)s',
  '--windows-filenames', '--trim-filenames', '120',
  '--embed-metadata',
];

/** yt-dlp arguments (without the URL) for one download job. */
export function buildDownloadArgs({ format, quality, outDir }) {
  const out = ['-P', outDir, '-o', '%(title)s.%(ext)s', ...COMMON];
  if (format === 'mp3') {
    return [...out, '-f', 'ba/b', '-x', '--audio-format', 'mp3', '--audio-quality', `${quality}K`,
      '--embed-thumbnail', '--convert-thumbnails', 'jpg'];
  }
  // H.264 + AAC when the height exists in it (plays everywhere), otherwise VP9/AV1, merged without re-encoding.
  return [...out, '-f', 'bv*+ba/b', '-S', `res:${quality},vcodec:h264,acodec:aac`,
    '--merge-output-format', 'mp4'];
}

/** Unique, ascending heights of real video formats in a `yt-dlp -J` result. */
export function pickHeights(info) {
  const set = new Set();
  for (const f of info?.formats ?? []) {
    if (!f.height || !f.vcodec || f.vcodec === 'none' || f.vcodec === 'images') continue;
    set.add(f.height);
  }
  return [...set].sort((a, b) => a - b);
}
