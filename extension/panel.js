// Isolate the room UI and its keyboard shortcuts from the video page.
function createTongmuPanel(send, follow, exit) {
  const host = document.createElement('div');
  host.id = 'tongmu-overlay';
  host.style.cssText = 'all:initial;position:fixed;inset:0;pointer-events:none;z-index:2147483647';
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = `
  <style>
    * {box-sizing:border-box}
    [hidden]{display:none!important}
    aside{color-scheme:dark;pointer-events:auto;position:absolute;top:88px;right:18px;
      display:flex;flex-direction:column;width:min(320px,96vw);height:min(464px,84vh);
      background:#18171f;color:#f4f1f9;border:1px solid #51485f;border-radius:16px;
      box-shadow:0 12px 46px #09041b55;overflow:hidden;font:14px/1.5 "Microsoft YaHei",system-ui,sans-serif}
    header,nav,form,.row,#sync,.by{display:flex;align-items:center;gap:9px}
    header{background:linear-gradient(120deg,#322846,#221f30);padding:12px 14px;cursor:grab;user-select:none;touch-action:none}
    header:active{cursor:grabbing}
    svg{flex:none;width:26px;fill:#bda6ff}
    .grow{flex:1;min-width:0}
    .cut{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    small,.by{display:block;color:#b5aec5;font-size:12px}
    small{margin-top:2px}
    b{font-weight:650}
    button,input{font:inherit;font-size:13px;border:0;border-radius:8px}
    button{background:#312942;padding:6px 10px;color:#dbcbff;cursor:pointer;white-space:nowrap}
    button:hover{filter:brightness(1.22);background-color:#443758}
    button:focus-visible,input:focus-visible{outline:2px solid #b39dff}
    .primary,.primary:hover{background:#b9a1ff;color:#1b1132;font-weight:bold}
    .quiet{background:none;color:#c6bbd8}
    #fold{font-size:20px;line-height:18px}
    #sync{padding:9px 14px;font-size:12px;color:#bcb4cb;background:#201e2a}
    #sync button,.row button{padding:4px 7px;font-size:12px}
    i{width:7px;height:7px;border-radius:50%;background:#82e4b4;flex:none}
    .offline{background:#f7b476}
    nav{border-bottom:1px solid #373245;gap:0;padding:0 6px}
    nav button{flex:1;border-radius:0;padding:10px 4px;background:none;border-bottom:2px solid transparent;color:#bab3c9}
    button[aria-pressed=true]{color:#d0bfff;border-color:#b39dff;font-weight:bold}
    section{display:flex;flex:1;min-height:0;flex-direction:column}
    .list{flex:1;overflow:auto;overscroll-behavior:contain;padding:4px 14px;scrollbar-width:thin;scrollbar-color:#514764 transparent}
    .empty{display:grid;place-items:center;height:100%;color:#aea6bd;font-size:13px}
    .row{min-height:46px;padding:10px 0;border-bottom:1px solid #2a2734;font-size:13px}
    .num{color:#bda7fd;min-width:18px;text-align:center}
    .avatar{height:29px;width:29px;border-radius:10px;background:#3c3155;display:grid;place-items:center;color:#d8c8ff}
    .by{display:flex;font-size:12px;color:#cbb7ff}
    time{margin-left:auto;color:#9691a4;font-size:11px}
    article{margin:11px 0}
    p{margin:3px 0;overflow-wrap:anywhere;white-space:pre-wrap}
    form{border-top:1px solid #373245;padding:12px;gap:6px}
    input{min-width:0;flex:1;padding:8px 9px;background:#100f17;border:1px solid #41384f;color:inherit}
    #bullet[aria-pressed=true]{background:#554475}
    #error{color:#ffc1c9;background:#462d40;padding:6px 12px;font-size:12px}
    aside.folded{width:auto;height:auto;border-radius:24px}
    .folded>:not(header),.folded header>:not(svg,#fold,#brief){display:none}
    .folded header{padding:8px 10px}
    #brief{font-size:12px}
    #danmaku{position:absolute;overflow:hidden;pointer-events:none}
    #danmaku span{position:absolute;white-space:nowrap;left:100%;color:white;font:bold 23px/1.5 sans-serif;text-shadow:0 1px 3px black,0 0 5px black;animation:slide 7s linear forwards}
    @keyframes slide{to{transform:translateX(calc(-100% - var(--width)))}}
  </style>
  <div id="danmaku"></div>
  <aside aria-label="同幕放映室">
    <header>
      <svg viewBox="0 0 28 28"><rect x="1" y="3" width="26" height="22" rx="6"/><path fill="#2b2042" d="M11 9l8 5-8 5z"/></svg>
      <div class="grow cut"><b id="title"></b><small class="cut" id="subtitle"></small></div>
      <span id="brief" hidden></span>
      <button class="quiet" id="leave">离开</button>
      <button class="quiet" id="fold" title="收起浮窗">−</button>
    </header>
    <div id="sync"><i></i><span class="grow cut" id="info"></span><button id="play" class="primary">播放</button><button id="follow">跟上进度</button></div>
    <div id="error" hidden></div>
    <nav><button id="chatTab">聊天室</button><button id="queueTab"></button><button id="peopleTab"></button></nav>
    <section id="chat">
      <div class="list" id="messages" role="log"></div>
      <form id="say"><button type="button" id="bullet" aria-pressed="false" title="切换聊天或房间弹幕">聊天</button>
      <input aria-label="聊天消息" placeholder="和朋友聊聊…" maxlength="300" required autocomplete="off"><button class="primary">发送</button></form>
    </section>
    <section id="queue" hidden><div class="list" id="videos"></div>
      <form id="add"><input aria-label="B 站链接" maxlength="1200" placeholder="粘贴 B 站链接或 BV 号" required autocomplete="off"><button class="primary">点播</button></form>
    </section>
    <section id="people" hidden><div class="list" id="members"></div></section>
  </aside>`;
  const $ = id => root.getElementById(id);
  const box = root.querySelector('aside');
  const head = root.querySelector('header');
  const list = $('messages');
  const node = (tag, text, cls = '') => {
    const el = document.createElement(tag);
    el.textContent = text;
    el.className = cls;
    return el;
  };
  let room, drag, timer, moved = false, unread = 0, tab = 'chat', bullet = false, lastMessage, lastList;
  const folded = () => box.classList.contains('folded');
  const controller = () => room.me === room.controller;
  const name = id => room.members.find(m => m.id === id)?.name || '成员';
  function place(x, y) {
    box.style.left = Math.max(0, Math.min(innerWidth - box.offsetWidth, x)) + 'px';
    box.style.top = Math.max(0, Math.min(innerHeight - box.offsetHeight, y)) + 'px';
  }
  function resize() {
    const r = box.getBoundingClientRect();
    if (moved) place(r.left, r.top);
    else box.style.top = Math.max(0, Math.min(88, innerHeight - r.height - 8)) + 'px';
  }
  function mount() {
    (document.fullscreenElement || document.documentElement).append(host);
    resize();
  }
  mount();
  window.addEventListener('resize', resize);
  document.addEventListener('fullscreenchange', mount);
  head.onpointerdown = e => {
    if (e.target.closest('button') || e.button) return;
    const rect = box.getBoundingClientRect();
    drag = [e.clientX - rect.left, e.clientY - rect.top];
    head.setPointerCapture(e.pointerId);
  };
  head.onpointermove = e => {
    if (!drag) return;
    moved = true;
    place(e.clientX - drag[0], e.clientY - drag[1]);
  };
  head.onlostpointercapture = () => { drag = null; };
  for (const event of ['keydown','keypress','keyup','click','dblclick','wheel','pointerdown']) {
    box.addEventListener(event, e => e.stopPropagation());
  }

  function counts() {
    $('chatTab').textContent = '聊天室' + (unread ? ' · ' + unread : '');
    $('brief').textContent = unread ? unread + ' 条新消息' : '同幕';
    $('brief').hidden = !folded();
  }
  function select(next) {
    tab = next;
    for (const key of ['chat','queue','people']) {
      $(key).hidden = next !== key;
      $(key + 'Tab').setAttribute('aria-pressed', String(next === key));
    }
    if (next === 'chat' && !folded()) {
      unread = 0;
      list.scrollTop = list.scrollHeight;
    }
    counts();
  }
  for (const key of ['chat','queue','people']) $(key + 'Tab').onclick = () => select(key);
  select('chat');
  $('fold').onclick = () => {
    const rect = box.getBoundingClientRect();
    box.classList.toggle('folded');
    $('fold').textContent = folded() ? '+' : '−';
    $('fold').title = folded() ? '展开浮窗' : '收起浮窗';
    select(tab);
    if (moved) place(rect.right - box.offsetWidth, rect.top);
    else resize();
  };
  $('leave').onclick = exit;
  $('follow').onclick = follow;
  $('play').onclick = () => {
    if (controller() && room.current) send('playback', { op: room.current.play.playing ? 'pause' : 'play' });
  };
  $('bullet').onclick = () => {
    bullet = !bullet && Boolean(room.current);
    $('bullet').textContent = bullet ? '弹幕' : '聊天';
    $('bullet').setAttribute('aria-pressed', String(bullet));
    $('say').elements[1].placeholder = bullet ? '发送房间弹幕…' : '和朋友聊聊…';
    $('say').elements[1].focus();
  };
  for (const id of ['say','add']) {
    $(id).onsubmit = e => {
      e.preventDefault();
      const input = $(id).querySelector('input');
      const text = input.value.trim();
      if (!room.connected || !text) return;
      if (id === 'say') send('chat', { text, bullet });
      else send('queue', { url: text });
      input.value = '';
    };
  }
  function update(next) {
    room = next;
    const people = room.members.filter(m => m.online);
    $('title').textContent = room.title;
    $('subtitle').textContent = '同幕  ·  ' + (room.controller ? controller() ? '你在控播' : name(room.controller) + ' 控播' : '等待点播');
    $('peopleTab').textContent = '在线 ' + people.length;
    $('queueTab').textContent = '待播 ' + room.queue.length;
    $('play').hidden = !controller();
    $('play').textContent = room.current?.play.playing ? '暂停' : '播放';
    $('follow').hidden = !room.current;
    $('bullet').hidden = !room.current;
    if (!room.current && bullet) $('bullet').click();
    const last = room.messages.at(-1)?.id || '';
    if (lastMessage !== last) {
      const bottom = list.scrollHeight - list.scrollTop - list.clientHeight < 45 || !lastMessage;
      if (lastMessage !== undefined && (tab !== 'chat' || folded())) unread++;
      counts();
      lastMessage = last;
      list.replaceChildren(...room.messages.map(m => {
        const row = node('article', '');
        const by = node('div', '', 'by');
        by.append(node('b', m.name, 'cut'));
        if (m.media) by.append(node('span', '弹幕'));
        by.append(node('time', new Date(m.at).toLocaleTimeString('zh-CN', { hour:'2-digit',minute:'2-digit' })));
        row.append(by, node('p', m.text));
        return row;
      }));
      if (!last) list.append(node('div', '还没有消息，来打个招呼吧', 'empty'));
      if (bottom) list.scrollTop = list.scrollHeight;
    }
    const key = JSON.stringify([people, room.controller, room.current?.id, room.queue]);
    if (lastList === key) return;
    lastList = key;
    $('members').replaceChildren(...people.map(m => {
      const row = node('div', '', 'row');
      row.append(node('span', Array.from(m.name)[0], 'avatar'), node('span', m.name + (room.me === m.id ? '（你）' : ''), 'grow cut'));
      if (m.id === room.host) row.append(node('small', '房主'));
      if (m.id === room.controller) row.append(node('small', '控播'));
      row.append(node('i', ''));
      return row;
    }));
    $('videos').replaceChildren(...[room.current, ...room.queue].filter(Boolean).map((v,i) => {
      const row = node('div', '', 'row');
      const meta = node('div', '', 'grow');
      meta.append(node('div', v.title, 'cut'), node('small', (i ? '' : '当前 · ') + name(v.owner) + ' 点播', 'cut'));
      row.append(node('span', i || '▶', 'num'), meta);
      if (room.me === room.host || (i ? v.owner === room.me : controller())) {
        const btn = node('button', i ? '移除' : '下一条');
        btn.onclick = () => send(i ? 'remove' : 'skip', { id:v.id });
        row.append(btn);
      }
      return row;
    }));
    if (!room.current) $('videos').append(node('div','队列已播完，添加下一条吧','empty'));
  }
  return {
    update,
    status(text, ready) {
      if ($('info').textContent !== text) $('info').textContent = text;
      root.querySelector('#sync i').classList.toggle('offline', !ready);
    },
    error(text) {
      $('error').textContent = text;
      $('error').hidden = false;
      clearTimeout(timer);
      timer = setTimeout(() => { $('error').hidden = true; }, 5000);
    },
    bullets: $('danmaku'),
    remove() {
      window.removeEventListener('resize', resize);
      document.removeEventListener('fullscreenchange', mount);
      host.remove();
    },
  };
}
