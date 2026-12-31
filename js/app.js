/* ============================================================
   Pokémon Photobooth — app logic
   States: setup -> shooting -> review -> setup
   ============================================================ */
(() => {
  'use strict';

  const CFG = window.BOOTH_CONFIG;
  const $ = (sel) => document.querySelector(sel);

  // ---------- DOM ----------
  const body = document.body;
  const cam = $('#cam');
  const shotPreview = $('#shotPreview');
  const guideImg = $('#guide');
  const guideToggle = $('#guideToggle');
  const pokemonOverlay = $('#pokemonOverlay');
  const frameImg = $('#frameImg');
  const flashEl = $('#flash');
  const countdownEl = $('#countdown');
  const dateText = $('#dateText');
  const eventText = $('#eventText');
  const stampEl = $('#stamp');
  const camError = $('#camError');
  const retryCam = $('#retryCam');
  const listPokemon = $('#listPokemon');
  const listFrame = $('#listFrame');
  const startBtn = $('#startBtn');
  const review = $('#review');
  const reviewGrid = $('#reviewGrid');
  const retakeBtn = $('#retakeBtn');
  const shareBtn = $('#shareBtn');
  const printBtn = $('#printBtn');
  const doneBtn = $('#doneBtn');
  const reviewStatus = $('#reviewStatus');
  const shotCounter = $('#shotCounter');
  const stripThumbs = $('#stripThumbs');
  const photoCanvas = $('#photoCanvas');
  const videoCanvas = $('#videoCanvas');

  // ---------- State ----------
  const state = {
    pokemon: CFG.pokemon[0],   // first of the party (drives the pose guide)
    party: [CFG.pokemon[0]],   // 1..party.max Pokémon, in selection order (mix mode)
    mode: (CFG.party && CFG.party.defaultMode) || 'same',   // 'same' | 'mix'
    active: CFG.pokemon[0],    // the Pokémon currently drawn (changes per shot in mix mode)
    frame: CFG.frames[0],
    guideOn: true,
    stream: null,
    shots: [],          // [{ blob, url, selected }]
    videoBlob: null,
    loopBlob: null,
    videoReady: true,   // false while the session video is still rendering
    renderToken: 0,
    videoExt: 'mp4',
    busy: false,
  };

  const images = {}; // loaded Image objects, keyed by src

  // ---------- Helpers ----------
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function loadImage(src) {
    if (!src) return Promise.resolve(null);
    if (images[src]) return Promise.resolve(images[src]);
    return new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => { images[src] = im; resolve(im); };
      im.onerror = () => reject(new Error('Failed to load ' + src));
      im.src = src;
    });
  }

  function todayParts() {
    const d = new Date();
    const dd = String(d.getDate());          // no zero padding: 5·10·26
    const mm = String(d.getMonth() + 1);
    const yy = String(d.getFullYear()).slice(-2);
    return [dd, mm, yy];
  }

  function fileStamp() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
  }

  // ---------- Setup UI ----------
  function renderCaption() {
    const [dd, mm, yy] = todayParts();
    dateText.innerHTML = `<span>${dd}</span><span class="dot"></span><span>${mm}</span><span class="dot"></span><span>${yy}</span>`;
    eventText.textContent = CFG.eventName;
  }

  function renderLists() {
    const keepScroll = listPokemon.scrollTop;
    listPokemon.innerHTML = '';
    CFG.pokemon.forEach((p) => {
      const b = document.createElement('button');
      b.type = 'button';
      const idx = state.party.findIndex((q) => q.id === p.id);
      const full = state.mode === 'mix' && state.party.length >= partyMax();
      b.className = 'item' + (idx >= 0 ? ' selected' : '') + (p.overlay ? '' : ' disabled') + (full ? ' full' : '');
      b.innerHTML = `${idx >= 0 && state.mode === 'mix' ? `<span class="order">${idx + 1}</span>` : ''}<img class="icon" src="${p.icon}" alt="" /><span>${p.name}</span>${p.overlay ? '' : '<span class="sub">coming soon</span>'}`;
      b.addEventListener('click', () => togglePokemon(p));
      listPokemon.appendChild(b);
    });
    listPokemon.scrollTop = keepScroll;

    listFrame.innerHTML = '';
    const [dd, mm, yy] = todayParts();
    const guideOn = state.guideOn && state.mode === 'same' && !!state.pokemon.guide;
    CFG.frames.forEach((f) => {
      const w = f.window;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'frame-card' + (f.id === state.frame.id ? ' selected' : '');
      b.setAttribute('aria-label', f.name);
      b.innerHTML = `
        <div class="polaroid mini">
          <div class="pwindow" style="left:${w.x * 100}%;top:${w.y * 100}%;width:${w.w * 100}%;height:${w.h * 100}%">
            <img class="guide${guideOn ? ' on' : ''}" src="${state.pokemon.guide || ''}" alt="" />
            <img class="pokemon-overlay" src="${state.pokemon.overlay || ''}" alt="" />
          </div>
          <img class="frame-img" src="${f.src}" alt="" />
          <div class="caption" style="color:${f.textColor || CFG.text.color}">
            <div class="date"><span>${dd}</span><span class="dot"></span><span>${mm}</span><span class="dot"></span><span>${yy}</span></div>
            <div class="event">${CFG.eventName}</div>
          </div>
          <img class="stamp" src="${f.stamp || CFG.stamp.src}" alt="" />
        </div>`;
      b.addEventListener('click', () => selectFrame(f));
      listFrame.appendChild(b);
    });
  }

  function partyMax() { return Math.max(1, (CFG.party && CFG.party.max) || 1); }
  // Pokémon for shot i (0-based): same mode → always the first pick; mix → cycle through picks.
  function pokemonForShot(i) {
    if (state.mode !== 'mix') return state.party[0];
    return state.party[i % state.party.length];
  }

  function setMode(mode) {
    state.mode = mode === 'mix' ? 'mix' : 'same';
    if (state.mode === 'same') state.party = [state.party[0]];
    $('#modeSame').classList.toggle('on', state.mode === 'same');
    $('#modeMix').classList.toggle('on', state.mode === 'mix');
    $('#modeSame').setAttribute('aria-checked', state.mode === 'same');
    $('#modeMix').setAttribute('aria-checked', state.mode === 'mix');
    applyParty();
  }

  // same mode: tap = pick. mix mode: tap to add (up to max) / tap again to remove; never empty.
  function togglePokemon(p) {
    if (!p.overlay) return;
    if (state.mode !== 'mix') { state.party = [p]; applyParty(); return; }
    const i = state.party.findIndex((q) => q.id === p.id);
    if (i >= 0) { if (state.party.length > 1) state.party.splice(i, 1); }
    else if (state.party.length < partyMax()) state.party.push(p);
    else return;
    applyParty();
  }
  function selectPokemon(p) { state.party = [p]; applyParty(); }

  function applyParty() {
    state.pokemon = state.party[0];
    // preview shows the Pokémon just tapped (mix mode) so guests see each frame as they build the set
    setActive(state.mode === 'mix' ? state.party[state.party.length - 1] : state.pokemon);
    // pose guide only for the first Pokémon, and only in same mode
    guideImg.src = (state.mode === 'same' && state.pokemon.guide) || '';
    $('#guideRow').classList.toggle('off', state.mode === 'mix');
    applyGuide();
    renderLists();
    const hint = $('#partyHint');
    if (hint) {
      if (state.mode !== 'mix') hint.textContent = '';
      else {
        const n = state.party.length, max = partyMax();
        hint.textContent = n >= max ? `${n} of ${max} picked` : (n === 1 ? `pick up to ${max} — one per shot` : `${n} picked — shot ${n + 1} repeats #1`);
      }
    }
    state.party.forEach((q) => loadImage(q.overlay).catch(console.warn));
  }

  // Switch the Pokémon that is drawn (live preview + captures).
  function setActive(q) {
    state.active = q;
    pokemonOverlay.innerHTML = '';
    if (q && q.overlay) {
      const img = document.createElement('img');
      img.src = q.overlay; img.alt = '';
      pokemonOverlay.appendChild(img);
    }
  }

  // Draw a Pokémon overlay into a window rect (cover, bottom-anchored).
  function drawPokemon(ctx, x, y, w, h, q = state.active) {
    const img = q && q.overlay && images[q.overlay];
    if (img) drawCover(ctx, img, x, y, w, h, false, 'bottom');
  }

  function selectFrame(f) {
    state.frame = f;
    frameImg.src = f.src;
    const w = f.window;
    const win = $('.pwindow');
    win.style.left = (w.x * 100) + '%';
    win.style.top = (w.y * 100) + '%';
    win.style.width = (w.w * 100) + '%';
    win.style.height = (w.h * 100) + '%';
    $('.caption').style.color = f.textColor || CFG.text.color;
    stampEl.src = f.stamp || CFG.stamp.src;
    renderLists();
    loadImage(f.src).catch(console.warn);
    loadImage(f.stamp || CFG.stamp.src).catch(console.warn);
  }

  function applyGuide() {
    const show = state.guideOn && state.mode === 'same' && !!state.pokemon.guide;
    guideImg.classList.toggle('on', show);
  }

  guideToggle.addEventListener('change', () => {
    state.guideOn = guideToggle.checked;
    applyGuide();
    renderLists();
  });


  // ---------- Camera ----------
  async function startCamera() {
    camError.hidden = true;
    if (state.stream) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: 'user',
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
      });
      state.stream = stream;
      cam.srcObject = stream;
      await cam.play().catch(() => {});
    } catch (err) {
      console.error('Camera error', err);
      camError.hidden = false;
    }
  }
  retryCam.addEventListener('click', startCamera);

  // ---------- Rendering (shared by photo + video) ----------
  // Draw `src` (video or image) to cover rect (x,y,w,h), optionally mirrored.
  function drawCover(ctx, src, x, y, w, h, mirror, align = 'center') {
    const sw = src.videoWidth || src.naturalWidth || src.width;
    const sh = src.videoHeight || src.naturalHeight || src.height;
    if (!sw || !sh) return;
    const scale = Math.max(w / sw, h / sh);
    const dw = sw * scale, dh = sh * scale;
    const dx = x + (w - dw) / 2;
    const dy = align === 'bottom' ? y + (h - dh) : y + (h - dh) / 2;
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    if (mirror) {
      ctx.translate(x + w, 0); ctx.scale(-1, 1);
      ctx.drawImage(src, dx - x, dy, dw, dh);
    } else {
      ctx.drawImage(src, dx, dy, dw, dh);
    }
    ctx.restore();
  }

  // Draw the complete polaroid (photo content + pokemon + frame + text + stamp)
  // at (fx, fy) with frame width fw. `content` is a video element or an image.
  // `contentMirrored` = true when drawing live video (needs mirroring);
  // false when drawing an already-rendered photo.
  function drawPolaroid(ctx, fx, fy, fw, content, contentMirrored, flashAlpha = 0, withPokemon = contentMirrored) {
    const frame = images[state.frame.src];
    const fh = fw / state.frame.aspect;
    const w = state.frame.window;
    const wx = fx + w.x * fw, wy = fy + w.y * fh, ww = w.w * fw, wh = w.h * fh;

    // photo window background
    ctx.fillStyle = '#b9c0c6';
    ctx.fillRect(wx, wy, ww, wh);
    if (content) drawCover(ctx, content, wx, wy, ww, wh, contentMirrored && CFG.mirror);

    // pokemon overlay (live video only — captured shots already have it composed in)
    if (withPokemon) drawPokemon(ctx, wx, wy, ww, wh);

    // flash (video only): whites out the whole window, under the frame
    if (flashAlpha > 0) { ctx.fillStyle = `rgba(255,255,255,${flashAlpha})`; ctx.fillRect(wx, wy, ww, wh); }

    // frame
    if (frame) ctx.drawImage(frame, fx, fy, fw, fh);

    // caption
    const t = CFG.text;
    ctx.fillStyle = state.frame.textColor || t.color;
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'left';
    const dateSize = t.dateSize * fh;
    ctx.font = `${dateSize}px SmoothMarker`;
    const [dd, mm, yy] = todayParts();
    ctx.save();
    ctx.translate(fx + t.x * fw, fy + t.dateY * fh);
    ctx.rotate(((t.dateRotateDeg || 0) * Math.PI) / 180);
    let x = 0;
    const dotR = dateSize * 0.06;
    const gap = dateSize * 0.04;
    [dd, mm, yy].forEach((part, i) => {
      ctx.fillText(part, x, 0);
      x += ctx.measureText(part).width;
      if (i < 2) {
        x += gap + dotR;
        ctx.beginPath(); ctx.arc(x, -dateSize * 0.33, dotR, 0, Math.PI * 2); ctx.fill();
        x += dotR + gap;
      }
    });
    ctx.restore();
    ctx.font = `${t.eventSize * fh}px SmoothMarker`;
    ctx.save();
    // letter-spacing substitute: draw char by char
    let ex = fx + t.x * fw;
    const ey = fy + t.eventY * fh;
    const ls = t.eventSize * fh * 0.08;
    for (const ch of CFG.eventName) {
      ctx.fillText(ch, ex, ey);
      ex += ctx.measureText(ch).width + ls;
    }
    ctx.restore();

    // stamp
    const st = images[state.frame.stamp || CFG.stamp.src];
    if (st) {
      const sw = CFG.stamp.width * fw;
      const sh = sw * (st.naturalHeight / st.naturalWidth);
      ctx.save();
      ctx.translate(fx + CFG.stamp.cx * fw, fy + CFG.stamp.cy * fh);
      ctx.rotate((CFG.stamp.rotateDeg * Math.PI) / 180);
      if (CFG.stamp.shadow) {
        ctx.shadowColor = CFG.stamp.shadow.color;
        ctx.shadowBlur = CFG.stamp.shadow.blur * fw;
        ctx.shadowOffsetY = CFG.stamp.shadow.offsetY * fw;
      }
      ctx.drawImage(st, -sw / 2, -sh / 2, sw, sh);
      ctx.restore();
    }
  }

  // Render a full-resolution polaroid photo from the current camera frame.
  function renderPhoto(photo) {
    const fw = CFG.photoWidth;
    const fh = Math.round(fw / state.frame.aspect);
    photoCanvas.width = fw; photoCanvas.height = fh;
    const ctx = photoCanvas.getContext('2d');
    ctx.clearRect(0, 0, fw, fh); // transparent outside the frame -> usable as an IG sticker
    drawPolaroid(ctx, 0, 0, fw, photo, false);
    return new Promise((resolve, reject) => {
      try {
        photoCanvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Canvas export failed'))), 'image/png');
      } catch (err) {
        reject(err);
      }
    });
  }

  // Raw 3:4 camera crop (mirrored) as a canvas — the single source for all outputs.
  function captureRaw() {
    const pw = CFG.printWidth || 1200;
    const ph = Math.round(pw * 4 / 3);
    const c = document.createElement('canvas');
    c.width = pw; c.height = ph;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#b9c0c6';
    ctx.fillRect(0, 0, pw, ph);
    drawCover(ctx, cam, 0, 0, pw, ph, CFG.mirror);
    return c;
  }

  // Compose camera + Pokémon into one 3:4 canvas, then add a subtle lens-style
  // chromatic aberration (red/blue fringing that grows toward the edges).
  function composeShot(raw) {
    const pw = raw.width, ph = raw.height;
    const c = document.createElement('canvas');
    c.width = pw; c.height = ph;
    const ctx = c.getContext('2d');
    ctx.drawImage(raw, 0, 0);
    drawPokemon(ctx, 0, 0, pw, ph);
    c.__composed = true;
    const ca = CFG.chromatic;
    if (!ca || !ca.enabled || !ca.amount) return c;
    const sx = ca.amount * pw;   // max shift at the far edge, px
    const out = document.createElement('canvas'); out.width = pw; out.height = ph;
    const o = out.getContext('2d');
    // green channel: untouched
    o.drawImage(c, 0, 0);
    // red: scaled slightly up from centre; blue: slightly down  (radial fringing)
    const k = sx / (pw / 2);
    const layer = (channel, scale) => {
      const l = document.createElement('canvas'); l.width = pw; l.height = ph;
      const lc = l.getContext('2d');
      lc.translate(pw / 2, ph / 2); lc.scale(scale, scale); lc.translate(-pw / 2, -ph / 2);
      lc.drawImage(c, 0, 0);
      lc.setTransform(1, 0, 0, 1, 0, 0);
      lc.globalCompositeOperation = 'multiply';
      lc.fillStyle = channel; lc.fillRect(0, 0, pw, ph);
      return l;
    };
    o.globalCompositeOperation = 'multiply';
    o.fillStyle = '#00ff00'; o.fillRect(0, 0, pw, ph);     // keep only green
    o.globalCompositeOperation = 'lighter';
    o.drawImage(layer('#ff0000', 1 + k), 0, 0);
    o.drawImage(layer('#0000ff', 1 - k), 0, 0);
    o.globalCompositeOperation = 'source-over';
    out.__composed = true;
    return out;
  }

  // Plain 3:4 photo for printing: composed photo (camera + Pokémon), no frame/text/stamp.
  function renderPrintPhoto(photo) {
    const pw = photo.width, ph = photo.height;
    const c = document.createElement('canvas');
    c.width = pw; c.height = ph;
    const ctx = c.getContext('2d');
    ctx.drawImage(photo, 0, 0);
    return new Promise((resolve, reject) => {
      try {
        c.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Canvas export failed'))), 'image/jpeg', 0.95);
      } catch (err) { reject(err); }
    });
  }

  // A still of just the camera crop (mirrored, 3:4 window) for the on-screen preview.
  // The Pokémon overlay stays layered above it in the DOM, so it is not baked in here.
  function renderWindowStill(photo) {
    const w = state.frame.window;
    const fw = CFG.photoWidth;
    const fh = fw / state.frame.aspect;
    const ww = Math.round(w.w * fw), wh = Math.round(w.h * fh);
    const c = document.createElement('canvas');
    c.width = ww; c.height = wh;
    const ctx = c.getContext('2d');
    drawCover(ctx, photo, 0, 0, ww, wh, false);
    return c.toDataURL('image/jpeg', 0.85);
  }

  // ---------- Video: capture frames during the shoot, render sped-up afterwards ----------
  function pickMime() {
    const cands = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
    for (const c of cands) {
      if (window.MediaRecorder && MediaRecorder.isTypeSupported(c)) return c;
    }
    return '';
  }

  // Grabs small JPEG frames of the camera (mirrored 3:4) at a steady rate, plus markers for each shot.
  function createFrameCapture() {
    const fps = CFG.video.captureFps || 15;
    const cw = CFG.video.captureWidth || 360, ch = Math.round(cw * 4 / 3);
    const c = document.createElement('canvas'); c.width = cw; c.height = ch;
    const ctx = c.getContext('2d');
    const cap = { frames: [], shots: [], t0: 0, timer: 0, busy: false };

    function grab() {
      if (cap.busy || !cam.videoWidth) return;
      cap.busy = true;
      const t = performance.now() - cap.t0;
      drawCover(ctx, cam, 0, 0, cw, ch, CFG.mirror);
      const pk = state.active;
      c.toBlob((blob) => { if (blob) cap.frames.push({ t, blob, pk }); cap.busy = false; }, 'image/jpeg', 0.8);
    }
    cap.start = () => { cap.t0 = performance.now(); cap.frames = []; cap.shots = []; cap.timer = setInterval(grab, 1000 / fps); grab(); };
    cap.markShot = (photo) => { cap.shots.push({ t: performance.now() - cap.t0, photo }); };
    cap.stop = () => { clearInterval(cap.timer); };
    return cap;
  }

  // Builds the output timeline (in output frames at CFG.videoFps) from captured frames + shot markers.
  // Each entry: { kind: 'frame', idx } | { kind: 'shot', photo, flash: 0..1 }
  function buildTimeline(cap) {
    const fps = CFG.videoFps || 30;
    const speed = CFG.video.speed || 2;
    const hold = CFG.shotHoldMs || 1500;
    const flashMs = CFG.video.flashMs || 320;
    const frames = cap.frames, shots = cap.shots;
    const out = [];
    let cursor = 0, fi = 0;
    const frameAt = (t) => { while (fi < frames.length - 1 && frames[fi + 1].t <= t) fi++; return fi; };
    const play = (from, to) => {
      const nOut = Math.max(0, Math.round(((to - from) / speed) / 1000 * fps));
      for (let k = 0; k < nOut; k++) out.push({ kind: 'frame', idx: frameAt(from + (k / fps) * 1000 * speed) });
    };
    shots.forEach((sh) => {
      play(cursor, sh.t);
      const nFlash = Math.round(flashMs / 1000 * fps), nHold = Math.round(hold / 1000 * fps);
      for (let k = 0; k < nFlash; k++) {
        const el = k / nFlash;
        out.push({ kind: 'shot', photo: sh.photo, flash: el < 0.4 ? 1 : Math.max(0, 1 - (el - 0.4) / 0.6) });
      }
      for (let k = 0; k < nHold; k++) out.push({ kind: 'shot', photo: sh.photo, flash: 0 });
      cursor = sh.t;
    });
    // the video ends on the last shot's freeze — no footage after it
    return out;
  }

  // FAST PATH: WebCodecs hardware encoder + in-memory MP4 mux. Not tied to real time —
  // a 15 s video typically renders in 2–4 s on an iPad. Returns null if unsupported.
  // Loop timeline: the finished shots cycling like a GIF for `totalSeconds`.
  function buildLoopTimeline(photos) {
    const fps = (CFG.loop && CFG.loop.fps) || CFG.videoFps || 30;
    const per = Math.max(1, Math.round(((CFG.loop && CFG.loop.perShotMs) || 500) / 1000 * fps));
    const total = Math.round(((CFG.loop && CFG.loop.totalSeconds) || 15) * fps);
    const out = [];
    for (let k = 0, i = 0; k < total; i++) {
      const photo = photos[i % photos.length];
      for (let j = 0; j < per && k < total; j++, k++) out.push({ kind: 'shot', photo, flash: 0 });
    }
    out.fps = fps;
    return out;
  }

  async function renderSessionVideoFast(cap, token, timelineOverride) {
    if (!('VideoEncoder' in window) || !window.Mp4Muxer) return null;
    const isLoop = !!timelineOverride;
    const scale = isLoop ? ((CFG.loop && CFG.loop.scale) || 1) : 1;
    // even dimensions required by H.264
    const vw = Math.round(CFG.videoWidth * scale / 2) * 2, vh = Math.round(CFG.videoHeight * scale / 2) * 2;
    const fps = (timelineOverride && timelineOverride.fps) || CFG.videoFps || 30;
    const bitrate = isLoop ? ((CFG.loop && CFG.loop.bitrate) || 2_500_000) : ((CFG.video && CFG.video.bitrate) || 4_000_000);
    const candidates = [
      { codec: 'avc1.640028', mux: 'avc' },   // H.264 High L4.0 — iPad/Safari, Chrome
      { codec: 'avc1.42002A', mux: 'avc' },
      { codec: 'vp09.00.40.08', mux: 'vp9' },
    ];
    let cfg = null;
    for (const c of candidates) {
      const conf = { codec: c.codec, width: vw, height: vh, bitrate, framerate: fps, latencyMode: 'quality' };
      if (c.mux === 'avc') conf.avc = { format: 'avc' };
      try { const sup = await VideoEncoder.isConfigSupported(conf); if (sup.supported) { cfg = { conf, mux: c.mux }; break; } } catch {}
    }
    if (!cfg) return null;

    videoCanvas.width = vw; videoCanvas.height = vh;
    const ctx = videoCanvas.getContext('2d');
    const fw = Math.round(vw * 0.72), fh = Math.round(fw / state.frame.aspect);
    const fx = Math.round((vw - fw) / 2), fy = Math.round((vh - fh) / 2);
    const paint = (content, flashAlpha) => {
      const bgImg = CFG.videoBackground && images[CFG.videoBackground];
      if (bgImg) drawCover(ctx, bgImg, 0, 0, vw, vh, false);
      else { ctx.fillStyle = '#e9ebee'; ctx.fillRect(0, 0, vw, vh); }
      drawPolaroid(ctx, fx, fy, fw, content, false, flashAlpha, !(content && content.__composed));
    };

    const muxer = new Mp4Muxer.Muxer({
      target: new Mp4Muxer.ArrayBufferTarget(),
      video: { codec: cfg.mux, width: vw, height: vh },
      fastStart: 'in-memory',
    });
    let encErr = null;
    const encoder = new VideoEncoder({
      output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
      error: (e) => { encErr = e; },
    });
    encoder.configure(cfg.conf);

    const timeline = timelineOverride || buildTimeline(cap);
    const frames = cap.frames;
    const bitmaps = new Map();
    const bitmapAt = async (idx) => {
      for (let k = idx; k < Math.min(frames.length, idx + 6); k++) {
        if (!bitmaps.has(k)) bitmaps.set(k, createImageBitmap(frames[k].blob).catch(() => null));
      }
      const bm = await bitmaps.get(idx);
      for (const k of bitmaps.keys()) if (k < idx - 1) { bitmaps.get(k).then((b) => b && b.close && b.close()); bitmaps.delete(k); }
      return bm;
    };

    // Static shot frames (no flash) are painted once and the pixels re-used — the loop
    // video is 100% of these, so it costs almost nothing to render.
    const stillCache = new Map();
    const paintCached = (photo) => {
      let c = stillCache.get(photo);
      if (!c) {
        paint(photo, 0);
        c = document.createElement('canvas'); c.width = vw; c.height = vh;
        c.getContext('2d').drawImage(videoCanvas, 0, 0);
        stillCache.set(photo, c);
      }
      return c;
    };

    let last = null;
    for (let k = 0; k < timeline.length; k++) {
      if (state.renderToken !== token || encErr) break;
      const e = timeline[k];
      let src = videoCanvas;
      if (e.kind === 'frame') { const bm = await bitmapAt(e.idx); if (bm) last = bm; const fr = cap.frames[e.idx]; if (fr && fr.pk) state.active = fr.pk; paint(last, 0); }
      else if (e.flash > 0) paint(e.photo, e.flash);
      else src = paintCached(e.photo);
      const vf = new VideoFrame(src, { timestamp: Math.round(k * 1e6 / fps), duration: Math.round(1e6 / fps) });
      encoder.encode(vf, { keyFrame: k % (fps * 2) === 0 });
      vf.close();
      // keep the encoder queue short and let the UI breathe
      while (encoder.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 4));
      if (k % 15 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    for (const v of bitmaps.values()) v.then((b) => b && b.close && b.close());
    if (state.renderToken !== token || encErr) { try { encoder.close(); } catch {} return null; }
    await encoder.flush();
    encoder.close();
    muxer.finalize();
    return new Blob([muxer.target.buffer], { type: 'video/mp4' });
  }

  // Renders the session to a video: frames play back at `speed`, and at each shot the video
  // flashes white and freezes on the finished shot for `shotHoldMs`. Runs in the background.
  // Uses the fast WebCodecs path when available, otherwise a real-time MediaRecorder render.
  async function renderSessionVideo(cap, onDone) {
    if (!cap.frames.length) { onDone(null); return; }
    const token = ++state.renderToken;
    try {
      const fast = await renderSessionVideoFast(cap, token);
      if (fast) { onDone(fast); return; }
      if (state.renderToken !== token) { onDone(null); return; }
    } catch (err) {
      console.warn('Fast video render failed, falling back', err);
      if (state.renderToken !== token) { onDone(null); return; }
    }
    const mime = pickMime();
    if (!mime) { onDone(null); return; }

    const vw = CFG.videoWidth, vh = CFG.videoHeight;
    videoCanvas.width = vw; videoCanvas.height = vh;
    const ctx = videoCanvas.getContext('2d');
    const fw = Math.round(vw * 0.72);
    const fh = Math.round(fw / state.frame.aspect);
    const fx = Math.round((vw - fw) / 2);
    const fy = Math.round((vh - fh) / 2);

    const speed = CFG.video.speed || 1.75;
    const hold = CFG.shotHoldMs || 1500;
    const flashMs = CFG.video.flashMs || 320;
    const frames = cap.frames;
    const shots = cap.shots;

    // decode with a small look-ahead so memory stays low
    const bitmaps = new Map();
    async function bitmapAt(idx) {
      for (let k = idx; k < Math.min(frames.length, idx + 8); k++) {
        if (!bitmaps.has(k)) bitmaps.set(k, createImageBitmap(frames[k].blob).catch(() => null));
      }
      const bm = await bitmaps.get(idx);
      for (const k of bitmaps.keys()) if (k < idx - 2) { bitmaps.get(k).then((b) => b && b.close && b.close()); bitmaps.delete(k); }
      return bm;
    }

    // timeline: [ {type:'play', from, to}, {type:'shot', photo} ... ] in SOURCE time (ms)
    const segs = [];
    let cursor = 0;
    shots.forEach((sh) => { segs.push({ type: 'play', from: cursor, to: sh.t }); segs.push({ type: 'shot', photo: sh.photo }); cursor = sh.t; });

    let frameIdx = 0;
    const frameAt = (t) => { while (frameIdx < frames.length - 1 && frames[frameIdx + 1].t <= t) frameIdx++; return frameIdx; };

    // paint the first frame before recording starts (no black lead-in)
    const first = await bitmapAt(0);
    // flash is drawn only inside the photo window: white fills the same (bleed) rect the photo
    // fills, UNDER the frame/Pokémon/caption, so it reaches the frame edge with no gap
    const paint = (content, flashAlpha) => {
      const bgImg = CFG.videoBackground && images[CFG.videoBackground];
      if (bgImg) drawCover(ctx, bgImg, 0, 0, vw, vh, false);
      else { ctx.fillStyle = '#e9ebee'; ctx.fillRect(0, 0, vw, vh); }
      drawPolaroid(ctx, fx, fy, fw, content, false, flashAlpha, !(content && content.__composed));
    };
    paint(first, 0);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));

    const chunks = [];
    let recorder;
    try {
      const stream = videoCanvas.captureStream(CFG.videoFps);
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 6_000_000 });
      recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      recorder.start(500);
    } catch (err) { console.warn('Recording unavailable', err); onDone(null); return; }

    const raf = () => new Promise((r) => requestAnimationFrame(r));
    let last = first;

    for (const seg of segs) {
      if (state.renderToken !== token) break;        // cancelled (retake / done)
      if (seg.type === 'play') {
        const start = performance.now();
        const dur = (seg.to - seg.from) / speed;
        while (true) {
          const el = performance.now() - start;
          if (el >= dur) break;
          const srcT = seg.from + el * speed;
          const fi2 = frameAt(srcT);
          const bm = await bitmapAt(fi2);
          if (bm) last = bm;
          const fr = cap.frames[fi2]; if (fr && fr.pk) state.active = fr.pk;
          paint(last, 0);
          await raf();
          if (state.renderToken !== token) break;
        }
      } else {
        // flash, then freeze on the shot
        const start = performance.now();
        while (true) {
          const el = performance.now() - start;
          if (el >= flashMs + hold) break;
          const a = el < flashMs * 0.4 ? 1 : Math.max(0, 1 - (el - flashMs * 0.4) / (flashMs * 0.6));
          paint(seg.photo, a);
          await raf();
          if (state.renderToken !== token) break;
        }
        last = seg.photo;
      }
    }
    // a couple of extra frames so the encoder flushes the final freeze frame
    for (let i = 0; i < 2; i++) { paint(last, 0); await raf(); }

    for (const v of bitmaps.values()) v.then((b) => b && b.close && b.close());
    recorder.onstop = () => onDone(state.renderToken === token ? new Blob(chunks, { type: recorder.mimeType || mime }) : null);
    try { recorder.stop(); } catch { onDone(null); }
  }

  // ---------- Film strip (shooting screen) ----------
  function buildStrip() {
    stripThumbs.innerHTML = '';
    const w = state.frame.window;
    for (let i = 0; i < CFG.shotsPerSession; i++) {
      const t = document.createElement('div');
      t.className = 'thumb';
      t.innerHTML = `<div class="thumb-win" style="left:${w.x * 100}%;top:${w.y * 100}%;width:${w.w * 100}%;height:${w.h * 100}%"></div>` +
        `<img class="thumb-frame" src="${state.frame.src}" alt="" /><img class="thumb-shot" alt="" />`;
      stripThumbs.appendChild(t);
    }
    setCounter(1);
  }
  function setCounter(n) {
    shotCounter.textContent = `${Math.min(n, CFG.shotsPerSession)}/${CFG.shotsPerSession}`;
  }
  function fillThumb(i, url) {
    const t = stripThumbs.children[i];
    if (!t) return;
    t.querySelector('.thumb-shot').src = url;
    t.classList.add('filled');
  }

  // ---------- Screen transition (setup <-> shooting) ----------
  // FLIP: measure the polaroid before/after the layout change and animate the difference,
  // so it glides from the landing position to the centre instead of jumping.
  const polaroidEl = $('#polaroid');
  const panelCol = $('.panel-col');
  const guideRowEl = $('#guideRow');
  async function transitionTo(next) {
    const first = polaroidEl.getBoundingClientRect();
    if (next === 'shooting') {
      // slide the right-hand panel away first (fast)
      const a = panelCol.animate(
        [{ opacity: 1, transform: 'translateX(0)' }, { opacity: 0, transform: 'translateX(48px)' }],
        { duration: 180, easing: 'cubic-bezier(.4,0,1,1)', fill: 'forwards' }
      );
      guideRowEl.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 150, fill: 'forwards' });
      await a.finished.catch(() => {});
    }
    body.dataset.state = next;
    panelCol.getAnimations().forEach((an) => an.cancel());
    guideRowEl.getAnimations().forEach((an) => an.cancel());
    const last = polaroidEl.getBoundingClientRect();
    const dx = first.left - last.left, dy = first.top - last.top;
    const sx = first.width / last.width;
    polaroidEl.style.transformOrigin = 'top left';
    const move = polaroidEl.animate(
      [{ transform: `translate(${dx}px, ${dy}px) scale(${sx})` }, { transform: 'none' }],
      { duration: 360, easing: 'cubic-bezier(.22,.9,.3,1)' }
    );
    await move.finished.catch(() => {});
    polaroidEl.style.transformOrigin = '';
  }

  // ---------- Shooting sequence ----------
  async function countdown(n) {
    for (let i = n; i > 0; i--) {
      countdownEl.textContent = String(i);
      countdownEl.classList.remove('tick');
      void countdownEl.offsetWidth; // restart animation
      countdownEl.classList.add('tick');
      await sleep(1000);
    }
    countdownEl.classList.remove('tick');
    countdownEl.textContent = '';
  }

  function flash() {
    flashEl.classList.remove('go');
    void flashEl.offsetWidth;
    flashEl.classList.add('go');
  }

  async function startShooting() {
    if (state.busy) return;
    if (!state.stream) { await startCamera(); if (!state.stream) return; }
    state.busy = true;

    // reset previous session
    state.shots.forEach((s) => URL.revokeObjectURL(s.url));
    state.shots = [];
    state.videoBlob = null;

    // make sure render assets are ready
    await Promise.all([
      loadImage(state.frame.src),
      ...state.party.map((q) => loadImage(q.overlay)),
      loadImage(CFG.stamp.src),
      loadImage(CFG.videoBackground),
      document.fonts.load(`100px SmoothMarker`),
      document.fonts.load('40px Pixellari'),
    ]).catch(console.warn);

    buildStrip();
    await transitionTo('shooting');
    await sleep(120);

    const cap = createFrameCapture();
    cap.start();
    await sleep(250);

    try {
    for (let i = 0; i < CFG.shotsPerSession; i++) {
      setCounter(i + 1);
      setActive(pokemonForShot(i));
      await countdown(CFG.countdownSeconds);

      // capture: grab the frame, then a quick white flash to show the shot was taken
      const photo = composeShot(captureRaw());
      flash();
      const stillUrl = renderWindowStill(photo);
      const printBlob = await renderPrintPhoto(photo);
      const blob = await renderPhoto(photo);
      const url = URL.createObjectURL(blob);
      const img = await loadImage(url);
      state.shots.push({ blob, printBlob, url, selected: true });

      cap.markShot(photo);                 // the video freezes on this 3:4 photo at this moment
      shotPreview.src = stillUrl;
      shotPreview.classList.add('show');
      pokemonOverlay.style.visibility = 'hidden';
      const screenHold = CFG.shotPreviewMs ?? 1000;
      await sleep(screenHold);
      // hand the shot to the film strip and resume the live view
      shotPreview.classList.remove('show');
      pokemonOverlay.style.visibility = '';
      fillThumb(i, url);
      await sleep(400);
    }
    } catch (err) {
      console.error('Shooting failed', err);
      cap.stop();
      shotPreview.classList.remove('show');
      countdownEl.textContent = '';
      body.dataset.state = 'setup';
      state.busy = false;
      const tainted = err && (err.name === 'SecurityError' || /tainted|insecure/i.test(err.message || ''));
      showNotice(tainted && location.protocol === 'file:'
        ? 'Chrome blocks photo capture when the page is opened as a file. Run it from a local server (double-click serve.bat / serve.sh) or GitHub Pages.'
        : 'Could not capture the photo: ' + (err && err.message ? err.message : err));
      return;
    }

    await sleep(300);
    cap.stop();

    // show the review right away; the sped-up video renders in the background
    state.videoBlob = null;
    state.videoReady = false;
    showReview();
    state.busy = false;
    state.loopBlob = null;
    renderSessionVideo(cap, async (blob) => {
      state.videoBlob = blob;
      state.videoExt = blob && blob.type.includes('webm') ? 'webm' : 'mp4';
      // GIF-style loop of the finished shots (fast path only — skipped on browsers without WebCodecs)
      if (CFG.loop && CFG.loop.enabled !== false && state.shots.length) {
        try {
          const photos = cap.shots.map((sh) => sh.photo);
          state.loopBlob = await renderSessionVideoFast(cap, state.renderToken, buildLoopTimeline(photos));
        } catch (err) { console.warn('Loop render failed', err); }
      }
      state.videoReady = true;
      if (body.dataset.state === 'review') {
        reviewStatus.textContent = blob ? '' : 'Video is not supported on this browser; photos only.';
        updateShareBtn();
      }
    });
  }

  // ---------- Notices ----------
  const noticeEl = document.createElement('div');
  noticeEl.className = 'notice';
  noticeEl.hidden = true;
  document.body.appendChild(noticeEl);
  let noticeTimer = 0;
  function showNotice(msg, sticky = false) {
    noticeEl.textContent = msg;
    noticeEl.hidden = false;
    clearTimeout(noticeTimer);
    if (!sticky) noticeTimer = setTimeout(() => { noticeEl.hidden = true; }, 8000);
  }
  noticeEl.addEventListener('click', () => { noticeEl.hidden = true; });
  startBtn.addEventListener('click', startShooting);

  // ---------- Review ----------
  function showReview() {
    body.dataset.state = 'review';
    review.hidden = false;
    review.classList.remove('shared');
    reviewStatus.textContent = state.videoReady ? '' : 'Preparing your video…';
    reviewGrid.innerHTML = '';
    state.shots.forEach((s, i) => {
      const d = document.createElement('div');
      d.className = 'review-shot selected';
      d.innerHTML = `<img src="${s.url}" alt="Shot ${i + 1}" />`;
      d.addEventListener('click', () => {
        s.selected = !s.selected;
        d.classList.toggle('selected', s.selected);
        updateShareBtn();
      });
      reviewGrid.appendChild(d);
    });
    updateShareBtn();
  }

  function updateShareBtn() {
    const none = !state.shots.some((s) => s.selected) || !state.videoReady;
    shareBtn.disabled = none;
    printBtn.disabled = none;
  }

  function backToSetup() {
    state.renderToken++;      // cancels any video still rendering
    setActive(state.mode === 'mix' ? state.party[state.party.length - 1] : state.party[0]);
    state.videoReady = true;
    review.hidden = true;
    body.dataset.state = 'setup';
    shotPreview.classList.remove('show');
    shotPreview.removeAttribute('src');
  }

  const retakeModal = $('#retakeModal');
  retakeBtn.addEventListener('click', () => { retakeModal.hidden = false; });
  $('#retakeCancel').addEventListener('click', () => { retakeModal.hidden = true; });
  retakeModal.addEventListener('click', (e) => { if (e.target === retakeModal) retakeModal.hidden = true; });
  $('#retakeConfirm').addEventListener('click', () => {
    retakeModal.hidden = true;
    backToSetup();
    setTimeout(startShooting, 400);
  });
  const homeModal = $('#homeModal');
  doneBtn.addEventListener('click', () => { homeModal.hidden = false; });
  $('#homeCancel').addEventListener('click', () => { homeModal.hidden = true; });
  homeModal.addEventListener('click', (e) => { if (e.target === homeModal) homeModal.hidden = true; });
  $('#homeConfirm').addEventListener('click', () => { homeModal.hidden = true; backToSetup(); showThanks(); });

  // ---------- Thank-you screen ----------
  const thanksEl = $('#thanks');
  let thanksTimer = 0;
  function hideThanks() { clearTimeout(thanksTimer); thanksEl.hidden = true; }
  function showThanks() {
    const t = CFG.thanks;
    if (!t) return;
    $('#thanksTitle').textContent = t.title || 'Thank you!!';
    $('#thanksKao').textContent = t.kaomoji || '';
    $('#thanksBody').textContent = t.body || '';
    thanksEl.hidden = false;
    clearTimeout(thanksTimer);
    thanksTimer = setTimeout(hideThanks, t.ms || 6000);
  }
  thanksEl.addEventListener('click', hideThanks);

  async function share(withPrint = false) {
    const stamp = fileStamp();
    const files = [];
    state.shots.forEach((s, i) => {
      if (s.selected) files.push(new File([s.blob], `photobooth-${stamp}-${i + 1}.png`, { type: 'image/png' }));
    });
    if (withPrint) {
      state.shots.forEach((s, i) => {
        if (s.selected && s.printBlob) files.push(new File([s.printBlob], `print-${stamp}-${i + 1}.jpg`, { type: 'image/jpeg' }));
      });
    }
    if (state.videoBlob) {
      files.push(new File([state.videoBlob], `photobooth-${stamp}.${state.videoExt}`, { type: state.videoBlob.type || 'video/mp4' }));
    }
    if (state.loopBlob) {
      files.push(new File([state.loopBlob], `photobooth-${stamp}-loop.mp4`, { type: 'video/mp4' }));
    }
    if (!files.length) return;

    if (navigator.canShare && navigator.canShare({ files })) {
      try {
        await navigator.share({ files, title: 'Pokémon Photobooth' });
        reviewStatus.textContent = withPrint ? (CFG.printDoneText || 'Your photo is being printed!') : (CFG.shareDoneText || 'Your photo has been shared!');
        review.classList.add('shared');
        return;
      } catch (err) {
        if (err && err.name === 'AbortError') { reviewStatus.textContent = 'Share cancelled.'; return; }
        console.warn('share failed', err);
      }
    }
    // Fallback: download each file
    files.forEach((f) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(f); a.download = f.name;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    });
    reviewStatus.textContent = withPrint ? (CFG.printDoneText || 'Your photo is being printed!') : (CFG.shareDoneText || 'Your photo has been shared!');
    review.classList.add('shared');
  }
  shareBtn.addEventListener('click', () => share(false));
  printBtn.addEventListener('click', () => share(true));

  window.__booth = state; // handy for debugging in Safari's Web Inspector

  // ---------- Keep the screen awake ----------
  // Screen Wake Lock API (Safari 16.4+). It is released automatically when the app goes
  // to the background, so re-request it whenever the page becomes visible again.
  let wakeLock = null;
  async function keepAwake() {
    if (!('wakeLock' in navigator)) return;
    try {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    } catch (err) { console.warn('Wake lock unavailable', err); }
  }
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !wakeLock) keepAwake(); });
  // Safari only grants the lock after a user gesture, so also try on the first touch
  ['touchstart', 'pointerdown', 'click'].forEach((ev) => document.addEventListener(ev, () => { if (!wakeLock) keepAwake(); }, { passive: true }));

  // ---------- Init ----------
  // ---------- Hidden staff settings (press & hold the faint gear top-right) ----------
  const SETTINGS_KEY = 'booth-settings';
  const defaults = { eventName: CFG.eventName, printLabel: CFG.printLabel };
  function loadSettings() {
    try {
      const o = JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}');
      if (o.eventName) CFG.eventName = o.eventName;
      if (o.printLabel) CFG.printLabel = o.printLabel;
    } catch (_) { /* ignore */ }
  }
  function applySettings() {
    renderCaption();
    renderLists();
    $('#printLabel').textContent = CFG.printLabel || 'Print';
  }
  function initSettings() {
    const btn = $('#settingsBtn'), modal = $('#settingsModal');
    const evIn = $('#setEvent'), prIn = $('#setPrint');
    const open = () => { evIn.value = CFG.eventName; prIn.value = CFG.printLabel; modal.hidden = false; };
    // press & hold ~700 ms so guests can't open it by accident
    let hold = 0;
    const start = (e) => { e.preventDefault(); clearTimeout(hold); hold = setTimeout(open, 700); };
    const cancel = () => clearTimeout(hold);
    btn.addEventListener('pointerdown', start);
    ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => btn.addEventListener(ev, cancel));
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    $('#setCancel').addEventListener('click', () => { modal.hidden = true; });
    $('#setReset').addEventListener('click', () => { evIn.value = defaults.eventName; prIn.value = defaults.printLabel; });
    $('#setSave').addEventListener('click', () => {
      CFG.eventName = (evIn.value.trim() || defaults.eventName);
      CFG.printLabel = (prIn.value.trim() || defaults.printLabel);
      try { localStorage.setItem(SETTINGS_KEY, JSON.stringify({ eventName: CFG.eventName, printLabel: CFG.printLabel })); } catch (_) { /* ignore */ }
      modal.hidden = true;
      applySettings();
    });
    modal.addEventListener('click', (e) => { if (e.target === modal) modal.hidden = true; });
  }

  async function init() {
    loadSettings();
    initSettings();
    body.classList.toggle('mirror', !!CFG.mirror);
    document.documentElement.style.setProperty('--date-rot', (CFG.text.dateRotateDeg || 0) + 'deg');
    renderCaption();
    $('#heroTitle').textContent = CFG.title || 'Polaroid Photobooth';
    $('#heroBadge').textContent = CFG.titleBadge || '';
    $('#heroSub').textContent = CFG.subtitle || '';
    $('#printLabel').textContent = CFG.printLabel || 'Print';
    $('#printSub').textContent = CFG.printSub || '';
    $('#modeSame').textContent = (CFG.party && CFG.party.sameLabel) || 'Same Pokemon';
    $('#modeMix').textContent = (CFG.party && CFG.party.mixLabel) || 'Different each shot';
    $('#modeSame').addEventListener('click', () => setMode('same'));
    $('#modeMix').addEventListener('click', () => setMode('mix'));
    if (partyMax() <= 1) $('#modeRow').hidden = true;
    selectFrame(state.frame);
    setMode(state.mode);
    if (CFG.videoBackground) loadImage(CFG.videoBackground).catch(console.warn);
    CFG.frames.forEach((f) => { loadImage(f.src).catch(console.warn); loadImage(f.stamp || CFG.stamp.src).catch(console.warn); });
    document.fonts.load('100px SmoothMarker').catch(() => {});
    startCamera();

    if (location.protocol === 'file:') {
      showNotice('Opened as a file: the camera preview works but Chrome will block saving photos. Run serve.bat (Windows) or serve.sh (Mac) in this folder, then open http://localhost:8000', true);
    }

    // refresh the date if the booth is left open overnight
    setInterval(renderCaption, 60 * 1000);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }
  init();
})();
