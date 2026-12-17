/** Статическая страница iframe. Файлы игры приходят только через postMessage. */
export const RETRO_BOOT_HTML = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
html,body{margin:0;height:100%;background:#000;overflow:hidden}
canvas{width:100%;height:100%;display:block;outline:none}
</style>
</head>
<body>
<canvas id="canvas" width="960" height="600" tabindex="0"></canvas>
<script>
(function () {
  var canvas = document.getElementById('canvas');
  var paused = false;
  var wantMute = false;
  var booted = false;
  function post(message) {
    parent.postMessage(Object.assign({ source: 'xos-retro' }, message), '*');
  }
  function applyAudio() {
    var silent = paused || wantMute;
    var contexts = [];
    if (window.AL && AL.currentCtx && AL.currentCtx.audioCtx) contexts.push(AL.currentCtx.audioCtx);
    contexts.forEach(function (ctx) {
      if (silent) ctx.suspend();
      else ctx.resume();
    });
  }
  function fit() {
    if (!window.Module || typeof Module.setCanvasSize !== 'function') return;
    try { Module.setCanvasSize(Math.max(1, canvas.clientWidth), Math.max(1, canvas.clientHeight)); } catch (error) {}
  }
  function persist() {
    try { if (window.FS) FS.syncfs(false, function () {}); } catch (error) {}
  }
  function writeFile(path, bytes) {
    var slash = path.lastIndexOf('/');
    var dir = slash > 0 ? path.slice(0, slash) : '/';
    try { FS.mkdir(dir); } catch (error) {}
    try { FS.unlink(path); } catch (error) {}
    var handle = FS.open(path, 'w');
    FS.write(handle, bytes, 0, bytes.length, 0);
    FS.close(handle);
  }
  async function boot(data) {
    if (booted) return;
    booted = true;
    post({ type: 'status', message: 'Загрузка данных…' });
    var files = [];
    try {
      for (var i = 0; i < (data.files || []).length; i++) {
        var item = data.files[i];
        var response = await fetch(item.url);
        if (!response.ok) throw new Error('Нет файла ' + item.url);
        files.push({ path: item.path, bytes: new Uint8Array(await response.arrayBuffer()) });
      }
    } catch (error) {
      post({ type: 'error', message: String(error && error.message || error) });
      return;
    }
    post({ type: 'status', message: 'Запуск…' });
    window.Module = {
      canvas: canvas,
      arguments: data.args || [],
      locateFile: function (path) { return data.base + path; },
      print: function (text) { console.log(text); },
      printErr: function (text) { console.warn(text); },
      onRuntimeInitialized: function () {
        try {
          files.forEach(function (file) { writeFile(file.path, file.bytes); });
          fit();
          post({ type: 'ready' });
        } catch (error) {
          post({ type: 'error', message: String(error && error.message || error) });
        }
      }
    };
    var script = document.createElement('script');
    script.src = data.script;
    script.async = true;
    script.onerror = function () {
      post({ type: 'error', message: 'Не удалось загрузить движок' });
    };
    document.body.appendChild(script);
  }
  canvas.addEventListener('pointerdown', function () {
    post({ type: 'armed' });
    if (canvas.requestPointerLock) canvas.requestPointerLock();
  });
  document.addEventListener('keydown', function (event) {
    if (event.key === 'Escape' && document.pointerLockElement) {
      document.exitPointerLock();
      post({ type: 'unlocked' });
    }
  }, true);
  window.addEventListener('resize', fit);
  window.addEventListener('message', function (event) {
    if (event.source !== parent) return;
    var data = event.data;
    if (!data || data.source !== 'xos-retro-host') return;
    if (data.type === 'boot') boot(data);
    if (data.type === 'pause') {
      paused = true;
      if (window.Module && Module.pauseMainLoop) Module.pauseMainLoop();
      applyAudio();
      persist();
    }
    if (data.type === 'resume') {
      paused = false;
      if (window.Module && Module.resumeMainLoop) Module.resumeMainLoop();
      applyAudio();
    }
    if (data.type === 'mute') {
      wantMute = !!data.muted;
      applyAudio();
    }
    if (data.type === 'unlock' && document.pointerLockElement) document.exitPointerLock();
    if (data.type === 'focus') canvas.focus();
    if (data.type === 'resize') fit();
    if (data.type === 'stop') {
      paused = true;
      if (window.Module && Module.pauseMainLoop) Module.pauseMainLoop();
      applyAudio();
      persist();
    }
  });
  post({ type: 'listening' });
})();
</script>
</body>
</html>`;
