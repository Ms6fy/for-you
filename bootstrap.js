(function () {
  'use strict';
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const smallTouch = window.matchMedia('(max-width: 900px) and (pointer: coarse)').matches;
  window.LILY_LITE = ios || smallTouch;
  if (window.LILY_LITE) document.documentElement.classList.add('lily-lite');
  function load(src) {
    return new Promise(function (resolve) {
      const script = document.createElement('script');
      script.src = src + '?v=bloom1';
      script.onload = function () { resolve(true); };
      script.onerror = function () { console.warn('Could not load ' + src); resolve(false); };
      document.body.appendChild(script);
    });
  }
  (async function () {
    if (window.LILY_LITE) {
      await load('lite.js');
      await load('lite-music.js');
    } else {
      await load('scene_data.js');
      await load('renderer.js');
      await load('music.js');
    }
    await load('app.js');
  })();
})();
