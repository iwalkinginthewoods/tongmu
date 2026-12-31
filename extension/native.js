(() => {
  // Ordinary Bilibili visits are untouched. Pair only with the exact opener
  // that generated this per-navigation challenge. No Bilibili session access.
  const nonce = /^#tongmu=([a-f0-9]{32})$/.exec(location.hash)?.[1];
  if (!nonce || !window.opener || window.top !== window) return;
  const opener = window.opener;
  const channel = new MessageChannel();
  const port = channel.port1;
  const started = Date.now();
  const path = () => location.pathname.replace(/\/$/, '') + ':' + (new URLSearchParams(location.search).get('p') || '1');
  const initialPath = path();
  let room, media, panel, pending, disposed = false, blocked = false;
  let lastReply = started, lastPing = started, lastChange = 0, lastGesture = 0;
  let durationKey, durationAt = 0, lastTime = 0, expectedSeek, expectedRate, expectedPause, waitingFor;
  const shown = new Set();
  const listeners = new AbortController();
  const send = (type, fields = {}) => port.postMessage({ type, version: room?.version, ...fields });
  const canControl = () => room?.connected && room.current && room.me === room.controller;
  const clock = t => Math.floor(t / 60) + ':' + String(Math.floor(t % 60)).padStart(2, '0');
  const video = () => document.querySelector('.bpx-player-video-wrap video, #bilibili-player video, #playerWrap video');
  function dispose(reason) {
    if (disposed) return;
    disposed = true;
    if (reason) send(reason);
    if (room && media && path() === initialPath) media.pause();
    port.close();
    clearInterval(tick);
    listeners.abort();
    panel?.remove();
  }
  // A room-driven correction must never be echoed back as a user command.
  function control(op, value) {
    if (!canControl()) return;
    waitingFor = { at: room.current.play.at, until: Date.now() + 1600 };
    send('playback', { op, value });
  }
  function localEvent(event) {
    if (event.target !== media || !canControl() || path() !== initialPath || !media.readyState) return;
    const play = room.current.play;
    if (event.type === 'ended') {
      if (play.playing && media.ended) control('ended');
      return;
    }
    // Ignore the site's autoplay, resume-history seek and quality-switch resets.
    const recent = Date.now() - lastGesture < 1800 && lastGesture > lastChange;
    if (event.type === 'seeking') {
      if (expectedSeek != null && Math.abs(media.currentTime - expectedSeek) < 0.5) {
        expectedSeek = null;
      } else if (recent) control('seek', media.currentTime);
    } else if (event.type === 'ratechange') {
      if (media.playbackRate === expectedRate) expectedRate = null;
      else if (recent && [0.5,0.75,1,1.25,1.5,1.75,2].includes(media.playbackRate)) control('rate', media.playbackRate);
    } else if (expectedPause === media.paused) expectedPause = null;
    else if (recent && !media.ended && !media.seeking && media.paused === play.playing) {
      control(media.paused ? 'pause' : 'play');
    }
  }
  for (const event of ['play','pause','seeking','ratechange','ended']) {
    document.addEventListener(event, localEvent, { capture: true, signal: listeners.signal });
  }
  for (const event of ['pointerdown','pointerup','keydown','click']) {
    window.addEventListener(event, e => {
      if (e.isTrusted && e.target.id !== 'tongmu-overlay' &&
          (e.type === 'keydown' || e.target.closest?.('#bilibili-player,#playerWrap,.bpx-player-container'))) lastGesture = Date.now();
    }, { capture: true, signal: listeners.signal });
  }
  function bullets() {
    const tray = panel.bullets;
    const t = media.currentTime;
    if (t < lastTime - 1) {
      tray.replaceChildren();
      shown.clear();
    }
    lastTime = t;
    for (const m of room.messages) {
      if (m.media !== room.current.id || shown.has(m.id) || m.position < t - 1.6 || m.position > t + 0.2) continue;
      shown.add(m.id);
      const line = document.createElement('span');
      line.textContent = m.text;
      line.style.top = (6 + tray.childElementCount % 5 * 10) + '%';
      line.style.setProperty('--width', media.clientWidth + 'px');
      line.onanimationend = () => line.remove();
      tray.append(line);
    }
    if (tray.childElementCount) {
      const rect = media.getBoundingClientRect();
      Object.assign(tray.style, { left: rect.x + 'px', top: rect.y + 'px', width: rect.width + 'px', height: rect.height + 'px' });
    }
  }
  function sync(force = false) {
    if (disposed) return;
    const now = Date.now();
    if (opener.closed || now - lastReply > 25000 || path() !== initialPath) return dispose('detach');
    if (!room) return;
    if (now - lastPing > 5000) { lastPing = now; send('ping'); }
    if (!panel) {
      if (!document.documentElement) return;
      panel = createTongmuPanel(send, () => sync(true), () => dispose('leave'));
      panel.update(room);
    }
    if (!room.connected) return panel.status('房间重连中…', false);
    if (!room.current) {
      media?.pause();
      return panel.status('已播完 · 等待点播', true);
    }
    const current = video();
    if (media !== current) {
      media = current;
      lastChange = now;
      pending = expectedSeek = expectedRate = expectedPause = null;
      blocked = false;
    }
    if (!media || !media.readyState || !Number.isFinite(media.duration) || media.duration <= 0) {
      return panel.status(now - started < 10000 ? '等待 B 站播放器…' : '请检查 B 站播放提示', false);
    }
    const play = room.current.play;
    if (canControl() && Math.abs(play.duration - media.duration) >= 0.25 &&
        (media.duration !== durationKey || now - durationAt > 3000)) {
      durationKey = media.duration;
      durationAt = now;
      send('duration', { value: media.duration });
    }
    bullets();
    if (waitingFor && waitingFor.at === play.at && now < waitingFor.until && !force) return;
    waitingFor = null;
    const target = Math.max(0, Math.min(media.duration, play.position + (play.playing ? (now + room.offset - play.at) / 1000 * play.rate : 0)));
    const drift = target - media.currentTime;
    if (!media.seeking && (force || Math.abs(drift) > (play.playing ? 0.85 : 0.18))) {
      expectedSeek = target;
      media.currentTime = target;
    }
    if (media.playbackRate !== play.rate) {
      expectedRate = play.rate;
      media.playbackRate = play.rate;
    }
    if (!play.playing) {
      blocked = false;
      if (!media.paused) { expectedPause = true; media.pause(); }
    } else if (!media.paused) blocked = false;
    else if (!pending && (!blocked || force) && target < media.duration - 0.1) {
      expectedPause = false;
      const request = pending = media.play();
      request.catch(error => {
        if (pending === request && error.name === 'NotAllowedError') blocked = true;
      }).finally(() => { if (pending === request) pending = null; });
    }
    panel.status(blocked ? '请点「跟上进度」' : (play.playing ? '同步中 ' : '已暂停 ') +
      clock(media.currentTime) + ' / ' + clock(Math.ceil(media.duration)), !blocked);
  }

  port.onmessage = ({ data }) => {
    lastReply = Date.now();
    if (data.type === 'stop') return dispose();
    if (data.type === 'error') return panel?.error(data.text);
    if (data.type === 'pong' && room) room.offset = data.offset;
    if (data.type !== 'room') return;
    if (room?.version !== data.version) {
      durationKey = waitingFor = null;
      shown.clear();
      panel?.bullets.replaceChildren();
    }
    room = data;
    panel?.update(room);
    sync();
  };
  window.addEventListener('pagehide', () => dispose('detach'), { once: true });
  const tick = setInterval(() => sync(), 250);
  opener.postMessage({ type: 'tongmu-player', nonce }, '*', [channel.port2]);
})();
