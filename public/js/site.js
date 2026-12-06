// AutoDiaries – small progressive enhancements (site works without JS)
(function () {
  'use strict';
  // Mobile nav
  var toggle = document.querySelector('[data-nav-toggle]');
  var nav = document.getElementById('site-nav');
  if (toggle && nav) {
    toggle.addEventListener('click', function () {
      var open = toggle.getAttribute('aria-expanded') !== 'true';
      toggle.setAttribute('aria-expanded', String(open));
      nav.classList.toggle('is-open', open);
    });
  }

  // Auto-submit sort select
  document.querySelectorAll('[data-autosubmit] select').forEach(function (s) {
    s.addEventListener('change', function () { s.form.submit(); });
  });

  // Filters open by default on desktop
  var filters = document.querySelector('[data-filters]');
  if (filters && window.matchMedia('(min-width: 901px)').matches) filters.open = true;

  // Vehicle gallery
  var g = document.querySelector('[data-gallery]');
  if (g) {
    var main = g.querySelector('[data-gallery-main]');
    var thumbs = Array.prototype.slice.call(g.querySelectorAll('[data-gallery-thumb]'));
    var count = g.querySelector('[data-gallery-count]');
    var i = 0;
    var alt = main ? main.alt.replace(/, photo .*$/, '') : '';
    var show = function (n) {
      if (!thumbs.length) return;
      i = (n + thumbs.length) % thumbs.length;
      main.src = thumbs[i].getAttribute('data-src');
      main.alt = alt + ', photo ' + (i + 1) + ' of ' + thumbs.length;
      thumbs.forEach(function (t, k) { t.classList.toggle('is-active', k === i); });
      if (count) count.textContent = (i + 1) + ' / ' + thumbs.length;
    };
    thumbs.forEach(function (t, k) { t.addEventListener('click', function () { show(k); }); });
    var prev = g.querySelector('[data-gallery-prev]');
    var next = g.querySelector('[data-gallery-next]');
    if (prev) prev.addEventListener('click', function () { show(i - 1); });
    if (next) next.addEventListener('click', function () { show(i + 1); });
    g.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowLeft') show(i - 1);
      if (e.key === 'ArrowRight') show(i + 1);
    });
    // Swipe
    var x0 = null;
    if (main) {
      main.parentNode.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
      main.parentNode.addEventListener('touchend', function (e) {
        if (x0 === null) return;
        var dx = e.changedTouches[0].clientX - x0;
        if (Math.abs(dx) > 40) show(dx < 0 ? i + 1 : i - 1);
        x0 = null;
      });
    }
  }

  // Tabs (enquiry / call back)
  document.querySelectorAll('[data-tabs]').forEach(function (list) {
    var tabs = list.querySelectorAll('[role=tab]');
    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        tabs.forEach(function (t) {
          var on = t === tab;
          t.setAttribute('aria-selected', String(on));
          list.parentNode.querySelector('#' + t.getAttribute('aria-controls')).hidden = !on;
        });
      });
    });
  });

  // Prevent double submits
  document.querySelectorAll('form[method=post]').forEach(function (f) {
    f.addEventListener('submit', function () {
      var b = f.querySelector('button[type=submit]');
      if (b) setTimeout(function () { b.disabled = true; }, 0);
    });
  });
})();
