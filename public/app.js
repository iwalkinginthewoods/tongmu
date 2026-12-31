const $ = id => document.getElementById(id);
const ns = 'http://www.w3.org/2000/svg';
const icons = {
  logo: '<rect x="2" y="4" width="20" height="16" rx="4"/><path d="m10 9 5 3-5 3z" fill="currentColor"/>',
  play: '<path d="m8 5 12 7-12 7z" fill="currentColor"/>',
  pause: '<path d="M9 5v14m6-14v14" stroke-width="3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16m10-16v16M3 9h4m-4 6h4m10-6h4m-4 6h4"/>',
  tv: '<rect x="3" y="7" width="18" height="13" rx="3"/><path d="m8 3 4 4 4-4m-8 9v2m8-2v2"/>',
  chat: '<path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l1.2-3A7.4 7.4 0 0 1 5 11.5 7.5 7.5 0 0 1 12.5 4h0a7.5 7.5 0 0 1 7.5 7.5z"/><path d="M9 11.5h.1m3.4 0h.1m3.4 0h.1" stroke-width="2.3"/>',
  users: '<circle cx="9" cy="8" r="3"/><path d="M2.8 19v-1.5a4 4 0 0 1 4-4h4.4a4 4 0 0 1 4 4V19m2-14a3 3 0 0 1 0 6m4 8v-1.5a4 4 0 0 0-3-3.9"/>',
  volume: '<path d="M3 9h4l5-4v14l-5-4H3zM16 9a4.2 4.2 0 0 1 0 6m2-8a7 7 0 0 1 0 10"/>',
  mute: '<path d="M3 9h4l5-4v14l-5-4H3zM16 10l4 4m0-4-4 4"/>',
  expand: '<path d="M9 4H4v5m11-5h5v5M4 15v5h5m11-5v5h-5"/>',
  danmaku: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 10h6m2 0h2M7 14h3m2 0h5"/>',
  send: '<path d="m3 5 18 7-18 7 3-7zm3 7h15"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
  upload: '<path d="M12 16V4m-5 5 5-5 5 5M4 15v5h16v-5"/>',
  link: '<path d="M9 15l6-6m-5 9-2 2a4 4 0 0 1-6-6l3-3a4 4 0 0 1 5.5-.2m3.5-4.8 2-2a4 4 0 0 1 6 6l-3 3a4 4 0 0 1-5.5.2"/>',
  download: '<path d="M12 4v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',
  skip: '<path d="m5 6 11 6-11 6zm13 0v12"/>',
};

function icon(element, name) {
  if (element.dataset.renderedIcon === name) return;
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.65');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.innerHTML = icons[name];
  element.replaceChildren(svg);
  element.dataset.renderedIcon = name;
}

document.querySelectorAll('[data-icon]').forEach(element => icon(element, element.dataset.icon));

const biliOrigin = 'https://player.bilibili.com';
const video = $('video');
const roomId = /^\/r\/([\w-]{12})$/.exec(location.pathname)?.[1];
const preferredName = 'tongmu-nickname';
const state = {
  room: null, me: null, previewMode: 'film', previewSeeking: false,
  connection: false, dialog: 'create', bullet: false, showBullets: true,
  offset: 0, currentId: null, mediaKey: '', local: null, muted: false, upload: null,
  toastTimer: null, messageKey: '', memberKey: '', libraryKey: '',
  shownBullets: new Set(), lastBulletTime: 0,
  frame: null, bridge: null, bridgeStatus: null, lastBridgeUpdate: 0,
  fallbackKey: '', playBlocked: false, lastRepair: 0, stalledAt: 0, playRequest: null,
  reportedDuration: '', commandAt: 0, statusNote: '', mediaStatusKey: '',
};

const base = () => '/api/rooms/' + state.room.id;
const mode = () => state.room?.mode || state.previewMode;
const isHost = () => Boolean(state.room && state.room.host === state.me);
const isController = () => Boolean(state.room && state.room.controller === state.me);
const active = () => {
  if (!state.room) return null;
  return mode() === 'bili' ? state.room.current : state.room.films.find(film => film.id === state.room.selected);
};
const labelFor = id => state.room?.members.find(member => member.id === id)?.name || '成员';
const node = (tag, className, content) => {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (content) element.textContent = content;
  return element;
};
const button = (title, iconName, click) => {
  const element = node('button', 'button subtle compact', title);
  element.type = 'button';
  if (iconName) {
    const mark = node('span');
    icon(mark, iconName);
    element.prepend(mark);
  }
  element.addEventListener('click', click);
  return element;
};

function toast(message) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3900);
}

async function request(path, options = {}) {
  const response = await fetch(path, options);
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error), { status: response.status });
  return data;
}

const post = (path, payload) => request(path, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
});

async function action(type, fields = {}) {
  if (!state.room) return false;
  try {
    await post(base() + '/action', { type, version: state.room.version, ...fields });
    return true;
  } catch (error) {
    toast(error.message || '请求未完成，请重试。');
    state.native?.port?.postMessage({ type: 'error', text: error.message || '提交失败' });
    return false;
  }
}

function playback(op, value) {
  if (!isController()) return;
  return action('playback', { op, value });
}

async function calibrateClock() {
  const sent = Date.now();
  try {
    const response = await request('/api/time', { cache: 'no-store' });
    state.offset = response.time - (sent + Date.now()) / 2;
  } catch {}
}

function roomTime(item = active()) {
  if (!item) return 0;
  const elapsed = item.play.playing ? (Date.now() + state.offset - item.play.at) * item.play.rate / 1000 : 0;
  return Math.max(0, Math.min(item.play.duration || Infinity, item.play.position + elapsed));
}

function openRoom(payload) {
  state.me = payload.me;
  state.room = payload.room;
  if (!roomId) location.assign('/r/' + state.room.id);
  else {
    receive(payload.room);
    connect();
  }
}

function connect() {
  if (state.stream) return;
  const stream = state.stream = new EventSource(base() + '/events?presence=1');
  stream.addEventListener('pulse', event => {
    if (state.stream !== stream) return;
    state.lease = event.data;
    post(base() + '/presence', { lease: event.data }).catch(() => {});
  });
  stream.addEventListener('open', () => {
    state.connection = true;
    renderStatus();
    sendNativeState();
    calibrateClock();
  });
  stream.addEventListener('room', event => receive(JSON.parse(event.data)));
  stream.addEventListener('error', () => {
    state.connection = false;
    renderStatus();
    sendNativeState();
  });
}

function disconnect() {
  state.stream?.close();
  state.stream = null;
  if (state.lease) {
    const data = new Blob([JSON.stringify({ lease: state.lease, leave: true })], { type: 'application/json' });
    navigator.sendBeacon(base() + '/presence', data);
    state.lease = null;
  }
  state.connection = false;
  stopNative(false);
}
window.addEventListener('pagehide', disconnect);
window.addEventListener('pageshow', event => {
  if (event.persisted && state.room) connect();
});
$('leave').onclick = () => { disconnect(); location.assign('/'); };

function receive(room) {
  if (room.version !== state.room?.version || room.controller !== state.me) state.previewSeeking = false;
  state.room = room;
  render();
  syncMedia();
}

function openDialog(kind, invalidMessage) {
  state.dialog = kind;
  const labels = {
    create: ['创建放映室', '创建并进入'],
    invite: ['加入放映室', '打开邀请链接'],
    join: ['加入放映室', '进入房间'],
    invalid: ['无法进入放映室', '回到首页'],
  };
  $('dialog-title').textContent = labels[kind][0];
  $('dialog-submit').textContent = labels[kind][1];
  $('room-title-label').hidden = kind !== 'create';
  $('invite-url-label').hidden = kind !== 'invite';
  $('nickname-label').hidden = !['create', 'join'].includes(kind);
  $('room-form').elements.name.required = !['invite', 'invalid'].includes(kind);
  $('room-form').elements.invite.required = kind === 'invite';
  $('room-form').elements.name.value = localStorage.getItem(preferredName) || '';
  $('dialog-error').hidden = !invalidMessage;
  $('dialog-error').textContent = invalidMessage || '';
  if (!$('room-dialog').open) $('room-dialog').showModal();
  const first = kind === 'create' ? 'title' : kind === 'invite' ? 'invite' : 'name';
  if (kind !== 'invalid') $('room-form').elements[first].focus();
}

$('room-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  $('dialog-submit').disabled = true;
  $('dialog-error').hidden = true;
  try {
    if (state.dialog === 'invalid') return location.assign('/');
    if (state.dialog === 'invite') {
      const url = new URL(form.elements.invite.value.trim(), location.origin);
      if (!['http:', 'https:'].includes(url.protocol) || !/^\/r\/[\w-]{12}$/.test(url.pathname)) {
        throw new Error('请填写完整的放映室邀请链接。');
      }
      return location.assign(url.href);
    }
    const name = form.elements.name.value.trim();
    const result = await post(state.dialog === 'create' ? '/api/rooms' : '/api/rooms/' + roomId + '/join',
      { name, title: form.elements.title.value.trim(), mode: state.previewMode });
    localStorage.setItem(preferredName, name);
    $('room-dialog').close();
    openRoom(result);
  } catch (error) {
    $('dialog-error').textContent = error.message || '暂时无法进入房间。';
    $('dialog-error').hidden = false;
  } finally {
    $('dialog-submit').disabled = false;
  }
});

$('close-dialog').onclick = () => $('room-dialog').close();
$('invite').onclick = async () => {
  if (!state.room) return openDialog('create');
  const link = location.origin + '/r/' + state.room.id;
  try {
    await navigator.clipboard.writeText(link);
    toast('邀请链接已复制');
  } catch {
    window.prompt('复制邀请链接', link);
  }
};

function selectMode(next) {
  if (!state.room) {
    state.previewMode = next;
    render();
  } else if (isHost()) action('mode', { mode: next });
}

$('mode-film').onclick = () => selectMode('film');
$('mode-bili').onclick = () => selectMode('bili');

function renderStatus() {
  const room = state.room;
  $('connection').classList.toggle('live', state.connection);
  $('connection').lastChild.textContent = room ? (state.connection ? '实时连接' : '正在连接…') : '放映室';
  icon($('invite').firstElementChild, room ? 'link' : 'plus');
  $('invite-label').textContent = room ? '邀请朋友' : '创建房间';
  $('leave').hidden = !room;
  $('room-name').textContent = room?.title || '朋友放映室';
  if (room) {
    document.title = room.title + ' · 同幕';
    const people = room.members.filter(member => member.online).length;
    const details = node('span', '', people + ' 人在线' + (isHost() ? ' · 你是房主' : ' · 房主 ' + labelFor(room.host)));
    const mark = node('span');
    icon(mark, 'users');
    $('room-info').replaceChildren(mark, details);
  }
}

function toggleActive(element, selected) {
  element.classList.toggle('active', selected);
  element.setAttribute('aria-pressed', String(selected));
}

function render() {
  const room = state.room;
  const film = mode() === 'film';
  renderStatus();
  toggleActive($('mode-film'), film);
  toggleActive($('mode-bili'), !film);
  $('mode-film').disabled = $('mode-bili').disabled = Boolean(room && !isHost());
  $('screen-empty').hidden = Boolean(active());
  renderEmpty(film);
  renderLibrary(film);
  renderPeople();
  renderMessages();
  renderComposer();
  refreshControls();
}

function renderEmpty(film) {
  const main = $('screen-main');
  const alt = $('screen-alt');
  const room = state.room;
  main.hidden = false;
  alt.hidden = Boolean(room);
  if (!room) {
    icon($('screen-icon'), film ? 'play' : 'tv');
    $('screen-title').textContent = '放映还没开始';
    $('screen-caption').textContent = film ? '开个房间，选一部影片，和朋友一起看。' : '把想看的 B 站链接发到同一个队列。';
    icon(main.firstElementChild, 'plus');
    main.lastElementChild.textContent = '创建放映室';
    main.onclick = () => openDialog('create');
    alt.onclick = () => openDialog('invite');
  } else if (film) {
    icon($('screen-icon'), 'film');
    $('screen-title').textContent = '还没有选片';
    $('screen-caption').textContent = isHost() ? '上传一部 MP4 或 WebM，朋友进房就能看。' : '房主选好影片后，播放器会自动载入。';
    icon(main.firstElementChild, 'upload');
    main.lastElementChild.textContent = '上传影片';
    main.hidden = !isHost();
    main.onclick = () => $('upload-input').click();
  } else {
    icon($('screen-icon'), 'tv');
    $('screen-title').textContent = '等第一条点播';
    $('screen-caption').textContent = '每个人都能把喜欢的 B 站视频加入队列。';
    icon(main.firstElementChild, 'plus');
    main.lastElementChild.textContent = '添加 B 站链接';
    main.onclick = () => $('queue-url').focus();
  }
}

function renderLibrary(film) {
  const room = state.room;
  const list = !room ? [] : film ? room.films : [room.current, ...room.queue].filter(Boolean);
  $('library-title').textContent = film ? '个人影片' : '点播队列';
  $('library-count').textContent = String(list.length);
  $('queue-form').hidden = film || !room;
  $('add-media').hidden = !(room && film && isHost());
  icon($('library-icon'), film ? 'film' : 'tv');
  const signature = JSON.stringify([film, state.me, room?.selected, room?.current?.id, room?.controller, list.map(item => [item.id, item.title]), state.local?.id]);
  if (state.libraryKey === signature) return;
  state.libraryKey = signature;
  if (!list.length) {
    const empty = node('div', 'library-empty');
    const mark = node('span');
    icon(mark, film ? 'folder' : 'link');
    empty.append(mark, node('span', '', film ? '上传的影片会显示在这里' : '收到的 B 站视频会按提交顺序播放'));
    $('library-body').replaceChildren(empty);
    return;
  }
  $('library-body').replaceChildren(...list.map(entry => {
    const row = node('div', 'media-row');
    const selected = film ? entry.id === room.selected : entry.id === room.current?.id;
    const mark = node('span', 'media-marker');
    icon(mark, selected ? 'play' : film ? 'film' : 'tv');
    const meta = node('div', 'media-meta');
    const heading = node('strong', '', entry.title);
    heading.title = entry.title;
    meta.append(heading);
    const detail = film
      ? (selected ? '当前影片 · ' : '') + formatSize(entry.size)
      : (selected ? '当前视频 · ' : '') + '点播人 ' + labelFor(entry.owner);
    meta.append(node('div', 'media-detail', detail));
    const buttons = node('div', 'media-actions');
    if (film && selected) {
      buttons.append(button(state.local?.id === entry.id ? '使用在线播放' : '使用本地文件', null, () => {
        if (state.local?.id === entry.id) setLocal(null);
        else $('local-input').click();
      }));
      const download = node('a', 'icon-button');
      download.href = base() + '/media/' + entry.id + '?download=1';
      download.title = '下载影片';
      download.setAttribute('aria-label', '下载影片');
      icon(download, 'download');
      buttons.append(download);
    }
    if (film && !selected && isHost()) buttons.append(button('切换到此片', null, () => action('select', { id: entry.id })));
    if (!film && selected && (isHost() || isController())) buttons.append(button('下一条', 'skip', () => action('skip')));
    if (!film && !selected && (isHost() || state.me === entry.owner)) buttons.append(button('移除', null, () => action('remove', { id: entry.id })));
    row.append(mark, meta, buttons);
    return row;
  }));
}

function avatar(name, id) {
  const element = node('div', 'avatar', Array.from(name)[0] || '?');
  element.dataset.color = (id?.charCodeAt(0) || 0) % 4;
  return element;
}

function renderPeople() {
  const members = state.room?.members.filter(member => member.online) || [];
  $('member-count').textContent = String(members.length);
  const key = JSON.stringify([members, state.room?.controller, state.me]);
  if (state.memberKey === key) return;
  state.memberKey = key;
  $('members-panel').replaceChildren(...members.map(member => {
    const line = node('div', 'member online');
    line.append(avatar(member.name, member.id), node('span', 'name', member.name + (member.id === state.me ? '（你）' : '')));
    if (member.id === state.room.host) line.append(node('span', 'badge', '房主'));
    if (member.id === state.room.controller && mode() === 'bili') line.append(node('span', 'badge', '控播'));
    const dot = node('span', 'online-dot');
    dot.title = '在线';
    line.append(dot);
    return line;
  }));
  if (!members.length) $('members-panel').append(node('div', 'library-empty', '进房后可以查看成员'));
}

function sidebarTab(showChat) {
  $('chat-panel').hidden = !showChat;
  $('members-panel').hidden = showChat;
  toggleActive($('chat-tab'), showChat);
  toggleActive($('members-tab'), !showChat);
}

$('chat-tab').onclick = () => sidebarTab(true);
$('members-tab').onclick = () => sidebarTab(false);

function renderMessages() {
  const history = state.room?.messages || [];
  const tray = $('messages');
  const key = history.map(message => message.id).join(',');
  if (key === state.messageKey) return;
  const atBottom = tray.scrollHeight - tray.scrollTop - tray.clientHeight < 45 || !state.messageKey;
  state.messageKey = key;
  tray.replaceChildren(...history.map(message => {
    const line = node('div', 'message');
    const content = node('div', 'message-content');
    const by = node('div', 'message-by');
    by.append(node('span', '', message.name));
    if (message.media) by.append(node('span', 'badge', '弹幕 ' + time(message.position)));
    const stamp = node('time', '', new Date(message.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }));
    by.append(stamp);
    content.append(by, node('p', '', message.text));
    line.append(avatar(message.name, message.sender), content);
    return line;
  }));
  if (atBottom) tray.scrollTop = tray.scrollHeight;
}

function renderComposer() {
  const canBullet = Boolean(active());
  $('bullet-kind').disabled = !canBullet;
  if (!canBullet) state.bullet = false;
  toggleActive($('chat-kind'), !state.bullet);
  toggleActive($('bullet-kind'), state.bullet);
  $('chat-input').disabled = $('send').disabled = !state.room;
  $('chat-input').placeholder = !state.room ? '进房后发送消息' : state.bullet ? '发送当前进度的弹幕…' : '给朋友发条消息…';
}

$('chat-kind').onclick = () => { state.bullet = false; renderComposer(); $('chat-input').focus(); };
$('bullet-kind').onclick = () => { state.bullet = true; renderComposer(); $('chat-input').focus(); };

$('chat-form').addEventListener('submit', async event => {
  event.preventDefault();
  const input = $('chat-input');
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  if (!await action('chat', { text, bullet: state.bullet }) && !input.value) input.value = text;
});

$('queue-form').addEventListener('submit', async event => {
  event.preventDefault();
  const input = $('queue-url');
  const submit = event.submitter;
  if (submit) submit.disabled = true;
  if (await action('queue', { url: input.value })) input.value = '';
  if (submit) submit.disabled = false;
});

function formatSize(bytes) {
  if (bytes < 1024 ** 2) return (bytes / 1024).toFixed(0) + ' KB';
  if (bytes < 1024 ** 3) return (bytes / 1024 ** 2).toFixed(1) + ' MB';
  return (bytes / 1024 ** 3).toFixed(2) + ' GB';
}

function time(seconds) {
  const value = Math.max(0, Math.floor(seconds || 0));
  const second = String(value % 60).padStart(2, '0');
  if (value < 3600) return Math.floor(value / 60) + ':' + second;
  return Math.floor(value / 3600) + ':' + String(Math.floor(value / 60) % 60).padStart(2, '0') + ':' + second;
}

function inputFile(input) {
  const file = input.files[0];
  input.value = '';
  return file;
}

function uploadVideo(file) {
  if (!file || !isHost() || state.upload) return;
  const type = /\.mp4$/i.test(file.name) ? 'video/mp4' : /\.webm$/i.test(file.name) ? 'video/webm' : '';
  if (!type) return toast('请选择 MP4 或 WebM 影片。');
  if (!file.size || file.size > state.room.maxFile) return toast('文件大小需要在 ' + formatSize(state.room.maxFile) + ' 以内。');
  const xhr = new XMLHttpRequest();
  state.upload = xhr;
  $('upload-state').hidden = false;
  $('upload-label').textContent = '正在上传 ' + file.name;
  $('upload-progress').value = 0;
  $('add-media').disabled = true;
  xhr.open('POST', base() + '/upload?name=' + encodeURIComponent(file.name));
  xhr.setRequestHeader('Content-Type', type);
  xhr.upload.onprogress = event => {
    if (event.lengthComputable) $('upload-progress').value = event.loaded / event.total * 100;
  };
  xhr.onload = () => {
    if (xhr.status === 201) toast('影片已上传，房间已切换到这部影片。');
    else {
      try { toast(JSON.parse(xhr.responseText).error); } catch { toast('上传失败，请重试。'); }
    }
  };
  xhr.onerror = () => toast('上传连接中断，请重试。');
  xhr.onabort = () => toast('已取消上传。');
  xhr.onloadend = () => {
    state.upload = null;
    $('upload-state').hidden = true;
    $('add-media').disabled = false;
  };
  xhr.send(file);
}

$('add-media').onclick = () => $('upload-input').click();
$('cancel-upload').onclick = () => state.upload?.abort();
$('upload-input').onchange = event => uploadVideo(inputFile(event.currentTarget));

async function verifyLocal(file, item) {
  if (file.size !== item.size) return false;
  if (!crypto.subtle || !item.sample) return file.name === item.filename;
  const sliceSize = Math.min(file.size, 65536);
  const first = new Uint8Array(await file.slice(0, sliceSize).arrayBuffer());
  const last = new Uint8Array(await file.slice(file.size - sliceSize).arrayBuffer());
  const combined = new Uint8Array(first.length + last.length);
  combined.set(first);
  combined.set(last, first.length);
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', combined));
  return Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('') === item.sample;
}

$('local-input').onchange = async event => {
  const file = inputFile(event.currentTarget);
  const item = active();
  if (!file || !item || mode() !== 'film') return;
  try {
    if (!await verifyLocal(file, item)) return toast('请选择房间里这部影片的同一份文件。');
    if (active()?.id !== item.id || mode() !== 'film') return;
    setLocal({ id: item.id, url: URL.createObjectURL(file) });
    toast('正在使用本地文件同步播放。');
  } catch {
    toast('无法读取这个文件。');
  }
};

function setLocal(local) {
  if (state.local) URL.revokeObjectURL(state.local.url);
  state.local = local;
  syncMedia();
  renderLibrary(true);
}

function resetPlayer() {
  state.bridge?.close();
  state.bridge = null;
  state.bridgeStatus = null;
  state.lastBridgeUpdate = 0;
  state.frame = null;
  $('bili-frame').replaceChildren();
  $('bili-frame').hidden = true;
  video.pause();
  video.removeAttribute('src');
  video.load();
  video.hidden = true;
  state.fallbackKey = '';
  state.playBlocked = false;
  state.playRequest = null;
  state.stalledAt = 0;
  state.statusNote = '';
}

// The room tab retains its same-origin session. Only the paired player gets a
// display snapshot, never the room URL, session credentials or personal files.
function openNative() {
  if (state.native && !state.native.win.closed) return state.native.win.focus();
  const win = window.open('about:blank', '_blank');
  if (!win) return toast('请允许同幕打开新标签页，再试一次。');
  state.native = { win };
  navigateNative(active());
}

function navigateNative(item) {
  const peer = state.native;
  // Repeated requests for the same BV/P only need a new room clock.
  if (peer.port && peer.url === item.url) {
    peer.item = item.id;
    return;
  }
  clearTimeout(peer.timeout);
  peer.port?.postMessage({ type: 'stop' });
  peer.port?.close();
  peer.port = null;
  peer.item = item.id;
  peer.url = item.url;
  peer.nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
  const url = new URL(item.url);
  url.pathname = '/video/' + item.key + '/';
  url.hash = 'tongmu=' + peer.nonce;
  peer.win.location.replace(url.href);
  peer.timeout = setTimeout(() => {
    if (peer !== state.native || peer.port) return;
    stopNative();
    toast('未连接浮窗。请安装或更新同幕扩展，再点「去 B 站同步看」。');
  }, 15000);
}

function stopNative(restore = true) {
  const peer = state.native;
  if (!peer) return;
  state.native = null;
  clearTimeout(peer.timeout);
  peer.port?.postMessage({ type: 'stop' });
  peer.port?.close();
  if (restore) { render(); syncMedia(); }
}

function sendNativeState() {
  const room = state.room;
  const peer = state.native;
  if (!peer?.port || room.mode !== 'bili') return;
  const entry = item => item && ({ id: item.id, title: item.title, owner: item.owner, play: item.play });
  peer.port.postMessage({
    type: 'room', me: state.me, offset: state.offset, connected: state.connection,
    title: room.title, controller: room.controller, host: room.host, version: room.version,
    members: room.members.map(({ id, name, online }) => ({ id, name, online })),
    current: entry(room.current), queue: room.queue.map(entry), messages: room.messages,
  });
}

window.addEventListener('message', event => {
  const peer = state.native;
  if (!peer || peer.port || event.origin !== 'https://www.bilibili.com' || event.source !== peer.win ||
      event.data?.type !== 'tongmu-player' || event.data.nonce !== peer.nonce || event.ports.length !== 1) return;
  clearTimeout(peer.timeout);
  peer.port?.close();
  const port = peer.port = event.ports[0];
  peer.connected = true;
  port.onmessage = ({ data }) => {
    if (peer !== state.native || port !== peer.port || !data) return;
    if (data.type === 'detach') return stopNative();
    if (data.type === 'leave') return $('leave').click();
    if (data.type === 'ping') return port.postMessage({ type: 'pong', offset: state.offset });
    if (data.version !== state.room.version || mode() !== 'bili') return;
    if (data.type === 'chat') action('chat', { text: data.text, bullet: data.bullet });
    if (data.type === 'queue') action('queue', { url: data.url });
    if (data.type === 'remove') action('remove', { id: data.id });
    if (data.type === 'skip') action('skip');
    if (!active() || !isController()) return;
    if (data.type === 'duration') reportDuration(data.value);
    if (data.type === 'playback') playback(data.op, data.value);
  };
  render();
  syncMedia();
});

function syncMedia() {
  const item = active();
  if (state.native && (mode() !== 'bili' || state.native.win.closed)) stopNative(false);
  if (state.native && item && state.native.item !== item.id) navigateNative(item);
  const native = state.native?.connected;
  const usingLocal = item && state.local?.id === item.id && mode() === 'film';
  const next = item ? mode() + ':' + item.id + ':' + (native ? 'native' : usingLocal ? state.local.url : '') : '';
  if (next !== state.mediaKey) {
    state.mediaKey = next;
    if (state.currentId !== item?.id) {
      state.lastBulletTime = 0;
      state.shownBullets.clear();
      $('bullets').replaceChildren();
    }
    state.currentId = item?.id;
    resetPlayer();
    if (item && mode() === 'film') {
      video.hidden = false;
      video.muted = state.muted;
      video.src = usingLocal ? state.local.url : base() + '/media/' + item.id;
    }
    if (item && mode() === 'bili' && !native) createFrame(item);
  }
  $('native-cover').hidden = !(native && item);
  if (native) sendNativeState();
  else if (item && mode() === 'bili' && !state.bridgeStatus) {
    const fallback = item.play.playing + ':' + item.play.position;
    if (fallback !== state.fallbackKey) navigateFrame(item);
  }
  attemptSync();
  renderMediaStatus();
}

function createFrame(item) {
  const frame = document.createElement('iframe');
  frame.title = 'B 站视频 · ' + item.title;
  frame.allow = 'autoplay; fullscreen';
  frame.allowFullscreen = true;
  frame.referrerPolicy = 'strict-origin-when-cross-origin';
  frame.addEventListener('load', connectBridge);
  state.frame = frame;
  $('bili-frame').replaceChildren(frame);
  $('bili-frame').hidden = false;
}

function navigateFrame(item) {
  if (!state.frame) return;
  state.bridge?.close();
  state.bridge = null;
  state.bridgeStatus = null;
  state.lastBridgeUpdate = 0;
  state.fallbackKey = item.play.playing + ':' + item.play.position;
  const url = new URL('/player.html', biliOrigin);
  if (item.key.startsWith('BV')) url.searchParams.set('bvid', item.key);
  else url.searchParams.set('aid', item.key.slice(2));
  url.searchParams.set('p', String(item.page));
  url.searchParams.set('t', String(Math.floor(roomTime(item))));
  url.searchParams.set('autoplay', item.play.playing ? '1' : '0');
  url.searchParams.set('muted', state.muted ? '1' : '0');
  url.searchParams.set('danmaku', '0');
  state.frame.src = url.href;
  renderMediaStatus();
}

function connectBridge() {
  const frame = state.frame;
  if (!frame || !frame.src.startsWith(biliOrigin + '/')) return;
  state.bridge?.close();
  const channel = new MessageChannel();
  state.bridge = channel.port1;
  const bridge = state.bridge;
  bridge.onmessage = ({ data }) => {
    if (state.frame !== frame || state.bridge !== bridge || data?.type !== 'status') return;
    if (!Number.isFinite(data.position) || !Number.isFinite(data.duration)) return;
    state.bridgeStatus = data;
    state.lastBridgeUpdate = Date.now();
    if (data.ended && active()?.play.playing && isController() && Date.now() - state.commandAt > 800) {
      state.commandAt = Date.now();
      playback('ended');
    }
    reportDuration(data.duration);
    renderMediaStatus();
    refreshControls();
  };
  frame.contentWindow.postMessage({ type: 'tongmu-connect', version: 1 }, biliOrigin, [channel.port2]);
}

function reportDuration(duration) {
  const item = active();
  if (!item || !isController() || !Number.isFinite(duration) || duration <= 0 || Math.abs(item.play.duration - duration) < 0.25) return;
  const key = state.room.version + ':' + duration;
  if (state.reportedDuration === key) return;
  state.reportedDuration = key;
  playback('duration', duration)?.then(success => {
    if (!success && state.reportedDuration === key) state.reportedDuration = '';
  });
}

function refreshControls() {
  const item = active();
  const max = item?.play.duration || 0;
  const position = roomTime(item);
  const seek = $('seek');
  $('toggle-play').disabled = !item || !isController();
  $('volume').disabled = !item || Boolean(state.native?.connected);
  $('fullscreen').disabled = Boolean(state.native?.connected);
  $('rate').disabled = !item || !isController() || (mode() === 'bili' && !state.bridgeStatus && !state.native?.connected);
  $('rate').value = String(item?.play.rate || 1);
  const seekLimit = max || 1;
  seek.disabled = !max || !isController();
  seek.title = item && !max ? '等播放器读到实际片长后可拖动' : '影片进度';
  if (!state.previewSeeking) {
    seek.max = String(seekLimit);
    seek.value = String(max ? position : 0);
  }
  seek.style.setProperty('--progress', Number(seek.value) / seekLimit * 100 + '%');
  const value = state.previewSeeking ? Number(seek.value) : position;
  const total = max ? time(Math.ceil(max)) : item ? '—' : '0:00';
  const label = time(value) + ' / ' + total;
  if ($('time-label').dataset.time !== label) {
    $('time-label').dataset.time = label;
    $('time-label').replaceChildren(time(value) + ' ', node('span', '', '/'), ' ' + total);
  }
  const title = item?.play.playing ? '暂停' : '播放';
  $('toggle-play').title = title;
  $('toggle-play').setAttribute('aria-label', title);
  icon($('toggle-play').firstElementChild, item?.play.playing ? 'pause' : 'play');
  icon($('volume').firstElementChild, state.muted ? 'mute' : 'volume');
  $('catch-up').hidden = !state.playBlocked || !item?.play.playing || mode() !== 'film';
}

function attemptSync(force = false) {
  const item = active();
  if (!item) return;
  const play = item.play;
  const target = roomTime(item);
  if (mode() === 'bili') {
    if (state.bridgeStatus && state.bridge) {
      if (Date.now() - state.lastBridgeUpdate > 4500) {
        state.bridgeStatus = null;
        renderMediaStatus();
      } else {
        state.bridge.postMessage({ type: 'sync', position: target, playing: play.playing, rate: play.rate, muted: state.muted, force });
      }
    }
    return;
  }
  if (!video.src || video.readyState === 0) return;
  reportDuration(video.duration);
  const drift = target - video.currentTime;
  if ((force || Math.abs(drift) > (play.playing ? 1.5 : 0.25)) && !video.seeking) {
    video.currentTime = Math.min(target, Number.isFinite(video.duration) ? video.duration : target);
  }
  const adjust = play.playing && !video.seeking && Math.abs(drift) > 0.23 && Math.abs(drift) < 1.5;
  video.playbackRate = play.rate * (adjust ? 1 + Math.sign(drift) * 0.08 : 1);
  if (!play.playing) video.pause();
  else if (video.paused && (!state.playBlocked || force) && !state.playRequest && target < (video.duration || Infinity) - 0.1) {
    const pending = video.play();
    state.playRequest = pending;
    pending.then(() => { state.playBlocked = false; }).catch(error => {
      if (error.name === 'NotAllowedError' && state.playRequest === pending) state.playBlocked = true;
    }).finally(() => {
      if (state.playRequest === pending) state.playRequest = null;
      refreshControls();
    });
  }
}

function renderMediaStatus() {
  const item = active();
  const status = $('media-status');
  const signature = JSON.stringify([item?.id, state.room?.controller, state.local?.id, Boolean(state.bridgeStatus), state.bridgeStatus?.blocked, state.statusNote, state.native?.connected]);
  if (signature === state.mediaStatusKey) return;
  state.mediaStatusKey = signature;
  if (!item) { status.hidden = true; return; }
  status.hidden = false;
  const name = state.room.controller === state.me ? '你在控播' : state.room.controller ? labelFor(state.room.controller) + ' 控播' : '正在等待控播人';
  const pieces = [node('span', '', name)];
  if (mode() === 'film') {
    pieces.push(node('span', '', state.local?.id === item.id ? '· 本地文件' : '· 在线播放'));
    const follow = node('button', 'link-button', '跟上进度');
    follow.type = 'button';
    follow.onclick = () => attemptSync(true);
    pieces.push(follow);
  } else {
    if (state.native?.connected) {
      pieces.push(node('span', '', '· 已连接 B 站原网页，保留此标签页即可'));
      status.replaceChildren(...pieces);
      return;
    }
    const launch = node('button', 'button primary compact', '去 B 站同步看 ↗');
    launch.id = 'native-open';
    launch.onclick = openNative;
    pieces.unshift(launch, node('span', '', '需新版同幕扩展 · 沿用你的 B 站登录状态'));
    pieces.push(node('span', '', state.bridgeStatus ? '· 播放器已连接' : '· 网页模式按起播位置跟进'));
    const follow = node('button', 'link-button', '跟上进度');
    follow.type = 'button';
    follow.onclick = () => state.bridgeStatus ? attemptSync(true) : navigateFrame(item);
    const external = node('a', 'link-button', '在 B 站打开 ↗');
    external.href = item.url;
    external.target = '_blank';
    external.rel = 'noopener noreferrer';
    pieces.push(follow, external);
    if (state.bridgeStatus?.blocked) pieces.push(node('span', '', '· 请点播放器内的播放按钮'));
  }
  if (state.statusNote) pieces.push(node('span', '', '· ' + state.statusNote));
  status.replaceChildren(...pieces);
}

$('native-back').onclick = () => stopNative();
$('native-focus').onclick = openNative;
$('toggle-play').onclick = () => {
  const item = active();
  if (!item) return;
  const playing = item.play.playing;
  if (!playing && mode() === 'film' && video.src && video.paused) {
    video.play().then(() => { state.playBlocked = false; }).catch(() => {});
  }
  playback(playing ? 'pause' : 'play');
};
$('seek').oninput = () => { state.previewSeeking = true; refreshControls(); };
$('seek').onchange = () => {
  const value = Number($('seek').value);
  state.previewSeeking = false;
  playback('seek', value);
};
$('rate').onchange = () => playback('rate', Number($('rate').value));
$('catch-up').onclick = () => attemptSync(true);
$('volume').onclick = () => {
  state.muted = !state.muted;
  video.muted = state.muted;
  if (mode() === 'bili' && !state.bridgeStatus && active()) navigateFrame(active());
  else attemptSync();
  const label = state.muted ? '取消静音' : '静音';
  $('volume').title = label;
  $('volume').setAttribute('aria-label', label);
  refreshControls();
};
$('fullscreen').onclick = async () => {
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await $('screen').requestFullscreen();
  } catch { toast('浏览器暂时无法切换全屏。'); }
};
$('bullet-toggle').onclick = () => {
  state.showBullets = !state.showBullets;
  $('bullet-toggle').setAttribute('aria-pressed', String(state.showBullets));
  const label = state.showBullets ? '隐藏弹幕' : '显示弹幕';
  $('bullet-toggle').title = label;
  $('bullet-toggle').setAttribute('aria-label', label);
  if (!state.showBullets) $('bullets').replaceChildren();
};

function bulletPosition() {
  const item = active();
  if (!item) return 0;
  if (mode() === 'film' && video.readyState) return video.currentTime;
  return state.bridgeStatus?.position ?? roomTime(item);
}

function displayBullets() {
  const item = active();
  if (!item || !state.showBullets) return;
  const position = bulletPosition();
  const previous = state.lastBulletTime;
  if (position < previous - 1) {
    for (const message of state.room.messages) {
      if (message.media === item.id && message.position >= position) state.shownBullets.delete(message.id);
    }
  }
  state.lastBulletTime = position;
  const tray = $('bullets');
  const lower = Math.max(0, Math.min(previous, position) - 0.5, position - 1.6);
  for (const message of state.room.messages) {
    if (message.media !== item.id || state.shownBullets.has(message.id)) continue;
    if (message.position < lower || message.position > position + 0.19) continue;
    state.shownBullets.add(message.id);
    const text = node('span', 'bullet', message.text);
    const lane = Array.from({ length: 5 }, (_, index) => index).find(index => !tray.querySelector('[data-lane="' + index + '"]'));
    if (lane === undefined) continue;
    text.dataset.lane = lane;
    text.style.top = (7 + lane * 10) + '%';
    text.style.setProperty('--width', tray.clientWidth + 'px');
    text.addEventListener('animationend', () => text.remove(), { once: true });
    tray.append(text);
  }
}

video.addEventListener('loadedmetadata', () => attemptSync(true));
video.addEventListener('waiting', () => { if (!state.stalledAt) state.stalledAt = Date.now(); });
video.addEventListener('stalled', () => { if (!state.stalledAt) state.stalledAt = Date.now(); });
video.addEventListener('playing', () => {
  state.stalledAt = 0;
  if (state.statusNote) { state.statusNote = ''; renderMediaStatus(); }
});
video.addEventListener('ended', () => {
  if (mode() === 'film' && active()?.play.playing && isController()) playback('ended');
});
video.addEventListener('error', () => {
  if (!active() || mode() !== 'film' || !video.src) return;
  state.statusNote = '播放器无法载入，正在尝试恢复';
  state.stalledAt ||= Date.now();
  renderMediaStatus();
});

setInterval(() => {
  if (state.native?.win.closed) stopNative();
  const item = active();
  const now = Date.now();
  if (item && mode() === 'film' && item.play.playing && state.stalledAt && now - state.stalledAt > 8000 && now - state.lastRepair > 12000) {
    state.lastRepair = now;
    state.stalledAt = now;
    video.load();
  }
  attemptSync();
  displayBullets();
  refreshControls();
}, 350);
setInterval(calibrateClock, 45_000);

render();
calibrateClock();
if (roomId) {
  try {
    openRoom(await request('/api/rooms/' + roomId));
  } catch (error) {
    if (error.status === 401) openDialog('join');
    else openDialog('invalid', error.message || '暂时无法连接房间。');
  }
}
