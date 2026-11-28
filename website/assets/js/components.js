/* ==========================================================================
   TSRP · components.js — shared header, footer and maintenance page.
   Plain script (no modules) so the site also works when opened from disk.
   ========================================================================== */
(function () {
  var C = window.TSRP_CONFIG, I = window.TSRP_ICON;
  var page = document.body.getAttribute("data-page") || "";

  var NAV = [
    { id: "home", label: "Home", href: "index.html", icon: "home" },
    { id: "dashboard", label: "Dashboard", href: "dashboard.html", icon: "dashboard" },
    { id: "cad", label: "CAD", href: "cad.html", icon: "terminal" },
    { id: "departments", label: "Departments", href: "departments.html", icon: "shield" },
    { id: "marketplace", label: "Marketplace", href: "marketplace.html", icon: "bag" },
    { id: "applications", label: "Applications", href: "applications.html", icon: "file" },
    { id: "feedback", label: "Feedback", href: "feedback.html", icon: "message" },
  ];

  var COMMUNITY = [
    { label: "FAQ", href: "faq.html" },
    { label: "Community Rules", href: "maintenance.html?f=rules" },
    { label: "Staff Team", href: "maintenance.html?f=staff" },
    { label: "Events", href: "maintenance.html?f=events" },
    { label: "Support", href: "maintenance.html?f=support" },
  ];

  /* Feature catalogue for maintenance / coming-soon pages */
  var FEATURES = {
    cad: { icon: "terminal", title: "CAD System", status: "Under Development", tone: "amber", text: "Our Computer-Aided Dispatch system is being built. Soon you'll be able to manage calls, units, civilians and records from here." },
    marketplace: { icon: "bag", title: "Community Marketplace", status: "Under Maintenance", tone: "amber", text: "The website marketplace is temporarily closed while we connect it to the bot. Purchases are still handled from the Discord server." },
    applications: { icon: "file", title: "Applications Portal", status: "Coming Soon", tone: "blue", text: "Department and staff applications will move to the website soon. For now, applications are available through the Discord server." },
    rules: { icon: "book", title: "Community Rules", status: "Coming Soon", tone: "blue", text: "A full, searchable rulebook is on its way. Until then, the official rules are posted in the Discord server's regulations channel." },
    staff: { icon: "users", title: "Staff Team", status: "Coming Soon", tone: "blue", text: "Meet the people who keep Tennessee State Roleplay running. The staff directory will be published here soon." },
    events: { icon: "calendar", title: "Community Events", status: "Coming Soon", tone: "blue", text: "Our event calendar is almost ready. Watch the Discord announcements for upcoming seasonal events." },
    support: { icon: "headset", title: "Support Centre", status: "Coming Soon", tone: "blue", text: "A dedicated support centre is in the works. For help right now, open an assistance ticket in our Discord server." },
    department: { icon: "shield", title: "Department Pages", status: "Coming Soon", tone: "blue", text: "Individual department pages with ranks, requirements and rosters are being prepared." },
    terms: { icon: "file", title: "Terms of Service", status: "Coming Soon", tone: "blue", text: "Our website terms will be published here before accounts and purchases are enabled." },
    privacy: { icon: "lock", title: "Privacy Policy", status: "Coming Soon", tone: "blue", text: "Our privacy policy will be published here before accounts and sign-in are enabled." },
    signin: { icon: "discord", title: "Discord Sign-in", status: "Coming Soon", tone: "blue", text: "Sign in with Discord is not connected yet. It will be enabled when the website is linked to the bot." },
    _default: { icon: "wrench", title: "Page Unavailable", status: "Under Maintenance", tone: "amber", text: "This part of the website isn't ready yet. Please check back soon." },
  };

  function joinHref() { return C.discordInvite || "join.html"; }
  function joinAttrs() { return C.discordInvite ? ' target="_blank" rel="noopener"' : ""; }

  /* ---------- Header ---------- */
  function renderHeader() {
    var links = NAV.map(function (n) {
      return '<a href="' + n.href + '"' + (n.id === page ? ' aria-current="page"' : "") + ">" + I(n.icon) + n.label + "</a>";
    }).join("");
    var drawer = NAV.map(function (n) {
      return '<a class="link" href="' + n.href + '"' + (n.id === page ? ' aria-current="page"' : "") + ">" + I(n.icon) + n.label + "</a>";
    }).join("");

    return (
      '<header class="site-header" id="siteHeader"><div class="container bar">' +
      '<a class="brand" href="index.html" aria-label="' + C.name + ' home">' +
      '<img src="assets/img/logo-160.png" width="46" height="43" alt="' + C.name + ' logo">' +
      '<span class="brand-text"><strong>Tennessee State</strong><span>Roleplay</span></span></a>' +
      '<nav class="nav-pill" aria-label="Main">' + links + "</nav>" +
      '<div class="nav-actions">' +
      '<a class="btn btn-ghost btn-sm" href="dashboard.html">' + I("dashboard") + "Dashboard</a>" +
      '<a class="profile-chip" href="dashboard.html#account" title="Your Discord profile">' +
      '<span class="avatar">' + I("user") + '</span><span><small>Discord</small><b>Guest</b></span></a>' +
      '<a class="btn btn-primary btn-sm" href="' + joinHref() + '"' + joinAttrs() + ">" + I("discord") + "Join Server</a>" +
      "</div>" +
      '<button class="nav-toggle" id="navToggle" aria-label="Open menu" aria-expanded="false" aria-controls="navDrawer">' +
      '<span class="i-open">' + I("menu") + '</span><span class="i-close">' + I("x") + "</span></button>" +
      "</div></header>" +
      '<div class="drawer" id="navDrawer">' + drawer +
      '<div class="drawer-cta">' +
      '<a class="profile-chip" href="dashboard.html#account"><span class="avatar">' + I("user") + '</span><span><small>Discord</small><b>Guest · not signed in</b></span></a>' +
      '<a class="btn btn-ghost" href="dashboard.html">' + I("dashboard") + "Dashboard</a>" +
      '<a class="btn btn-primary" href="' + joinHref() + '"' + joinAttrs() + ">" + I("discord") + "Join Server</a>" +
      "</div></div>"
    );
  }

  /* ---------- Footer ---------- */
  function renderFooter() {
    var explore = NAV.map(function (n) { return '<li><a href="' + n.href + '">' + n.label + "</a></li>"; }).join("");
    var community = COMMUNITY.map(function (n) { return '<li><a href="' + n.href + '">' + n.label + "</a></li>"; }).join("");
    return (
      '<footer class="site-footer"><div class="lights lights--footer" data-lights="footer"></div><div class="container">' +
      '<div class="footer-grid">' +
      '<div class="footer-brand"><img src="assets/img/logo-720.png" alt="' + C.name + ' logo" width="120" height="113" loading="lazy">' +
      "<p>A serious, community-driven roleplay experience built on teamwork, realism and respect. " + C.tagline + "</p>" +
      '<a class="btn btn-primary btn-sm" href="' + joinHref() + '"' + joinAttrs() + ">" + I("discord") + "Join our Discord</a></div>" +
      '<div><h4>Explore</h4><ul>' + explore + "</ul></div>" +
      '<div><h4>Community</h4><ul>' + community +
      '<li><a href="' + joinHref() + '"' + joinAttrs() + ">Discord Server</a></li></ul></div>" +
      '<div><h4>Server Information</h4><div class="server-info">' +
      "<div><span>Platform</span><b>Roblox</b></div>" +
      "<div><span>Voice chat</span><b>Required</b></div>" +
      "<div><span>Verification</span><b>Roblox account link</b></div>" +
      "<div><span>Season</span><b>Winter</b></div></div></div>" +
      "</div>" +
      '<div class="footer-bottom"><span>© ' + new Date().getFullYear() + " " + C.name + ". All rights reserved. Not affiliated with Roblox Corporation or Discord Inc.</span>" +
      '<span style="display:flex;gap:14px;align-items:center;flex-wrap:wrap">' +
      '<a href="maintenance.html?f=terms">Terms</a><a href="maintenance.html?f=privacy">Privacy</a>' +
      '<button class="snow-toggle" id="snowToggle" type="button" aria-pressed="true">' + I("snow") + '<span>Snow: on</span></button></span></div>' +
      "</div></footer>"
    );
  }

  /* ---------- Maintenance page ---------- */
  function renderMaintenance(el) {
    var key = el.getAttribute("data-feature") || new URLSearchParams(location.search).get("f") || "_default";
    var f = FEATURES[key] || FEATURES._default;
    document.title = f.title + " · " + C.name;
    var pill = '<span class="pill pill--' + f.tone + ' pill--live">' + f.status + "</span>";
    var extra = "";
    if (key === "cad" || key === "applications" || key === "marketplace" || key === "support" || key === "rules" || key === "events" || key === "staff") {
      extra = '<a class="btn btn-ghost" href="' + joinHref() + '"' + joinAttrs() + ">" + I("discord") + "Open Discord</a>";
    }
    el.innerHTML =
      '<div class="maint"><div class="container" style="display:grid;place-items:center">' +
      '<div class="maint-card reveal">' +
      '<div class="maint-icon">' + I(f.icon) + "</div>" + pill +
      "<h1>" + f.title + "</h1><p>" + f.text + "</p>" +
      '<div class="maint-progress" aria-hidden="true"><i></i></div>' +
      '<div class="btn-row"><a class="btn btn-primary" href="index.html">' + I("left") + "Return home</a>" + extra + "</div>" +
      "</div></div></div>";
  }

  /* ---------- Mount ---------- */
  var h = document.getElementById("site-header"); if (h) h.outerHTML = renderHeader();
  var f = document.getElementById("site-footer"); if (f) f.outerHTML = renderFooter();
  var m = document.getElementById("maintenance"); if (m) renderMaintenance(m);

  /* <i data-icon="name"></i> placeholders become inline SVG icons */
  document.querySelectorAll("i[data-icon]").forEach(function (el) { el.insertAdjacentHTML("afterbegin", I(el.getAttribute("data-icon"))); });

  /* Any other element with [data-join] gets the invite (or join.html) */
  document.querySelectorAll("[data-join]").forEach(function (a) {
    a.setAttribute("href", joinHref());
    if (C.discordInvite) { a.setAttribute("target", "_blank"); a.setAttribute("rel", "noopener"); }
  });

  /* Mobile drawer */
  var header = document.getElementById("siteHeader"), toggle = document.getElementById("navToggle");
  function setOpen(open) {
    if (!header) return;
    header.classList.toggle("is-open", open);
    document.body.classList.toggle("nav-open", open);
    toggle.setAttribute("aria-expanded", String(open));
    toggle.setAttribute("aria-label", open ? "Close menu" : "Open menu");
  }
  if (toggle) {
    toggle.addEventListener("click", function () { setOpen(!header.classList.contains("is-open")); });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") setOpen(false); });
    document.querySelectorAll("#navDrawer a").forEach(function (a) { a.addEventListener("click", function () { setOpen(false); }); });
    window.addEventListener("resize", function () { if (window.innerWidth > 1180) setOpen(false); });
  }
})();
