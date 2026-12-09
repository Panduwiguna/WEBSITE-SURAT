/**
 * DOCUVALID AJA | BACKGROUND DOT MATRIX ANIMATION
 * Animasi titik putih organik berkinerja ringan pada Canvas 2D
 * dengan dukungan penuh prefers-reduced-motion dan pause saat tab tidak aktif.
 */

(() => {
  'use strict';

  const CONFIG = {
    spacing: 32,
    baseRadius: 1.15,
    radiusAmplitude: 0.35,
    driftAmplitude: 5,
    baseAlpha: 0.08,
    alphaAmplitude: 0.09,
    speed: 0.00075,
    maxDpr: 2,
    dotColor: '255, 255, 255'
  };

  function initBgDots() {
    const canvas = document.getElementById('bg-dots-canvas');
    if (!canvas) return;

    const ctx = canvas.getContext('2d', { alpha: true });
    if (!ctx) return;

    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    let reducedMotion = motionQuery.matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let dots = [];
    let rafId = null;
    let resizeTimer = null;
    let startTime = performance.now();

    function buildGrid() {
      dots = [];
      const cols = Math.ceil(width / CONFIG.spacing) + 2;
      const rows = Math.ceil(height / CONFIG.spacing) + 2;
      const offsetX = ((width % CONFIG.spacing) / 2) - CONFIG.spacing;
      const offsetY = ((height % CONFIG.spacing) / 2) - CONFIG.spacing;

      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          const x = offsetX + col * CONFIG.spacing;
          const y = offsetY + row * CONFIG.spacing;
          // Fase deterministik agar pola gelombang mengalir mulus tanpa flicker acak
          const phase = (col * 0.42) + (row * 0.58);
          dots.push({ x, y, phase });
        }
      }
    }

    function resizeCanvas() {
      dpr = Math.min(window.devicePixelRatio || 1, CONFIG.maxDpr);
      width = window.innerWidth;
      height = window.innerHeight;

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildGrid();
      drawFrame(reducedMotion ? 0 : performance.now() - startTime);
    }

    function drawFrame(elapsedMs) {
      ctx.clearRect(0, 0, width, height);

      const t = elapsedMs * CONFIG.speed;

      for (let i = 0; i < dots.length; i++) {
        const dot = dots[i];

        if (reducedMotion) {
          ctx.fillStyle = `rgba(${CONFIG.dotColor}, ${CONFIG.baseAlpha + 0.03})`;
          ctx.beginPath();
          ctx.arc(dot.x, dot.y, CONFIG.baseRadius, 0, Math.PI * 2);
          ctx.fill();
          continue;
        }

        const waveX = Math.sin(t + dot.phase + dot.y * 0.008);
        const waveY = Math.cos(t * 0.85 + dot.phase * 1.15 + dot.x * 0.008);
        const pulse = (Math.sin(t * 1.1 + dot.phase) + 1) * 0.5;

        const px = dot.x + waveX * CONFIG.driftAmplitude;
        const py = dot.y + waveY * CONFIG.driftAmplitude;
        const radius = CONFIG.baseRadius + pulse * CONFIG.radiusAmplitude;
        const alpha = CONFIG.baseAlpha + pulse * CONFIG.alphaAmplitude;

        ctx.fillStyle = `rgba(${CONFIG.dotColor}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(px, py, radius, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    function tick(now) {
      if (reducedMotion || document.hidden) {
        rafId = null;
        return;
      }
      drawFrame(now - startTime);
      rafId = window.requestAnimationFrame(tick);
    }

    function startLoop() {
      if (reducedMotion || document.hidden || rafId !== null) return;
      rafId = window.requestAnimationFrame(tick);
    }

    function stopLoop() {
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
        rafId = null;
      }
    }

    function handleMotionChange(e) {
      reducedMotion = e.matches;
      stopLoop();
      drawFrame(0);
      if (!reducedMotion) {
        startTime = performance.now();
        startLoop();
      }
    }

    function handleVisibilityChange() {
      if (document.hidden) {
        stopLoop();
      } else if (!reducedMotion) {
        startLoop();
      }
    }

    function handleResize() {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(resizeCanvas, 120);
    }

    motionQuery.addEventListener('change', handleMotionChange);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('resize', handleResize, { passive: true });

    resizeCanvas();
    startLoop();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initBgDots);
  } else {
    initBgDots();
  }
})();

