/*
 * KernelIQ wireframe behaviour.
 * The UI shows and requests. It never decides: ranking, wording of advice and
 * the gain figures all come from js/sample-data.js.
 */
(function () {
  "use strict";

  var DATA = window.KERNELIQ_SAMPLE;
  if (!DATA) {
    document.getElementById("panel-attention").hidden = false;
    document.getElementById("panel-attention").innerHTML = '<p class="empty"><strong>The sample data did not load.</strong> ' +
      "This page reads js/sample-data.js. Open the page in Chrome, or run <code>python3 -m http.server</code> in the project folder and visit <code>http://localhost:8000/</code>.</p>";
    return;
  }
  window.addEventListener("error", function (e) {
    var el = document.getElementById("live");
    if (el) { el.textContent = "Script error: " + e.message; }
  });
  var TABS = ["start", "attention", "did", "autonomy"];
  var LAG_NOTE = "Plan statistics can lag by up to about 60 seconds.";
  var PIN_NOTE = "Pinning applies to the whole cluster, not one database.";
  var WORK_MEM_WARNING = "work_mem changes can alter plan shape that pins do not control.";
  var AREA_NAMES = { indexes: "Indexes", configuration: "Configuration", plans: "Plans" };

  var state = {};
  var focusAfter = null;

  /* ---------- helpers ---------- */

  function clone(x) { return JSON.parse(JSON.stringify(x)); }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function initState() {
    var params = new URLSearchParams(window.location.search);
    var tab = window.location.hash.replace("#", "");
    state = {
      tab: TABS.indexOf(tab) >= 0 ? tab : "attention",
      edition: params.get("edition") === "18" ? "18" : "19",
      role: params.get("role") === "readonly" ? "readonly" : "dba",
      filter: "all",
      dismissedOpen: true,
      items: clone(DATA.items),
      log: clone(DATA.log),
      levels: {}
    };
    DATA.autonomy.areas.forEach(function (a) { state.levels[a.key] = a.level; });
    state.seq = 100;
  }

  function formatBytes(n) {
    if (n >= 1048576) { return Math.round(n / 1048576) + " MB"; }
    return Math.round(n / 1024) + " KB";
  }

  function visibleInEdition(x) { return x.edition === "any" || x.edition === state.edition; }
  function roleLabel() { return state.role === "dba" ? "DBA role" : "Read only role"; }
  function nowLabel() { return "Just now"; }
  function nextId(p) { state.seq += 1; return p + "-" + state.seq; }

  function announce(msg) {
    var el = document.getElementById("live");
    el.textContent = "";
    window.setTimeout(function () { el.textContent = msg; }, 30);
  }

  /* The only status words are Proposal, To confirm, Open item and Planned. */
  function tag(text, kind) {
    return '<span class="tag' + (kind ? " tag--" + kind : "") + '">' + esc(text) + "</span>";
  }

  function caption(col) { return '<span class="col">' + esc(col) + "</span>"; }

  function field(label, value, col) {
    return '<div class="field"><dt>' + esc(label) + "</dt><dd>" + esc(value) + caption(col) + "</dd></div>";
  }

  function approveState(item) {
    if (state.role === "readonly") {
      return {
        disabled: true,
        reason: item.area === "plans"
          ? "Pin, unpin and reset are restricted to superuser. Your role cannot approve."
          : "This role is read only, so Approve is off."
      };
    }
    return { disabled: false, reason: "" };
  }

  /* ---------- Getting started ---------- */

  function renderStart() {
    var rows = DATA.setupCheck.map(function (r) {
      var cur = r.current_value, pass = r.pass, fix = r.fix, reason = r.reason;
      if (r.byEdition) {
        var e = r.byEdition[state.edition];
        cur = e.current_value; pass = e.pass; fix = e.fix; reason = e.reason;
      }
      return { setting: r.setting, failing_level: r.failing_level, in_effect: r.in_effect || "yes",
               current_value: cur, requirement: r.requirement, fix: fix, reason: reason, pass: pass };
    });
    var fails = rows.filter(function (r) { return !r.pass; }).length;

    var html = panelHead("Getting started",
      "Checks that KernelIQ can see what it needs. Nothing here changes your database.", "Open item");
    html += '<p class="note">This screen is not one of the three Phase 1 screens in the requirements. ' +
      "Whether it ships is an Open item. There is no setup wizard.</p>";
    html += '<p class="summary"><strong>' + (rows.length - fails) + " of " + rows.length + " checks pass.</strong> " +
      (fails ? fails + " need a fix." : "Nothing to fix.") + " " + tag("Illustrative") + "</p>";
    html += '<p class="source">Source: view ' + caption("kerneliq_check_settings") + "</p>";
    html += '<ul class="list">';
    rows.forEach(function (r) {
      html += '<li class="card check' + (r.pass ? "" : " check--fail") + '">' +
        '<div class="check__head"><h3 class="mono">' + esc(r.setting) + "</h3>" +
        (r.pass ? '<span class="state state--pass"><span aria-hidden="true">&#10003;</span> Pass</span>'
                : '<span class="state state--fail"><span aria-hidden="true">&#10005;</span> Fail</span>') + "</div>" +
        '<dl class="fields">' +
        field("Requirement", r.requirement, "requirement") +
        field("Current value", r.current_value, "current_value") +
        field("Failing level", r.failing_level, "failing_level") +
        field("In effect", r.in_effect, "in_effect") +
        "</dl>" +
        '<p class="line"><span class="lbl">Fix</span> <span class="code">' + esc(r.fix) + "</span>" + caption("fix") + "</p>" +
        '<p class="line"><span class="lbl">Reason</span> ' + esc(r.reason) + caption("reason") + "</p>" +
        "</li>";
    });
    html += "</ul>";
    return html;
  }

  /* ---------- Needs attention ---------- */

  function areaOpenItems() {
    return state.items.filter(function (i) { return i.state === "open" && visibleInEdition(i); })
      .sort(function (a, b) { return a.rank - b.rank; });
  }

  function renderRec(item, position) {
    var ap = approveState(item);
    var id = "rec-" + item.id;
    var html = '<li class="card rec" id="' + id + '" data-id="' + item.id + '">' +
      '<div class="rec__meta"><span class="rank">#' + position + "</span>" + tag(AREA_NAMES[item.area]) + "</div>" +
      '<h3 class="rec__what">' + esc(item.what) + "</h3>" +
      '<p class="line"><span class="lbl">Why</span> ' + esc(item.why) + "</p>" +
      '<p class="line"><span class="lbl">Expected gain</span> ' + esc(item.gain) + "</p>" +
      '<p class="line"><span class="lbl">Undo</span> One click in What KernelIQ did.</p>';

    if (item.workMemWarning) {
      html += '<p class="callout">' + esc(WORK_MEM_WARNING) + "</p>";
    }
    if (item.area === "plans") {
      html += '<p class="callout">' + esc(PIN_NOTE) + " Who can approve: superuser.</p>";
    }
    if (item.view) {
      html += '<p class="line"><span class="lbl">See</span> <a href="#" class="view-link" data-view="' + esc(item.view) +
        '">' + esc(item.view) + "</a> " + caption("view") + "</p>";
    }

    html += '<details class="more"><summary>Details and evidence</summary><div class="more__body">' +
      '<p class="line"><span class="lbl">Plans compared</span> ' + esc(item.evidence.plans) + "</p>" +
      '<p class="line"><span class="lbl">Tested</span> ' + esc(item.evidence.tested) + "</p>" +
      '<p class="line"><span class="lbl">Cost</span> ' + esc(item.evidence.cost) + "</p>" +
      '<dl class="fields">' + fieldList(item) + "</dl>" +
      '<p class="note note--tight">' + esc(LAG_NOTE) + " " + tag("Illustrative") + "</p>" +
      "</div></details>";

    html += '<div class="actions">' +
      '<button type="button" class="btn btn--primary" data-act="approve" data-id="' + item.id + '"' +
        (ap.disabled ? ' disabled aria-describedby="why-' + item.id + '"' : "") + ">Approve</button>" +
      '<button type="button" class="btn" data-act="dismiss" data-id="' + item.id + '">Dismiss</button>' +
      (ap.disabled ? '<p class="reason" id="why-' + item.id + '">' + esc(ap.reason) + "</p>" : "") +
      "</div></li>";
    return html;
  }

  function fieldList(item) {
    var f = item.fields, out = "";
    Object.keys(f).forEach(function (k) {
      var v = f[k];
      if (k === "estimated_size_in_bytes") { v = formatBytes(v) + " (" + v + " bytes)"; }
      if (k === "estimated_pct_cost_reduction" || k === "perf_drop_pct") { v = v + "%"; }
      if (v === "view") { return; }
      out += field(labelFor(k), v, k);
    });
    return out;
  }

  function labelFor(k) {
    return ({
      create_index_statement: "Statement", estimated_size_in_bytes: "Estimated size",
      estimated_pct_cost_reduction: "Estimated cost reduction", total_cost: "Total cost",
      queryid: "Query", planid: "Plan", pin_status: "Pin status", pinned_by: "Pinned by",
      pinned_at: "Pinned at", tuner_may_override: "Tuner may override",
      perf_drop_pct: "Performance drop", plan_execution_status: "Plan status"
    })[k] || k;
  }

  function renderDismissed() {
    var list = state.items.filter(function (i) { return i.state === "dismissed" && visibleInEdition(i); });
    var flagged = list.filter(function (i) { return i.relevantAgain; }).length;
    var html = '<section class="dismissed" aria-labelledby="dis-h">' +
      '<h2 class="h-sub" id="dis-h"><button type="button" class="disclosure" id="dis-toggle" aria-expanded="' +
      state.dismissedOpen + '" aria-controls="dis-body">Dismissed (' + list.length + ")" +
      (flagged ? ' <span class="marker">' + flagged + " relevant again</span>" : "") + "</button></h2>" +
      '<div id="dis-body"' + (state.dismissedOpen ? "" : " hidden") + ">";
    if (!list.length) {
      html += '<p class="empty">Nothing dismissed.</p>';
    } else {
      html += '<p class="note">Dismissed items are kept. There is no permanent delete, because that would remove part of the decision record. ' +
        "Items leave this list when you restore them, or by expiry. The expiry period is To confirm.</p><ul class=\"list\">";
      list.forEach(function (i) {
        html += '<li class="card rec rec--dismissed' + (i.relevantAgain ? " rec--flag" : "") + '" id="rec-' + i.id + '">' +
          '<div class="rec__meta">' + tag(AREA_NAMES[i.area]) +
          (i.relevantAgain ? tag("Relevant again", "mark") + tag("Proposal") : "") + "</div>" +
          '<h3 class="rec__what">' + esc(i.what) + "</h3>" +
          (i.relevantAgain ? '<p class="flagline">' + esc(i.relevantAgain) + " Gain at dismissal: " +
            esc(i.gainAtDismissal) + ". Gain now: " + esc(i.gain) + ".</p>" : "") +
          '<p class="line"><span class="lbl">Why</span> ' + esc(i.why) + "</p>" +
          (i.area === "plans" ? '<p class="callout">' + esc(PIN_NOTE) + "</p>" : "") +
          '<div class="actions"><button type="button" class="btn" data-act="restore" data-id="' + i.id +
          '">Restore</button></div></li>';
      });
      html += "</ul>";
    }
    html += "</div></section>";
    return html;
  }

  function renderAttention() {
    var open = areaOpenItems();
    var shown = open.filter(function (i) { return state.levels[i.area] > 0; });
    var held = {};
    open.forEach(function (i) {
      if (state.levels[i.area] === 0) { held[i.area] = (held[i.area] || 0) + 1; }
    });

    var html = panelHead("Needs attention",
      "Recommendations, most valuable first. KernelIQ sets the order. This screen only shows it.", "");
    html += '<p class="summary"><strong>' + shown.length + (shown.length === 1 ? " recommendation" : " recommendations") +
      "</strong> " + tag("Illustrative") + "</p>";
    html += '<p class="note">Approve applies the change where its action is enabled, and otherwise gives you the change to run. ' +
      "The three bounded actions are off by default. Whether they ship in Phase 1 is To confirm. " +
      "This wireframe assumes the action is enabled.</p>";

    Object.keys(held).forEach(function (a) {
      html += '<div class="card held"><p><strong>' + esc(AREA_NAMES[a]) + " is set to Observe.</strong> " +
        held[a] + (held[a] === 1 ? " recommendation is" : " recommendations are") + " held. Raise it to Advise to see " +
        (held[a] === 1 ? "it" : "them") + '.</p><button type="button" class="btn" data-act="raise" data-area="' + a +
        '">Set ' + esc(AREA_NAMES[a]) + " to Advise</button></div>";
    });

    if (state.edition === "18") {
      html += '<div class="card grey" aria-disabled="true"><p><strong>Plan pinning</strong></p>' +
        '<p class="reason reason--plain">Plan pinning needs PG 19.</p></div>';
    }

    if (!shown.length) {
      html += '<p class="empty"><strong>Nothing needs attention.</strong> ' +
        (Object.keys(held).length ? "Some recommendations are held. See above." : "KernelIQ will list new advice here.") + "</p>";
    } else {
      html += '<ol class="list">' + shown.map(function (i, n) { return renderRec(i, n + 1); }).join("") + "</ol>";
    }
    html += renderDismissed();
    return html;
  }

  /* ---------- What KernelIQ did ---------- */

  function renderDid() {
    var cat = { applied: "applied", undone: "applied", dismissed: "dismissals", restored: "dismissals" };
    var entries = state.log.filter(function (e) {
      return visibleInEdition(e) && (state.filter === "all" || cat[e.type] === state.filter);
    });
    var html = panelHead("What KernelIQ did",
      "Every change and decision, newest first. This is also the decision record.", "");
    html += '<div class="filters" role="group" aria-label="Filter the timeline">' +
      [["all", "All"], ["applied", "Applied changes"], ["dismissals", "Dismissals"]].map(function (f) {
        return '<button type="button" class="chip" data-filter="' + f[0] + '" aria-pressed="' + (state.filter === f[0]) + '">' + f[1] + "</button>";
      }).join("") + "</div>";
    html += '<p class="summary"><strong>' + entries.length + (entries.length === 1 ? " entry" : " entries") + "</strong> " + tag("Illustrative") + "</p>";
    html += '<ol class="list timeline">';
    if (!entries.length) { html += '<li class="empty">No entries for this filter.</li>'; }
    entries.forEach(function (e) {
      var item = state.items.filter(function (i) { return i.id === e.itemId; })[0];
      var canUndo = e.type === "applied" && !e.undone && item && item.state === "applied";
      var roleBlock = state.role === "readonly";
      var typeTag = { applied: "Applied", undone: "Undone", dismissed: "Dismissed", restored: "Restored" }[e.type];
      html += '<li class="card entry">' +
        '<div class="rec__meta"><time class="date">' + esc(e.date) + "</time>" + tag(typeTag, "plain") +
        (e.undone ? tag("Undone", "plain") : "") + "</div>" +
        '<h3 class="rec__what">' + esc(e.what) + "</h3>" +
        '<p class="line"><span class="lbl">Why</span> ' + esc(e.why) + "</p>" +
        '<p class="line"><span class="lbl">Approved by</span> ' + esc(e.who) + "</p>" +
        '<div class="actions">' +
        (e.type === "applied" ? '<button type="button" class="btn" data-act="undo" data-log="' + e.id + '"' +
          (canUndo && !roleBlock ? "" : " disabled") + ">Undo</button>" : "") +
        '<button type="button" class="btn btn--planned" disabled>Replay</button>' + tag("Planned") +
        (canUndo && roleBlock ? '<p class="reason">This role is read only, so Undo is off.</p>' : "") +
        "</div></li>";
    });
    html += "</ol>";
    html += '<p class="note">Replaying a decision is Planned. Undo returns the item to Needs attention. ' + esc(LAG_NOTE) + "</p>";
    return html;
  }

  /* ---------- Autonomy ---------- */

  function renderAutonomy() {
    var A = DATA.autonomy;
    var html = panelHead("Autonomy",
      "How much KernelIQ may do by itself, one setting per area. In Phase 1, Observe and Advise are active.", "");
    html += '<p class="note">You set the dial. KernelIQ can lower it after a failed change, and it says why here. ' +
      "Default positions are a Proposal.</p>";

    html += '<div class="list">';
    A.areas.forEach(function (area) {
      var cur = state.levels[area.key];
      var pinBlocked = area.key === "plans" && state.edition === "18";
      var lvl = A.levels[cur];
      var next = A.levels[cur + 1];
      html += '<fieldset class="card area"><legend class="area__name">' + esc(area.name) + ' <span class="muted">(' + esc(area.module) + " module)</span></legend>" +
        '<p class="area__current"><strong>Current level: ' + esc(lvl.name) + " (" + lvl.short + ")</strong>. Dial position: " + esc(lvl.dial) + ".</p>" +
        '<div class="journey" role="radiogroup" aria-label="' + esc(area.name) + ' autonomy">';
      A.levels.forEach(function (L) {
        var disabled = !L.active || pinBlocked;
        var done = L.key < cur, current = L.key === cur;
        html += '<label class="step' + (current ? " step--current" : "") + (done ? " step--done" : "") + (L.active ? "" : " step--planned") + '">' +
          '<input type="radio" name="lvl-' + area.key + '" value="' + L.key + '"' + (current ? " checked" : "") + (disabled ? " disabled" : "") + ">" +
          '<span class="step__dial">' + esc(L.dial) + "</span>" +
          '<span class="step__name">' + L.short + " " + esc(L.name) + "</span>" +
          (L.active ? (current ? '<span class="step__state">Current</span>' : "") : '<span class="step__state">Planned</span>') +
          (L.active ? "" : '<span class="step__note">' + esc(L.planned.replace("Planned. ", "")) + "</span>") +
          "</label>";
      });
      html += "</div>";
      if (pinBlocked) {
        html += '<p class="reason reason--plain">Plan pinning needs PG 19.</p>';
      } else if (next) {
        html += '<p class="line muted-line">Next level: ' + esc(next.name) + " (" + next.short + "). " + (next.active ? "Move it up when you are ready." : "Planned.") + "</p>";
      }
      if (area.defaultNote) { html += '<p class="line muted-line">' + esc(area.defaultNote) + " Proposal.</p>"; }
      html += "</fieldset>";
    });

    html += '<div class="card grey" aria-disabled="true"><div class="rec__meta"><strong>Fleet</strong>' + tag("Planned") + "</div>" +
      '<p class="line">Fleet level autonomy is named beyond 2027. It is not committed.</p></div>';
    html += "</div>";

    html += '<h2 class="h-sub">How close to autonomous</h2>' +
      '<p class="note">Indicators come from KernelIQ\'s own records. There is no invented score. All thresholds are To confirm. ' + esc(LAG_NOTE) + "</p>" +
      '<ul class="indicators">';
    html += '<li class="card ind"><h3>Autonomy position</h3><p class="line">Shown by the journey bar for each area above.</p>' + tag("Phase 1", "plain") + "</li>";
    A.indicators.forEach(function (ind) {
      var on = ind.phase === 1;
      html += '<li class="card ind' + (on ? "" : " grey") + '"' + (on ? "" : ' aria-disabled="true"') + "><h3>" + esc(ind.name) + "</h3>" +
        (on ? '<p class="big">' + esc(ind.value) + " " + tag("Illustrative") + "</p>" : "") +
        '<p class="line">' + esc(ind.detail) + "</p>" +
        (ind.toConfirm ? '<p class="line">' + esc(ind.toConfirm) + "</p>" : "") +
        (on ? tag("Phase 1", "plain") : tag("Planned") + tag("Phase 2", "plain")) + "</li>";
    });
    html += '<li class="card ind grey" aria-disabled="true"><h3>Ready to move up</h3><p class="line">Suggests raising one area by one level when accuracy and safety hold. You decide. The period is To confirm.</p>' +
      tag("Planned") + tag("Phase 2", "plain") + "</li></ul>";

    html += '<h2 class="h-sub">Agents</h2><div class="card grey" aria-disabled="true"><div class="rec__meta"><strong>Agents</strong>' + tag("Planned") + "</div>" +
      '<p class="line">An agent explains, drafts and requests. It never ranks, and it acts only through approval and the policy gate.</p>' +
      '<p class="line">Open item: whether Agents show in the Phase 1 product or in the wireframes only.</p></div>';

    html += '<h2 class="h-sub">Phasing</h2><ul class="phasing">' +
      "<li><strong>Phase 1.</strong> Feb 2027, with EPAS and PGE 19. Observe and Advise.</li>" +
      "<li><strong>Phase 2.</strong> Q2 to Q4 2027. Act with approval.</li>" +
      "<li><strong>Phase 3.</strong> 2028. Act within policy. " + tag("Proposal") + "</li></ul>";
    return html;
  }

  /* ---------- shared ---------- */

  function panelHead(title, sub, status) {
    var tags = status ? " " + tag(status) : "";
    return '<div class="panel__head"><h2 tabindex="-1">' + esc(title) + tags + "</h2><p class=\"sub\">" + esc(sub) + "</p></div>";
  }

  function render() {
    var map = { start: renderStart, attention: renderAttention, did: renderDid, autonomy: renderAutonomy };
    TABS.forEach(function (t) {
      var tabEl = document.getElementById("tab-" + t);
      var panel = document.getElementById("panel-" + t);
      var sel = t === state.tab;
      tabEl.setAttribute("aria-selected", sel);
      tabEl.tabIndex = sel ? 0 : -1;
      panel.hidden = !sel;
      if (sel) { panel.innerHTML = map[t](); }
    });
    if (focusAfter) {
      var el = document.querySelector(focusAfter);
      if (el) { el.focus(); }
      focusAfter = null;
    }
  }

  /* ---------- actions ---------- */

  function findItem(id) { return state.items.filter(function (i) { return i.id === id; })[0]; }

  function approve(id) {
    var item = findItem(id);
    if (!item || approveState(item).disabled) { return; }
    item.state = "applied";
    state.log.unshift({ id: nextId("log"), date: nowLabel(), type: "applied", itemId: id, edition: item.edition,
      what: "Applied: " + item.what, why: item.why, who: roleLabel() });
    announce("Approved. See it in What KernelIQ did, where you can undo it.");
    focusAfter = "#panel-attention h2";
  }

  function dismiss(id) {
    var item = findItem(id);
    item.state = "dismissed";
    item.gainAtDismissal = item.gain;
    item.relevantAgain = null;
    state.log.unshift({ id: nextId("log"), date: nowLabel(), type: "dismissed", itemId: id, edition: item.edition,
      what: "Dismissed: " + item.what, why: "Dismissed from Needs attention. You can restore it.", who: roleLabel() });
    announce("Dismissed. It is kept in the Dismissed section, and you can restore it.");
    state.dismissedOpen = true;
    focusAfter = "#panel-attention h2";
  }

  function restore(id) {
    var item = findItem(id);
    item.state = "open";
    item.relevantAgain = null;
    state.log.unshift({ id: nextId("log"), date: nowLabel(), type: "restored", itemId: id, edition: item.edition,
      what: "Restored to Needs attention: " + item.what, why: "Restored from the Dismissed section.", who: roleLabel() });
    announce("Restored to Needs attention.");
    focusAfter = "#panel-attention h2";
  }

  function undo(logId) {
    var entry = state.log.filter(function (e) { return e.id === logId; })[0];
    var item = findItem(entry.itemId);
    if (!item || state.role === "readonly") { return; }
    entry.undone = true;
    item.state = "open";
    state.log.unshift({ id: nextId("log"), date: nowLabel(), type: "undone", itemId: item.id, edition: item.edition,
      what: "Undone: " + item.what, why: "Returned to Needs attention.", who: roleLabel() });
    announce("Undone. The item is back in Needs attention.");
    focusAfter = "#panel-did h2";
  }

  function setLevel(area, level) {
    state.levels[area] = level;
    announce(AREA_NAMES[area] + " set to " + DATA.autonomy.levels[level].dial + ".");
  }

  /* ---------- events ---------- */

  function selectTab(t, focus) {
    state.tab = t;
    try { history.replaceState(null, "", window.location.pathname + window.location.search + "#" + t); }
    catch (err) { try { window.location.hash = t; } catch (err2) { /* ignore */ } }
    if (focus) { focusAfter = "#tab-" + t; }
    render();
  }

  document.addEventListener("click", function (ev) {
    var tabBtn = ev.target.closest("[data-tab]");
    if (tabBtn) { selectTab(tabBtn.getAttribute("data-tab")); return; }

    if (ev.target.closest("#reset")) {
      var keepTab = state.tab, ed = state.edition, ro = state.role;
      initState();
      state.tab = keepTab; state.edition = ed; state.role = ro;
      announce("Sample data reset.");
      render();
      return;
    }
    if (ev.target.closest("#dis-toggle")) { state.dismissedOpen = !state.dismissedOpen; focusAfter = "#dis-toggle"; render(); return; }
    if (ev.target.closest(".view-link")) { ev.preventDefault(); return; }

    var chip = ev.target.closest("[data-filter]");
    if (chip) { state.filter = chip.getAttribute("data-filter"); focusAfter = '[data-filter="' + state.filter + '"]'; render(); return; }

    var b = ev.target.closest("[data-act]");
    if (!b || b.disabled) { return; }
    var act = b.getAttribute("data-act");
    if (act === "approve") { approve(b.getAttribute("data-id")); }
    if (act === "dismiss") { dismiss(b.getAttribute("data-id")); }
    if (act === "restore") { restore(b.getAttribute("data-id")); }
    if (act === "undo") { undo(b.getAttribute("data-log")); }
    if (act === "raise") { setLevel(b.getAttribute("data-area"), 1); focusAfter = "#panel-attention h2"; }
    render();
  });

  document.addEventListener("change", function (ev) {
    var t = ev.target;
    if (t.name === "edition") { state.edition = t.value; render(); }
    if (t.name === "role") { state.role = t.value; render(); }
    if (t.name && t.name.indexOf("lvl-") === 0) {
      setLevel(t.name.replace("lvl-", ""), parseInt(t.value, 10));
      focusAfter = 'input[name="' + t.name + '"]:checked';
      render();
    }
  });

  document.querySelector(".tabs").addEventListener("keydown", function (ev) {
    var i = TABS.indexOf(state.tab);
    if (ev.key === "ArrowRight") { i = (i + 1) % TABS.length; }
    else if (ev.key === "ArrowLeft") { i = (i + TABS.length - 1) % TABS.length; }
    else if (ev.key === "Home") { i = 0; }
    else if (ev.key === "End") { i = TABS.length - 1; }
    else { return; }
    ev.preventDefault();
    selectTab(TABS[i], true);
  });

  initState();
  document.querySelector('input[name="edition"][value="' + state.edition + '"]').checked = true;
  document.querySelector('input[name="role"][value="' + state.role + '"]').checked = true;
  render();
})();
