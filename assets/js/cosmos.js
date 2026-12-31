/* ==========================================================================
   cosmos.js —— 星隅「星雾玻璃」Canvas 引擎（背景星云 + 星河流带 + 星轨环）
   --------------------------------------------------------------------------
   共享给两处使用：
     1. 首页入场动画（star-intro.js）：星云旋涡缓慢转动，星河流带绕题名而过，
        三圈星尘轨道环绕磨砂玻璃题签。
     2. 全站常驻背景（aurora-background.js）：极缓的星云呼吸 + 斜向星河流带
        + 右上角一圈淡淡的星轨；文章页降低强度，把注意力留给正文。

   设计原则：慢、少、雅。只用 Canvas 2D，不引入第三方库；尊重
   prefers-reduced-motion（只绘一帧静态画面）；DPI 上限 1.5；页面不可见时暂停。
   ========================================================================== */
(function () {
  'use strict';

  if (window.XingyuCosmos) return;

  var TAU = Math.PI * 2;

  function clamp(v, min, max) { return v < min ? min : (v > max ? max : v); }

  function prefersReduced() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function isDark() {
    var c = document.documentElement.classList;
    if (c.contains('force-dark')) return true;
    if (c.contains('force-light')) return false;
    return !!(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  }

  /* 星点贴图缓存：径向渐变画一次，之后只 drawImage，避免每帧大量 arc + shadowBlur */
  var SPRITE_CACHE = {};
  function getSprite(rgb) {
    if (SPRITE_CACHE[rgb]) return SPRITE_CACHE[rgb];
    var c = document.createElement('canvas');
    c.width = c.height = 32;
    var x = c.getContext('2d');
    var g = x.createRadialGradient(16, 16, 0, 16, 16, 16);
    g.addColorStop(0, 'rgba(' + rgb + ',1)');
    g.addColorStop(0.22, 'rgba(' + rgb + ',0.92)');
    g.addColorStop(0.5, 'rgba(' + rgb + ',0.32)');
    g.addColorStop(1, 'rgba(' + rgb + ',0)');
    x.fillStyle = g;
    x.fillRect(0, 0, 32, 32);
    SPRITE_CACHE[rgb] = c;
    return c;
  }

  /* 星云贴图：在离屏低分辨率画布上画三螺旋臂光斑，拉伸后天然带柔焦感 */
  function buildNebulaTexture(seed, dark) {
    var c = document.createElement('canvas');
    c.width = 1280;
    c.height = 840;
    var x = c.getContext('2d');
    x.globalCompositeOperation = 'source-over';

    var palette = dark
      ? [
          ['104,72,226', 0.34],
          ['68,114,242', 0.28],
          ['148,94,238', 0.22],
          ['70,164,240', 0.15]
        ]
      : [
          ['86,60,212', 0.30],
          ['50,96,230', 0.26],
          ['138,86,232', 0.22],
          ['68,144,238', 0.14]
        ];

    for (var arm = 0; arm < 3; arm++) {
      for (var i = 0; i < 18; i++) {
        var a = arm * TAU / 3 + i * 0.31 + seed * 0.73;
        var rr = 0.035 + i * 0.045;
        var cx = c.width * 0.5 + Math.cos(a) * rr * c.width * 0.47;
        var cy = c.height * 0.5 + Math.sin(a) * rr * c.height * 0.36;
        var rad = (0.095 + i * 0.007) * c.width;
        var p = palette[(i + arm + seed) % palette.length];
        var g = x.createRadialGradient(cx, cy, 0, cx, cy, rad);
        g.addColorStop(0, 'rgba(' + p[0] + ',' + p[1] + ')');
        g.addColorStop(0.42, 'rgba(' + p[0] + ',' + (p[1] * 0.38) + ')');
        g.addColorStop(1, 'rgba(' + p[0] + ',0)');
        x.fillStyle = g;
        x.beginPath();
        x.arc(cx, cy, rad, 0, TAU);
        x.fill();
      }
    }
    return c;
  }

  /* ---------------------------------------------------------------- 主工厂 */
  function create(canvas, options) {
    options = options || {};
    var mode = options.mode === 'intro' ? 'intro' : 'ambient';
    var ctx = canvas.getContext('2d');
    var dpr = 1;
    var w = 0, h = 0;
    var running = false;
    var raf = 0;
    var last = 0;
    var elapsed = 0;
    /* 首页入场画面永远是深靛星夜，不跟随站点浅色主题 */
    var dark = mode === 'intro' ? true : isDark();
    var reduced = prefersReduced();

    var stars = [];
    var river = [];
    var comets = [];
    var meteors = [];
    var texA = null, texB = null;
    var introMeteorFlags = [false, false, false];

    var pointer = { x: 0, y: 0, tx: 0, ty: 0 };

    /* 色板 */
    function palettes() {
      if (dark) {
        return {
          stars: ['255,255,255', '221,210,255', '186,214,255', '236,226,255'],
          river: ['255,255,255', '205,190,255', '168,205,255', '186,152,255'],
          comets: ['236,232,255', '180,220,255', '205,184,255'],
          ring: ['196,186,255', '170,198,255', '255,255,255'],
          meteor: '220,208,255',
          nebulaBoost: 1
        };
      }
      return {
        stars: ['54,40,190', '30,72,214', '98,52,206', '24,102,214'],
        river: ['58,40,192', '32,72,216', '112,56,212', '28,104,216'],
        comets: ['44,28,174', '26,64,204', '96,48,198'],
        ring: ['68,44,204', '44,86,220', '120,84,226'],
        meteor: '64,44,198',
        nebulaBoost: 0.9
      };
    }

    function buildNebula() {
      texA = buildNebulaTexture(1, dark);
      texB = buildNebulaTexture(2, dark);
    }

    function resize() {
      var rect = canvas.getBoundingClientRect();
      w = Math.max(1, rect.width || window.innerWidth);
      h = Math.max(1, rect.height || window.innerHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      seed();
      if (reduced && !running) draw(4);
    }

    function gaussian() {
      return (Math.random() + Math.random() + Math.random() - 1.5) * 1.15;
    }

    function seed() {
      var pal = palettes();
      var mobile = w < 720;
      var countFactor = mobile ? 0.62 : 1;

      /* 背景星点 */
      stars = [];
      var starCount = Math.round((mode === 'intro' ? 190 : 160) * countFactor);
      for (var i = 0; i < starCount; i++) {
        stars.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 5,
          vy: (Math.random() - 0.5) * 3.2,
          size: 0.6 + Math.random() * 2.1,
          phase: Math.random() * TAU,
          speed: 0.35 + Math.random() * 1.35,
          color: pal.stars[(Math.random() * pal.stars.length) | 0],
          alpha: 0.35 + Math.random() * 0.62
        });
      }

      /* 星河流带粒子：u 为沿曲线进度，offset 为带内横向偏移 */
      river = [];
      var riverCount = Math.round((mode === 'intro' ? 300 : 240) * countFactor);
      for (var j = 0; j < riverCount; j++) {
        var u = Math.random();
        river.push({
          u: u,
          offset: gaussian(),
          speed: 0.010 + Math.random() * 0.028,
          size: 0.7 + Math.random() * 1.9,
          phase: Math.random() * TAU,
          twinkle: 0.5 + Math.random() * 1.8,
          color: pal.river[(Math.random() * pal.river.length) | 0],
          alpha: 0.25 + Math.random() * 0.68
        });
      }

      /* 沿河快速流动的彗尾尘埃 */
      comets = [];
      var cometCount = mode === 'intro' ? 10 : 7;
      for (var k = 0; k < cometCount; k++) {
        comets.push({
          u: Math.random(),
          speed: 0.055 + Math.random() * 0.055,
          size: 1.5 + Math.random() * 1.2,
          color: pal.comets[(Math.random() * pal.comets.length) | 0],
          alpha: 0.55 + Math.random() * 0.35
        });
      }

      meteors = [];
    }

    /* 斜向星河流带：从左下缓缓流向右上，在画面中央附近穿过往玻璃后面 */
    function riverPoint(u) {
      var x = -0.16 * w + u * 1.32 * w;
      var y = h * (0.78 - 0.54 * u) + Math.sin(u * Math.PI * 1.45 + 0.55) * h * 0.105;
      if (mode === 'intro') {
        y += Math.sin(u * Math.PI) * h * 0.03;
      }
      return [x, y];
    }

    function riverTangent(u) {
      var p1 = riverPoint(u);
      var p2 = riverPoint(u + 0.004);
      var dx = p2[0] - p1[0];
      var dy = p2[1] - p1[1];
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      return [dx / len, dy / len];
    }

    function drawSprite(color, x, y, diameter, alpha) {
      if (alpha <= 0.004) return;
      ctx.globalAlpha = clamp(alpha, 0, 1);
      ctx.drawImage(getSprite(color), x - diameter / 2, y - diameter / 2, diameter, diameter);
    }

    function drawNebula(t) {
      if (!texA) buildNebula();
      var boost = 1;
      ctx.save();
      ctx.globalCompositeOperation = 'source-over';

      /* 两层星云反向旋转、缓缓呼吸，产生「星云流转」而非整块贴图平移 */
      ctx.save();
      ctx.translate(w * 0.5 + pointer.x * 16, h * (mode === 'intro' ? 0.48 : 0.45) + pointer.y * 10);
      ctx.rotate(Math.sin(t * 0.045) * 0.07 + t * 0.006);
      ctx.globalAlpha = boost;
      ctx.drawImage(texA, -w * 0.78, -h * 0.72, w * 1.56, h * 1.44);
      ctx.restore();

      ctx.save();
      ctx.translate(w * 0.52 + pointer.x * -10, h * 0.5 + pointer.y * -6);
      ctx.rotate(-t * 0.0045 - 0.3 + Math.cos(t * 0.036) * 0.05);
      ctx.globalAlpha = boost * 0.62;
      ctx.drawImage(texB, -w * 0.88, -h * 0.8, w * 1.76, h * 1.6);
      ctx.restore();

      /* 中央柔光：深色下像星云核心，浅色下作为雾紫光晕 */
      var cx = w * (mode === 'intro' ? 0.5 : 0.56);
      var cy = h * (mode === 'intro' ? 0.48 : 0.42);
      var glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.52);
      if (dark) {
        glow.addColorStop(0, 'rgba(128,108,255,' + (0.18 + 0.04 * Math.sin(t * 0.5)).toFixed(3) + ')');
        glow.addColorStop(0.45, 'rgba(84,120,255,0.075)');
        glow.addColorStop(1, 'rgba(84,120,255,0)');
      } else {
        glow.addColorStop(0, 'rgba(132,106,255,' + (0.22 + 0.04 * Math.sin(t * 0.5)).toFixed(3) + ')');
        glow.addColorStop(0.5, 'rgba(88,128,255,0.09)');
        glow.addColorStop(1, 'rgba(88,128,255,0)');
      }
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    function drawStars(t) {
      var pal = palettes();
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
      for (var i = 0; i < stars.length; i++) {
        var s = stars[i];
        var x = ((s.x + t * s.vx + pointer.x * 6) % w + w) % w;
        var y = ((s.y + t * s.vy + pointer.y * 3.5) % h + h) % h;
        var tw = 0.55 + 0.45 * Math.sin(t * s.speed + s.phase);
        var a = s.alpha * tw * (dark ? 1 : 0.96);
        drawSprite(s.color, x, y, (dark ? 4 + s.size * 3.6 : 4.6 + s.size * 4.1), a);
      }
      ctx.globalAlpha = 1;
    }

    function drawRiver(t) {
      var pal = palettes();
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';

      /* 河带底光：一条非常淡的流光带，托住粒子 */
      ctx.save();
      ctx.globalAlpha = dark ? 0.34 : 0.60;
      var grad = ctx.createLinearGradient(0, h * 0.78, w, h * 0.24);
      if (dark) {
        grad.addColorStop(0, 'rgba(86,120,255,0)');
        grad.addColorStop(0.35, 'rgba(116,104,255,0.35)');
        grad.addColorStop(0.62, 'rgba(160,124,255,0.42)');
        grad.addColorStop(1, 'rgba(86,160,255,0)');
      } else {
        grad.addColorStop(0, 'rgba(56,64,206,0)');
        grad.addColorStop(0.36, 'rgba(72,48,204,0.55)');
        grad.addColorStop(0.64, 'rgba(112,62,218,0.52)');
        grad.addColorStop(1, 'rgba(38,104,212,0)');
      }
      ctx.strokeStyle = grad;
      ctx.lineWidth = Math.max(w, h) * (dark ? 0.095 : 0.085);
      ctx.lineCap = 'round';
      ctx.beginPath();
      for (var s = 0; s <= 1.001; s += 0.025) {
        var p = riverPoint(s);
        if (s === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      }
      ctx.stroke();

      /* 河带细芯：更亮的一线，让「流动」有明确走向 */
      ctx.globalAlpha = dark ? 0.50 : 0.76;
      ctx.lineWidth = Math.max(w, h) * 0.016;
      ctx.stroke();
      ctx.restore();

      /* 主粒子流 */
      var band = Math.min(w, h) * (mode === 'intro' ? 0.075 : 0.065);
      var fadeIn = mode === 'intro' ? clamp(t / 1.1, 0, 1) : 1;
      for (var i = 0; i < river.length; i++) {
        var r = river[i];
        var u = (r.u + t * r.speed) % 1;
        if (u < 0) u += 1;
        var pos = riverPoint(u);
        var tan = riverTangent(u);
        var lat = r.offset * band * (1 - 0.35 * Math.abs(r.offset) / 1.6);
        var x = pos[0] + (-tan[1]) * lat + pointer.x * 10;
        var y = pos[1] + (tan[0]) * lat + pointer.y * 7;
        var edge = Math.sin(Math.PI * u);
        edge = edge * edge;
        var tw = 0.55 + 0.45 * Math.sin(t * r.twinkle + r.phase);
        var a = r.alpha * tw * edge * fadeIn * (dark ? 0.95 : 1.0);
        drawSprite(r.color, x, y, (4.8 + r.size * 3.6) * (mode === 'intro' ? 1 : 0.9), a);
      }

      /* 彗尾尘埃：沿曲线拖一小串渐隐光点，给「流动」明确的方向感 */
      for (var c = 0; c < comets.length; c++) {
        var cm = comets[c];
        var cu = (cm.u + t * cm.speed) % 1;
        if (cu < 0) cu += 1;
        for (var tail = 0; tail < 12; tail++) {
          var tu = cu - tail * 0.0042;
          if (tu < 0) tu += 1;
          var tp = riverPoint(tu);
          var tt = riverTangent(tu);
          var tx = tp[0] + pointer.x * 12;
          var ty = tp[1] + pointer.y * 8;
          var ta = (1 - tail / 12);
          ta = ta * ta * cm.alpha * fadeIn * (dark ? 0.95 : 0.80);
          drawSprite(cm.color, tx, ty, (tail === 0 ? 8 : 5.4) * cm.size * 0.75, ta);
        }
      }
      ctx.globalAlpha = 1;
    }

    function drawRings(t) {
      var pal = palettes();
      var cx, cy, R;
      if (mode === 'intro') {
        cx = w * 0.5;
        cy = h * 0.49;
        R = Math.min(w * 0.345, h * 0.62);
      } else {
        cx = w * 0.79;
        cy = h * 0.26;
        R = Math.min(w * 0.30, h * 0.58);
      }

      var specs = mode === 'intro'
        ? [
            { rx: R * 0.62, ry: R * 0.19, n: 46, speed: 0.055, phase: 0.2, alpha: 0.85 },
            { rx: R * 0.88, ry: R * 0.27, n: 58, speed: -0.040, phase: 1.7, alpha: 0.68 },
            { rx: R * 1.14, ry: R * 0.35, n: 38, speed: 0.030, phase: 3.1, alpha: 0.50 }
          ]
        : [
            { rx: R * 0.70, ry: R * 0.20, n: 30, speed: 0.045, phase: 0.4, alpha: 0.62 },
            { rx: R * 0.98, ry: R * 0.29, n: 36, speed: -0.034, phase: 1.8, alpha: 0.50 },
            { rx: R * 1.26, ry: R * 0.37, n: 26, speed: 0.026, phase: 3.0, alpha: 0.38 }
          ];

      ctx.save();
      ctx.translate(cx + pointer.x * 13, cy + pointer.y * 9);
      ctx.rotate(-0.30 + Math.sin(t * 0.11) * 0.045);
      ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';

      for (var i = 0; i < specs.length; i++) {
        var sp = specs[i];
        /* 细轨环线 */
        ctx.save();
        ctx.globalAlpha = (dark ? 0.24 : 0.34) * sp.alpha;
        ctx.strokeStyle = dark ? 'rgba(202,192,255,1)' : 'rgba(112,96,232,1)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.ellipse(0, 0, sp.rx, sp.ry, 0, 0, TAU);
        ctx.stroke();
        ctx.restore();

        /* 星尘沿椭圆轨道缓慢绕行，前侧亮、后侧暗，形成环绕纵深感 */
        for (var j = 0; j < sp.n; j++) {
          var ang = sp.phase + j * TAU / sp.n + t * sp.speed;
          var depth = 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(ang));
          var tw = 0.7 + 0.3 * Math.sin(t * (0.6 + (j % 5) * 0.13) + j * 1.7);
          var x = Math.cos(ang) * sp.rx;
          var y = Math.sin(ang) * sp.ry;
          var size = (mode === 'intro' ? 5.6 : 6.0) * (0.72 + (j % 4) * 0.16);
          var a = sp.alpha * depth * tw * (dark ? 0.85 : 0.90);
          drawSprite(pal.ring[j % pal.ring.length], x, y, size, a);
        }
      }
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }

    function spawnMeteor() {
      var fromLeft = Math.random() < 0.45;
      meteors.push({
        x: fromLeft ? w * (0.08 + Math.random() * 0.25) : w * (0.55 + Math.random() * 0.32),
        y: h * (0.08 + Math.random() * 0.28),
        vx: fromLeft ? 260 + Math.random() * 160 : -(220 + Math.random() * 160),
        vy: 120 + Math.random() * 90,
        life: 1,
        len: 90 + Math.random() * 90
      });
    }

    function drawMeteors(t, dt) {
      var pal = palettes();
      if (mode === 'intro') {
        var marks = [0.9, 1.75, 2.45];
        for (var m = 0; m < marks.length; m++) {
          if (!introMeteorFlags[m] && t >= marks[m]) {
            introMeteorFlags[m] = true;
            spawnMeteor();
          }
        }
      } else if (Math.random() < 0.0028) {
        spawnMeteor();
      }

      for (var i = meteors.length - 1; i >= 0; i--) {
        var mt = meteors[i];
        mt.x += mt.vx * dt;
        mt.y += mt.vy * dt;
        mt.life -= dt * 0.72;
        if (mt.life <= 0 || mt.x < -200 || mt.x > w + 220) {
          meteors.splice(i, 1);
          continue;
        }
        var tailX = mt.x - mt.vx * 0.30;
        var tailY = mt.y - mt.vy * 0.30;
        var g = ctx.createLinearGradient(mt.x, mt.y, tailX, tailY);
        var alpha = mt.life * (dark ? 0.9 : 0.55);
        g.addColorStop(0, 'rgba(' + pal.meteor + ',' + alpha.toFixed(3) + ')');
        g.addColorStop(1, 'rgba(' + pal.meteor + ',0)');
        ctx.save();
        ctx.globalCompositeOperation = dark ? 'lighter' : 'source-over';
        ctx.strokeStyle = g;
        ctx.lineWidth = 1.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(mt.x, mt.y);
        ctx.lineTo(tailX, tailY);
        ctx.stroke();
        drawSprite(pal.meteor, mt.x, mt.y, 10, alpha);
        ctx.restore();
      }
    }

    function draw(t, dt) {
      var nowDark = mode === 'intro' ? true : isDark();
      if (nowDark !== dark) {
        dark = nowDark;
        buildNebula();
      }
      ctx.clearRect(0, 0, w, h);
      drawNebula(t);
      drawRings(t);
      drawStars(t);
      drawRiver(t);
      drawMeteors(t, dt || 0.016);
      ctx.globalAlpha = 1;
    }

    function frame(now) {
      if (!running) return;
      var dt = Math.min(0.05, (now - last) / 1000 || 0.016);
      last = now;
      elapsed += dt;
      pointer.x += (pointer.tx - pointer.x) * 0.045;
      pointer.y += (pointer.ty - pointer.y) * 0.045;
      draw(elapsed, dt);
      raf = requestAnimationFrame(frame);
    }

    function onPointer(e) {
      pointer.tx = clamp(e.clientX / Math.max(1, w) - 0.5, -0.5, 0.5);
      pointer.ty = clamp(e.clientY / Math.max(1, h) - 0.5, -0.5, 0.5);
    }

    function onVisibility() {
      if (document.hidden) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
      } else if (running && !reduced) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    }

    function onResize() { resize(); }

    function start() {
      if (running) return;
      running = true;
      resize();
      if (reduced) {
        draw(4, 0.016);
        return;
      }
      buildNebula();
      window.addEventListener('pointermove', onPointer, { passive: true });
      window.addEventListener('resize', onResize);
      document.addEventListener('visibilitychange', onVisibility);
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }

    function stop() {
      running = false;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    }

    function destroy() {
      stop();
      window.removeEventListener('pointermove', onPointer);
    }

    return {
      start: start,
      stop: stop,
      destroy: destroy,
      resize: resize
    };
  }

  window.XingyuCosmos = {
    create: create,
    prefersReduced: prefersReduced
  };
})();
