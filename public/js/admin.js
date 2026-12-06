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

  /* ---- Photos: resize in the browser (hosting limits request size to ~4.5 MB) ---- */
  var MAX = 2200;
  function resize(file) {
    if (!window.createImageBitmap || !/^image\//.test(file.type) || file.type === 'image/gif') return Promise.resolve(file);
    return createImageBitmap(file, { imageOrientation: 'from-image' }).then(function (bmp) {
      var scale = Math.min(1, MAX / Math.max(bmp.width, bmp.height));
      if (scale === 1 && file.size < 3.5e6) return file;
      var c = document.createElement('canvas');
      c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      return new Promise(function (res) {
        c.toBlob(function (b) { res(b ? new File([b], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file); }, 'image/jpeg', 0.86);
      });
    }).catch(function () { return file; });
  }
  var csrf = (document.querySelector('input[name=_csrf]') || {}).value;

  // Vehicle photos: each one is uploaded as soon as it is chosen; the form then saves their keys.
  var input = document.querySelector('[data-preview]');
  var list = document.querySelector('[data-preview-list]');
  if (input && list && window.fetch && window.FormData) {
    var form = input.form;
    var submit = form.querySelector('button[type=submit]:not([form])');
    var pending = 0;
    var setBusy = function () {
      if (!submit) return;
      submit.disabled = pending > 0;
      submit.textContent = pending > 0 ? 'Uploading photos… (' + pending + ' left)' : submit.getAttribute('data-label');
    };
    if (submit) submit.setAttribute('data-label', submit.textContent);
    input.addEventListener('change', function () {
      var files = Array.prototype.slice.call(input.files);
      input.value = '';
      files.forEach(function (f) {
        var fig = document.createElement('figure');
        fig.className = 'up';
        var img = document.createElement('img'); img.alt = f.name;
        var cap = document.createElement('figcaption'); cap.textContent = 'Uploading…';
        fig.appendChild(img); fig.appendChild(cap); list.appendChild(fig);
        pending++; setBusy();
        resize(f).then(function (small) {
          try { img.src = URL.createObjectURL(small); } catch (e) { /* preview only */ }
          var fd = new FormData();
          fd.append('_csrf', csrf);
          fd.append('photo', small, small.name || f.name);
          return fetch('/admin/uploads', { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'x-csrf-token': csrf } })
            .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.error || 'Upload failed'); return j; }); });
        }).then(function (j) {
          var h = document.createElement('input');
          h.type = 'hidden'; h.name = 'photo_keys'; h.value = j.key;
          form.appendChild(h);
          cap.textContent = 'Ready: click Save to attach';
          fig.classList.add('ok');
        }).catch(function (e) {
          cap.textContent = e.message || 'Upload failed';
          fig.classList.add('err');
        }).then(function () { pending--; setBusy(); });
      });
    });
  }

  // Single-image fields (hero photo, banners): shrink before the form is sent.
  document.querySelectorAll('input[type=file]:not([multiple])').forEach(function (inp) {
    inp.addEventListener('change', function () {
      var f = inp.files && inp.files[0];
      if (!f || !window.DataTransfer) return;
      resize(f).then(function (small) {
        if (small === f) return;
        var dt = new DataTransfer(); dt.items.add(small); inp.files = dt.files;
      });
    });
  });
})();
