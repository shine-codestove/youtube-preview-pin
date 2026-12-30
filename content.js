// 핀뷰 PinView - 유튜브 미리보기 고정
// 유튜브가 마우스오버로 재생하는 미리보기 플레이어를 그대로 쓰면서,
// 고정 중에는 마우스 이탈/진입 이벤트가 유튜브에 전달되지 않게 막는다.
(() => {
  'use strict';
  if (window.__yppLoaded) return;
  window.__yppLoaded = true;

  const root = document.documentElement;
  const MODE_KEY = 'ypp-mode';
  const IDLE_MS = 2500;

  // MAIN world에서는 chrome.i18n을 쓸 수 없어 문구를 직접 고른다. 유튜브 표시 언어를 따른다.
  const TEXT = {
    ko: {
      pin: '고정해서 보기 (P)', play: '재생', pause: '일시정지', playTip: '재생/일시정지 (스페이스)',
      mute: '음소거', unmute: '소리 켜기', muteTip: '음소거 (M)',
      open: '원래 페이지에서 듣기', openTip: '소리가 나는 원래 영상 페이지로 이동 (M)',
      cc: '자막', ccTip: '자막 켜기/끄기 (C)', small: '작게', large: '크게', sizeTip: '크기 전환 (S)',
      full: '전체화면', fullTip: '전체화면 (F)', close: '닫기', closeTip: '고정 해제 (Esc)',
      seek: '재생 위치', volume: '음량',
      silent: '유튜브가 미리보기 소리를 제공하지 않는 영상입니다. 소리는 원래 페이지에서 들을 수 있습니다.',
      error: '유튜브 재생 오류입니다. 페이지를 새로고침해 주세요.',
    },
    en: {
      pin: 'Pin (P)', play: 'Play', pause: 'Pause', playTip: 'Play/pause (Space)',
      mute: 'Mute', unmute: 'Unmute', muteTip: 'Mute (M)',
      open: 'Open with sound', openTip: 'Go to the regular video page, which has sound (M)',
      cc: 'CC', ccTip: 'Captions on/off (C)', small: 'Small', large: 'Large', sizeTip: 'Change size (S)',
      full: 'Full screen', fullTip: 'Full screen (F)', close: 'Close', closeTip: 'Unpin (Esc)',
      seek: 'Position', volume: 'Volume',
      silent: 'YouTube does not provide sound for this preview. Open the video page to hear it.',
      error: 'YouTube playback error. Please reload the page.',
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

  const host = () => document.querySelector('ytd-video-preview');
  const player = () => {
    const p = document.querySelector('ytd-video-preview #inline-preview-player');
    return p && typeof p.getPlayerState === 'function' ? p : null;
  };
  const previewActive = () => {
    const h = host();
    return !!(h && player() && h.classList.contains('ytdVideoPreviewActive'));
  };
  // 유튜브가 미리보기 소리를 제공하지 않는 영상인지 (주로 음악). 이때는 unMute()를 불러도 소리가 나지 않는다.
  const silentOnly = () =>
    player()?.getPlayerResponse?.()?.playerConfig?.inlinePlaybackConfig?.showAudioControls === false;
  const currentId = () => player()?.getVideoData?.()?.video_id || null;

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
    if (!pinned && previewActive()) {
      const r = host().getBoundingClientRect();
      show = r.width > 0 && mouse.x >= r.left && mouse.x <= r.right && mouse.y >= r.top && mouse.y <= r.bottom;
      if (show) {
        ui.pin.style.left = `${r.left + 10}px`;
        ui.pin.style.top = `${r.top + 10}px`;
        if (resumeOnHover) {
          resumeOnHover = false;
          player().playVideo();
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
  function pin() {
    if (pinned || !previewActive()) return;
    buildUi();
    const p = player();
    pinned = true;
    resumeOnHover = false;
    videoId = currentId();
    wasMuted = p.isMuted();
    setMode(savedMode());
    p.unMute();
    p.playVideo();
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
  function unpin() {
    if (!pinned) return;
    pinned = false;
    seeking = false;
    clearTimeout(idleTimer);
    delete root.dataset.ypp;
    if (document.fullscreenElement === root) document.exitFullscreen().catch(() => {});
    const p = player();
    if (p) {
      if (wasMuted) p.mute();
      p.pauseVideo();
      resumeOnHover = true;
      // 막아 두었던 이탈을 유튜브에 알려 미리보기를 정상 종료시킨다.
      for (const type of ['mouseout', 'mouseleave']) {
        p.dispatchEvent(new MouseEvent(type, { bubbles: type === 'mouseout', relatedTarget: document.body }));
      }
    }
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
    Escape: unpin, KeyP: unpin, Space: togglePlay, KeyK: togglePlay, KeyM: toggleMute, KeyC: toggleCaptions,
    KeyF: toggleFullscreen,
    KeyS: () => setMode(root.dataset.ypp === 'full' ? 'mini' : 'full'),
    ArrowLeft: () => seekBy(-5), ArrowRight: () => seekBy(5),
    KeyJ: () => seekBy(-10), KeyL: () => seekBy(10),
    ArrowUp: () => volumeBy(5), ArrowDown: () => volumeBy(-5),
  };
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    const t = e.composedPath()[0];
    const ours = !!(ui && ui.box.contains(t));
    if (!ours && t instanceof Element && (t.isContentEditable || t.matches('input, textarea, select'))) return;
    if (!pinned) {
      if (e.code === 'KeyP' && !e.repeat && previewActive()) {
        e.preventDefault();
        e.stopImmediatePropagation();
        pin();
      }
      return;
    }
    if (ours && e.code === 'Space' && t.tagName === 'BUTTON') return; // 포커스된 버튼 누르기
    const action = KEYS[e.code];
    if (!action) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    wake();
    action();
  }, true);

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
    if (!previewActive() || currentId() !== videoId) { unpin(); return; }
    const p = player(), state = p.getPlayerState();
    // 재생 오류가 나면 검은 화면에 갇히지 않도록 목록으로 돌려보낸다.
    if (p.querySelector('.ytp-error')?.checkVisibility()) {
      unpin();
      toast(text.error);
      return;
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
      close: button(text.close, text.closeTip, unpin),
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
