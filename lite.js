(function () {
  'use strict';
  const root = document.createElement('div');
  root.className = 'lite-bouquet';
  root.setAttribute('aria-hidden', 'true');
  const motion = document.createElement('div');
  motion.className = 'lite-motion';
  const breathe = document.createElement('div');
  breathe.className = 'lite-breathe';
  const images = [0, 1].map(function () {
    const img = document.createElement('img');
    img.alt = '';
    img.decoding = 'async';
    breathe.appendChild(img);
    return img;
  });
  motion.appendChild(breathe);
  root.appendChild(motion);
  document.getElementById('stageWrap').appendChild(root);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  let shown = false, front = 0, frame = 0, timer = 0, cleanup = 0, generation = 0;
  const url = n => 'assets/bloom/' + String(n).padStart(2, '0') + '.png';
  function schedule(delay) {
    clearTimeout(timer);
    if (shown && !reduced.matches && !document.hidden) timer = setTimeout(advance, delay);
  }
  function advance() {
    if (!shown || reduced.matches || document.hidden) return;
    const back = 1 - front, next = frame === 13 ? 6 : frame + 1;
    const img = images[back], token = generation;
    img.onload = function () {
      if (!shown || token !== generation) return;
      images[front].classList.remove('is-front');
      img.classList.add('is-front');
      const old = front;
      front = back; frame = next;
      clearTimeout(cleanup);
      cleanup = setTimeout(function () {
        if (old !== front) {
          images[old].onload = null; images[old].onerror = null;
          images[old].removeAttribute('src');
        }
      }, 500);
      schedule(frame < 6 ? 560 : 650);
    };
    img.onerror = function () { schedule(1500); };
    img.src = url(next);
  }
  function show() {
    if (shown) return;
    shown = true; generation++; front = 0; frame = reduced.matches ? 6 : 0;
    images[0].classList.add('is-front');
    images[0].onload = function () { schedule(560); };
    images[0].src = url(frame);
    root.classList.add('is-shown');
  }
  function hide() {
    shown = false; generation++;
    clearTimeout(timer); clearTimeout(cleanup);
    root.classList.remove('is-shown');
    images.forEach(function (img) {
      img.onload = null; img.onerror = null;
      img.classList.remove('is-front'); img.removeAttribute('src');
    });
  }
  function update(x, y, turn, scale) {
    if (!shown) return;
    root.style.setProperty('--lite-x', x.toFixed(2) + '%');
    root.style.setProperty('--lite-y', y.toFixed(2) + '%');
    root.style.setProperty('--lite-angle', turn.toFixed(2) + 'deg');
    root.style.setProperty('--lite-scale', scale.toFixed(4));
  }
  document.addEventListener('visibilitychange', function () {
    clearTimeout(timer);
    if (!document.hidden) schedule(650);
  });
  window.LilyLite = { show: show, hide: hide, update: update };
})();
