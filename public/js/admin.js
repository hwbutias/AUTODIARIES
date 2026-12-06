(function () {
  'use strict';
  var t = document.querySelector('[data-side-toggle]');
  var side = document.getElementById('side');
  if (t && side) {
    t.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = !side.classList.contains('is-open');
      side.classList.toggle('is-open', open);
      t.setAttribute('aria-expanded', String(open));
    });
    document.addEventListener('click', function (e) { if (!side.contains(e.target)) side.classList.remove('is-open'); });
  }
  document.querySelectorAll('[data-confirm]').forEach(function (b) {
    b.addEventListener('click', function (e) { if (!window.confirm(b.getAttribute('data-confirm'))) e.preventDefault(); });
  });
  document.querySelectorAll('select[data-autosubmit]').forEach(function (s) {
    s.addEventListener('change', function () { s.form.submit(); });
  });
  var input = document.querySelector('[data-preview]');
  var list = document.querySelector('[data-preview-list]');
  if (input && list) {
    input.addEventListener('change', function () {
      list.innerHTML = '';
      Array.prototype.forEach.call(input.files, function (f) {
        if (!/^image\//.test(f.type)) return;
        var img = document.createElement('img');
        img.alt = f.name;
        img.src = URL.createObjectURL(f);
        list.appendChild(img);
      });
    });
  }
})();
