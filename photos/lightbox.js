// Photo viewer: click a photo to enlarge; arrows, swipe or keys to move; Esc to close.
// Past the last photo of a location the arrows (and the slideshow) carry on into the next
// location of the trip, and back from the first photo into the previous one.
// The (i) button shows the camera file name and capture time; it is off until pressed.
// Slideshow: the play button (or Space) advances by itself; it never starts on page load.
// "Play all" on a gallery's page, or on /photos/, plays every location in order.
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
  var canFetch = !!(window.fetch && window.DOMParser && window.Promise);

  // slideshow controls, added here so every page gets them
  var bar = document.createElement('div');
  bar.className = 'lb-bar';
  bar.innerHTML = '<button class="lb-play" type="button" aria-label="Play slideshow"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="i-play" d="M8 5v14l11-7z"/><path class="i-pause" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg></button>' +
    '<button class="lb-speed" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="13.5" r="7.5" fill="none" stroke="currentColor" stroke-width="1.75"/><path d="M12 13.5V9.5M9.5 3h5" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/></svg><span></span></button><span class="lb-count" aria-live="off"></span>';
  var prog = document.createElement('div'); prog.className = 'lb-progress'; prog.innerHTML = '<span></span>';
  dlg.appendChild(bar); dlg.appendChild(prog);
  // the "i" button: shows the camera file name and when the photo was taken
  var infoBtn = document.createElement('button');
  infoBtn.className = 'lb-info'; infoBtn.type = 'button';
  infoBtn.setAttribute('aria-label', 'Show photo details'); infoBtn.setAttribute('aria-pressed', 'false');
  infoBtn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.25" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M12 10.75v6" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"/><circle cx="12" cy="7.6" r="1.15" fill="currentColor"/></svg>';
  dlg.appendChild(infoBtn);
  var meta = document.createElement('p'); meta.className = 'lb-meta'; meta.hidden = true;
  cap.parentNode.appendChild(meta);
  var infoOn = false;
  var MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function when(shot) { // "2026-01-25T17:15:24" -> "Sunday, 25 January 2026, 5:15 pm" (camera's local time)
    var m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(shot || '');
    if (!m) return '';
    var d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3])), h = +m[4];
    return DAYS[d.getUTCDay()] + ', ' + (+m[3]) + ' ' + MONTHS[m[2] - 1] + ' ' + m[1] + ', ' +
      ((h + 11) % 12 + 1) + ':' + m[5] + (h < 12 ? ' am' : ' pm');
  }
  function showMeta(it) {
    var t = it ? [it.name, when(it.shot)].filter(Boolean).join(' · ') : '';
    meta.textContent = t;
    meta.hidden = !(infoOn && t);
  }
  infoBtn.addEventListener('click', function () {
    infoOn = !infoOn;
    infoBtn.setAttribute('aria-pressed', infoOn ? 'true' : 'false');
    infoBtn.setAttribute('aria-label', infoOn ? 'Hide photo details' : 'Show photo details');
    showMeta(cur());
  });
  var playBtn = bar.querySelector('.lb-play'), speedBtn = bar.querySelector('.lb-speed'), count = bar.querySelector('.lb-count');
  var progFill = prog.firstChild;

  // ---- photos: one list per location page, read from this page or fetched from the others ----
  var pageUrl = location.href.split('#')[0];
  function itemsOf(doc, url) {
    var h = doc.querySelector('h1'), place = h ? h.textContent.trim() : '';
    return Array.prototype.map.call(doc.querySelectorAll('.gallery a'), function (a) {
      return { href: new URL(a.getAttribute('href'), url).href, w: a.dataset.w, h: a.dataset.h,
               alt: a.querySelector('img').alt, caption: a.dataset.caption || '',
               album: a.dataset.album, i: +a.dataset.i, page: url, place: place,
               name: a.dataset.name || '', shot: a.dataset.shot || '' };
    });
  }
  var links = Array.prototype.slice.call(document.querySelectorAll('.gallery a'));
  var segs = {}; // location page url -> its photos (or a promise of them)
  if (links.length) segs[pageUrl] = itemsOf(document, pageUrl);

  function getDoc(url) {
    return fetch(url).then(function (r) { if (!r.ok) throw r.status; return r.text(); })
      .then(function (t) { return new DOMParser().parseFromString(t, 'text/html'); });
  }
  function loadSeg(url) {
    if (!segs[url]) {
      if (!canFetch) return Promise.resolve([]);
      segs[url] = getDoc(url).then(function (d) { return (segs[url] = itemsOf(d, url)); },
                                   function () { return (segs[url] = []); });
    }
    return Promise.resolve(segs[url]);
  }
  // the location pages under a page, in order: a gallery's stops, or every gallery's stops on /photos/
  function stopsIn(doc, url) {
    var stops = doc.querySelectorAll('.stops a.stop'), out = [];
    if (stops.length) {
      Array.prototype.forEach.call(stops, function (a) {
        var u = new URL(a.getAttribute('href'), url).href.split('#')[0];
        if (out.indexOf(u) < 0) out.push(u);
      });
      return Promise.resolve(out);
    }
    var cols = Array.prototype.map.call(doc.querySelectorAll('.collections a.collection'), function (a) {
      return new URL(a.getAttribute('href'), url).href;
    });
    return cols.reduce(function (pr, u) {
      return pr.then(function (acc) {
        return getDoc(u).then(function (d) { return stopsIn(d, u); }, function () { return []; })
          .then(function (list) { return acc.concat(list); });
      });
    }, Promise.resolve([]));
  }

  // seq = the location pages being browsed, in order; p, k = which page and which photo on it
  var seq = [pageUrl], seqReady = Promise.resolve(), p = 0, k = -1, allMode = false, tripSeq = null;
  function useTrip() { // on a location page: this gallery's locations, read from its "All stops" page
    allMode = false;
    if (tripSeq) { seq = tripSeq; p = seq.indexOf(pageUrl); seqReady = Promise.resolve(); return; }
    seq = [pageUrl]; p = 0;
    var up = document.querySelector('.pager .up');
    if (!up || !canFetch) { seqReady = Promise.resolve(); return; }
    var hub = new URL(up.getAttribute('href'), pageUrl).href;
    seqReady = getDoc(hub).then(function (d) { return stopsIn(d, hub); }).then(function (list) {
      if (list.indexOf(pageUrl) < 0) return;
      tripSeq = list;
      if (!allMode) { seq = list; p = list.indexOf(pageUrl); }
    }, function () {});
  }
  function cur() { var s = segs[seq[p]]; return s && s.length && k >= 0 ? s[k] : null; }

  // where a step of d (+1 or -1) from here lands, crossing into the next or previous location
  function target(d) {
    return seqReady.then(function () { return loadSeg(seq[p]); }).then(function (s) {
      if (k + d >= 0 && k + d < s.length) return { p: p, k: k + d };
      var tries = 0;
      function look(np) {
        return loadSeg(seq[np]).then(function (ns) {
          if (ns.length) return { p: np, k: d > 0 ? 0 : ns.length - 1 };
          if (++tries >= seq.length) return null;
          return look((np + d + seq.length) % seq.length);
        });
      }
      return look((p + d + seq.length) % seq.length);
    });
  }

  function render(t) {
    p = t.p; k = t.k;
    var it = cur(); if (!it) return;
    var s = segs[seq[p]];
    img.src = it.href;
    img.width = it.w; img.height = it.h;
    img.alt = it.alt;
    var c = it.page !== pageUrl ? it.place + (it.caption ? ' · ' + it.caption : '') : it.caption;
    cap.textContent = c; cap.hidden = !c;
    showMeta(it);
    count.textContent = (k + 1) + ' / ' + s.length;
    if (allMode && allTotal) { // in "Play all", count across the whole set while the earlier locations are known
      var off = 0, known = true;
      for (var q = 0; q < p; q++) { if (Array.isArray(segs[seq[q]])) off += segs[seq[q]].length; else known = false; }
      if (known) count.textContent = (off + k + 1) + ' / ' + allTotal;
    }
    if (!allMode) {
      if (it.page === pageUrl && it.album) history.replaceState(null, '', '#' + it.album + '/' + (it.i + 1));
      else history.replaceState(null, '', location.pathname + location.search);
    }
    // preload neighbours, and the next or previous location's list when its first photo is near
    [k + 1, k - 1].forEach(function (j) { if (s[j]) new Image().src = s[j].href; });
    if (k >= s.length - 2 || k <= 1) seqReady.then(function () {
      if (seq.length > 1) {
        loadSeg(seq[(p + 1) % seq.length]).then(function (ns) { if (ns[0]) new Image().src = ns[0].href; });
        loadSeg(seq[(p - 1 + seq.length) % seq.length]);
      }
    });
    if (playing) schedule();
  }
  var stepToken = 0;
  function step(d) {
    var tok = ++stepToken, s = segs[seq[p]];
    if (Array.isArray(s) && k + d >= 0 && k + d < s.length) { render({ p: p, k: k + d }); return Promise.resolve(); }
    return target(d).then(function (t) { if (t && tok === stepToken) render(t); });
  }
  function open() {
    if (!dlg.open) { dlg.showModal(); document.documentElement.classList.add('lb-open'); }
    wake();
  }
  function close() { dlg.close(); }

  // ---- slideshow ----
  var SPEEDS = [2, 3, 5, 8, 12, 20], speed = 5, playing = false, timer = null, idleTimer = null;
  try { var sv = +localStorage.getItem('lb-speed'); if (SPEEDS.indexOf(sv) >= 0) speed = sv; } catch (e) {}
  function setSpeedLabel() {
    speedBtn.lastChild.textContent = speed + 's';
    speedBtn.title = 'Seconds per photo (tap to change)';
    speedBtn.setAttribute('aria-label', 'Slideshow speed: ' + speed + ' seconds per photo. Tap to change');
  }
  setSpeedLabel();

  function loaded(src) { // resolves once a photo is ready to show, so slow connections never skip ahead
    return new Promise(function (res) {
      var im = new Image(); im.onload = im.onerror = function () { res(); }; im.src = src;
      if (im.complete) res();
    });
  }
  function here() { return seq[p] + '|' + k; }
  function schedule() {
    clearTimeout(timer);
    progFill.style.transition = 'none'; progFill.style.transform = 'scaleX(0)';
    if (!playing || !cur()) return;
    var at = here();
    loaded(cur().href).then(function () {
      if (!playing || here() !== at) return;
      if (!reduce.matches) {
        void progFill.offsetWidth; // restart the bar
        progFill.style.transition = 'transform ' + speed + 's linear'; progFill.style.transform = 'scaleX(1)';
      }
      timer = setTimeout(advance, speed * 1000);
    });
  }
  function advance() {
    if (!playing) return;
    var at = here(), tok = ++stepToken;
    target(1).then(function (t) {
      if (!t) return;
      return loaded(segs[seq[t.p]][t.k].href).then(function () {
        if (!playing || tok !== stepToken || here() !== at) return;
        if (reduce.matches) { render(t); return; }
        img.classList.add('lb-fade');
        setTimeout(function () {
          if (playing && tok === stepToken) render(t);
          img.classList.remove('lb-fade');
        }, 350);
      });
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
  function openHere(i) { // a photo on this page
    useTrip();
    ++stepToken; render({ p: p, k: i }); open();
  }
  links.forEach(function (a, i) {
    a.addEventListener('click', function (e) { e.preventDefault(); openHere(i); });
  });
  dlg.querySelector('.lb-prev').addEventListener('click', function () { step(-1); });
  dlg.querySelector('.lb-next').addEventListener('click', function () { step(1); });
  dlg.querySelector('.lb-close').addEventListener('click', close);
  dlg.addEventListener('click', function (e) {
    poke();
    // the first tap on a running slideshow only brings the buttons back
    if (e.target === dlg && Date.now() - revealed > 600) close();
  });
  dlg.addEventListener('close', function () {
    setPlaying(false);
    ++stepToken;
    document.documentElement.classList.remove('lb-open');
    var it = cur();
    if (allMode || !it) return;
    if (it.page !== pageUrl) { location.href = it.page + '#' + it.album; return; } // land on the location being viewed
    if (it.album) history.replaceState(null, '', location.pathname + location.search + '#' + it.album);
  });
  document.addEventListener('keydown', function (e) {
    if (!dlg.open) return;
    if (e.key === 'ArrowRight') step(1);
    if (e.key === 'ArrowLeft') step(-1);
    if (e.key === 'i') infoBtn.click();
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
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
    else if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.5) close(); // swipe down to close
  });

  // "Play slideshow" on a location page
  Array.prototype.forEach.call(document.querySelectorAll('.play-show'), function (b) {
    if (!links.length) return;
    b.hidden = false;
    b.addEventListener('click', function () { openHere(0); setPlaying(true); });
  });

  // "Play all" on a gallery's page or on /photos/: every location page under it, in order
  var allSeq = null, allTotal = 0;
  Array.prototype.forEach.call(document.querySelectorAll('.play-all'), function (b) {
    if (!canFetch || !document.querySelector('.stops a.stop, .collections a.collection')) return;
    b.hidden = false;
    b.addEventListener('click', function () {
      if (b.getAttribute('aria-busy')) return;
      b.setAttribute('aria-busy', 'true');
      var done = function () { b.removeAttribute('aria-busy'); };
      (allSeq ? Promise.resolve(allSeq) : stopsIn(document, pageUrl)).then(function (list) {
        allSeq = list;
        if (!list.length) return;
        allMode = true; seq = list; seqReady = Promise.resolve(); allTotal = +b.dataset.total || 0;
        p = 0; k = -1; // just before the first photo, so one step forward lands on it
        var tok = ++stepToken;
        return target(1).then(function (t) {
          if (!t || tok !== stepToken) return;
          render(t); open(); setPlaying(true);
        });
      }).then(done, done);
    });
  });

  // open a shared link like photos/africa/moremi/#moremi/3
  function fromHash() {
    var m = location.hash.match(/^#([\w-]+)\/(\d+)$/);
    if (!m) return;
    var i = -1;
    links.forEach(function (a, j) { if (a.dataset.album === m[1] && +a.dataset.i === m[2] - 1) i = j; });
    var it = cur();
    if (i >= 0 && !(dlg.open && it && it.page === pageUrl && k === i)) openHere(i);
  }
  window.addEventListener('hashchange', fromHash);
  fromHash();
})();
