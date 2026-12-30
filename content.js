// 핀뷰 PinView - 유튜브 미리보기 고정
// 유튜브가 마우스오버로 재생하는 미리보기 플레이어를 그대로 쓰면서,
// 고정 중에는 마우스 이탈/진입 이벤트가 유튜브에 전달되지 않게 막는다.
// 유튜브가 미리보기 영상을 틀지 않는 곳(채널, 추천 목록 등)에서는
// 원래 영상 페이지를 iframe으로 열고 플레이어만 보이게 한다.
(() => {
  'use strict';
  if (window.__yppLoaded) return;
  window.__yppLoaded = true;

  const root = document.documentElement;
  const MODE_KEY = 'ypp-mode';
  const IDLE_MS = 2500;
  const HOVER_MS = 700;      // 유튜브 자체 미리보기가 시작될 시간을 준 뒤에 버튼을 보인다.
  const LOAD_MS = 15000;     // iframe 재생이 이 시간 안에 시작되지 않으면 포기한다.

  // MAIN world에서는 chrome.i18n을 쓸 수 없어 문구를 직접 고른다. 유튜브 표시 언어를 따른다.
  const TEXT = {
    ko: {
      pin: '고정해서 보기 (P)', pinShort: '고정 (P)', play: '재생', pause: '일시정지', playTip: '재생/일시정지 (스페이스)',
      mute: '음소거', unmute: '소리 켜기', muteTip: '음소거 (M)',
      open: '원래 페이지에서 듣기', openTip: '소리가 나는 원래 영상 페이지로 이동 (M)',
      cc: '자막', ccTip: '자막 켜기/끄기 (C)', small: '작게', large: '크게', sizeTip: '크기 전환 (S)',
      full: '전체화면', fullTip: '전체화면 (F)', close: '닫기', closeTip: '고정 해제 (Esc)',
      seek: '재생 위치', volume: '음량',
      silent: '유튜브가 미리보기 소리를 제공하지 않는 영상입니다. 소리는 원래 페이지에서 들을 수 있습니다.',
      error: '유튜브 재생 오류입니다. 페이지를 새로고침해 주세요.',
      blocked: '여기서는 재생할 수 없는 영상입니다. 영상을 클릭해 원래 페이지에서 봐 주세요.',
    },
    en: {
      pin: 'Pin (P)', pinShort: 'Pin (P)', play: 'Play', pause: 'Pause', playTip: 'Play/pause (Space)',
      mute: 'Mute', unmute: 'Unmute', muteTip: 'Mute (M)',
      open: 'Open with sound', openTip: 'Go to the regular video page, which has sound (M)',
      cc: 'CC', ccTip: 'Captions on/off (C)', small: 'Small', large: 'Large', sizeTip: 'Change size (S)',
      full: 'Full screen', fullTip: 'Full screen (F)', close: 'Close', closeTip: 'Unpin (Esc)',
      seek: 'Position', volume: 'Volume',
      silent: 'YouTube does not provide sound for this preview. Open the video page to hear it.',
      error: 'YouTube playback error. Please reload the page.',
      blocked: 'This video cannot be played here. Click it to watch on its own page.',
    },
  };
  let text = TEXT.en;

  let pinned = false;
  let videoId = null;
  let wasMuted = true;
  let seeking = false;
  let idleTimer = 0;
  let mouse = { x: -1, y: -1 };
  let swallowClick = false;
  let resumeOnHover = false; // 해제하면서 멈춘 미리보기에 다시 마우스를 올리면 재생
  let ui = null;
  let frame = null;          // 영상 페이지로 고정했을 때의 iframe. null이면 유튜브 자체 미리보기를 고정한 것이다.
  let frameReady = false;
  let frameSince = 0;
  let hover = null;          // 마우스가 올라간 썸네일 { id, el, since }
  let pinnedThumb = null;
  let pausedPlayers = [];    // 고정하면서 멈춘 원래 영상

  const host = () => document.querySelector('ytd-video-preview');
  const isPlayer = (p) => !!p && typeof p.getPlayerState === 'function';
  const inlinePlayer = () => {
    const p = document.querySelector('ytd-video-preview #inline-preview-player');
    return isPlayer(p) ? p : null;
  };
  // iframe도 같은 www.youtube.com이라 안쪽 플레이어의 함수를 그대로 부를 수 있다.
  const framePlayer = () => {
    const p = frame?.contentDocument?.querySelector('#movie_player');
    return isPlayer(p) ? p : null;
  };
  const inAd = (p) => p.classList.contains('ad-showing'); // 앞 광고 중에는 재생 상태가 -1로 나온다.
  const player = () => (frame ? framePlayer() : inlinePlayer());
  const previewActive = () => {
    const h = host();
    return !!(h && inlinePlayer() && h.classList.contains('ytdVideoPreviewActive'));
  };
  // 유튜브가 미리보기 소리를 제공하지 않는 영상인지 (주로 음악). 이때는 unMute()를 불러도 소리가 나지 않는다.
  const silentOnly = () => !frame &&
    player()?.getPlayerResponse?.()?.playerConfig?.inlinePlaybackConfig?.showAudioControls === false;
  const currentId = () => player()?.getVideoData?.()?.video_id || null;

  // ---------- 썸네일 찾기 ----------
  const THUMB = 'yt-thumbnail-view-model, ytd-thumbnail, a.ytp-videowall-still, a.ytp-modern-videowall-still, a.ytp-ce-covering-overlay';
  function linkId(a) {
    let url;
    try { url = new URL(a.href, location.href); } catch { return null; }
    if (url.origin !== location.origin) return null;
    const id = url.pathname === '/watch' ? url.searchParams.get('v') : url.pathname.match(/^\/(?:shorts|live)\/([^/]+)/)?.[1];
    return /^[\w-]{11}$/.test(id || '') ? id : null;
  }
  function findThumb() {
    const hit = document.elementFromPoint(mouse.x, mouse.y);
    if (!hit || hit.closest('ytd-ad-slot-renderer')) return null;
    let el = hit.closest(THUMB);
    let a = el && (el.closest('a[href]') || el.querySelector('a[href]'));
    if (!el) {
      a = hit.closest('a[href]');
      el = hit.closest('img') || a?.querySelector('img');
      const r = el?.getBoundingClientRect();
      if (!r || r.width < 90 || mouse.x < r.left || mouse.x > r.right || mouse.y < r.top || mouse.y > r.bottom) return null;
    }
    const id = a && linkId(a);
    return id ? { id, el } : null;
  }
  function trackHover() {
    const t = findThumb();
    if (!t) hover = null;
    else if (!hover || hover.id !== t.id) hover = { ...t, since: Date.now() };
    else hover.el = t.el;
  }
  const hoverReady = () => !!hover && Date.now() - hover.since >= HOVER_MS;

  // ---------- 이벤트 차단 ----------
  const HOVER_EVENTS = [
    'mouseenter', 'mouseleave', 'mouseover', 'mouseout', 'mousemove',
    'pointerenter', 'pointerleave', 'pointerover', 'pointerout', 'pointermove',
  ];
  for (const type of HOVER_EVENTS) {
    window.addEventListener(type, (e) => {
      if (type === 'mousemove') {
        mouse = { x: e.clientX, y: e.clientY };
        if (pinned) wake();
        else updatePinButton();
      }
      if (pinned) e.stopImmediatePropagation();
    }, true);
  }
  // 다른 창이나 탭으로 옮겨도 미리보기가 끝나지 않게 한다.
  for (const type of ['blur', 'visibilitychange']) {
    window.addEventListener(type, (e) => {
      if (pinned && (e.target === window || e.target === document)) e.stopImmediatePropagation();
    }, true);
  }

  // ---------- 고정 버튼 ----------
  // 버튼은 마우스를 받지 않으므로 좌표로 클릭을 판정한다.
  function overPinButton(x, y) {
    if (!ui || pinned || !ui.pin.classList.contains('ypp-on')) return false;
    const r = ui.pin.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  }
  function updatePinButton() {
    if (!ui) return;
    let show = false;
    const inline = !pinned && previewActive();
    if (pinned || inline) hover = null; else trackHover();
    if (inline || (!pinned && hoverReady())) {
      const r = (inline ? host() : hover.el).getBoundingClientRect();
      show = r.width > 0 && mouse.x >= r.left && mouse.x <= r.right && mouse.y >= r.top && mouse.y <= r.bottom;
      if (show) {
        const small = r.width < 220, gap = small ? 4 : 10;
        const label = small ? text.pinShort : text.pin;
        if (ui.pin.textContent !== label) ui.pin.textContent = label;
        ui.pin.classList.toggle('ypp-small', small);
        ui.pin.style.left = `${r.left + gap}px`;
        ui.pin.style.top = `${r.top + gap}px`;
        if (inline && resumeOnHover) {
          resumeOnHover = false;
          inlinePlayer().playVideo();
        }
      }
    }
    ui.pin.classList.toggle('ypp-on', show);
    ui.pin.classList.toggle('ypp-hot', overPinButton(mouse.x, mouse.y));
  }
  for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) {
    window.addEventListener(type, (e) => {
      if (type === 'pointerdown') swallowClick = e.button === 0 && overPinButton(e.clientX, e.clientY);
      if (!swallowClick) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (type === 'click') {
        swallowClick = false;
        pin();
      }
    }, true);
  }

  // ---------- 고정 / 해제 ----------
  function savedMode() {
    try { return localStorage.getItem(MODE_KEY) === 'mini' ? 'mini' : 'full'; } catch { return 'full'; }
  }
  function setMode(mode) {
    root.dataset.ypp = mode;
    ui.mode.textContent = mode === 'full' ? text.small : text.large;
    try { localStorage.setItem(MODE_KEY, mode); } catch { /* 저장 못 해도 동작에는 지장 없음 */ }
    window.dispatchEvent(new Event('resize'));
  }
  // 소리가 겹치지 않게 페이지에서 재생 중인 영상을 멈추고, 해제하면 이어서 재생한다.
  function pauseOthers() {
    pausedPlayers = [...document.querySelectorAll('#movie_player, #c4-player, #shorts-player')]
      .filter((p) => isPlayer(p) && ([1, 3].includes(p.getPlayerState()) || (inAd(p) && !p.querySelector('video')?.paused)));
    pausedPlayers.forEach((p) => p.pauseVideo());
  }
  // 광고 중에는 유튜브 컨트롤(건너뛰기 등)을 그대로 둔다.
  const FRAME_CSS = `
    html { overflow: hidden !important; background: #000 !important; }
    body > * { visibility: hidden !important; }
    #movie_player {
      visibility: visible !important; position: fixed !important; inset: 0 !important;
      width: 100vw !important; height: 100vh !important; z-index: 2147483647 !important;
      background: #000 !important; border-radius: 0 !important;
    }
    #movie_player .html5-video-container { width: 100% !important; height: 100% !important; }
    #movie_player video {
      inset: 0 !important; width: 100% !important; height: 100% !important; object-fit: contain !important;
    }
    #movie_player:not(.ad-showing) :is(.ytp-chrome-bottom, .ytp-chrome-top, .ytp-gradient-bottom, .ytp-gradient-top, .iv-branding) {
      display: none !important;
    }`;
  function openFrame(id) {
    const f = el('iframe', 'ypp-frame', { allow: 'autoplay; encrypted-media; fullscreen', src: `/watch?v=${id}` });
    frame = f;
    frameReady = false;
    frameSince = Date.now();
    root.append(f);
    const timer = setInterval(() => {
      if (frame !== f) { clearInterval(timer); return; }
      const d = f.contentDocument;
      if (!d?.head || d.location.pathname !== '/watch') return;
      clearInterval(timer);
      const style = d.createElement('style');
      style.textContent = FRAME_CSS;
      d.head.append(style);
      f.classList.add('ypp-styled');
      listenKeys(f.contentWindow); // 안쪽 페이지가 초점을 가져가도 단축키가 되게 한다.
    }, 50);
  }
  function pin() {
    const inline = previewActive();
    if (pinned || !(inline || hoverReady())) return;
    buildUi();
    pinned = true;
    resumeOnHover = false;
    pauseOthers();
    // 영상 페이지는 추천 목록이 오른쪽에 있으므로 작은 화면을 왼쪽에 둔다.
    root.toggleAttribute('data-ypp-left', location.pathname === '/watch');
    if (inline) {
      const p = player();
      videoId = currentId();
      wasMuted = p.isMuted();
      root.dataset.yppSrc = 'inline';
      p.unMute();
      p.playVideo();
    } else {
      videoId = hover.id;
      pinnedThumb = hover.el;
      root.dataset.yppSrc = 'page';
      ui.seek.value = 0;
      ui.time.textContent = '0:00';
      openFrame(videoId);
    }
    setMode(savedMode());
    updatePinButton();
    wake();
    refresh();
    if (silentOnly()) toast(text.silent);
  }
  function openWatchPage() {
    const url = `/watch?v=${encodeURIComponent(videoId)}&t=${Math.floor(player()?.getCurrentTime() || 0)}s`;
    unpin();
    location.assign(url);
  }
  function leave(node) {
    for (const type of ['mouseout', 'mouseleave']) {
      node.dispatchEvent(new MouseEvent(type, { bubbles: type === 'mouseout', relatedTarget: document.body }));
    }
  }
  function closeFrame() {
    frame.remove();
    frame = null;
    delete root.dataset.yppAd;
    // 막아 두었던 이탈을 알려 썸네일의 움직이는 그림을 멈춘다.
    for (let n = pinnedThumb; n && n !== document.body; n = n.parentElement) leave(n);
    pinnedThumb = null;
  }
  function unpin(e) {
    if (!pinned) return;
    pinned = false;
    seeking = false;
    clearTimeout(idleTimer);
    delete root.dataset.ypp;
    delete root.dataset.yppSrc;
    if (document.fullscreenElement === root) document.exitFullscreen().catch(() => {});
    const p = player();
    if (frame) closeFrame();
    else if (p) {
      if (wasMuted) p.mute();
      p.pauseVideo();
      resumeOnHover = true;
      // 막아 두었던 이탈을 유튜브에 알려 미리보기를 정상 종료시킨다.
      leave(p);
    }
    // 다른 페이지로 가는 중이면 이전 영상을 다시 틀지 않는다.
    if (e?.type !== 'yt-navigate-start') pausedPlayers.forEach((q) => q.isConnected && q.playVideo());
    pausedPlayers = [];
    window.dispatchEvent(new Event('resize'));
    updatePinButton();
  }

  // ---------- 조작 ----------
  function togglePlay() {
    const p = player();
    if (!p) return;
    const state = p.getPlayerState();
    if (state === 1 || state === 3) p.pauseVideo(); else p.playVideo();
    setTimeout(refresh, 80);
  }
  function toggleMute() {
    const p = player();
    if (!p) return;
    if (silentOnly()) { openWatchPage(); return; }
    if (p.isMuted()) p.unMute(); else p.mute();
    setTimeout(refresh, 80);
  }
  function toggleCaptions() {
    const p = player();
    if (p && typeof p.toggleSubtitles === 'function') p.toggleSubtitles();
  }
  function seekBy(sec) {
    const p = player();
    if (!p) return;
    p.seekTo(Math.max(0, Math.min(p.getDuration() - 1, p.getCurrentTime() + sec)), true);
    setTimeout(refresh, 80);
  }
  function volumeBy(delta) {
    const p = player();
    if (!p) return;
    p.unMute();
    p.setVolume(Math.max(0, Math.min(100, p.getVolume() + delta)));
    setTimeout(refresh, 80);
  }
  function toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else {
      setMode('full');
      root.requestFullscreen().catch(() => {});
    }
  }

  // ---------- 단축키 (한글 입력 상태에서도 되도록 e.code 사용) ----------
  const KEYS = {
    Escape: () => unpin(), KeyP: () => unpin(), Space: togglePlay, KeyK: togglePlay, KeyM: toggleMute, KeyC: toggleCaptions,
    KeyF: toggleFullscreen,
    KeyS: () => setMode(root.dataset.ypp === 'full' ? 'mini' : 'full'),
    ArrowLeft: () => seekBy(-5), ArrowRight: () => seekBy(5),
    KeyJ: () => seekBy(-10), KeyL: () => seekBy(10),
    ArrowUp: () => volumeBy(5), ArrowDown: () => volumeBy(-5),
  };
  const heldKeys = new Set();
  function onKeydown(e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const t = e.composedPath()[0];
    const ours = !!(ui && ui.box.contains(t));
    if (!ours && t instanceof Element && (t.isContentEditable || t.matches('input, textarea, select'))) return;
    if (!pinned) {
      if (e.code === 'KeyP' && !e.repeat && (previewActive() || hoverReady())) {
        e.preventDefault();
        e.stopImmediatePropagation();
        pin();
      }
      return;
    }
    if (ours && e.code === 'Space' && t.tagName === 'BUTTON') return; // 포커스된 버튼 누르기
    const action = KEYS[e.code];
    if (!action) {
      // 뒤에 멈춰 둔 원래 영상이 유튜브 단축키에 반응하지 않게 한다.
      if (/^(Digit\d|Numpad\d|KeyT|KeyI)$/.test(e.code)) e.stopImmediatePropagation();
      return;
    }
    e.preventDefault();
    e.stopImmediatePropagation();
    heldKeys.add(e.code);
    wake();
    action();
  }
  function onKeyup(e) {
    if (heldKeys.delete(e.code)) e.stopImmediatePropagation();
  }
  function listenKeys(target) {
    target.addEventListener('keydown', onKeydown, true);
    target.addEventListener('keyup', onKeyup, true);
  }
  listenKeys(window);

  // ---------- 화면 ----------
  function fmt(sec) {
    sec = Math.max(0, Math.floor(sec || 0));
    const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, s = String(sec % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  }
  function wake() {
    if (!ui) return;
    ui.box.classList.remove('ypp-idle');
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => { if (pinned && !seeking) ui.box.classList.add('ypp-idle'); }, IDLE_MS);
  }
  function refresh() {
    if (!pinned) return;
    // 유튜브가 미리보기를 끝냈거나 다른 영상으로 바꿨으면 고정을 푼다.
    if (!frame && (!previewActive() || currentId() !== videoId)) { unpin(); return; }
    const p = player();
    const state = p?.getPlayerState();
    if (frame && !frameReady) {
      const status = p?.getPlayerResponse?.()?.playabilityStatus?.status;
      if (state === 1 || (p && inAd(p))) {
        frameReady = true;
        p.unMute();
      } else if ((status && status !== 'OK') || Date.now() - frameSince > LOAD_MS) {
        unpin();
        toast(text.blocked);
        return;
      }
    }
    if (!p) return; // iframe을 불러오는 중
    // 재생 오류가 나면 검은 화면에 갇히지 않도록 목록으로 돌려보낸다.
    if (p.querySelector('.ytp-error')?.checkVisibility()) {
      const message = frame ? text.blocked : text.error;
      unpin();
      toast(message);
      return;
    }
    if (frame) {
      // 광고가 나오는 동안에는 광고를 직접 누르거나 건너뛸 수 있게 화면을 비켜 준다.
      const ad = inAd(p);
      if (ad !== root.hasAttribute('data-ypp-ad')) {
        root.toggleAttribute('data-ypp-ad', ad);
        if (!ad) window.focus();
      }
      if (state === 0 && !ad) { unpin(); return; }
    }
    const dur = p.getDuration() || 0, cur = p.getCurrentTime() || 0;
    ui.play.textContent = state === 1 || state === 3 ? text.pause : text.play;
    const silent = silentOnly();
    ui.mute.textContent = silent ? text.open : p.isMuted() ? text.unmute : text.mute;
    ui.mute.title = silent ? text.openTip : text.muteTip;
    ui.vol.hidden = silent;
    ui.vol.value = p.isMuted() ? 0 : p.getVolume();
    if (!seeking) {
      ui.seek.max = dur;
      ui.seek.value = cur;
      ui.time.textContent = `${fmt(cur)} / ${fmt(dur)}`;
    }
  }
  function toast(message) {
    document.getElementById('ypp-toast')?.remove();
    const t = el('div', 'ypp-toast', { textContent: message });
    t.setAttribute('role', 'status');
    root.append(t);
    setTimeout(() => t.remove(), 5000);
  }
  function el(tag, id, props = {}) {
    const n = document.createElement(tag);
    if (id) n.id = id;
    return Object.assign(n, props);
  }
  function buildUi() {
    if (ui) return;
    text = (root.lang || navigator.language).toLowerCase().startsWith('ko') ? TEXT.ko : TEXT.en;
    const button = (label, title, fn) => {
      const b = el('button', '', { type: 'button', textContent: label, title });
      b.addEventListener('click', () => { fn(); b.blur(); });
      return b;
    };
    const range = (id, label, max, step) => {
      const r = el('input', id, { type: 'range', min: 0, max, step, value: 0 });
      r.setAttribute('aria-label', label);
      return r;
    };
    const box = el('div', 'ypp-ui');
    const stage = el('div', 'ypp-stage');
    const bar = el('div', 'ypp-bar');
    ui = {
      box,
      pin: el('div', 'ypp-pin', { textContent: text.pin }),
      play: button(text.pause, text.playTip, togglePlay),
      seek: range('ypp-seek', text.seek, 100, 'any'),
      time: el('span', 'ypp-time'),
      mute: button(text.mute, text.muteTip, toggleMute),
      vol: range('ypp-vol', text.volume, 100, 1),
      cc: button(text.cc, text.ccTip, toggleCaptions),
      mode: button(text.small, text.sizeTip, () => setMode(root.dataset.ypp === 'full' ? 'mini' : 'full')),
      full: button(text.full, text.fullTip, toggleFullscreen),
      close: button(text.close, text.closeTip, () => unpin()),
    };
    stage.addEventListener('click', togglePlay);
    box.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
    ui.seek.addEventListener('input', () => {
      seeking = true;
      ui.time.textContent = `${fmt(+ui.seek.value)} / ${fmt(+ui.seek.max)}`;
    });
    ui.seek.addEventListener('change', () => {
      seeking = false;
      player()?.seekTo(+ui.seek.value, true);
      ui.seek.blur();
      wake();
    });
    ui.vol.addEventListener('input', () => {
      const p = player();
      if (!p) return;
      p.unMute();
      p.setVolume(+ui.vol.value);
    });
    ui.vol.addEventListener('change', () => ui.vol.blur());
    bar.append(ui.play, ui.seek, ui.time, ui.mute, ui.vol, ui.cc, ui.mode, ui.full, ui.close);
    box.append(stage, bar);
    root.append(box, ui.pin);
  }

  // 다른 페이지로 이동하면 원래 상태로 되돌린다.
  window.addEventListener('yt-navigate-start', unpin, true);

  function start() {
    buildUi();
    setInterval(() => { if (pinned) refresh(); else updatePinButton(); }, 250);
  }
  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });
})();
