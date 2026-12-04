/* ==========================================================================
   site.js —— 全站交互脚本（原先内联在 _layouts/default.html 的 body 末尾）
   侧栏开合 / 三态暗色 / Bloom 十套色板 / 侧栏搜索 / 星空背景。
   外链便于浏览器缓存；defer 保证 DOM 就绪后再执行，与原先同步执行等价。
   页面根路径从 <body data-base> 读取，避免写死 baseurl。
   ========================================================================== */
var SITE_BASE = (document.body && document.body.getAttribute('data-base')) || '/';

// 侧边栏开合（默认收起，全端手动唤出）
(function() {
  var toggle = document.getElementById('sidebar-toggle');
  var sidebar = document.getElementById('sidebar');
  var overlay = document.getElementById('sidebar-overlay');

  var main = document.getElementById('main-content');
  function setSidebar(open) {
    if (!open) toggle.focus();
    sidebar.classList.toggle('open', open);
    overlay.classList.toggle('active', open);
    sidebar.inert = !open;
    sidebar.setAttribute('aria-hidden', String(!open));
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? '收起菜单' : '展开菜单');
    main.inert = open;
    document.body.classList.toggle('sidebar-is-open', open);
    if (open) sidebar.querySelector('.sidebar-close').focus();
    else toggle.focus();
  }
  function closeSidebar() { setSidebar(false); }
  if (toggle) toggle.addEventListener('click', function() {
    setSidebar(!sidebar.classList.contains('open'));
  });
  sidebar.addEventListener('keydown', function(e) {
    if (e.key !== 'Tab' || !sidebar.classList.contains('open')) return;
    var controls = Array.from(sidebar.querySelectorAll('a[href],button,input'))
      .filter(function(el) { return !el.disabled && el.getClientRects().length; });
    var first = controls[0], last = controls[controls.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  });

  if (overlay) {
    overlay.addEventListener('click', closeSidebar);
  }

  // 面板内的 ✕ 按钮也能收起
  var closeBtn = document.getElementById('sidebar-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', closeSidebar);
  }

  // 点击导航链接后自动收起（避免挡住新页面内容）
  sidebar.querySelectorAll('.sidebar-link').forEach(function(link) {
    link.addEventListener('click', closeSidebar);
  });

  // ESC 键也可关闭
  document.addEventListener('keydown', function(e) {
    if (e.key === 'Escape' && sidebar.classList.contains('open')) {
      closeSidebar();
    }
  });
})();

// 暗黑模式切换（三态循环：跟随系统 → 浅色 → 深色 → 跟随系统）
// 初始化已在 head.html 中提前执行（避免刷新白闪），这里只负责切换与按钮状态
(function() {
  var root = document.documentElement;
  // 若从未手动选择过，跟随系统，并让按钮第一次点击时进入相反模式
  var saved = null;
  try { saved = localStorage.getItem('dark-mode'); } catch (e) {}
  if (!saved) {
    var prefersDark = root.classList.contains('force-dark');
    root.dataset.systemTheme = prefersDark ? 'dark' : 'light';
  }
  // 让按钮图标与标题反映当前主题状态
  updateThemeButton(saved || 'system');
})();

function toggleDarkSidebar() {
  var saved = null;
  try { saved = localStorage.getItem('dark-mode'); } catch (e) {}
  var current = saved || 'system';
  var next;
  if (current === 'system') {
    // 跟随系统中 → 切到与系统相反的模式（让用户立刻看到变化）
    var prefersDark = document.documentElement.classList.contains('force-dark');
    next = prefersDark ? 'light' : 'dark';
  } else if (current === 'light') {
    next = 'dark';
  } else {
    next = 'system'; // 深色 → 回到跟随系统
  }
  applyTheme(next);
}

function applyTheme(mode) {
  var root = document.documentElement;
  // better-ui：主题切换会同时改变几乎所有元素的颜色/背景/边框/阴影，
  // 若让这些过渡一起跑，整页会“糊”一下。先注入抑制，强制一次 reflow
  // 提交旧状态，下一帧再移除 —— 让切换是干脆的“咔”，而非整页渐变。
  var suppress = document.createElement('style');
  suppress.textContent = '*,*::before,*::after{transition:none !important}';
  document.head.appendChild(suppress);
  void root.offsetHeight; /* force reflow */
  root.classList.remove('force-dark', 'force-light');
  if (mode === 'dark') {
    root.classList.add('force-dark');
  } else if (mode === 'light') {
    root.classList.add('force-light');
  }
  // mode === 'system'：不加任何类，交给 prefers-color-scheme 规则接管
  try { localStorage.setItem('dark-mode', mode === 'system' ? '' : mode); } catch (e) {}
  requestAnimationFrame(function() { suppress.remove(); });
  updateThemeButton(mode);
}

function updateThemeButton(mode) {
  var btn = document.getElementById('dark-toggle-sidebar');
  if (!btn) return;
  var map = {
    system: ['🌓', '跟随系统（推荐）'],
    light: ['☀️', '浅色模式'],
    dark: ['🌙', '深色模式']
  };
  var item = map[mode] || map.system;
  btn.textContent = item[0];
  btn.title = item[1];
  btn.setAttribute('aria-label', item[1]);
}

// Bloom 色板切换（十套莫兰迪 OKLCH 色板）
(function() {
  var PALETTES = [
    ['starry', '星灰'], ['mist', '雾蓝'], ['dusk', '薄暮紫'], ['teal', '灰湖'],
    ['moss', '苔青'], ['clay', '陶土'], ['lotus', '藕荷'], ['sand', '沙金'],
    ['ember', '暮橙'], ['ink', '黛墨']
  ];
  var root = document.documentElement;
  var toggle = document.getElementById('palette-toggle');
  var dots = document.getElementById('palette-dots');
  if (!toggle || !dots) return;

  var current = null;
  try { current = localStorage.getItem('bloom-palette'); } catch (e) {}
  var known = false;
  for (var i = 0; i < PALETTES.length; i++) {
    if (PALETTES[i][0] === current) { known = true; break; }
  }
  if (!known) current = 'starry';
  root.setAttribute('data-palette', current);

  // 生成十颗色点
  PALETTES.forEach(function(p) {
    var b = document.createElement('button');
    b.type = 'button';
    b.className = 'palette-dot';
    b.dataset.palette = p[0];
    b.title = p[1];
    b.setAttribute('aria-label', p[1]);
    b.addEventListener('click', function() {
      current = p[0];
      root.setAttribute('data-palette', current);
      try { localStorage.setItem('bloom-palette', current); } catch (e) {}
      sync();
    });
    dots.appendChild(b);
  });

  function nameOf(id) {
    for (var i = 0; i < PALETTES.length; i++) {
      if (PALETTES[i][0] === id) return PALETTES[i][1];
    }
    return '星灰';
  }

  function sync() {
    var children = dots.children;
    for (var i = 0; i < children.length; i++) {
      var d = children[i];
      var on = d.dataset.palette === current;
      d.classList.toggle('active', on);
      d.setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    toggle.title = '色板：' + nameOf(current) + '（点击切换）';
    toggle.setAttribute('aria-label', '色板：' + nameOf(current) + '（点击切换）');
  }

  toggle.addEventListener('click', function() {
    dots.hidden = !dots.hidden;
    if (!dots.hidden) sync();
  });
  sync();
})();

// 侧边栏搜索功能
(function() {
  var searchData = null;
  var input = document.getElementById('sidebar-search-input');
  var results = document.getElementById('sidebar-search-results');
  var timer = null;

  function loadData() {
    if (searchData) return Promise.resolve(searchData);
    return fetch(SITE_BASE + 'search.json')
      .then(function(r) { return r.json(); })
      .then(function(d) { searchData = d; return d; })
      .catch(function() { return []; });
  }

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // 命中处截一小段原文，让搜索结果能看出为什么匹配
  function snippet(p, kw) {
    var c = p.content || '';
    var i = c.toLowerCase().indexOf(kw);
    if (i === -1) return '';
    var from = Math.max(0, i - 24);
    var text = c.substr(from, 64);
    return esc((from > 0 ? '…' : '') + text + '…');
  }

  function doSearch(keyword) {
    var kw = keyword.toLowerCase().trim();
    if (!kw || !searchData) {
      results.style.display = 'none';
      return;
    }
    // 标题匹配（权重最高），其余命中标签/分类/正文内容
    var matched = searchData.filter(function(p) {
      var t = (p.title || '').toLowerCase();
      var c = ((p.category || '') + ' ' + (p.tags || '')).toLowerCase();
      var b = (p.content || '').toLowerCase();
      return t.indexOf(kw) !== -1 || c.indexOf(kw) !== -1 || b.indexOf(kw) !== -1;
    }).sort(function(a, b2) {
      var ta = (a.title || '').toLowerCase().indexOf(kw);
      var tb = (b2.title || '').toLowerCase().indexOf(kw);
      return (ta === -1 ? 1 : 0) - (tb === -1 ? 1 : 0);
    });
    if (!matched.length) {
      document.getElementById('search-status').textContent = '未找到匹配内容';
      results.innerHTML = '<div class="no-results">未找到匹配内容</div>';
      results.style.display = 'block';
      return;
    }
    document.getElementById('search-status').textContent = matched.length ? '找到 ' + matched.length + ' 篇文章' : '未找到匹配内容';
    results.innerHTML = matched.slice(0, 8).map(function(p) {
      var s = snippet(p, kw);
      return '<a href="' + p.url + '"><div class="search-title">' + esc(p.title) + '</div>'
        + '<div class="search-meta">' + esc(p.date || '') + (p.category ? ' · ' + esc(p.category) : '') + '</div>'
        + (s ? '<div class="search-snippet">' + s + '</div>' : '')
        + '</a>';
    }).join('');
    results.style.display = 'block';
  }

  if (input) input.addEventListener('focus', loadData, { once: true });

  if (input) {
    input.addEventListener('input', function() {
      clearTimeout(timer);
      var kw = this.value;
      if (!kw.trim()) {
        results.style.display = 'none';
        return;
      }
      timer = setTimeout(function() {
        loadData().then(function() { if (input.value === kw) doSearch(kw); });
      }, 180);
    });

    input.addEventListener('focus', function() {
      if (this.value.trim() && searchData) doSearch(this.value);
    });
  }

  document.addEventListener('click', function(e) {
    if (!e.target.closest('.sidebar-search')) {
      if (results) results.style.display = 'none';
    }
  });
})();

// 星空背景：生成星星 + 流星划过
(function() {
  var field = document.getElementById('starfield');
  if (!field || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // 生成闪烁的星星（150 颗，随机大小、位置、闪烁节奏）
  var starCount = 150;
  for (var i = 0; i < starCount; i++) {
    var star = document.createElement('div');
    star.className = 'star';
    var size = Math.random() * 2 + 1;
    star.style.width = size + 'px';
    star.style.height = size + 'px';
    star.style.left = Math.random() * 100 + '%';
    star.style.top = Math.random() * 100 + '%';
    star.style.animationDelay = Math.random() * 2 + 's';
    star.style.animationDuration = (Math.random() * 2 + 1.5) + 's';
    field.appendChild(star);
  }

  // 流星划过（每 3.5~6 秒随机出现一颗）
  function spawnMeteor() {
    var meteor = document.createElement('div');
    meteor.className = 'meteor';
    meteor.style.left = (Math.random() * 55 + 15) + '%';
    meteor.style.top = (Math.random() * 25 + 5) + '%';
    field.appendChild(meteor);
    setTimeout(function() {
      if (meteor.parentNode) meteor.parentNode.removeChild(meteor);
    }, 1500);
  }

  function scheduleMeteor() {
    var delay = Math.random() * 2500 + 3500; // 3.5s ~ 6s
    setTimeout(function() {
      spawnMeteor();
      scheduleMeteor();
    }, delay);
  }

  // 首次稍后出现一颗，然后循环
  setTimeout(spawnMeteor, 1200);
  scheduleMeteor();
})();
