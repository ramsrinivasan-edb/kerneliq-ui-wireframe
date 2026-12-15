/*
 * Studio style wireframe behaviour.
 * Sample rows load from js/sample-data.js in this folder. The UI shows and requests. It never decides.
 * VISUALS holds picture only numbers for the diagrams. They are Illustrative.
 */
(function () {
  "use strict";

  var D = window.KERNELIQ_SAMPLE;
  if (!D) {
    document.getElementById("view").innerHTML = '<p class="empty"><strong>The sample data did not load.</strong> ' +
      "This page reads js/sample-data.js. Check that the file is next to js/app.js. " +
      "You can also run <code>python3 -m http.server</code> in the project folder and visit " +
      "<code>http://localhost:8000/studio-style/</code>.</p>";
    return;
  }
  window.addEventListener("error", function (e) {
    var el = document.getElementById("view");
    if (el) { el.insertAdjacentHTML("afterbegin", '<p class="empty"><strong>Script error:</strong> ' + String(e.message).replace(/</g, "&lt;") + "</p>"); }
  });
  function setHash(h) {
    try { history.replaceState(null, "", window.location.pathname + window.location.search + "#" + h); }
    catch (err) { try { window.location.hash = h; } catch (err2) { /* ignore */ } }
  }
  var TABS = [["attention", "Needs attention"], ["did", "What KernelIQ did"], ["autonomy", "Autonomy"], ["start", "Getting started"]];
  var LAG_NOTE = "Plan statistics can lag by up to about 60 seconds.";
  var PIN_NOTE = "Pinning applies to the whole cluster, not one database.";
  var WORK_MEM_WARNING = "work_mem changes can alter plan shape that pins do not control.";
  var AREA_NAMES = { indexes: "Indexes", configuration: "Configuration", plans: "Plans" };
  var AREA_TEXT = {
    indexes: "Indexes that would make busy queries cheaper.",
    plans: "Plans that changed or drifted, and pins to review.",
    configuration: "Settings that could help your workload."
  };
  var AREA_MORE = {
    indexes: "Each index is tested through the planner. It is not built until you approve. Maps to the Advisory module.",
    plans: "Compares the earlier plan with the current plan. Pinning needs PG 19. Maps to the Pin Plans module.",
    configuration: "Settings advice from the work_mem and configuration views. Maps to the Tuning module."
  };

  /* Picture only numbers. Illustrative. */
  function T(n, c) { return { n: n, c: c || [] }; }
  var VISUALS = {
    "plan-1": { earlier: T("Limit", [T("Sort", [T("Index Scan on orders")])]), current: T("Limit", [T("Sort", [T("Seq Scan on orders")])]),
      series: [12, 12, 13, 12, 12, 12, 19, 19, 20, 19, 19, 19], switchAt: 6, before: 19, after: 12, beforeName: "Current plan", afterName: "Earlier plan, pinned" },
    "plan-2": { earlier: T("Nested Loop", [T("Index Scan on customers"), T("Index Scan on orders")]), current: T("Hash Join", [T("Seq Scan on orders"), T("Hash", [T("Seq Scan on customers")])]),
      series: [30, 29, 31, 30, 30, 31, 31, 30, 31, 31, 30, 31], switchAt: 6, before: 31, after: 30, beforeName: "Plan in use", afterName: "Pinned plan, in use" },
    "plan-3": { earlier: T("Index Scan on events"), current: T("Bitmap Heap Scan on events", [T("Bitmap Index Scan")]),
      series: [22, 22, 23, 22, 22, 22, 24, 24, 25, 24, 24, 24], switchAt: 6, before: 24, after: 22, beforeName: "Current plan", afterName: "Earlier plan, pinned" },
    "plan-4": { earlier: T("Index Scan on payments"), current: T("Index Scan on payments"),
      series: [8, 8, 8, 8, 8, 12, 12, 12, 8, 8, 8, 8], switchAt: 5, before: 12, after: 8, beforeName: "Before the pin", afterName: "With the pin" },
    cfg: { "cfg-1": ["work_mem", "4MB", "16MB"], "cfg-2": ["effective_cache_size", "4GB", "12GB"], "cfg-4": ["maintenance_work_mem", "64MB", "256MB"] }
  };

  var state = {};
  var focusAfter = null;
  var root = document.getElementById("view");

  /* ---------- helpers ---------- */
  function clone(x) { return JSON.parse(JSON.stringify(x)); }
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function tag(t, k) { return '<span class="tag' + (k ? " tag--" + k : "") + '">' + esc(t) + "</span>"; }
  function caption(c) { return '<span class="col">' + esc(c) + "</span>"; }
  function field(l, v, c) { return '<div class="field"><dt>' + esc(l) + "</dt><dd>" + esc(v) + caption(c) + "</dd></div>"; }
  function visible(x) { return x.edition === "any" || x.edition === state.edition; }
  function roleLabel() { return state.role === "dba" ? "DBA role" : "Read only role"; }
  function nextId(p) { state.seq += 1; return p + "-" + state.seq; }
  function findItem(id) { return state.items.filter(function (i) { return i.id === id; })[0]; }
  function formatBytes(n) { return n >= 1048576 ? Math.round(n / 1048576) + " MB" : Math.round(n / 1024) + " KB"; }
  function announce(m) { var el = document.getElementById("live"); el.textContent = ""; window.setTimeout(function () { el.textContent = m; }, 30); }
  function narrow() { return window.matchMedia("(max-width: 900px)").matches; }

  function initState() {
    var p = new URLSearchParams(window.location.search);
    var parts = window.location.hash.replace("#", "").split("/");
    var isTab = TABS.some(function (t) { return t[0] === parts[0]; });
    state = {
      view: isTab ? "dash" : "entry",
      tab: isTab ? parts[0] : "attention",
      sel: parts[1] || null, areaFilter: null, more: {},
      edition: p.get("edition") === "18" ? "18" : "19",
      role: p.get("role") === "readonly" ? "readonly" : "dba",
      filter: "all", dismissedOpen: true, tryPin: {},
      items: clone(D.items), log: clone(D.log), levels: {}, seq: 100
    };
    D.autonomy.areas.forEach(function (a) { state.levels[a.key] = a.level; });
  }

  function approveState(item) {
    if (state.role === "readonly") {
      return { disabled: true, reason: item.area === "plans"
        ? "Pin, unpin and reset are restricted to superuser. Your role cannot approve."
        : "This role is read only, so Approve is off." };
    }
    return { disabled: false, reason: "" };
  }

  /* ---------- data for the left list ---------- */
  function openItems() {
    return state.items.filter(function (i) { return i.state === "open" && visible(i) && (!state.areaFilter || i.area === state.areaFilter); })
      .sort(function (a, b) { return a.rank - b.rank; });
  }
  function shownItems() { return openItems().filter(function (i) { return state.levels[i.area] > 0; }); }
  function heldAreas() {
    var h = {};
    openItems().forEach(function (i) { if (state.levels[i.area] === 0) { h[i.area] = (h[i.area] || 0) + 1; } });
    return h;
  }
  function logEntries() {
    var cat = { applied: "applied", undone: "applied", dismissed: "dismissals", restored: "dismissals" };
    return state.log.filter(function (e) { return visible(e) && (state.filter === "all" || cat[e.type] === state.filter); });
  }
  function checkRows() {
    return D.setupCheck.map(function (r) {
      var o = { setting: r.setting, failing_level: r.failing_level, in_effect: r.in_effect || "yes", requirement: r.requirement,
                current_value: r.current_value, fix: r.fix, reason: r.reason, pass: r.pass };
      if (r.byEdition) { var e = r.byEdition[state.edition]; o.current_value = e.current_value; o.pass = e.pass; o.fix = e.fix; o.reason = e.reason; }
      return o;
    });
  }
  function ensureSel() {
    if (state.tab === "attention") {
      var s = shownItems(), h = heldAreas();
      var ok = state.sel && (s.some(function (i) { return i.id === state.sel; }) ||
        state.items.some(function (i) { return i.id === state.sel && i.state === "dismissed" && visible(i); }) ||
        (state.sel.indexOf("held:") === 0 && h[state.sel.slice(5)]));
      if (!ok) { state.sel = s.length ? s[0].id : (Object.keys(h).length ? "held:" + Object.keys(h)[0] : null); }
    } else if (state.tab === "did") {
      var e = logEntries();
      if (!state.sel || !e.some(function (x) { return x.id === state.sel; })) { state.sel = e.length ? e[0].id : null; }
    } else if (state.tab === "autonomy") {
      var valid = ["indexes", "configuration", "plans", "indicators", "fleet", "agents"];
      if (valid.indexOf(state.sel) < 0) { state.sel = "indexes"; }
    } else {
      var c = checkRows();
      if (!state.sel || !c.some(function (x) { return x.setting === state.sel; })) { state.sel = c[0].setting; }
    }
  }

  /* ---------- entry ---------- */
  var ICONS = { indexes: "\uD83D\uDDC2", plans: "\uD83E\uDDED", configuration: "\u2699", start: "\uD83D\uDE80", did: "\uD83D\uDD58", autonomy: "\uD83C\uDF9A" };
  var MODULES = { indexes: "Advisory module", plans: "Pin Plans module", configuration: "Tuning module" };
  function areaCard(a) {
    var items = state.items.filter(function (i) { return i.state === "open" && visible(i) && i.area === a; });
    var blocked = a === "plans" && state.edition === "18";
    var held = state.levels[a] === 0;
    var more = !!state.more[a];
    var h = '<article class="card area-card' + (blocked ? " card--grey" : "") + '"' + (blocked ? ' aria-disabled="true"' : "") + ">" +
      '<div class="card-head"><span class="icon" aria-hidden="true">' + ICONS[a] + "</span><h2>" + AREA_NAMES[a] + "</h2>" +
      '<span class="badge" aria-label="' + (blocked ? 0 : items.length) + ' to review">' + (blocked ? "0" : items.length) + "</span></div>" +
      '<p class="meta-row"><span>' + (blocked ? "Not available" : items.length + " to review") + "</span><span>" + MODULES[a] + "</span>" +
      (held && !blocked ? "<span>Observe</span>" : "") + "</p>" +
      "<p>" + esc(AREA_TEXT[a]) + "</p>";
    if (blocked) { h += '<p class="reason">Plan pinning needs PG 19.</p>'; }
    else if (held) { h += '<p class="muted">Held while ' + AREA_NAMES[a] + " is set to Observe.</p>"; }
    if (more) { h += '<p class="more-text" id="more-' + a + '">' + esc(AREA_MORE[a]) + "</p>"; }
    h += '<div class="actions"><button type="button" class="btn" data-go="attention" data-area="' + a + '"' + (blocked ? " disabled" : "") + ">Review</button>" +
      '<button type="button" class="btn" data-more="' + a + '" aria-expanded="' + more + '"' + (more ? ' aria-controls="more-' + a + '"' : "") + (blocked ? " disabled" : "") + ">More info</button></div></article>";
    return h;
  }
  function smallCard(tab, title, text, meta) {
    return '<article class="card area-card area-card--small"><div class="card-head"><span class="icon" aria-hidden="true">' + ICONS[tab] + "</span><h2>" + esc(title) + "</h2></div>" +
      (meta ? '<p class="meta-row"><span>' + esc(meta) + "</span></p>" : "") + "<p>" + esc(text) + "</p>" +
      '<div class="actions"><button type="button" class="btn" data-go="' + tab + '">Open</button></div></article>';
  }
  function renderEntry() {
    var fails = checkRows().filter(function (r) { return !r.pass; }).length;
    return '<h2 class="sr-only">Overview</h2><div class="areas">' +
      ["indexes", "plans", "configuration"].map(function (a) { return areaCard(a); }).join("") + "</div>" +
      '<div class="areas areas--small">' +
      smallCard("start", "Getting started", "Checks that KernelIQ can see what it needs.", fails + " to fix") +
      smallCard("did", "What KernelIQ did", "Every change and decision, with Undo.", "Decision record") +
      smallCard("autonomy", "Autonomy", "How much KernelIQ may do by itself.", "Observe and Advise active") + "</div>" +
      '<p class="note">All numbers are Illustrative. ' + esc(LAG_NOTE) + "</p>";
  }

  /* ---------- left panel ---------- */
  function li(id, title, sub, tagHtml, grey) {
    return '<li><button type="button" class="li' + (grey ? " li--grey" : "") + '" data-sel="' + esc(id) + '"' + (state.sel === id ? ' aria-current="true"' : "") + ">" +
      (tagHtml ? '<span class="li__row">' + tagHtml + "</span>" : "") +
      '<span class="li__title">' + esc(title) + '</span><span class="li__sub">' + esc(sub) + "</span></button></li>";
  }
  function renderLeft() {
    var h = '<aside class="card left" aria-label="Items"><div class="ltabs" role="tablist" aria-label="KernelIQ screens">' +
      TABS.map(function (t) { return '<button role="tab" id="tab-' + t[0] + '" data-tab="' + t[0] + '" aria-selected="' + (state.tab === t[0]) + '" tabindex="' + (state.tab === t[0] ? 0 : -1) + '">' + t[1] + "</button>"; }).join("") + "</div>";
    h += '<div role="tabpanel" aria-labelledby="tab-' + state.tab + '">';
    if (state.tab === "attention") {
      if (state.areaFilter) { h += '<p class="muted">Showing ' + AREA_NAMES[state.areaFilter] + '. <button type="button" class="chip" data-clear-area="1">Show all</button></p>'; }
      var s = shownItems(), held = heldAreas();
      h += '<ul class="llist">';
      s.forEach(function (i, n) { h += li(i.id, "#" + (n + 1) + " " + i.what, i.gain, tag(AREA_NAMES[i.area])); });
      Object.keys(held).forEach(function (a) { h += li("held:" + a, AREA_NAMES[a] + " is held", held[a] + " waiting. Set to Observe.", tag("Observe", "plain"), "grey"); });
      if (state.edition === "18" && (!state.areaFilter || state.areaFilter === "plans")) {
        h += '<li><div class="li li--grey" aria-disabled="true"><span class="li__title">Plan pinning</span><span class="li__sub">Plan pinning needs PG 19.</span></div></li>';
      }
      if (!s.length && !Object.keys(held).length) { h += '<li class="empty"><strong>Nothing needs attention.</strong></li>'; }
      h += "</ul>";
    } else if (state.tab === "did") {
      h += '<div class="filters" role="group" aria-label="Filter the timeline">' +
        [["all", "All"], ["applied", "Applied"], ["dismissals", "Dismissals"]].map(function (f) {
          return '<button type="button" class="chip" data-filter="' + f[0] + '" aria-pressed="' + (state.filter === f[0]) + '">' + f[1] + "</button>"; }).join("") + "</div>";
      h += '<ul class="llist">';
      logEntries().forEach(function (e) { h += li(e.id, e.what, e.date, tag({ applied: "Applied", undone: "Undone", dismissed: "Dismissed", restored: "Restored" }[e.type], "plain")); });
      h += "</ul>";
    } else if (state.tab === "autonomy") {
      h += '<ul class="llist">';
      D.autonomy.areas.forEach(function (a) { h += li(a.key, a.name, "Current: " + D.autonomy.levels[state.levels[a.key]].dial); });
      h += li("indicators", "How close to autonomous", "Five indicators");
      h += li("fleet", "Fleet", "Planned", "", "grey") + li("agents", "Agents", "Planned", "", "grey") + "</ul>";
    } else {
      h += '<ul class="llist">';
      checkRows().forEach(function (r) { h += li(r.setting, r.setting, r.pass ? "Pass" : "Fail", ""); });
      h += "</ul>";
    }
    h += "</div>";

    var dis = state.items.filter(function (i) { return i.state === "dismissed" && visible(i); });
    var fl = dis.filter(function (i) { return i.relevantAgain; }).length;
    h += '<section class="dismissed"><h2 class="h-sub" style="margin:0"><button type="button" class="disclosure" id="dis-toggle" aria-expanded="' + state.dismissedOpen +
      '" aria-controls="dis-body">Dismissed (' + dis.length + ")" + (fl ? ' <span class="marker">' + fl + " relevant again</span>" : "") + "</button></h2>" +
      '<div id="dis-body"' + (state.dismissedOpen ? "" : " hidden") + ">";
    if (!dis.length) { h += '<p class="muted">Nothing dismissed.</p>'; }
    else {
      h += '<ul class="llist">';
      dis.forEach(function (i) {
        h += '<li><button type="button" class="li' + (i.relevantAgain ? " li--flag" : "") + '" data-sel="' + i.id + '" data-tabsel="attention"' + (state.sel === i.id && state.tab === "attention" ? ' aria-current="true"' : "") + ">" +
          '<span class="li__row">' + (i.relevantAgain ? tag("Relevant again", "mark") + tag("Proposal") : "") + "</span>" +
          '<span class="li__title">' + esc(i.what) + "</span>" +
          (i.relevantAgain ? '<span class="li__sub">' + esc(i.relevantAgain) + "</span>" : "") + "</button>" +
          '<div class="actions" style="margin-top:var(--space-2)"><button type="button" class="btn" data-act="restore" data-id="' + i.id + '">Restore</button></div></li>';
      });
      h += "</ul>";
    }
    return h + "</div></section></aside>";
  }

  /* ---------- canvas pictures ---------- */
  function bar(label, value, pct, cls) {
    return '<div class="bar"><div class="bar__label"><span>' + esc(label) + "</span><strong>" + esc(value) + '</strong></div><div class="bar__track" role="img" aria-label="' + esc(label + ", " + value) + '"><div class="bar__fill ' + cls + '" style="width:' + pct + '%"></div></div></div>';
  }
  function indexPicture(item) {
    var f = item.fields, after = f.total_cost * (1 - f.estimated_pct_cost_reduction / 100);
    return '<section class="picture"><h3>Cost before and after</h3><div class="bars">' +
      bar("Before", f.total_cost.toFixed(1), 100, "bar__fill--before") +
      bar("After the index", after.toFixed(1), Math.max(2, Math.round(100 - f.estimated_pct_cost_reduction)), "bar__fill--after") +
      "</div>" + '<p class="note">Tested through the planner. The index is not built. ' + caption("total_cost") + caption("estimated_pct_cost_reduction") + "</p></section>";
  }
  function cfgPicture(item) {
    var v = VISUALS.cfg[item.id];
    if (!v) { return ""; }
    return '<section class="picture"><h3>Setting before and after</h3><div class="plans2"><div class="plan-box"><h4>Current</h4><p class="mono">' + esc(v[0]) + " = " + esc(v[1]) +
      '</p></div><div class="plan-box"><h4>Suggested</h4><p class="mono">' + esc(v[0]) + " = " + esc(v[2]) + "</p></div></div></section>";
  }
  function layout(node, depth, st) {
    if (!node.c.length) { node.x = st.leaf; st.leaf += 1; }
    else { node.c.forEach(function (c) { layout(c, depth + 1, st); }); node.x = (node.c[0].x + node.c[node.c.length - 1].x) / 2; }
    node.d = depth; st.maxD = Math.max(st.maxD, depth);
  }
  function treeSvg(rootNode, label) {
    var st = { leaf: 0, maxD: 0 }; layout(rootNode, 0, st);
    var colW = 150, rowH = 52, nodeW = 136, nodeH = 30;
    var W = Math.max(1, st.leaf) * colW, H = (st.maxD + 1) * rowH, out = [];
    (function walk(n) {
      var cx = n.x * colW + colW / 2, cy = n.d * rowH + nodeH / 2 + 2;
      n.c.forEach(function (c) { out.push('<path class="svg-line" d="M' + cx + " " + (cy + nodeH / 2) + " V" + (cy + nodeH / 2 + 8) + " H" + (c.x * colW + colW / 2) + " V" + ((c.d * rowH) + 2) + '"/>'); walk(c); });
      out.push('<rect class="svg-node" x="' + (cx - nodeW / 2) + '" y="' + (cy - nodeH / 2) + '" width="' + nodeW + '" height="' + nodeH + '" rx="6"/>' +
        '<text class="svg-text" x="' + cx + '" y="' + (cy + 3.5) + '" text-anchor="middle">' + esc(n.n.length > 24 ? n.n.slice(0, 23) + "..." : n.n) + "</text>");
    })(rootNode);
    return '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="' + esc(label) + '">' + out.join("") + "</svg>";
  }
  function timelineSvg(v) {
    var W = 320, H = 130, pl = 30, pr = 10, pt = 12, pb = 24, max = Math.max.apply(null, v.series) * 1.2;
    var pts = v.series.map(function (y, i) { return [pl + i * (W - pl - pr) / (v.series.length - 1), pt + (H - pt - pb) * (1 - y / max)]; });
    var sx = pts[v.switchAt][0];
    return '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Mean time of the query over time. The plan switch is marked.">' +
      '<line class="svg-axis" x1="' + pl + '" y1="' + (H - pb) + '" x2="' + (W - pr) + '" y2="' + (H - pb) + '"/><line class="svg-axis" x1="' + pl + '" y1="' + pt + '" x2="' + pl + '" y2="' + (H - pb) + '"/>' +
      '<text class="svg-text" x="2" y="' + (pt + 8) + '">ms</text><text class="svg-text" x="' + pl + '" y="' + (H - 8) + '">Earlier</text><text class="svg-text" x="' + (W - pr) + '" y="' + (H - 8) + '" text-anchor="end">Now</text>' +
      '<polyline class="svg-series" points="' + pts.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" ") + '"/>' +
      '<line class="svg-mark" x1="' + sx + '" y1="' + pt + '" x2="' + sx + '" y2="' + (H - pb) + '"/>' +
      '<text class="svg-text" x="' + (sx + 4) + '" y="' + (pt + 8) + '">Plan switch</text>' +
      pts.map(function (p) { return '<circle class="svg-dot" cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="2"/>'; }).join("") + "</svg>";
  }
  function planPicture(item) {
    var v = VISUALS[item.id];
    if (!v) { return ""; }
    return '<section class="picture"><h3>Earlier plan and current plan</h3><div class="plans2">' +
      '<div class="plan-box"><h4>Earlier plan</h4>' + treeSvg(clone(v.earlier), "Earlier plan tree") + "</div>" +
      '<div class="plan-box"><h4>Current plan</h4>' + treeSvg(clone(v.current), "Current plan tree") + "</div></div>" +
      '<h3 style="margin-top:var(--space-4)">Mean time of the query</h3><div class="plan-box">' + timelineSvg(v) + "</div>" +
      '<p class="note">' + esc(LAG_NOTE) + " " + tag("Illustrative") + "</p></section>";
  }
  function tryIt(item) {
    var v = VISUALS[item.id];
    if (!v) { return ""; }
    var on = !!state.tryPin[item.id];
    var max = Math.max(v.before, v.after);
    return '<section class="tryit" aria-labelledby="try-h"><div class="tryit__head"><h3 id="try-h">Try it</h3>' + tag("Illustrative") + tag("Proposal") + "</div>" +
      '<label class="toggle"><input type="checkbox" data-try="' + item.id + '"' + (on ? " checked" : "") + "> Pin the earlier plan</label>" +
      '<div class="bars">' + bar(on ? v.afterName : v.beforeName, (on ? v.after : v.before) + " ms mean", Math.round((on ? v.after : v.before) / max * 100), on ? "bar__fill--after" : "bar__fill--before") + "</div>" +
      '<p class="note">Illustrative, not a prediction. This panel never applies a change. Only Approve does that.</p></section>';
  }

  /* ---------- canvas ---------- */
  function canvasItem(item) {
    var ap = approveState(item), dismissed = item.state === "dismissed";
    var h = '<div class="meta">' + tag(AREA_NAMES[item.area]) + (dismissed ? tag("Dismissed", "plain") : "") +
      (item.relevantAgain ? tag("Relevant again", "mark") + tag("Proposal") : "") + "</div>" +
      '<h2 tabindex="-1">' + esc(item.what) + "</h2>";
    if (item.relevantAgain) { h += '<p class="flagline">' + esc(item.relevantAgain) + " Gain at dismissal: " + esc(item.gainAtDismissal) + ". Gain now: " + esc(item.gain) + ".</p>"; }
    h += '<p class="line"><span class="lbl">Why</span> ' + esc(item.why) + "</p>" +
      '<p class="line"><span class="lbl">Expected gain</span> ' + esc(item.gain) + "</p>" +
      '<p class="line"><span class="lbl">Undo</span> One click in What KernelIQ did.</p>';
    if (item.workMemWarning) { h += '<p class="callout">' + esc(WORK_MEM_WARNING) + "</p>"; }
    if (item.area === "plans") { h += '<p class="callout">' + esc(PIN_NOTE) + " Who can approve: superuser.</p>"; }
    if (item.view) { h += '<p class="line"><span class="lbl">See</span> <a href="#" class="view-link">' + esc(item.view) + "</a> " + caption("view") + "</p>"; }
    h += item.area === "indexes" ? indexPicture(item) : item.area === "plans" ? planPicture(item) : cfgPicture(item);
    if (item.area === "plans") { h += tryIt(item); }
    var f = item.fields, fl = "";
    Object.keys(f).forEach(function (k) {
      var v = f[k]; if (v === "view") { return; }
      if (k === "estimated_size_in_bytes") { v = formatBytes(v) + " (" + v + " bytes)"; }
      if (k === "estimated_pct_cost_reduction" || k === "perf_drop_pct") { v += "%"; }
      fl += field(k.replace(/_/g, " "), v, k);
    });
    h += '<dl class="fields">' + fl + "</dl>";
    h += '<div class="canvas-actions actions">';
    if (dismissed) { h += '<button type="button" class="btn btn--primary" data-act="restore" data-id="' + item.id + '">Restore</button>'; }
    else {
      h += '<button type="button" class="btn btn--primary" data-act="approve" data-id="' + item.id + '"' + (ap.disabled ? ' disabled aria-describedby="why"' : "") + ">Approve</button>" +
        '<button type="button" class="btn" data-act="dismiss" data-id="' + item.id + '">Dismiss</button>' +
        (ap.disabled ? '<p class="reason" id="why">' + esc(ap.reason) + "</p>" : "");
    }
    return h + "</div>";
  }
  function canvasHeld(area) {
    return '<h2 tabindex="-1">' + AREA_NAMES[area] + ' is set to Observe</h2><p class="line">Recommendations are held. Raise it to Advise to see them.</p>' +
      '<div class="canvas-actions actions"><button type="button" class="btn btn--primary" data-act="raise" data-area="' + area + '">Set ' + AREA_NAMES[area] + " to Advise</button></div>";
  }
  function canvasLog(e) {
    var item = findItem(e.itemId);
    var canUndo = e.type === "applied" && !e.undone && item && item.state === "applied";
    var ro = state.role === "readonly";
    var h = '<div class="meta"><time>' + esc(e.date) + "</time>" + tag({ applied: "Applied", undone: "Undone", dismissed: "Dismissed", restored: "Restored" }[e.type], "plain") + (e.undone ? tag("Undone", "plain") : "") + "</div>" +
      '<h2 tabindex="-1">' + esc(e.what) + "</h2>" +
      '<p class="line"><span class="lbl">Why</span> ' + esc(e.why) + "</p>" +
      '<p class="line"><span class="lbl">Approved by</span> ' + esc(e.who) + "</p>" +
      '<p class="line"><span class="lbl">Undo</span> ' + (e.type === "applied" ? (e.undone ? "Already undone. The item is back in Needs attention." : "One click below. The item returns to Needs attention.") : "Nothing to undo here. Dismissals can be restored.") + "</p>" +
      '<p class="note">This list is the decision record. ' + tag("Illustrative") + "</p>" +
      '<div class="canvas-actions actions">';
    if (e.type === "applied") { h += '<button type="button" class="btn btn--primary" data-act="undo" data-log="' + e.id + '"' + (canUndo && !ro ? "" : " disabled") + ">Undo</button>"; }
    h += '<button type="button" class="btn" disabled>Replay</button>' + tag("Planned") +
      (canUndo && ro ? '<p class="reason">This role is read only, so Undo is off.</p>' : "") + "</div>";
    return h;
  }
  function canvasAutonomy(key) {
    var A = D.autonomy;
    if (key === "fleet" || key === "agents") {
      var fleet = key === "fleet";
      return '<div class="meta">' + tag("Planned") + '</div><h2 tabindex="-1">' + (fleet ? "Fleet" : "Agents") + "</h2>" +
        '<p class="line">' + (fleet ? "Fleet level autonomy is named beyond 2027. It is not committed."
          : "An agent explains, drafts and requests. It never ranks, and it acts only through approval and the policy gate.") + "</p>" +
        (fleet ? "" : '<p class="line">Open item: whether Agents show in the Phase 1 product or in the wireframes only.</p>') +
        '<p class="note">Greyed out until it ships.</p>';
    }
    if (key === "indicators") {
      var h = '<h2 tabindex="-1">How close to autonomous</h2><p class="line">Indicators come from KernelIQ\'s own records. There is no invented score. All thresholds are To confirm. ' + esc(LAG_NOTE) + '</p><div class="plans2" style="margin-top:var(--space-4)">';
      A.indicators.forEach(function (ind) {
        var on = ind.phase === 1;
        h += '<article class="card' + (on ? "" : " card--grey") + '"' + (on ? "" : ' aria-disabled="true"') + "><h3>" + esc(ind.name) + "</h3>" +
          (on ? '<p class="ind-big">' + esc(ind.value) + "</p>" : "") + '<p class="line">' + esc(ind.detail) + "</p>" +
          (ind.toConfirm ? '<p class="line">' + esc(ind.toConfirm) + "</p>" : "") +
          '<p class="line">' + (on ? tag("Illustrative") + " " + tag("Phase 1", "plain") : tag("Planned") + " " + tag("Phase 2", "plain")) + "</p></article>";
      });
      h += '<article class="card card--grey" aria-disabled="true"><h3>Ready to move up</h3><p class="line">Suggests raising one area by one level when accuracy and safety hold. You decide.</p><p class="line">' + tag("Planned") + " " + tag("Phase 2", "plain") + "</p></article></div>";
      return h;
    }
    var area = A.areas.filter(function (a) { return a.key === key; })[0];
    var cur = state.levels[key], lvl = A.levels[cur], next = A.levels[cur + 1];
    var blocked = key === "plans" && state.edition === "18";
    var out = '<h2 tabindex="-1">' + esc(area.name) + ' <span class="muted">(' + esc(area.module) + " module)</span></h2>" +
      '<p class="line"><strong>Current level: ' + esc(lvl.name) + " (" + lvl.short + ")</strong>. Dial position: " + esc(lvl.dial) + ".</p>" +
      '<div class="positions" role="radiogroup" aria-label="' + esc(area.name) + ' autonomy">';
    A.levels.forEach(function (L) {
      var dis = !L.active || blocked, cl = "step" + (L.key === cur ? " step--current" : "") + (L.key < cur ? " step--done" : "") + (L.active ? "" : " step--planned");
      out += '<label class="' + cl + '"><input type="radio" name="lvl-' + key + '" value="' + L.key + '"' + (L.key === cur ? " checked" : "") + (dis ? " disabled" : "") + ">" +
        '<span class="step__dial">' + esc(L.dial) + '</span><span class="step__name">' + L.short + " " + esc(L.name) + "</span>" +
        (L.active ? (L.key === cur ? '<span class="step__state">Current</span>' : "") : '<span class="step__state">Planned</span><span class="step__note">' + esc(L.planned.replace("Planned. ", "")) + "</span>") + "</label>";
    });
    out += "</div>";
    if (blocked) { out += '<p class="reason">Plan pinning needs PG 19.</p>'; }
    else if (next) { out += '<p class="line muted">Next level: ' + esc(next.name) + " (" + next.short + "). " + (next.active ? "Move it up when you are ready." : "Planned.") + "</p>"; }
    out += '<p class="note">You set the dial. KernelIQ can lower it after a failed change, and it says why here. Default positions are a Proposal.' + (area.defaultNote ? " " + esc(area.defaultNote) : "") + "</p>";
    return out;
  }
  function canvasCheck(r) {
    return '<div class="meta">' + (r.pass ? '<span class="state state--pass"><span aria-hidden="true">&#10003;</span> Pass</span>' : '<span class="state state--fail"><span aria-hidden="true">&#10005;</span> Fail</span>') + tag("Illustrative") + "</div>" +
      '<h2 tabindex="-1" class="mono">' + esc(r.setting) + "</h2>" +
      '<dl class="fields">' + field("Requirement", r.requirement, "requirement") + field("Current value", r.current_value, "current_value") +
      field("Failing level", r.failing_level, "failing_level") + field("In effect", r.in_effect, "in_effect") + "</dl>" +
      '<p class="line"><span class="lbl">Fix</span></p><span class="code">' + esc(r.fix) + "</span>" + caption("fix") +
      '<p class="line"><span class="lbl">Reason</span> ' + esc(r.reason) + caption("reason") + "</p>" +
      '<p class="note">Source: view ' + caption("kerneliq_check_settings") + "Nothing here changes your database. This screen is an Open item: it is not one of the three Phase 1 screens in the requirements.</p>";
  }
  function renderCanvas() {
    var body = '<p class="empty"><strong>Nothing to show.</strong></p>';
    if (state.tab === "attention" && state.sel) {
      if (state.sel.indexOf("held:") === 0) { body = canvasHeld(state.sel.slice(5)); }
      else { var it = findItem(state.sel); if (it) { body = canvasItem(it); } }
    } else if (state.tab === "attention") {
      body = '<h2 tabindex="-1">Nothing needs attention</h2><p class="line">KernelIQ will list new advice here.</p>';
    } else if (state.tab === "did" && state.sel) {
      body = canvasLog(state.log.filter(function (e) { return e.id === state.sel; })[0]);
    } else if (state.tab === "autonomy") { body = canvasAutonomy(state.sel); }
    else if (state.tab === "start") { body = canvasCheck(checkRows().filter(function (r) { return r.setting === state.sel; })[0]); }
    return '<section class="card canvas" id="canvas" tabindex="-1" aria-label="Selected item">' + body + "</section>";
  }

  /* ---------- render ---------- */
  function render() {
    var head = document.getElementById("head");
    head.className = "page__head" + (state.view === "entry" ? " page__head--entry" : "");
    if (state.view === "entry") { root.innerHTML = renderEntry(); }
    else {
      ensureSel();
      root.innerHTML = '<div class="dash-top"><button type="button" class="btn" data-go="entry">Back to overview</button>' +
        '<span class="muted">' + tag("Illustrative") + " " + esc(PIN_NOTE) + "</span></div>" +
        '<div class="dash">' + renderLeft() + renderCanvas() + "</div>";
    }
    if (focusAfter) { var el = document.querySelector(focusAfter); if (el) { el.focus(); } focusAfter = null; }
  }
  function go(view, tab) {
    state.view = view; if (tab) { state.tab = tab; state.sel = null; }
    setHash(view === "entry" ? "entry" : state.tab);
  }
  function afterSelect() { focusAfter = "#canvas h2"; if (narrow()) { window.setTimeout(function () { var c = document.getElementById("canvas"); if (c) { c.scrollIntoView(); } }, 0); } }

  /* ---------- actions ---------- */
  function approve(id) {
    var i = findItem(id); if (!i || approveState(i).disabled) { return; }
    i.state = "applied";
    state.log.unshift({ id: nextId("log"), date: "Just now", type: "applied", itemId: id, edition: i.edition, what: "Applied: " + i.what, why: i.why, who: roleLabel() });
    announce("Approved. See it in What KernelIQ did, where you can undo it."); state.sel = null; focusAfter = "#canvas h2";
  }
  function dismiss(id) {
    var i = findItem(id); i.state = "dismissed"; i.gainAtDismissal = i.gain; i.relevantAgain = null;
    state.log.unshift({ id: nextId("log"), date: "Just now", type: "dismissed", itemId: id, edition: i.edition, what: "Dismissed: " + i.what, why: "Dismissed from Needs attention. You can restore it.", who: roleLabel() });
    announce("Dismissed. It is kept in the Dismissed section, and you can restore it."); state.dismissedOpen = true; state.sel = null; focusAfter = "#canvas h2";
  }
  function restore(id) {
    var i = findItem(id); i.state = "open"; i.relevantAgain = null;
    state.log.unshift({ id: nextId("log"), date: "Just now", type: "restored", itemId: id, edition: i.edition, what: "Restored to Needs attention: " + i.what, why: "Restored from the Dismissed section.", who: roleLabel() });
    announce("Restored to Needs attention."); state.tab = "attention"; state.sel = id; focusAfter = "#canvas h2";
  }
  function undo(logId) {
    var e = state.log.filter(function (x) { return x.id === logId; })[0], i = findItem(e.itemId);
    if (!i || state.role === "readonly") { return; }
    e.undone = true; i.state = "open";
    state.log.unshift({ id: nextId("log"), date: "Just now", type: "undone", itemId: i.id, edition: i.edition, what: "Undone: " + i.what, why: "Returned to Needs attention.", who: roleLabel() });
    announce("Undone. The item is back in Needs attention."); focusAfter = "#canvas h2";
  }
  function setLevel(a, n) { state.levels[a] = n; announce(AREA_NAMES[a] + " set to " + D.autonomy.levels[n].dial + "."); }

  /* ---------- events ---------- */
  document.addEventListener("click", function (ev) {
    var t = ev.target;
    if (t.closest("#reset")) { var ed = state.edition, ro = state.role; initState(); state.edition = ed; state.role = ro; state.view = "entry"; announce("Sample data reset."); render(); return; }
    if (t.closest(".view-link")) { ev.preventDefault(); return; }
    var g = t.closest("[data-go]");
    if (g) {
      var dest = g.getAttribute("data-go");
      if (dest === "entry") { go("entry"); } else { go("dash", dest); state.areaFilter = g.getAttribute("data-area") || null; }
      focusAfter = dest === "entry" ? "#view button" : "#tab-" + dest; render(); return;
    }
    var m = t.closest("[data-more]");
    if (m) { var a = m.getAttribute("data-more"); state.more[a] = !state.more[a]; focusAfter = '[data-more="' + a + '"]'; render(); return; }
    if (t.closest("[data-clear-area]")) { state.areaFilter = null; render(); return; }
    var tb = t.closest("[data-tab]");
    if (tb) { go("dash", tb.getAttribute("data-tab")); focusAfter = "#tab-" + state.tab; render(); return; }
    if (t.closest("#dis-toggle")) { state.dismissedOpen = !state.dismissedOpen; focusAfter = "#dis-toggle"; render(); return; }
    var ch = t.closest("[data-filter]");
    if (ch) { state.filter = ch.getAttribute("data-filter"); state.sel = null; focusAfter = '[data-filter="' + state.filter + '"]'; render(); return; }
    var s = t.closest("[data-sel]");
    if (s) { if (s.getAttribute("data-tabsel")) { state.tab = s.getAttribute("data-tabsel"); } state.sel = s.getAttribute("data-sel"); afterSelect(); render(); return; }
    var b = t.closest("[data-act]");
    if (!b || b.disabled) { return; }
    var act = b.getAttribute("data-act");
    if (act === "approve") { approve(b.getAttribute("data-id")); }
    if (act === "dismiss") { dismiss(b.getAttribute("data-id")); }
    if (act === "restore") { restore(b.getAttribute("data-id")); }
    if (act === "undo") { undo(b.getAttribute("data-log")); }
    if (act === "raise") { setLevel(b.getAttribute("data-area"), 1); state.sel = null; focusAfter = "#canvas h2"; }
    render();
  });
  document.addEventListener("change", function (ev) {
    var t = ev.target;
    if (t.name === "edition") { state.edition = t.value; render(); }
    else if (t.name === "role") { state.role = t.value; render(); }
    else if (t.name && t.name.indexOf("lvl-") === 0) { setLevel(t.name.replace("lvl-", ""), parseInt(t.value, 10)); focusAfter = 'input[name="' + t.name + '"]:checked'; render(); }
    else if (t.getAttribute("data-try")) { state.tryPin[t.getAttribute("data-try")] = t.checked; focusAfter = "[data-try]"; render(); }
  });
  document.addEventListener("keydown", function (ev) {
    if (!ev.target.closest || !ev.target.closest(".ltabs")) { return; }
    var i = TABS.map(function (x) { return x[0]; }).indexOf(state.tab);
    if (ev.key === "ArrowRight" || ev.key === "ArrowDown") { i = (i + 1) % TABS.length; }
    else if (ev.key === "ArrowLeft" || ev.key === "ArrowUp") { i = (i + TABS.length - 1) % TABS.length; }
    else if (ev.key === "Home") { i = 0; } else if (ev.key === "End") { i = TABS.length - 1; } else { return; }
    ev.preventDefault(); go("dash", TABS[i][0]); focusAfter = "#tab-" + TABS[i][0]; render();
  });

  initState();
  document.querySelector('input[name="edition"][value="' + state.edition + '"]').checked = true;
  document.querySelector('input[name="role"][value="' + state.role + '"]').checked = true;
  render();
})();
