// ---------- GpuBatch: the figures of batch.js painted by the graphics card (WebGL 2) ----------
// The same calls as `Batch`, which hands over to it when the player has switched it on. All little pictures lie in one big one on the card (the atlas, each brought there
// once), a figure is twelve numbers (where, which piece of the atlas, how strong, where its foot is), and thousands of them go to the card in one single call. What a house or
// a wall hides is found out there too: first the heights of the town are painted into a picture that nobody sees, then every pixel of a figure looks there whether
// something stands in front of it. Shrinking is done as in batch.js (mean values), so both ways give the same picture. Decoration only, no simulation state.
const GpuBatch = (() => {
  const SIZE = 2048, MOST = 4, NUM = 12, FAR = 1e9; // atlas: up to MOST sheets of SIZE x SIZE; numbers per figure; a foot nothing can hide
  let cv = null, gl = null, state_ = 'new', W = 0, H = 0, data = new Float32Array(NUM * 4096), n = 0, used = false, veiled = false; // state_: new, ok, none (no card, or it was lost)
  let atlas = null, sheets = 0, turn = 1, shelves = [], floorY = 0, sheet = 0, prog = null, high = null, vao = null, vaoH = null, buf = null, room = 0, deep = null, fbo = null;
  let list = [], listKey = '', shownKey = null, view = null, frame = 0; const layers = new Map(), stats = { figures: 0, calls: 0, uploads: 0, resets: 0 };

  const VERT = `#version 300 es
  precision highp float; layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c; uniform vec2 size; flat out vec4 A; flat out vec4 B; flat out vec4 C;
  void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); vec2 p = (a.xy + q * a.zw) / size * 2.0 - 1.0; gl_Position = vec4(p.x, -p.y, 0.0, 1.0); A = a; B = b; C = c; }`;
  const FRAG = `#version 300 es
  precision highp float; precision highp int; precision highp sampler2DArray; precision highp isampler2D; flat in vec4 A; flat in vec4 B; flat in vec4 C; uniform vec2 size; uniform sampler2DArray atlas; uniform isampler2D reach; out vec4 o;
  void main() {
    ivec2 s = ivec2(gl_FragCoord.xy); float al = C.y;
    if (C.w < 5e8 && float(texelFetch(reach, s, 0).r) > C.w) { al = C.z; if (al <= 0.0) discard; }
    int f = int(C.x); if (f < 0) { o = vec4(B.rgb * al, al); return; }
    vec2 p = vec2(float(s.x), size.y - 1.0 - float(s.y)) - A.xy, k = B.zw / A.zw; ivec2 at = ivec2(B.xy), wh = ivec2(B.zw); int l = f >> 2; bool flip = (f & 1) == 1;
    if ((f & 2) == 0 || (k.x <= 1.0 && k.y <= 1.0)) { ivec2 u = min(wh - 1, ivec2((p + 0.5) * k)); if (flip) u.x = wh.x - 1 - u.x; o = texelFetch(atlas, ivec3(at + u, l), 0); o.rgb *= o.a; }
    else {
      vec2 e0 = p * k, e1 = min(B.zw, e0 + k); ivec2 i0 = ivec2(e0); vec4 sum = vec4(0.0); float all = 0.0;
      for (int j = i0.y; j < i0.y + 40 && float(j) < e1.y; j++) { float fy = min(float(j) + 1.0, e1.y) - max(float(j), e0.y);
        for (int i = i0.x; i < i0.x + 40 && float(i) < e1.x; i++) { float w = fy * (min(float(i) + 1.0, e1.x) - max(float(i), e0.x)); vec4 t = texelFetch(atlas, ivec3(at + ivec2(flip ? wh.x - 1 - i : i, j), l), 0); sum += vec4(t.rgb * t.a, t.a) * w; all += w; } }
      o = sum / max(all, 1e-6);
    }
    o *= al; if (o.a <= 0.0) discard;
  }`;
  // The heights: one picture of a town (a chunk of the ground at LOD 5, a whole town farther out) on its place. What is written is how far south it reaches: row + height
  const VERT_H = `#version 300 es
  precision highp float; uniform vec4 box; uniform vec2 size; void main() { vec2 q = vec2(gl_VertexID & 1, gl_VertexID >> 1); vec2 p = (box.xy + q * box.zw) / size * 2.0 - 1.0; gl_Position = vec4(p.x, -p.y, 0.0, 1.0); }`;
  const FRAG_H = `#version 300 es
  precision highp float; precision highp int; precision highp usampler2D; uniform vec4 box; uniform vec2 size; uniform usampler2D z; uniform vec4 from; uniform vec4 view; uniform int near; out int o;
  void main() {
    vec2 s = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y); ivec2 wh = textureSize(z, 0), u; int row;
    if (near == 1) { u = ivec2(floor((s - box.xy) * vec2(wh) / box.zw)); row = int(from.y) + u.y; }
    else { vec2 v = floor((s - view.xy) / view.z); u = ivec2(floor((v - from.xy) / from.z)); row = int(v.y); }
    if (u.x < 0 || u.y < 0 || u.x >= wh.x || u.y >= wh.y) discard; int t = int(texelFetch(z, u, 0).r); if (t == 0) discard; o = row + t;
  }`;
  function program(vs, fs) {
    const p = gl.createProgram(); for (const [kind, text] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const s = gl.createShader(kind); gl.shaderSource(s, text); gl.compileShader(s); gl.attachShader(p, s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('shader: ' + gl.getShaderInfoLog(s)); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('program: ' + gl.getProgramInfoLog(p)); const u = {}; for (let k = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; k >= 0; k--) { const a = gl.getActiveUniform(p, k); u[a.name] = gl.getUniformLocation(p, a.name); } return { p, u };
  }
  function setup() { // all that lies on the card; made anew when the browser has taken it away and given it back
    atlas = deep = fbo = null; sheets = 0; layers.clear(); shownKey = null; W = H = 0; n = 0; prog = program(VERT, FRAG); high = program(VERT_H, FRAG_H); gl.disable(gl.DEPTH_TEST); gl.disable(gl.DITHER); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    vaoH = gl.createVertexArray(); vao = gl.createVertexArray(); gl.bindVertexArray(vao); buf = gl.createBuffer(); room = 0; gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (let k = 0; k < 3; k++) { gl.enableVertexAttribArray(k); gl.vertexAttribPointer(k, 4, gl.FLOAT, false, NUM * 4, k * 16); gl.vertexAttribDivisor(k, 1); }
    grow(1); state_ = 'ok';
  }
  function open() {
    state_ = 'none'; try {
      cv = document.createElement('canvas'); gl = cv.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, failIfMajorPerformanceCaveat: !window.SOFT_GL /* (a card that is only imitated by the processor is slower than batch.js; the tests do without one) */ }); if (!gl) return;
      const info = gl.getExtension('WEBGL_debug_renderer_info'), name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''; if (!window.SOFT_GL && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)) { gl = null; return; } // (not every browser owns up to an imitated card)
      cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); state_ = 'none'; }); cv.addEventListener('webglcontextrestored', () => { try { setup(); } catch (e) { console.error('gpu', e); } }); setup();
    } catch (e) { state_ = 'none'; console.error('gpu', e); } // (then batch.js goes on by itself)
  }
  const texture = (kind, t) => { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(kind, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.NEAREST], [gl.TEXTURE_MAG_FILTER, gl.NEAREST], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(kind, k, v); return t; };
  function grow(to) { // an atlas with more sheets, or the same one begun anew: every picture comes again when it is next wanted
    if (to !== sheets) { if (atlas) gl.deleteTexture(atlas); atlas = texture(gl.TEXTURE_2D_ARRAY, gl.createTexture()); gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 1, gl.RGBA8, SIZE, SIZE, to); sheets = to; } turn++; shelves = []; floorY = 0; sheet = 0;
  }
  function find(w, h) { // a free place: rows of pictures of about the same height
    const need = h + 3 & ~3; for (let k = shelves.length - 1; k >= 0; k--) { const s = shelves[k]; if (s.h === need && s.x + w <= SIZE) { const r = [s.x, s.y, s.l]; s.x += w; return r; } }
    if (floorY + need > SIZE) { if (sheet + 1 >= sheets) return null; sheet++; floorY = 0; } shelves.push({ x: w, y: floorY, h: need, l: sheet }); floorY += need; return [0, floorY - need, sheet];
  }
  function place(p) { // where a picture lies in the atlas
    const o = p.gt && p.gt.turn === turn ? p.gt : null; if (o && o.px === p.px) return o; let r = o && o.w === p.w && o.h === p.h ? [o.x, o.y, o.l] : null; if (r) run(); else r = find(p.w, p.h); /* (a picture that is made anew all the time keeps its place: a hull going down) */ if (!r) { run(); grow(Math.min(MOST, sheets * 2)); stats.resets++; r = find(p.w, p.h); } const [x, y, l] = r, c = p.px; stats.uploads++;
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, atlas); gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, x, y, l, p.w, p.h, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(c.buffer, c.byteOffset, p.w * p.h * 4)); return p.gt = { turn, px: c, x, y, l, w: p.w, h: p.h };
  }
  function begin(w, h) { // false: no card, the other way has to do it
    if (state_ === 'new') open(); if (state_ !== 'ok' || gl.isContextLost()) return false; frame++;
    if (w !== W || h !== H) { cv.width = W = w; cv.height = H = h; if (deep) { gl.deleteTexture(deep); gl.deleteFramebuffer(fbo); deep = null; } } else if (used) wipe(); n = 0; veiled = false; return true;
  }
  function wipe() { gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); used = false; }
  function add(X, Y, w, h, a, b, c, d, f, al, ghost, foot) {
    let i = n * NUM; if (i + NUM > data.length) { const o = data; data = new Float32Array(o.length * 2); data.set(o); } const D = data; n++;
    D[i++] = X; D[i++] = Y; D[i++] = w; D[i++] = h; D[i++] = a; D[i++] = b; D[i++] = c; D[i++] = d; D[i++] = f; D[i++] = al; D[i++] = ghost; D[i] = foot;
  }
  // foot: whatever reaches farther south than this (art pixels) and is painted over the same place hides the figure; ghost = how much of it still shines through there
  function put(p, q, flip, soft, X, Y, al, foot = FAR, ghost = 0) {
    if (!p.px || p.w > SIZE || p.h > SIZE) return false; const g = place(p); if (foot !== FAR) veiled = true;
    add(X, Y, Math.max(1, Math.ceil(p.w * q)), Math.max(1, Math.ceil(p.h * q)), g.x, g.y, p.w, p.h, g.l * 4 + (soft ? 2 : 0) + (flip ? 1 : 0), al, ghost, foot); return true;
  }
  const rect = (x, y, w, h, v, al = 1) => { if (w > 0 && h > 0) add(x, y, w, h, (v & 255) / 255, (v >> 8 & 255) / 255, (v >> 16 & 255) / 255, 0, -1, al, 0, FAR); };
  // What may hide somebody: L = [{ key, z, w, h, v, box: [x, y, w, h] on the screen, from: [x0, y0, f] in art pixels }], v = a number that changes with the heights; near = LOD 5
  function heights(L, near, cx, cy, q) { list = L; view = [near, cx, cy, q]; listKey = [near, cx, cy, q, W, H].join(); for (const e of L) listKey += '|' + e.id + ',' + e.v; }
  function layHeights() {
    if (!deep) { deep = texture(gl.TEXTURE_2D, gl.createTexture()); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R32I, W, H); fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, deep, 0); shownKey = null; }
    if (shownKey === listKey) return; shownKey = listKey; const [near, cx, cy, q] = view;
    for (const e of list) { // the heights that are new or have changed go to the card
      let t = layers.get(e.key); if (t && (t.w !== e.w || t.h !== e.h)) { gl.deleteTexture(t.tex); layers.delete(e.key); t = null; }
      if (!t) { t = { tex: texture(gl.TEXTURE_2D, gl.createTexture()), w: e.w, h: e.h, v: null, z: null, at: 0 }; gl.texStorage2D(gl.TEXTURE_2D, 1, gl.R8UI, e.w, e.h); layers.set(e.key, t); }
      if (t.v !== e.v || t.z !== e.z) { gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t.tex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, e.w, e.h, gl.RED_INTEGER, gl.UNSIGNED_BYTE, e.z); t.v = e.v; t.z = e.z; } t.at = frame;
    }
    if (layers.size > list.length + 40) for (const [k, t] of layers) if (t.at < frame - 400) { gl.deleteTexture(t.tex); layers.delete(k); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.viewport(0, 0, W, H); gl.disable(gl.BLEND); gl.clearBufferiv(gl.COLOR, 0, new Int32Array([-1e9, 0, 0, 0])); gl.useProgram(high.p); gl.bindVertexArray(vaoH); gl.activeTexture(gl.TEXTURE0);
    gl.uniform2f(high.u.size, W, H); gl.uniform4f(high.u.view, cx, cy, q, 0); gl.uniform1i(high.u.near, near ? 1 : 0); gl.uniform1i(high.u.z, 0);
    for (const e of list) { gl.bindTexture(gl.TEXTURE_2D, layers.get(e.key).tex); gl.uniform4f(high.u.box, ...e.box); gl.uniform4f(high.u.from, ...e.from, 0); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
  }
  function run() { // all figures noted so far are painted, in their order
    if (!n) return; if (veiled) layHeights(); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.enable(gl.BLEND); gl.useProgram(prog.p); gl.uniform2f(prog.u.size, W, H); gl.uniform1i(prog.u.atlas, 0); gl.uniform1i(prog.u.reach, 1);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, veiled ? deep : null); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D_ARRAY, atlas); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    if (room < data.length) room = data.length; gl.bufferData(gl.ARRAY_BUFFER, room * 4, gl.STREAM_DRAW); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * NUM); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n); stats.figures += n; stats.calls++; n = 0; veiled = false; used = true;
  }
  function flush() { run(); if (!used) return; const al = ctx.globalAlpha, sm = ctx.imageSmoothingEnabled; ctx.globalAlpha = 1; ctx.imageSmoothingEnabled = false; if (!gl.isContextLost()) ctx.drawImage(cv, 0, 0); ctx.globalAlpha = al; ctx.imageSmoothingEnabled = sm; wipe(); }
  return { begin, put, rect, heights, flush, stats, get state() { if (state_ === 'new') open(); return state_; }, get gl() { return gl; } };
})();
