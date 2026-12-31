import { createServer } from 'node:http';
import { randomBytes, createHash } from 'node:crypto';
import { closeSync, createReadStream, createWriteStream, mkdirSync, openSync, readdirSync, readFileSync, readSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { parseBilibili } from './bilibili.mjs';

const root = dirname(fileURLToPath(import.meta.url));
const data = resolve(process.env.DATA_DIR || join(root, 'data'));
const maxFile = Math.floor(Number(process.env.MAX_VIDEO_GIB || 5) * 1024 ** 3);
const retention = 48 * 60 * 60 * 1000;
const rates = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
const videoTypes = { 'video/mp4': 'mp4', 'video/webm': 'webm' };
const rooms = new Map();
const uploads = new Set();
const sessionLimit = new Map();
const publicFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/style.css', ['style.css', 'text/css; charset=utf-8']],
  ['/app.js', ['app.js', 'application/javascript; charset=utf-8']],
  ['/theater.png', ['theater.png', 'image/png']],
  ['/favicon.svg', ['favicon.svg', 'image/svg+xml']],
]);
const id = (size = 9) => randomBytes(size).toString('base64url');
const directory = room => join(data, room.id);
const roomFile = room => join(directory(room), 'room.json');
const resumable = () => ({ position: 0, at: Date.now(), rate: 1, playing: false, duration: 0 });
const current = room => room.mode === 'bili' ? room.current : room.films.find(film => film.id === room.selected);
const online = (room, memberId) => Boolean(room.connections.get(memberId)?.size);
const digest = value => createHash('sha256').update(value).digest('hex');

mkdirSync(data, { recursive: true });
for (const entry of readdirSync(data, { withFileTypes: true })) {
  if (!entry.isDirectory() || !/^[\w-]{12}$/.test(entry.name)) continue;
  try {
    const room = JSON.parse(readFileSync(join(data, entry.name, 'room.json')));
    if (room.id !== entry.name) continue;
    for (const item of [room.current, ...room.films].filter(Boolean)) pause(item.play);
    room.connections = new Map();
    rooms.set(room.id, room);
  } catch (error) {
    if (error.code !== 'ENOENT') console.error('Room recovery:', entry.name, error.message);
  }
}

function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}

function save(room) {
  const { connections, ...disk } = room;
  mkdirSync(directory(room), { recursive: true });
  writeFileSync(join(directory(room), 'room.tmp'), JSON.stringify(disk));
  renameSync(join(directory(room), 'room.tmp'), roomFile(room));
}

function position(play, now = Date.now()) {
  const elapsed = play.playing ? (now - play.at) * play.rate / 1000 : 0;
  return Math.max(0, Math.min(play.duration || 86400, play.position + elapsed));
}

function pause(play) {
  Object.assign(play, { position: position(play), at: Date.now(), playing: false });
}

function suspend(item) {
  if (!item) return;
  item.resumePlaying = item.play.playing;
  pause(item.play);
}

function resume(item) {
  if (item?.resumePlaying) Object.assign(item.play, { at: Date.now(), playing: true });
  if (item) delete item.resumePlaying;
}

function controller(room) {
  if (room.mode === 'film') return room.host;
  if (!room.current) return null;
  if (online(room, room.current.owner)) return room.current.owner;
  return room.members.find(member => online(room, member.id))?.id ?? null;
}

function snapshot(room) {
  const { connections, members, ...state } = room;
  return {
    ...state,
    members: members.map(({ tokenHash, ...member }) => ({ ...member, online: online(room, member.id) })),
    controller: controller(room),
    serverTime: Date.now(),
    maxFile,
  };
}

function broadcast(room) {
  const frame = 'event: room\ndata: ' + JSON.stringify(snapshot(room)) + '\n\n';
  for (const streams of room.connections.values()) {
    for (const stream of streams) {
      if (stream.writableLength > 256 * 1024) stream.destroy();
      else stream.write(frame);
    }
  }
}

function commit(room) {
  room.lastActive = Date.now();
  save(room);
  broadcast(room);
}

function json(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

async function readJson(req) {
  if (!String(req.headers['content-type']).startsWith('application/json')) fail(415, '请求格式有误。');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 8192) fail(413, '请求内容太长。');
    chunks.push(chunk);
  }
  try {
    const result = JSON.parse(Buffer.concat(chunks).toString());
    if (result && typeof result === 'object' && !Array.isArray(result)) return result;
  } catch {}
  fail(400, '请求内容有误。');
}

function memberFor(req, room) {
  const cookie = String(req.headers.cookie || '').split(/;\s*/).find(item => item.startsWith('mu_' + room.id + '='));
  const token = cookie?.slice(room.id.length + 4);
  if (!token || !/^[\w-]{32}$/.test(token)) return undefined;
  const hash = digest(token);
  return room.members.find(member => member.tokenHash === hash);
}

function addMember(req, res, room, nickname) {
  const name = typeof nickname === 'string' ? nickname.trim() : '';
  if (!name || name.length > 18) fail(400, '昵称需要 1–18 个字符。');
  if (room.members.length >= 40) fail(409, '这间放映室已满。');
  const token = id(24);
  const member = { id: id(), name, tokenHash: digest(token) };
  room.members.push(member);
  const secure = req.socket.encrypted || process.env.SECURE_COOKIE === '1';
  res.setHeader('Set-Cookie', 'mu_' + room.id + '=' + token + '; Path=/api/rooms/' + room.id +
    '; Max-Age=604800; HttpOnly; SameSite=Lax' + (secure ? '; Secure' : ''));
  return member;
}

function requireHost(room, member) {
  if (room.host !== member.id) fail(403, '这个操作由房主完成。');
}

function requireController(room, member) {
  if (controller(room) !== member.id) fail(403, '当前影片由控播人操作。');
}

function nextBili(room, autoplay) {
  const next = room.queue.shift();
  room.current = next ? { ...next, play: { ...resumable(), playing: autoplay } } : null;
  room.version += 1;
}

async function action(room, member, body) {
  const item = current(room);
  switch (body.type) {
    case 'mode': {
      requireHost(room, member);
      if (!['film', 'bili'].includes(body.mode)) fail(400, '片源模式有误。');
      if (body.mode === room.mode) return;
      suspend(item);
      room.mode = body.mode;
      room.version += 1;
      if (room.mode === 'bili' && !room.current && room.queue.length) nextBili(room, false);
      resume(current(room));
      break;
    }
    case 'select': {
      requireHost(room, member);
      const film = room.films.find(entry => entry.id === body.id);
      if (!film) fail(404, '这部影片不存在。');
      if (room.mode === 'film' && room.selected === film.id) return;
      suspend(item);
      room.selected = film.id;
      room.mode = 'film';
      room.version += 1;
      resume(film);
      break;
    }
    case 'queue': {
      let video;
      try { video = await parseBilibili(body.url); } catch {}
      if (!video) fail(400, '请粘贴可识别的 B 站视频链接，或使用完整版视频地址。');
      if (room.queue.length >= 30) fail(409, '待播队列已满。');
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 80) : '';
      room.queue.push({ ...video, id: id(), title: title || video.key + (video.page > 1 ? ' · P' + video.page : ''), owner: member.id });
      if (room.mode === 'bili' && !room.current) nextBili(room, false);
      break;
    }
    case 'remove': {
      const index = room.queue.findIndex(entry => entry.id === body.id);
      if (index < 0) fail(404, '这条视频已经离开队列。');
      if (room.host !== member.id && room.queue[index].owner !== member.id) fail(403, '只有点播人或房主可以移除。');
      room.queue.splice(index, 1);
      break;
    }
    case 'skip': {
      if (room.mode !== 'bili' || body.version !== room.version || !room.current) return;
      if (room.host !== member.id) requireController(room, member);
      nextBili(room, true);
      break;
    }
    case 'playback': {
      if (!item || body.version !== room.version) return;
      requireController(room, member);
      const play = item.play;
      if (body.op === 'ended') {
        if (room.mode === 'bili') nextBili(room, true);
        else {
          pause(play);
          if (play.duration) play.position = play.duration;
        }
        break;
      }
      const now = Date.now();
      let nextPosition = position(play, now);
      if (body.op === 'seek' && Number.isFinite(body.value)) nextPosition = Math.max(0, Math.min(body.value, play.duration || 86400));
      else if (body.op === 'rate' && rates.includes(body.value)) play.rate = body.value;
      else if (body.op === 'duration' && Number.isFinite(body.value) && body.value > 0 && body.value <= 86400) play.duration = body.value;
      else if (body.op === 'pause') play.playing = false;
      else if (body.op === 'play') {
        if (play.duration && nextPosition >= play.duration - 0.25) nextPosition = 0;
        play.playing = true;
      } else fail(400, '播放指令有误。');
      Object.assign(play, { position: Math.min(nextPosition, play.duration || 86400), at: now });
      break;
    }
    case 'chat': {
      const message = typeof body.text === 'string' ? body.text.trim() : '';
      if (!message || message.length > 300) fail(400, '消息需要 1–300 个字符。');
      const bullets = body.bullet === true;
      if (bullets && (!item || body.version !== room.version)) fail(409, '影片已经切换，请重新发送弹幕。');
      room.messages.push({
        id: id(), sender: member.id, name: member.name, text: message, at: Date.now(),
        ...(bullets ? { media: item.id, position: position(item.play) } : {}),
      });
      if (room.messages.length > 240) room.messages.shift();
      break;
    }
    default: fail(400, '未知的房间操作。');
  }
  commit(room);
}

async function upload(req, room, member, url) {
  requireHost(room, member);
  const size = Number(req.headers['content-length']);
  const type = req.headers['content-type'];
  const filename = String(url.searchParams.get('name') || '').trim().slice(0, 160).toWellFormed();
  if (!filename || !Object.hasOwn(videoTypes, type)) fail(415, '请选择 MP4 或 WebM 影片。');
  if (!Number.isSafeInteger(size) || size <= 0 || size > maxFile) fail(413, '文件超出上传大小限制。');
  if (uploads.has(room.id)) fail(409, '请等待当前影片上传完成。');
  if (room.films.length >= 6) fail(409, '这个房间最多可以保存 6 部个人影片。');
  uploads.add(room.id);
  const filmId = id();
  const temp = join(directory(room), filmId + '.upload');
  const destination = join(directory(room), filmId + '.' + videoTypes[type]);
  let streamed = 0;
  const transform = new Transform({
    transform(chunk, encoding, done) {
      streamed += chunk.length;
      if (streamed > size || streamed > maxFile) return done(new Error('上传大小有误。'));
      done(null, chunk);
    },
  });
  try {
    await pipeline(req, transform, createWriteStream(temp, { flags: 'wx' }));
    if (streamed !== size) fail(400, '上传不完整，请重试。');
    const sample = fileSample(temp, size);
    renameSync(temp, destination);
    const film = {
      id: filmId, title: filename.replace(/\.(mp4|webm)$/i, ''), filename, type, size,
      sample, play: resumable(),
    };
    const previous = current(room);
    suspend(previous);
    room.films.push(film);
    room.selected = film.id;
    room.mode = 'film';
    room.version += 1;
    commit(room);
  } finally {
    uploads.delete(room.id);
    rmSync(temp, { force: true });
  }
}

function fileSample(path, size) {
  const length = Math.min(size, 65536);
  const pair = Buffer.alloc(2 * length);
  const fd = openSync(path, 'r');
  try {
    readSync(fd, pair, 0, length, 0);
    readSync(fd, pair, length, length, size - length);
    return createHash('sha256').update(pair).digest('hex');
  } finally {
    closeSync(fd);
  }
}

function serveMedia(req, res, room, film, download) {
  const path = join(directory(room), film.id + '.' + videoTypes[film.type]);
  if (!statSync(path, { throwIfNoEntry: false })) fail(404, '影片文件已失效。');
  const headers = { 'Content-Type': film.type, 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600' };
  if (download) {
    const name = encodeURIComponent(film.filename).replace(/['()*]/g, character => '%' + character.charCodeAt(0).toString(16));
    headers['Content-Disposition'] = "attachment; filename*=UTF-8''" + name;
  }
  let start = 0;
  let end = film.size - 1;
  if (req.headers.range) {
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range);
    if (range?.[1]) {
      start = Number(range[1]);
      if (range[2]) end = Math.min(end, Number(range[2]));
    } else if (range?.[2]) {
      start = Math.max(0, film.size - Number(range[2]));
    }
    if (!range || (!range[1] && !range[2]) || start > end || !Number.isSafeInteger(start)) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + film.size });
      return res.end();
    }
    headers['Content-Range'] = 'bytes ' + start + '-' + end + '/' + film.size;
  }
  headers['Content-Length'] = end - start + 1;
  res.writeHead(req.headers.range ? 206 : 200, headers);
  if (req.method === 'HEAD') return res.end();
  const stream = createReadStream(path, { start, end });
  stream.on('error', () => res.destroy());
  res.on('close', () => stream.destroy());
  stream.pipe(res);
}

const server = createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data:; media-src 'self' blob:; frame-src https://player.bilibili.com; frame-ancestors 'none'; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'");
  try {
    if (req.headers['sec-fetch-site'] === 'cross-site' && req.method === 'POST') fail(403, '请从放映室发送请求。');
    const url = new URL(req.url, 'http://localhost');
    const page = publicFiles.get(url.pathname) || (/^\/r\/[\w-]{12}$/.test(url.pathname) ? publicFiles.get('/') : null);
    if (req.method === 'GET' && page) {
      res.writeHead(200, { 'Content-Type': page[1], 'Cache-Control': 'no-cache' });
      return res.end(readFileSync(join(root, 'public', page[0])));
    }
    if (req.method === 'GET' && url.pathname === '/api/time') return json(res, 200, { time: Date.now() });
    if (req.method === 'POST' && url.pathname === '/api/rooms') {
      const address = req.socket.remoteAddress;
      if ((sessionLimit.get(address) || 0) >= 20) fail(429, '开房过于频繁，请稍后重试。');
      if (rooms.size >= 200) fail(503, '放映室数量已达上限。');
      const body = await readJson(req);
      const room = {
        id: id(), title: typeof body.title === 'string' ? body.title.trim().slice(0, 32) || '朋友放映室' : '朋友放映室',
        mode: body.mode === 'bili' ? 'bili' : 'film', version: 0, selected: null, current: null, lastActive: Date.now(),
        films: [], queue: [], messages: [], members: [], connections: new Map(),
      };
      const member = addMember(req, res, room, body.name);
      room.host = member.id;
      save(room);
      rooms.set(room.id, room);
      sessionLimit.set(address, (sessionLimit.get(address) || 0) + 1);
      return json(res, 201, { room: snapshot(room), me: member.id });
    }
    const route = /^\/api\/rooms\/([\w-]{12})(?:\/(join|events|presence|action|upload|media)(?:\/([\w-]{12}))?)?$/.exec(url.pathname);
    if (!route) fail(404, '页面不存在。');
    const [, roomId, endpoint, filmId] = route;
    const room = rooms.get(roomId);
    if (!room) fail(404, '房间已关闭或邀请链接有误。');
    const member = memberFor(req, room);
    if (req.method === 'POST' && endpoint === 'join') {
      const body = await readJson(req);
      const guest = member || addMember(req, res, room, body.name);
      commit(room);
      return json(res, 200, { room: snapshot(room), me: guest.id });
    }
    if (!member) fail(401, '请先填写昵称进入房间。');
    if (req.method === 'GET' && !endpoint) return json(res, 200, { room: snapshot(room), me: member.id });
    if (req.method === 'GET' && endpoint === 'events') {
      let streams = room.connections.get(member.id);
      if (!streams) room.connections.set(member.id, streams = new Set());
      if (streams.size >= 5) fail(429, '你打开了太多放映室标签页。');
      res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
      streams.add(res);
      // Each tab owns a separate lease. Older clients keep their original SSE behavior.
      if (url.searchParams.has('presence')) {
        res.lease = id();
        res.aliveAt = Date.now();
        res.write('event: pulse\ndata: ' + res.lease + '\n\n');
      }
      res.on('close', () => {
        streams.delete(res);
        if (!streams.size) room.connections.delete(member.id);
        room.lastActive = Date.now();
        broadcast(room);
      });
      room.lastActive = Date.now();
      broadcast(room);
      return;
    }
    if (req.method === 'POST' && endpoint === 'presence') {
      const { lease, leave } = await readJson(req);
      const stream = [...(room.connections.get(member.id) || [])].find(s => s.lease && s.lease === lease);
      if (stream) {
        if (leave === true) stream.end();
        else stream.aliveAt = Date.now();
      }
      return json(res, 200, { ok: Boolean(stream) });
    }
    if (req.method === 'POST' && endpoint === 'action') {
      await action(room, member, await readJson(req));
      return json(res, 200, { ok: true });
    }
    if (req.method === 'POST' && endpoint === 'upload') {
      await upload(req, room, member, url);
      return json(res, 201, { ok: true });
    }
    if (['GET', 'HEAD'].includes(req.method) && endpoint === 'media') {
      const film = room.films.find(entry => entry.id === filmId);
      if (!film) fail(404, '影片不存在。');
      return serveMedia(req, res, room, film, url.searchParams.has('download'));
    }
    fail(404, '操作不存在。');
  } catch (error) {
    if (!error.status) console.error(error);
    if (!res.headersSent && !res.destroyed) json(res, error.status || 500, { error: error.status ? error.message : '服务器暂时无法完成请求。' });
    else if (!res.writableEnded && res.headersSent) res.destroy();
  }
});

setInterval(() => {
  for (const room of rooms.values()) {
    const item = current(room);
    if (!item?.play.playing || !item.play.duration || position(item.play) < item.play.duration) continue;
    if (room.mode === 'bili') nextBili(room, true);
    else pause(item.play);
    try { commit(room); } catch (error) { console.error(error); }
  }
}, 1000).unref();

setInterval(() => {
  for (const room of rooms.values()) {
    try {
      if (room.connections.size) {
        room.lastActive = Date.now();
        for (const streams of room.connections.values()) for (const stream of streams) {
          if (!stream.lease) stream.write(': heartbeat\n\n');
        }
        save(room);
      } else if (Date.now() - room.lastActive > retention && !uploads.has(room.id)) {
        rmSync(directory(room), { recursive: true, force: true });
        rooms.delete(room.id);
      }
    } catch (error) { console.error(error); }
  }
}, 20000).unref();

// Network loss can leave a reverse proxy holding a half-open SSE connection.
setInterval(() => {
  for (const room of rooms.values()) for (const streams of room.connections.values()) {
    for (const stream of streams) {
      if (!stream.lease || stream.writableEnded) continue;
      if (Date.now() - stream.aliveAt > 32000) stream.destroy();
      else stream.write('event: pulse\ndata: ' + stream.lease + '\n\n');
    }
  }
}, 8000).unref();

setInterval(() => sessionLimit.clear(), 60_000).unref();
server.requestTimeout = 3 * 60 * 60 * 1000;
server.listen(Number(process.env.PORT || 8787), process.env.HOST || '127.0.0.1', () => {
  console.log('同幕 · ' + JSON.stringify(server.address()));
});
