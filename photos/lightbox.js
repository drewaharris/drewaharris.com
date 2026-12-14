// Photo viewer: click a photo to enlarge; arrows, swipe or keys to move; Esc to close.
// Slideshow: the play button (or Space) advances by itself; it never starts on page load.
// On a gallery's headline page, "Play all" runs through every location page in trip order.
(function () {
  var dlg = document.getElementById('lightbox');
  if (!dlg) { // headline pages have no viewer in their HTML; make the same one
    dlg = document.createElement('dialog');
    dlg.id = 'lightbox'; dlg.setAttribute('aria-label', 'Photo viewer');
    dlg.innerHTML = '<button class="lb-close" aria-label="Close">&times;</button>' +
      '<button class="lb-prev" aria-label="Previous photo">&#8249;</button>' +
      '<figure><img alt=""><figcaption></figcaption></figure>' +
      '<button class="lb-next" aria-label="Next photo">&#8250;</button>';
    document.body.appendChild(dlg);
  }
  if (!dlg.showModal) return; // very old browsers just open the image link
  var img = dlg.querySelector('img'), cap = dlg.querySelector('figcaption');
  var reduce = window.matchMedia ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

  // slideshow controls, added here so every page gets them
  var bar = document.createElement('div');
  bar.className = 'lb-bar';
  bar.innerHTML = '<button class="lb-play" type="button" aria-label="Play slideshow"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="i-play" d="M8 5v14l11-7z"/><path class="i-pause" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg></button>' +
    '<button class="lb-speed" type="button"></button><span class="lb-count" aria-live="off"></span>';
  var prog = document.createElement('div'); prog.className = 'lb-progress'; prog.innerHTML = '<span></span>';
  dlg.appendChild(bar); dlg.appendChild(prog);
  var playBtn = bar.querySelector('.lb-play'), speedBtn = bar.querySelector('.lb-speed'), count = bar.querySelector('.lb-count');
  var progFill = prog.firstChild;

  // the photos on this page
  var links = Array.prototype.slice.call(document.querySelectorAll('.gallery a'));
  var pageItems = links.map(function (a) {
    return { href: a.getAttribute('href'), w: a.dataset.w, h: a.dataset.h, alt: a.querySelector('img').alt,
             caption: a.dataset.caption || '', album: a.dataset.album, i: +a.dataset.i };
  });
  var items = pageItems, total = 0, cur = -1, allMode = false;

  function show(i, keepTimer) {
    if (!items.length) return;
    cur = (i + items.length) % items.length;
    var it = items[cur];
    img.src = it.href;
    img.width = it.w; img.height = it.h;
    img.alt = it.alt;
    var c = it.place ? it.place + (it.caption ? ' · ' + it.caption : '') : it.caption;
    cap.textContent = c; cap.hidden = !c;
    count.textContent = (cur + 1) + ' / ' + Math.max(total, items.length);
    if (it.album) history.replaceState(null, '', '#' + it.album + '/' + (it.i + 1));
    // preload neighbours
    [cur + 1, cur - 1].forEach(function (j) { new Image().src = items[(j + items.length) % items.length].href; });
    if (playing && !keepTimer) schedule();
  }
  function open(i) {
    show(i);
    if (!dlg.open) { dlg.showModal(); document.documentElement.classList.add('lb-open'); }
    wake();
  }
  function close() { dlg.close(); }

  // ---- slideshow ----
  var SPEEDS = [3, 5, 8], speed = 5, playing = false, timer = null, idleTimer = null;
  try { var s = +localStorage.getItem('lb-speed'); if (SPEEDS.indexOf(s) >= 0) speed = s; } catch (e) {}
  function setSpeedLabel() {
    speedBtn.textContent = speed + 's';
    speedBtn.setAttribute('aria-label', 'Slideshow speed: ' + speed + ' seconds per photo. Change speed');
  }
  setSpeedLabel();

  function loaded(src) { // resolves once a photo is ready to show, so slow connections never skip ahead
    return new Promise(function (res) {
      var im = new Image(); im.onload = im.onerror = function () { res(); }; im.src = src;
      if (im.complete) res();
    });
  }
  function schedule() {
    clearTimeout(timer);
    progFill.style.transition = 'none'; progFill.style.transform = 'scaleX(0)';
    if (!playing) return;
    var started = cur;
    loaded(items[cur].href).then(function () {
      if (!playing || cur !== started) return;
      if (!reduce.matches) {
        void progFill.offsetWidth; // restart the bar
        progFill.style.transition = 'transform ' + speed + 's linear'; progFill.style.transform = 'scaleX(1)';
      }
      timer = setTimeout(advance, speed * 1000);
    });
  }
  function advance() {
    if (!playing) return;
    var next = (cur + 1) % items.length, started = cur;
    loaded(items[next].href).then(function () {
      if (!playing || cur !== started) return;
      if (reduce.matches) { show(next); return; }
      img.classList.add('lb-fade');
      setTimeout(function () {
        if (!playing || cur !== started) { img.classList.remove('lb-fade'); return; }
        show(next);
        img.classList.remove('lb-fade');
      }, 350);
    });
  }
  function setPlaying(on) {
    playing = on;
    dlg.classList.toggle('lb-playing', on);
    playBtn.setAttribute('aria-label', on ? 'Pause slideshow' : 'Play slideshow');
    if (on) { schedule(); wake(); poke(); }
    else { clearTimeout(timer); schedule(); unwake(); dlg.classList.remove('lb-idle'); }
  }
  playBtn.addEventListener('click', function () { setPlaying(!playing); });
  speedBtn.addEventListener('click', function () {
    speed = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    try { localStorage.setItem('lb-speed', speed); } catch (e) {}
    setSpeedLabel();
    if (playing) schedule();
  });

  // while playing, the buttons fade out after a few seconds; a tap, click or mouse move brings them back
  var revealed = 0;
  function poke() {
    if (dlg.classList.contains('lb-idle')) revealed = Date.now();
    dlg.classList.remove('lb-idle');
    clearTimeout(idleTimer);
    if (playing) idleTimer = setTimeout(function () { dlg.classList.add('lb-idle'); }, 2500);
  }
  dlg.addEventListener('mousemove', poke);
  dlg.addEventListener('keydown', poke);

  // keep the screen on during a slideshow (where the browser allows it)
  var lock = null;
  function wake() {
    if (!playing || lock || !navigator.wakeLock || document.visibilityState !== 'visible') return;
    navigator.wakeLock.request('screen').then(function (l) { lock = l; l.addEventListener('release', function () { lock = null; }); }, function () {});
  }
  function unwake() { if (lock) { lock.release(); lock = null; } }
  document.addEventListener('visibilitychange', function () {
    if (!playing) return;
    if (document.visibilityState === 'visible') { schedule(); wake(); } else clearTimeout(timer);
  });

  // ---- buttons and gestures ----
  links.forEach(function (a, i) {
    a.addEventListener('click', function (e) { e.preventDefault(); usePage(); open(i); });
  });
  dlg.querySelector('.lb-prev').addEventListener('click', function () { show(cur - 1); });
  dlg.querySelector('.lb-next').addEventListener('click', function () { show(cur + 1); });
  dlg.querySelector('.lb-close').addEventListener('click', close);
  dlg.addEventListener('click', function (e) {
    poke();
    // the first tap on a running slideshow only brings the buttons back
    if (e.target === dlg && Date.now() - revealed > 600) close();
  });
  dlg.addEventListener('close', function () {
    setPlaying(false);
    document.documentElement.classList.remove('lb-open');
    var it = items[cur];
    if (it && it.album) history.replaceState(null, '', location.pathname + '#' + it.album);
  });
  document.addEventListener('keydown', function (e) {
    if (!dlg.open) return;
    if (e.key === 'ArrowRight') show(cur + 1);
    if (e.key === 'ArrowLeft') show(cur - 1);
    if ((e.key === ' ' || e.key === 'k') && !(e.target && e.target.tagName === 'BUTTON' && e.key === ' ')) {
      e.preventDefault(); setPlaying(!playing);
    }
  });
  var x0 = null, y0 = null;
  dlg.addEventListener('touchstart', function (e) {
    poke();
    if (e.touches.length > 1) { x0 = null; return; } // leave pinch-zoom alone
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
  }, { passive: true });
  dlg.addEventListener('touchend', function (e) {
    if (x0 === null) return;
    var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) show(cur + (dx < 0 ? 1 : -1));
    else if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.5) close(); // swipe down to close
  });

  function usePage() { if (allMode) { items = pageItems; total = 0; allMode = false; } }

  // "Play slideshow" on a location page
  Array.prototype.forEach.call(document.querySelectorAll('.play-show'), function (b) {
    if (!pageItems.length) return;
    b.hidden = false;
    b.addEventListener('click', function () { usePage(); open(0); setPlaying(true); });
  });

  // "Play all" on a headline page: read each location page in trip order and play its photos
  var stopPages = [];
  Array.prototype.forEach.call(document.querySelectorAll('.stops a.stop'), function (a) {
    if (stopPages.indexOf(a.href) < 0) stopPages.push(a.href);
  });
  var allItems = null;
  function loadStop(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw r.status; return r.text(); }).then(function (t) {
      var doc = new DOMParser().parseFromString(t, 'text/html');
      var h = doc.querySelector('h1'), place = h ? h.textContent.trim() : '';
      return Array.prototype.map.call(doc.querySelectorAll('.gallery a'), function (a) {
        return { href: new URL(a.getAttribute('href'), url).href, w: a.dataset.w, h: a.dataset.h,
                 alt: a.querySelector('img').alt, caption: a.dataset.caption || '', place: place };
      });
    });
  }
  Array.prototype.forEach.call(document.querySelectorAll('.play-all'), function (b) {
    if (!stopPages.length || !window.fetch || !window.DOMParser) return;
    b.hidden = false;
    b.addEventListener('click', function () {
      if (allItems && !allItems.length) return;
      if (allItems) { items = allItems; total = +b.dataset.total || 0; allMode = true; open(0); setPlaying(true); return; }
      allItems = []; items = allItems; allMode = true; total = +b.dataset.total || 0;
      b.setAttribute('aria-busy', 'true');
      var started = false;
      // load the first stop, start playing, then keep loading the rest in order
      stopPages.reduce(function (p, url) {
        return p.then(function () { return loadStop(url); }).then(function (list) {
          Array.prototype.push.apply(allItems, list);
          if (!started && allItems.length) { started = true; b.removeAttribute('aria-busy'); open(0); setPlaying(true); }
        }, function () {});
      }, Promise.resolve()).then(function () {
        b.removeAttribute('aria-busy');
        if (!allItems.length) allItems = null;
      });
    });
  });

  // open a shared link like photos/#album/3
  function fromHash() {
    var m = location.hash.match(/^#([\w-]+)\/(\d+)$/);
    if (!m) return;
    var target = links.filter(function (a) { return a.dataset.album === m[1] && +a.dataset.i === m[2] - 1; })[0];
    if (target && (allMode || links.indexOf(target) !== cur)) { usePage(); open(links.indexOf(target)); }
  }
  window.addEventListener('hashchange', fromHash);
  fromHash();
})();
