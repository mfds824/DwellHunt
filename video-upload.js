// Home tour video for a listing: checks the chosen file, uploads it to DwellHunt's Cloudinary account and builds the playback addresses.
export const VIDEO_UPLOAD_URL = 'https://api.cloudinary.com/v1_1/xx8yy8mw/video/upload';
export const MAX_VIDEO_BYTES = 100 * 1024 * 1024;
export const MAX_VIDEO_SECONDS = 150;
export const VIDEO_ACCEPT = 'video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm';
export const VIDEO_HINT = 'One video, up to 2 minutes 30 seconds and 100 MB. MP4, MOV or WebM.';
export const VIDEO_PRIVACY = 'Show only the home. No people, family photos, vehicle numbers, house number, phone numbers or company names.';
const SAFE = /^https:\/\/res\.cloudinary\.com\/xx8yy8mw\/video\/upload\/[^\s"'<>?#]+\.(mp4|mov|m4v|webm)$/i;

export const safeVideoUrl = value => typeof value === 'string' && value.length <= 400 && SAFE.test(value) ? value : '';
/** Some phones give a video no type, so the file name counts too. */
export function validateVideoFile(file) {
  if (!file || !(/^video\/(mp4|quicktime|webm|x-m4v)$/.test(file.type) || (!file.type && /\.(mp4|mov|m4v|webm)$/i.test(file.name || '')))) return 'Choose an MP4, MOV or WebM video.';
  if (!file.size) return 'This video is empty. Choose another one.';
  if (file.size > MAX_VIDEO_BYTES) return `This video is ${Math.ceil(file.size / 1048576)} MB. The limit is 100 MB. Make it shorter, or record it at 720p.`;
  return '';
}
export const videoLengthProblem = seconds => seconds > MAX_VIDEO_SECONDS + 5 ? `This video is ${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} sec long. The limit is 2 min 30 sec.` : '';
/** The length in seconds, or 0 when this browser cannot read the file (the size limit still applies). */
export function videoSeconds(file, doc = document, wait = 8000) {
  return new Promise(resolve => {
    const video = doc.createElement('video'), url = URL.createObjectURL(file);
    const done = value => { clearTimeout(timer); video.onloadedmetadata = video.onerror = null; URL.revokeObjectURL(url); resolve(Number.isFinite(value) ? value : 0); };
    const timer = setTimeout(() => done(0), wait);
    video.preload = 'metadata'; video.onloadedmetadata = () => done(video.duration); video.onerror = () => done(0); video.src = url;
  });
}
export async function checkVideo(file) { return validateVideoFile(file) || videoLengthProblem(await videoSeconds(file)); }

const UNREADABLE = 'This video could not be read. Please choose another one.';
/** Phones save where a video was filmed inside the file. This wipes it before upload, so a home's address cannot be read from its video.
 * MP4 and MOV keep it in the small "moov" (or "meta") part; everything is overwritten in place, so the picture and sound do not change. */
export async function withoutPlace(file) {
  if (file.type === 'video/webm' || /\.webm$/i.test(file.name || '')) return file;
  const parts = []; let at = 0, found = false;
  while (at + 8 <= file.size) {
    const head = new DataView(await file.slice(at, at + 16).arrayBuffer()), type = String.fromCharCode(...[4, 5, 6, 7].map(n => head.getUint8(n)));
    let size = head.getUint32(0);
    if (size === 1 && head.byteLength === 16) size = Number(head.getBigUint64(8));
    if (size === 0) size = file.size - at;
    if (size < 8 || at + size > file.size) break;
    if (['moov', 'meta', 'udta', 'uuid'].includes(type)) {
      if (type === 'moov') found = true;
      const bytes = new Uint8Array(await file.slice(at, at + size).arrayBuffer());
      wipePlace(bytes); parts.push(bytes);
    } else parts.push(file.slice(at, at + size));
    at += size;
  }
  if (!found) throw new Error(UNREADABLE);
  if (at < file.size) parts.push(file.slice(at));
  return new File(parts, file.name || 'video.mp4', { type: file.type });
}
function wipePlace(bytes) {
  let text = ''; for (let n = 0; n < bytes.length; n += 8192) text += String.fromCharCode(...bytes.subarray(n, n + 8192));
  // Written as +06.9271+079.8612 by iPhones and most Android phones.
  for (const m of text.matchAll(/[+-]\d{2,6}\.\d+[+-]\d{3,7}\.\d+(?:[+-]\d+(?:\.\d+)?)?/g))
    for (let n = m.index; n < m.index + m[0].length; n++) if (bytes[n] >= 48 && bytes[n] <= 57) bytes[n] = 48;
  // Whole place boxes of other phones: emptied and marked as unused space.
  for (const m of text.matchAll(/\xa9xyz|loci/g)) {
    const start = m.index - 4, size = start < 0 ? 0 : new DataView(bytes.buffer, start, 4).getUint32(0);
    if (size < 8 || size > 1024 || start + size > bytes.length) continue;
    bytes.set([102, 114, 101, 101], m.index); bytes.fill(0, m.index + 4, start + size);
  }
}
/** Cloudinary makes the small copy when it is first asked for, and that first answer is cut off while it is being made. So it is asked for
 * straight after the upload, and stopped after a few seconds to save the agent's data; Cloudinary still finishes it. Never delays or fails the upload. */
export function prepareVideo(url, { fetcher = (...a) => fetch(...a), stopAfter = 4000 } = {}) {
  const [small] = videoSources(url), stop = new AbortController(), timer = setTimeout(() => stop.abort(), stopAfter);
  return Promise.resolve().then(() => fetcher(small, { signal: stop.signal, credentials: 'omit' })).then(x => x.arrayBuffer()).catch(() => {}).finally(() => clearTimeout(timer));
}
/** What to show while it uploads. After 100% the video service still has to save the file. */
export const videoProgress = percent => percent < 100 ? `Uploading your video… ${percent}%. Please keep this page open.` : 'Your video is sent. It is now being saved, which can take a minute or two. Please keep this page open.';
export const VIDEO_SAVE_WAIT = 3 * 60000; // sent, but no answer from the video service
const cancelled = () => Object.assign(new Error('Upload cancelled.'), { cancelled: true });
/** Pressing Cancel aborts `signal`; the error then has cancelled: true. */
export async function uploadVideoFile(original, { onProgress = () => {}, signal, xhrFactory = () => new XMLHttpRequest(), saveWait = VIDEO_SAVE_WAIT, prepare = prepareVideo } = {}) {
  const error = validateVideoFile(original);
  if (error) throw new Error(error);
  const file = await withoutPlace(original).catch(() => { throw new Error(UNREADABLE); });
  if (signal?.aborted) throw cancelled(); // pressed while the file was being read
  return new Promise((resolve, reject) => {
    let timer;
    const xhr = xhrFactory(), stop = () => { clearTimeout(timer); reject(cancelled()); xhr.abort(); };
    const end = () => { clearTimeout(timer); signal?.removeEventListener('abort', stop); }, fail = message => { end(); reject(new Error(message)); };
    signal?.addEventListener('abort', stop, { once: true });
    xhr.open('POST', VIDEO_UPLOAD_URL); xhr.timeout = 15 * 60000; // a full-size video on a slow phone connection
    xhr.upload.onprogress = e => { if (e.lengthComputable) onProgress(Math.round(e.loaded / e.total * 100)); };
    xhr.upload.onload = () => { timer = setTimeout(() => { fail('The video was sent, but the video service did not answer. Please try again in a few minutes.'); xhr.abort(); }, saveWait); };
    xhr.onerror = () => fail('The video could not be uploaded. Check your connection and try again.');
    xhr.ontimeout = () => fail('The video took too long to upload. Try again on Wi-Fi, or use a shorter video.');
    xhr.onload = () => {
      let url = '';
      try { url = xhr.status >= 200 && xhr.status < 300 ? safeVideoUrl(JSON.parse(xhr.responseText).secure_url) : ''; } catch { /* handled below */ }
      end();
      if (url) { prepare(url); resolve({ url }); } else fail('The video service did not accept this video. Please try another one.');
    };
    const form = new FormData(); form.append('file', file); form.append('upload_preset', 'dwellhunt_properties');
    xhr.send(form);
  });
}
/** A small MP4 every phone can play first, then the file as it was uploaded. */
export function videoSources(value) {
  const url = safeVideoUrl(value);
  return url ? [url.replace('/video/upload/', '/video/upload/c_limit,h_1280,w_1280,q_auto,vc_h264/').replace(/\.\w+$/, '.mp4'), url] : [];
}
