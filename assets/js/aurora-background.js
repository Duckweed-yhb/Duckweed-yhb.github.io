/* ==========================================================================
   aurora-background.js —— 全站常驻「星雾玻璃」背景
   用 cosmos.js 驱动一张固定在视口底层的 Canvas：极缓的星云流转、斜向
   星河流带、右上角一圈星轨。文章页在 CSS 里降低透明度与强度，让位给正文。
   ========================================================================== */
(function () {
  'use strict';

  function boot() {
    var canvas = document.getElementById('aurora-canvas');
    if (!canvas || !window.XingyuCosmos) return;

    var isPost = document.body.classList.contains('layout-post');
    var cosmos = window.XingyuCosmos.create(canvas, { mode: 'ambient' });
    // 文章页把星海收一收：只留淡淡氛围，不跟文字抢注意力
    if (isPost) canvas.style.opacity = '0.62';
    cosmos.start();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
