/* ==========================================================================
   TSRP · effects.js — snowfall, Christmas lights, hero tree line, stars.
   All effects are decorative, pause when the tab is hidden and respect
   "reduce motion". Snow can be switched off from the footer.
   ========================================================================== */
(function () {
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var STORE = "tsrp-snow";
  function read() { try { return localStorage.getItem(STORE); } catch (e) { return null; } }
  function write(v) { try { localStorage.setItem(STORE, v); } catch (e) { /* storage unavailable */ } }

  /* ---------- Snowfall ---------- */
  var canvas = document.createElement("canvas");
  canvas.id = "snow"; canvas.setAttribute("aria-hidden", "true");
  document.body.prepend(canvas);
  var ctx = canvas.getContext("2d"), flakes = [], raf = 0, W = 0, H = 0, dpr = 1;
  var snowOn = read() !== "off" && !reduce;

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = W * dpr; canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    var n = Math.round(Math.min(110, Math.max(36, W / 15)));
    while (flakes.length < n) flakes.push(make(true));
    flakes.length = n;
  }
  function make(anywhere) {
    var r = 0.6 + Math.random() * 2.1;
    return { x: Math.random() * W, y: anywhere ? Math.random() * H : -10, r: r, v: 0.25 + r * 0.32, s: Math.random() * Math.PI * 2, a: 0.25 + Math.random() * 0.5 };
  }
  function tick() {
    ctx.clearRect(0, 0, W, H);
    for (var i = 0; i < flakes.length; i++) {
      var f = flakes[i];
      f.y += f.v; f.s += 0.012; f.x += Math.sin(f.s) * 0.35;
      if (f.y > H + 10) { flakes[i] = make(false); continue; }
      if (f.x > W + 10) f.x = -10; else if (f.x < -10) f.x = W + 10;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.2832);
      ctx.fillStyle = "rgba(220,235,255," + f.a + ")"; ctx.fill();
    }
    raf = requestAnimationFrame(tick);
  }
  function start() { if (!raf) raf = requestAnimationFrame(tick); canvas.style.display = ""; }
  function stop() { cancelAnimationFrame(raf); raf = 0; ctx.clearRect(0, 0, W, H); canvas.style.display = "none"; }
  resize();
  window.addEventListener("resize", resize);
  document.addEventListener("visibilitychange", function () { if (document.hidden) { cancelAnimationFrame(raf); raf = 0; } else if (snowOn) start(); });
  if (snowOn) start(); else canvas.style.display = "none";

  function syncToggle() {
    var b = document.getElementById("snowToggle"); if (!b) return;
    b.setAttribute("aria-pressed", String(snowOn));
    b.querySelector("span").textContent = "Snow: " + (snowOn ? "on" : "off");
  }
  var tg = document.getElementById("snowToggle");
  if (tg) tg.addEventListener("click", function () { snowOn = !snowOn; write(snowOn ? "on" : "off"); snowOn ? start() : stop(); syncToggle(); });
  syncToggle();

  /* ---------- Christmas lights ---------- */
  var COLORS = ["#ffd27a", "#8ec5ff", "#fff1d0", "#7fe3b4", "#ffd27a", "#8ec5ff", "#ff9d9d"];
  function lights(el) {
    var w = el.clientWidth || window.innerWidth, h = el.clientHeight || 60;
    var seg = w < 640 ? 150 : 240, n = Math.ceil(w / seg), sw = w / n, out = "", wires = "", bi = 0;
    for (var s = 0; s < n; s++) {
      var x0 = s * sw, x1 = x0 + sw, cx = (x0 + x1) / 2, y0 = 4, cy = 4 + h * 0.62;
      wires += '<path class="wire" d="M' + x0 + "," + y0 + " Q" + cx + "," + cy + " " + x1 + "," + y0 + '"/>';
      var count = Math.max(3, Math.round(sw / 52));
      for (var k = 1; k <= count; k++) {
        var t = k / (count + 1), u = 1 - t;
        var x = u * u * x0 + 2 * u * t * cx + t * t * x1, y = u * u * y0 + 2 * u * t * cy + t * t * y0;
        var c = COLORS[bi % COLORS.length], d = ((bi * 0.53) % 3.2).toFixed(2); bi++;
        out += '<g class="bulb" style="animation-delay:-' + d + 's">' +
          '<circle class="glow" cx="' + x.toFixed(1) + '" cy="' + (y + 9).toFixed(1) + '" r="9" fill="' + c + '" filter="url(#lb)"/>' +
          '<rect x="' + (x - 1.6).toFixed(1) + '" y="' + (y - 1).toFixed(1) + '" width="3.2" height="4" rx="1" fill="#1a2438"/>' +
          '<ellipse cx="' + x.toFixed(1) + '" cy="' + (y + 8).toFixed(1) + '" rx="3.4" ry="5.2" fill="' + c + '"/></g>';
      }
    }
    el.innerHTML = '<svg viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none"><defs><filter id="lb" x="-100%" y="-100%" width="300%" height="300%"><feGaussianBlur stdDeviation="4"/></filter></defs>' + wires + out + "</svg>";
  }
  var lightEls = [].slice.call(document.querySelectorAll("[data-lights]"));
  function drawLights() { lightEls.forEach(lights); }
  drawLights();
  var lt; window.addEventListener("resize", function () { clearTimeout(lt); lt = setTimeout(drawLights, 150); });

  /* ---------- Hero scenery ---------- */
  var tl = document.getElementById("treeline");
  if (tl) {
    var seed = 7; function rnd() { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; }
    function pine(cx, base, h, w, fill) {
      var tiers = 4, d = "", tw = w, th = h / tiers * 1.5, y = base - h;
      var tip = "M" + cx + "," + y + " L" + (cx - tw * 0.22) + "," + (y + th * 0.75) + " L" + (cx + tw * 0.22) + "," + (y + th * 0.75) + "Z";
      for (var i = 0; i < tiers; i++) {
        var ty = y + (h / tiers) * i * 0.88, ww = tw * (0.35 + 0.65 * ((i + 1) / tiers));
        d += "M" + cx + "," + ty + " L" + (cx - ww / 2) + "," + (ty + th) + " L" + (cx + ww / 2) + "," + (ty + th) + "Z ";
      }
      return '<path d="' + d + '" fill="' + fill + '"/><rect x="' + (cx - 2) + '" y="' + (base - 6) + '" width="4" height="8" fill="' + fill + '"/><path d="' + tip + '" fill="rgba(207,228,255,0.28)"/>';
    }
    var VB_W = 1600, svg = '<svg viewBox="0 0 ' + VB_W + ' 190" preserveAspectRatio="xMidYMax slice"><defs><linearGradient id="gnd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#cfe4ff" stop-opacity="0.22"/><stop offset="1" stop-color="#0a1328" stop-opacity="0"/></linearGradient></defs>';
    var x, far = "", near = "";
    for (x = -10; x < VB_W + 20; x += 26 + rnd() * 34) far += pine(x, 168, 70 + rnd() * 52, 34 + rnd() * 16, "#10264d");
    for (x = 10; x < VB_W + 20; x += 46 + rnd() * 70) near += pine(x, 186, 104 + rnd() * 70, 52 + rnd() * 22, "#091a38");
    svg += far + '<path d="M0 160 Q200 144 420 156 T860 152 T1280 158 T1600 150 V190 H0Z" fill="url(#gnd)"/>' + near +
      '<path d="M0 182 Q260 170 520 180 T1040 176 T1600 180 V190 H0Z" fill="#0b1b3a"/></svg>';
    tl.innerHTML = svg;
  }
  var st = document.getElementById("stars");
  if (st) {
    var frag = "";
    for (var i = 0; i < 70; i++) {
      var sz = Math.random() < 0.15 ? 3 : 2;
      frag += '<i style="left:' + (Math.random() * 100).toFixed(1) + "%;top:" + (Math.random() * 62).toFixed(1) + "%;width:" + sz + "px;height:" + sz +
        "px;animation-delay:-" + (Math.random() * 4).toFixed(1) + "s;opacity:" + (0.25 + Math.random() * 0.6).toFixed(2) + '"></i>';
    }
    st.innerHTML = frag;
  }
})();
