/* ==========================================================================
   star-intro.js —— 首页「星雾玻璃」入场动画
   一次访问只播一次（sessionStorage），尊重 prefers-reduced-motion。
   Canvas 画面由 cosmos.js 提供：缓慢旋转的星云、斜向星河流带、
   三圈星尘轨道环绕中央的磨砂玻璃题签。文字与题签由本文件构建。
   ========================================================================== */
(function () {
  'use strict';

  var KEY = 'star-intro-shown';
  var DURATION = 3300;   // 主体停留时长（可点击 / 滚动 / 按键提前进入）
  var EXIT = 820;        // 退场动画时长

  function reduceMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function alreadyShown() {
    try { return sessionStorage.getItem(KEY) === '1'; } catch (e) { return false; }
  }

  function markShown() {
    try { sessionStorage.setItem(KEY, '1'); } catch (e) { /* 忽略 */ }
  }

  function build() {
    var root = document.createElement('div');
    root.className = 'star-intro';
    root.setAttribute('role', 'presentation');

    var canvas = document.createElement('canvas');
    canvas.className = 'star-intro-canvas';
    root.appendChild(canvas);

    var veil = document.createElement('div');
    veil.className = 'star-intro-veil';
    veil.setAttribute('aria-hidden', 'true');
    root.appendChild(veil);

    var core = document.createElement('div');
    core.className = 'star-intro-core';
    core.innerHTML =
      '<div class="si-glass">' +
        '<p class="si-kicker">自信人生二百年</p>' +
        '<div class="si-title">星隅</div>' +
        '<p class="si-sub">会当水击三千里</p>' +
        '<span class="si-line"></span>' +
        '<p class="si-tagline">Duckweed 的个人博客</p>' +
      '</div>' +
      '<span class="si-cue" aria-hidden="true"></span>';
    root.appendChild(core);

    return { root: root, canvas: canvas };
  }

  /* ------------------------------------------------------------------ 主流程 */
  function run() {
    if (reduceMotion() || alreadyShown()) return;
    if (!window.XingyuCosmos) return;

    var parts = build();
    document.body.appendChild(parts.root);
    document.body.classList.add('star-intro-open');

    var cosmos = window.XingyuCosmos.create(parts.canvas, { mode: 'intro' });

    // 让浏览器先完成一次布局，再触发进入动画与 Canvas 启动
    requestAnimationFrame(function () {
      parts.root.classList.add('is-live');
      cosmos.start();
    });

    var closed = false;
    function close(immediate) {
      if (closed) return;
      closed = true;
      markShown();
      cosmos.destroy();
      parts.root.classList.add('is-leaving');
      document.body.classList.remove('star-intro-open');
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', onScrollAway);
      window.removeEventListener('touchmove', onScrollAway);
      setTimeout(function () {
        if (parts.root.parentNode) parts.root.parentNode.removeChild(parts.root);
      }, immediate ? 300 : EXIT);
    }

    function onKey(e) { if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') close(); }
    function onScrollAway() { close(); }

    parts.root.addEventListener('click', function () { close(); });
    window.addEventListener('keydown', onKey);
    window.addEventListener('wheel', onScrollAway, { passive: true });
    window.addEventListener('touchmove', onScrollAway, { passive: true });

    setTimeout(close, DURATION);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run);
  } else {
    run();
  }
})();
