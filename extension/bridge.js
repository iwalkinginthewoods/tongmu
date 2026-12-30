(() => {
  if (window.parent === window) return;
  let port = null;
  let pending = null;
  let blocked = false;
  let playback = null;

  function getVideo() {
    if (playback?.isConnected) return playback;
    const videos = Array.from(document.querySelectorAll('video'));
    playback = videos.find(video => video.readyState && video.videoWidth > 0) || videos[0] || null;
    return playback;
  }

  function report() {
    const video = getVideo();
    if (!video || !port || !Number.isFinite(video.duration) || video.duration <= 0) return;
    port.postMessage({
      type: 'status', position: video.currentTime, duration: video.duration,
      playing: !video.paused, ended: video.ended, blocked,
    });
  }

  function sync(command) {
    const video = getVideo();
    if (!video || !video.readyState || !Number.isFinite(video.duration)) return;
    if (!Number.isFinite(command.position) || !Number.isFinite(command.rate) ||
        typeof command.playing !== 'boolean' || typeof command.muted !== 'boolean') return;
    const position = Math.min(video.duration, Math.max(0, command.position));
    const rate = Math.min(2, Math.max(0.5, command.rate));
    const drift = position - video.currentTime;
    if (!video.seeking && (command.force || Math.abs(drift) > (command.playing ? 1.5 : 0.25))) video.currentTime = position;
    const nudge = command.playing && !video.seeking && Math.abs(drift) > 0.23 && Math.abs(drift) <= 1.5;
    video.playbackRate = rate * (nudge ? 1 + Math.sign(drift) * 0.08 : 1);
    video.muted = command.muted;
    if (!command.playing) {
      video.pause();
      blocked = false;
    } else if (video.paused && (!blocked || command.force) && !pending && position < video.duration - 0.15) {
      pending = video.play();
      pending.then(() => { blocked = false; }).catch(error => {
        if (error.name === 'NotAllowedError') blocked = true;
      }).finally(() => { pending = null; report(); });
    } else if (!video.paused) blocked = false;
  }

  window.addEventListener('message', event => {
    if (event.source !== window.parent || !/^https?:\/\//.test(event.origin) ||
        event.data?.type !== 'tongmu-connect' || event.data.version !== 1 || event.ports.length !== 1) return;
    port?.close();
    port = event.ports[0];
    port.onmessage = message => {
      if (message.data?.type === 'sync') sync(message.data);
    };
    report();
  });

  setInterval(report, 350);
})();
