/* ==========================================================================
   TSRP · main.js — page behaviour (reveal, counters, FAQ, forms, filters,
   dashboard nav). Forms are frontend-only and never send data anywhere.
   ========================================================================== */
(function () {
  var I = window.TSRP_ICON, C = window.TSRP_CONFIG;
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- Toast ---------- */
  var wrap;
  function toast(title, body) {
    if (!wrap) { wrap = document.createElement("div"); wrap.className = "toast-wrap"; wrap.setAttribute("role", "status"); document.body.appendChild(wrap); }
    var t = document.createElement("div"); t.className = "toast";
    t.innerHTML = I("info") + "<div><b></b><p></p></div>";
    t.querySelector("b").textContent = title; t.querySelector("p").textContent = body;
    wrap.appendChild(t);
    setTimeout(function () { t.classList.add("out"); setTimeout(function () { t.remove(); }, 350); }, 5200);
  }

  window.TSRP_TOAST = toast;

  /* ---------- Scroll reveal ---------- */
  var rev = [].slice.call(document.querySelectorAll(".reveal"));
  if ("IntersectionObserver" in window && !reduce) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } });
    }, { threshold: 0.12, rootMargin: "0px 0px -40px 0px" });
    rev.forEach(function (el) { io.observe(el); });
  } else rev.forEach(function (el) { el.classList.add("in"); });

  /* ---------- Count-up numbers ---------- */
  [].forEach.call(document.querySelectorAll("[data-count]"), function (el) {
    var target = +el.getAttribute("data-count"), done = false;
    function run() {
      if (done) return; done = true;
      if (reduce) { el.textContent = target.toLocaleString(); return; }
      var t0 = performance.now(), dur = 1400;
      (function step(t) {
        var p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(target * e).toLocaleString();
        if (p < 1) requestAnimationFrame(step);
      })(t0);
    }
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (es, o) { if (es[0].isIntersecting) { run(); o.disconnect(); } }, { threshold: 0.4 }).observe(el);
    } else run();
  });

  /* ---------- FAQ accordion + search ---------- */
  var faqItems = [].slice.call(document.querySelectorAll(".faq-item"));
  faqItems.forEach(function (item) {
    var q = item.querySelector(".faq-q");
    q.addEventListener("click", function () {
      var open = !item.classList.contains("open");
      faqItems.forEach(function (o) { o.classList.remove("open"); o.querySelector(".faq-q").setAttribute("aria-expanded", "false"); });
      if (open) { item.classList.add("open"); q.setAttribute("aria-expanded", "true"); }
    });
  });
  var fs = document.getElementById("faqSearch");
  if (fs) fs.addEventListener("input", function () {
    var v = fs.value.trim().toLowerCase(), shown = 0;
    faqItems.forEach(function (it) { var ok = !v || it.textContent.toLowerCase().indexOf(v) > -1; it.style.display = ok ? "" : "none"; if (ok) shown++; });
    var em = document.getElementById("faqEmpty"); if (em) em.style.display = shown ? "none" : "block";
  });

  /* ---------- Department filters ---------- */
  var fb = [].slice.call(document.querySelectorAll(".filter-btn"));
  fb.forEach(function (b) {
    b.addEventListener("click", function () {
      fb.forEach(function (x) { x.classList.remove("active"); x.setAttribute("aria-pressed", "false"); });
      b.classList.add("active"); b.setAttribute("aria-pressed", "true");
      var f = b.getAttribute("data-filter");
      [].forEach.call(document.querySelectorAll(".dept"), function (d) {
        d.classList.toggle("is-hidden", f !== "all" && d.getAttribute("data-status") !== f);
      });
    });
  });

  /* ---------- Upload dropzones ---------- */
  var MAX = 5 * 1024 * 1024;
  [].forEach.call(document.querySelectorAll(".dropzone"), function (dz) {
    var input = dz.querySelector("input"), list = dz.parentNode.querySelector(".file-list"), files = [];
    function render() {
      list.innerHTML = "";
      files.forEach(function (f, i) {
        var row = document.createElement("div"); row.className = "file-item";
        var img = document.createElement("img"); img.alt = ""; img.src = URL.createObjectURL(f);
        var name = document.createElement("span"); name.textContent = f.name;
        var size = document.createElement("small"); size.textContent = (f.size / 1024).toFixed(0) + " KB";
        var rm = document.createElement("button"); rm.type = "button"; rm.setAttribute("aria-label", "Remove " + f.name); rm.innerHTML = I("x");
        rm.addEventListener("click", function () { files.splice(i, 1); render(); });
        row.append(img, name, size, rm); list.appendChild(row);
      });
    }
    function add(fl) {
      [].forEach.call(fl, function (f) {
        if (!/^image\//.test(f.type)) { toast("Images only", f.name + " isn't an image."); return; }
        if (f.size > MAX) { toast("File too large", f.name + " is over 5 MB."); return; }
        if (files.length >= 4) { toast("Limit reached", "You can attach up to 4 images."); return; }
        files.push(f);
      }); render();
    }
    dz.addEventListener("click", function () { input.click(); });
    dz.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
    input.addEventListener("click", function (e) { e.stopPropagation(); });
    input.addEventListener("change", function () { add(input.files); input.value = ""; });
    ["dragenter", "dragover"].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.add("is-over"); }); });
    ["dragleave", "drop"].forEach(function (ev) { dz.addEventListener(ev, function (e) { e.preventDefault(); dz.classList.remove("is-over"); }); });
    dz.addEventListener("drop", function (e) { add(e.dataTransfer.files); });
    dz._reset = function () { files = []; render(); };
  });

  /* ---------- Frontend-only forms ---------- */
  [].forEach.call(document.querySelectorAll("form[data-preview-form]"), function (form) {
    form.setAttribute("novalidate", "");
    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var ok = true, first = null;
      [].forEach.call(form.querySelectorAll("[required]"), function (el) {
        var field = el.closest(".field"), bad = !el.value.trim();
        field.classList.toggle("has-error", bad);
        if (bad) { ok = false; if (!first) first = el; }
      });
      if (!ok) { first.focus(); return; }
      toast("Preview only — nothing was sent", "Forms aren't connected to a backend yet, so this submission has not been stored or delivered.");
      form.reset();
      [].forEach.call(form.querySelectorAll(".dropzone"), function (d) { d._reset && d._reset(); });
    });
    form.addEventListener("input", function (e) { var f = e.target.closest(".field"); if (f) f.classList.remove("has-error"); });
  });

  /* ---------- Dashboard side navigation ---------- */
  var links = [].slice.call(document.querySelectorAll(".side-nav a[href^='#']"));
  if (links.length && "IntersectionObserver" in window) {
    var map = {}; links.forEach(function (a) { map[a.getAttribute("href").slice(1)] = a; });
    var so = new IntersectionObserver(function (es) {
      es.forEach(function (e) {
        if (e.isIntersecting) { links.forEach(function (l) { l.classList.remove("active"); }); map[e.target.id].classList.add("active"); }
      });
    }, { rootMargin: "-25% 0px -65% 0px" });
    Object.keys(map).forEach(function (id) { var s = document.getElementById(id); if (s) so.observe(s); });
  }

  /* Disabled / not-yet-connected actions explain themselves */
  [].forEach.call(document.querySelectorAll("[data-soon]"), function (el) {
    el.addEventListener("click", function (e) {
      e.preventDefault();
      toast(el.getAttribute("data-soon") || "Not connected yet", "This will be enabled when the website is linked to the Discord bot.");
    });
  });
})();
