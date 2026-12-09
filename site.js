(() => {
  'use strict';

  function makeHillsTerrainMap() {
    const map = document.createElement('canvas');
    map.width = 512;
    map.height = 288;
    const ctx = map.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, map.width, map.height);
    ctx.filter = 'blur(5px)';

    function region(color, points) {
      ctx.fillStyle = color;
      ctx.beginPath();
      points.forEach(([x, y], i) => {
        if (i === 0) ctx.moveTo(x * map.width, y * map.height);
        else ctx.lineTo(x * map.width, y * map.height);
      });
      ctx.closePath();
      ctx.fill();
    }

    region('#00f', [[-.1,.54],[.11,.47],[.30,.43],[.46,.45],[.64,.49],[.77,.43],[.89,.41],[1.1,.34],[1.1,1.1],[-.1,1.1]]);
    region('#f00', [[-.1,.66],[.10,.69],[.27,.70],[.44,.75],[.65,.77],[.83,.75],[1.1,.68],[1.1,1.1],[-.1,1.1]]);
    region('#0f0', [[-.04,.32],[.04,.30],[.10,.36],[.11,.40],[.16,.40],[.20,.43],[.18,.49],[.13,.53],[.09,.53],[.04,.49],[-.04,.47]]);
    region('#0f0', [[.18,.51],[.21,.47],[.27,.47],[.31,.49],[.31,.54],[.28,.57],[.25,.59],[.20,.57]]);
    region('#0b0', [[.328,.61],[.34,.56],[.35,.575],[.365,.55],[.38,.57],[.39,.54],[.41,.57],[.42,.64],[.36,.65]]);
    ctx.filter = 'blur(2px)';
    region('#fff', [[.101,.482],[.119,.487],[.107,.550],[.108,.581],[.099,.617],[.071,.609],[.081,.578],[.090,.529]]);
    region('#fff', [[.239,.538],[.254,.542],[.243,.585],[.252,.621],[.238,.646],[.213,.639],[.223,.600],[.227,.564]]);
    return map;
  }

  // Procedural live animated Aurora + Sea canvas for Demo #3
  function createLiveAuroraCanvas() {
    const c = document.createElement('canvas');
    c.width = 640;
    c.height = 360;
    const ctx = c.getContext('2d');
    let rafId = 0;

    function render(now) {
      const t = now * 0.0005;
      const w = c.width;
      const h = c.height;

      // Deep twilight sky gradient
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.68);
      sky.addColorStop(0, '#0f1b3d');
      sky.addColorStop(0.55, '#25396e');
      sky.addColorStop(1, '#d98a5f');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      // Animated golden & violet clouds
      for (let i = 0; i < 6; i++) {
        const cx = ((i * 140 + t * (28 + i * 7)) % (w + 220)) - 110;
        const cy = 65 + Math.sin(t * 1.4 + i * 1.9) * 26 + (i % 3) * 32;
        const r = 95 + (i % 3) * 35;
        const g = ctx.createRadialGradient(cx, cy, 10, cx, cy, r);
        g.addColorStop(0, i % 2 === 0 ? 'rgba(255, 206, 134, 0.82)' : 'rgba(166, 138, 224, 0.72)');
        g.addColorStop(1, 'rgba(37, 57, 110, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.ellipse(cx, cy, r * 1.5, r * 0.65, -0.18, 0, Math.PI * 2);
        ctx.fill();
      }

      // Glowing setting sun
      const sunX = w * 0.72;
      const sunY = h * 0.52 + Math.sin(t * 0.7) * 8;
      const sunG = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 130);
      sunG.addColorStop(0, '#fff3cc');
      sunG.addColorStop(0.28, '#f5a956');
      sunG.addColorStop(1, 'rgba(245, 169, 86, 0)');
      ctx.fillStyle = sunG;
      ctx.fillRect(0, 0, w, h);

      // Distant mountain silhouette
      ctx.fillStyle = '#1d2d52';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.64);
      for (let x = 0; x <= w; x += 20) {
        const y = h * 0.56 + Math.sin(x * 0.011 + 0.8) * 24 + Math.cos(x * 0.023) * 12;
        ctx.lineTo(x, y);
      }
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      // Shimmering ocean waves
      const sea = ctx.createLinearGradient(0, h * 0.64, 0, h);
      sea.addColorStop(0, '#1e3c68');
      sea.addColorStop(0.5, '#174c6b');
      sea.addColorStop(1, '#0f2842');
      ctx.fillStyle = sea;
      ctx.fillRect(0, h * 0.64, w, h * 0.36);

      for (let row = 0; row < 12; row++) {
        const y = h * 0.66 + row * 10;
        const spread = 24 + row * 14;
        const shimmerX = sunX + Math.sin(t * 2.5 + row * 0.9) * 22;
        ctx.fillStyle = `rgba(255, 206, 130, ${0.42 - row * 0.025})`;
        ctx.fillRect(shimmerX - spread, y, spread * 2, 4.5);
      }

      rafId = requestAnimationFrame(render);
    }

    return {
      canvas: c,
      start() { if (!rafId) rafId = requestAnimationFrame(render); },
      stop() { if (rafId) { cancelAnimationFrame(rafId); rafId = 0; } },
    };
  }

  // Copy button
  document.querySelectorAll('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.querySelector(btn.dataset.copy);
      if (!target) return;
      navigator.clipboard?.writeText(target.textContent.trim()).then(() => {
        const prev = btn.textContent;
        btn.textContent = 'Copied!';
        setTimeout(() => { btn.textContent = prev; }, 1400);
      });
    });
  });

  if (!window.ImpastoGL) return;

  const hillsTerrain = makeHillsTerrainMap();

  // 1. Hero Live Painting
  const heroImg = new Image();
  heroImg.src = './assets/demo-hills.webp';
  window.ImpastoGL.create({
    canvas: document.getElementById('hero-canvas'),
    source: heroImg,
    container: document.getElementById('hero-stage'),
    interactionTarget: document.getElementById('top'),
    terrainMap: hillsTerrain,
    preset: 'impasto',
    cropZoom: 0.94,
  });

  // 2. Interactive Studio
  const studioCanvas = document.getElementById('studio-canvas');
  const studioStage = document.getElementById('studio-stage');
  const origPreview = document.getElementById('studio-original-preview');
  const toggleOrigBtn = document.getElementById('toggle-original');
  const uploadInput = document.getElementById('upload-input');

  const coastImg = new Image();
  coastImg.src = './assets/demo-coast.jpg';
  const hillsImg = new Image();
  hillsImg.src = './assets/demo-hills.webp';
  const aurora = createLiveAuroraCanvas();
  let customVideo = null;
  let customObjectUrl = null;

  const studio = window.ImpastoGL.create({
    canvas: studioCanvas,
    source: coastImg,
    container: studioStage,
    interactionTarget: studioStage,
    preset: 'impasto',
    cropZoom: 0.96,
    focalY: 0.5,
  });

  if (!studio) return;

  // Scene switching
  function setActiveTab(scene) {
    document.querySelectorAll('.scene-tab').forEach((el) => {
      el.classList.toggle('active', el.dataset.scene === scene);
    });
  }

  function showOriginal(show) {
    origPreview.hidden = !show;
    toggleOrigBtn.classList.toggle('active', show);
    toggleOrigBtn.textContent = show ? 'Show Oil Painting' : 'Compare Original';
  }

  origPreview.src = './assets/demo-coast.jpg';

  document.querySelectorAll('.scene-tab[data-scene]').forEach((tab) => {
    tab.addEventListener('click', () => {
      const scene = tab.dataset.scene;
      setActiveTab(scene);
      showOriginal(false);
      aurora.stop();
      if (customVideo) customVideo.pause();

      if (scene === 'coast') {
        origPreview.src = './assets/demo-coast.jpg';
        studio.setOptions({ liveCanvas: false }).setTerrainMap(null).setSource(coastImg);
      } else if (scene === 'hills') {
        origPreview.src = './assets/demo-hills.webp';
        studio.setOptions({ liveCanvas: false }).setTerrainMap(hillsTerrain).setSource(hillsImg);
      } else if (scene === 'live') {
        aurora.start();
        studio.setTerrainMap(null).setOptions({ liveCanvas: true }).setSource(aurora.canvas);
      }
    });
  });

  // Upload user image or video
  uploadInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (customObjectUrl) URL.revokeObjectURL(customObjectUrl);
    customObjectUrl = URL.createObjectURL(file);
    aurora.stop();
    showOriginal(false);
    setActiveTab('upload');

    if (file.type.startsWith('video/')) {
      if (!customVideo) {
        customVideo = document.createElement('video');
        customVideo.loop = true;
        customVideo.muted = true;
        customVideo.playsInline = true;
      }
      customVideo.src = customObjectUrl;
      studio.setOptions({ liveCanvas: false, playbackRate: 0.5 }).setTerrainMap(null).setSource(customVideo);
      customVideo.play().catch(() => {});
    } else {
      const img = new Image();
      img.src = customObjectUrl;
      origPreview.src = customObjectUrl;
      studio.setOptions({ liveCanvas: false }).setTerrainMap(null).setSource(img);
    }
  });

  toggleOrigBtn.addEventListener('click', () => {
    showOriginal(origPreview.hidden);
  });

  // Preset buttons + sliders sync
  const sliders = document.querySelectorAll('input[data-opt]');
  function syncSliders(values) {
    sliders.forEach((input) => {
      const key = input.dataset.opt;
      if (values[key] !== undefined) {
        input.value = values[key];
        const out = document.getElementById(`val-${key}`);
        if (out) out.textContent = Number(values[key]).toFixed(2);
      }
    });
  }

  document.querySelectorAll('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const preset = btn.dataset.preset;
      document.querySelectorAll('.preset-btn').forEach((b) => b.classList.toggle('active', b === btn));
      studio.setOptions({ preset });
      syncSliders(window.ImpastoGL.PRESETS[preset]);
    });
  });

  sliders.forEach((input) => {
    input.addEventListener('input', () => {
      const key = input.dataset.opt;
      const val = parseFloat(input.value);
      const out = document.getElementById(`val-${key}`);
      if (out) out.textContent = val.toFixed(2);
      studio.setOptions({ [key]: val });
    });
  });

  // Live Telemetry HUD
  const statFps = document.getElementById('stat-fps');
  const statStrokes = document.getElementById('stat-strokes');
  const statRes = document.getElementById('stat-res');
  setInterval(() => {
    const s = studio.getStats();
    statFps.textContent = String(s.fps);
    statStrokes.textContent = s.activeStrokes.toLocaleString();
    statRes.textContent = `${s.width}×${s.height}`;
  }, 400);
})();
