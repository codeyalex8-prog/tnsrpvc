/* ==========================================================================
   TSRP · auth.js — Discord sign-in state for the UI.
   Talks to server.js (/api/me, /api/settings, /auth/*). If the page is
   opened without the server (file:// or plain static hosting) the site
   simply stays in guest mode and sign-in buttons explain what's needed.
   ========================================================================== */
(function () {
  var I = window.TSRP_ICON;
  var state = (window.TSRP_AUTH = { available: false, configured: false, user: null });
  var $ = function (id) { return document.getElementById(id); };
  var toast = function (t, b) { if (window.TSRP_TOAST) window.TSRP_TOAST(t, b); };

  function setAvatar(el, url, name) {
    if (!el) return;
    if (url && url.indexOf("https://cdn.discordapp.com/") === 0) {
      var img = document.createElement("img");
      img.src = url; img.alt = name + " avatar"; img.referrerPolicy = "no-referrer";
      el.textContent = ""; el.appendChild(img);
    }
  }
  function text(id, v) { var e = $(id); if (e) e.textContent = v; }

  function apply(u) {
    // Header + mobile drawer chips (every page)
    [].forEach.call(document.querySelectorAll(".profile-chip"), function (chip) {
      setAvatar(chip.querySelector(".avatar"), u.avatarUrl, u.displayName);
      var s = chip.querySelector("small"), b = chip.querySelector("b");
      if (s) s.textContent = "Signed in"; if (b) b.textContent = u.displayName;
    });
    // Dashboard
    setAvatar($("profAvatar"), u.avatarUrl, u.displayName);
    setAvatar($("sideAvatar"), u.avatarUrl, u.displayName);
    text("profName", u.displayName);
    text("sideName", u.displayName); text("sideSub", "@" + u.username);
    text("profMeta", "@" + u.username + " · Discord ID " + u.id);
    var pill = $("profPill"); if (pill) { pill.textContent = "Signed in with Discord"; pill.className = "pill pill--green"; }
    text("accDiscord", "@" + u.username);
    text("accSince", new Date(u.firstSeen).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" }));
    text("connSmall", "Connected as @" + u.username);
    var cp = $("connPill"); if (cp) { cp.textContent = "Connected"; cp.className = "pill pill--green"; }
    var cb = $("connBtn"); if (cb) cb.hidden = true;
    var si = $("signinBtn"); if (si) si.hidden = true;
    var so = $("signoutBtn"); if (so) so.hidden = false;
    var bt = $("bannerText");
    if (bt) bt.innerHTML = "<b>Signed in.</b> Your Discord profile and settings are saved. Roblox, applications and department data aren't connected yet, so “—” and “Sample” values are placeholders.";
    text("settingsNote", "Changes are saved to your profile automatically.");

    [].forEach.call(document.querySelectorAll("input[data-setting]"), function (inp) {
      var key = inp.getAttribute("data-setting");
      inp.checked = !!u.settings[key]; inp.disabled = false;
      inp.addEventListener("change", function () {
        var want = inp.checked;
        fetch("/api/settings", {
          method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" },
          body: JSON.stringify((function () { var o = {}; o[key] = want; return o; })()),
        }).then(function (r) { if (!r.ok) throw new Error(); toast("Saved", "Your setting has been updated."); })
          .catch(function () { inp.checked = !want; toast("Couldn't save", "Your change was not saved. Please try again."); });
      });
    });
  }

  var so = $("signoutBtn");
  if (so) so.addEventListener("click", function () {
    fetch("/auth/logout", { method: "POST", credentials: "same-origin" }).finally(function () { location.href = "dashboard.html"; });
  });

  // Sign-in buttons explain themselves when the server isn't there
  document.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("[data-auth-login]");
    if (!a) return;
    if (!state.available) { e.preventDefault(); toast("Website server not running", "Discord sign-in needs the website server. Start it with “npm run web” and open the site from there."); }
    else if (!state.configured) { e.preventDefault(); toast("Sign-in isn't set up yet", "Add DISCORD_CLIENT_SECRET to the .env file and restart the website server."); }
  });

  // Result of the OAuth round-trip (?auth=...)
  var MSG = {
    ok: ["Signed in", "Your Discord profile has been saved."],
    denied: ["Sign-in cancelled", "You chose not to authorise the website."],
    state: ["Sign-in expired", "Please try signing in again."],
    token: ["Sign-in failed", "Discord rejected the request. Check the client secret and redirect URI."],
    profile: ["Sign-in failed", "We couldn't read your Discord profile. Please try again."],
    error: ["Sign-in failed", "Something went wrong. Please try again."],
    unconfigured: ["Sign-in isn't set up yet", "Add DISCORD_CLIENT_SECRET to the .env file and restart the website server."],
  };
  var q = new URLSearchParams(location.search).get("auth");
  if (q && MSG[q]) {
    setTimeout(function () { toast(MSG[q][0], MSG[q][1]); }, 400);
    history.replaceState(null, "", location.pathname + location.hash);
  }

  if (location.protocol === "file:") return;
  fetch("/api/me", { credentials: "same-origin", headers: { Accept: "application/json" } })
    .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
    .then(function (d) {
      state.available = true; state.configured = !!d.configured; state.user = d.user;
      if (d.signedIn && d.user) apply(d.user);
    })
    .catch(function () { /* no server: stay in guest mode */ });
})();
