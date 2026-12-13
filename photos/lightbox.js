// Simple photo viewer: click a photo to enlarge; arrows, swipe or keys to move; Esc to close.
(function () {
  var dlg = document.getElementById('lightbox');
  if (!dlg || !dlg.showModal) return; // very old browsers just open the image link
  var img = dlg.querySelector('img'), cap = dlg.querySelector('figcaption');
  var links = Array.prototype.slice.call(document.querySelectorAll('.gallery a'));
  var cur = -1;

  function show(i) {
    cur = (i + links.length) % links.length;
    var a = links[cur];
    img.src = a.getAttribute('href');
    img.width = a.dataset.w; img.height = a.dataset.h;
    img.alt = a.querySelector('img').alt;
    cap.textContent = a.dataset.caption || '';
    cap.hidden = !a.dataset.caption;
    history.replaceState(null, '', '#' + a.dataset.album + '/' + (+a.dataset.i + 1));
    // preload neighbours
    [cur + 1, cur - 1].forEach(function (j) { new Image().src = links[(j + links.length) % links.length].getAttribute('href'); });
  }
  function open(i) { show(i); if (!dlg.open) { dlg.showModal(); document.documentElement.classList.add('lb-open'); } }
  function close() { dlg.close(); }

  links.forEach(function (a, i) {
    a.addEventListener('click', function (e) { e.preventDefault(); open(i); });
  });
  dlg.querySelector('.lb-prev').addEventListener('click', function () { show(cur - 1); });
  dlg.querySelector('.lb-next').addEventListener('click', function () { show(cur + 1); });
  dlg.querySelector('.lb-close').addEventListener('click', close);
  dlg.addEventListener('click', function (e) { if (e.target === dlg) close(); });
  dlg.addEventListener('close', function () {
    document.documentElement.classList.remove('lb-open');
    var a = links[cur];
    history.replaceState(null, '', location.pathname + (a ? '#' + a.dataset.album : ''));
  });
  document.addEventListener('keydown', function (e) {
    if (!dlg.open) return;
    if (e.key === 'ArrowRight') show(cur + 1);
    if (e.key === 'ArrowLeft') show(cur - 1);
  });
  var x0 = null, y0 = null;
  dlg.addEventListener('touchstart', function (e) {
    if (e.touches.length > 1) { x0 = null; return; } // leave pinch-zoom alone
    x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
  }, { passive: true });
  dlg.addEventListener('touchend', function (e) {
    if (x0 === null) return;
    var dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0; x0 = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy)) show(cur + (dx < 0 ? 1 : -1));
    else if (dy > 90 && Math.abs(dy) > Math.abs(dx) * 1.5) close(); // swipe down to close
  });

  // open a shared link like photos/#album/3
  function fromHash() {
    var m = location.hash.match(/^#([\w-]+)\/(\d+)$/);
    if (!m) return;
    var target = links.filter(function (a) { return a.dataset.album === m[1] && +a.dataset.i === m[2] - 1; })[0];
    if (target && links.indexOf(target) !== cur) open(links.indexOf(target));
  }
  window.addEventListener('hashchange', fromHash);
  fromHash();
})();
