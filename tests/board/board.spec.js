// Behaviour tests for board.html, run in a real (headless) browser against the
// in-memory db in mock-db.js. Results are written as JSON into
// <pre id="test-results"> for scripts/test-board.mjs to read.
(async function () {
  "use strict";
  var results = [];
  var tick = function (ms) { return new Promise(function (r) { setTimeout(r, ms == null ? 30 : ms); }); };
  function eq(actual, expected, what) {
    var a = JSON.stringify(actual), e = JSON.stringify(expected);
    if (a !== e) throw new Error((what ? what + ": " : "") + "expected " + e + ", got " + a);
  }
  function ok(cond, what) { if (!cond) throw new Error(what || "assertion failed"); }
  async function test(name, fn) {
    try { window.__reset(); await tick(); await fn(); results.push({ name: name, ok: true }); }
    catch (e) { results.push({ name: name, ok: false, error: String((e && e.message) || e) }); }
  }
  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  function lane(col) { return $$('[data-list="' + col + '"] .card .name').map(function (n) { return n.textContent; }); }
  function card(id) { return $('.card[data-id="' + id + '"]'); }
  function key(el, k, opts) { el.dispatchEvent(new KeyboardEvent("keydown", Object.assign({ key: k, bubbles: true, cancelable: true }, opts || {}))); }
  function search(q) { var s = $("#searchInput"); s.value = q; s.dispatchEvent(new Event("input")); }
  async function openMover(id) { var b = $(".movebtn", card(id)); if (b.getAttribute("aria-expanded") !== "true") b.click(); await tick(); }
  async function closeMover(id) { var c = card(id); var b = c && $(".movebtn", c); if (b && b.getAttribute("aria-expanded") === "true") b.click(); await tick(); }

  await tick(150); // first load

  // ---- rendering and safety ----
  await test("renders lanes in order and the archive", async function () {
    eq(lane("urgent"), ["Alpha task", "Delta urgent", "Echo urgent"], "urgent");
    eq(lane("important"), ["Beta task"], "important");
    eq($$(".arc-item .nm").map(function (n) { return n.textContent; }), ["Gamma done", "Zeta old done"], "archive (newest first)");
  });
  await test("javascript: links are never rendered as links", async function () {
    eq($$(".linkchip", card("1")).length, 0, "link chips on card 1");
    ok(!$$("a").some(function (a) { return /^\s*javascript:/i.test(a.getAttribute("href") || ""); }), "a javascript: href exists");
  });
  await test("a malformed %-encoded link does not break rendering", async function () {
    var chip = $(".linkchip", card("2"));
    ok(chip, "card 2 has its link chip");
    eq(chip.textContent, "%E0%A4");
  });
  await test("an invalid card color is ignored", async function () {
    var st = card("4").getAttribute("style") || "";
    ok(st.indexOf("url(") < 0 && st.indexOf("red;") < 0, "style was: " + st);
  });
  await test("oversized card text written through the API renders clipped", async function () {
    var big = new Array(6000).join("x");
    var subs = []; for (var i = 0; i < 150; i++) subs.push({ text: "sub " + big, done: false });
    window.__remote("items/5", { name: big, notes: big, result: big, subtasks: subs }); await tick(60);
    var c = card("5");
    ok(c, "card 5 still renders");
    eq($(".name", c).textContent.length, 200, "name clipped to 200");
    eq($(".why", c).textContent.length, 2000, "notes clipped to 2000");
    eq($$(".ck-row", c).length, 100, "subtasks capped at 100");
    eq($(".ck-row .ck-t", c).textContent.length, 200, "subtask text clipped to 200");
    var cms = []; for (var j = 0; j < 150; j++) cms.push({ by: "nobody", at: 12, text: "c" + j + " " + big });
    window.__remote("items/5", { comments: cms }); await tick(60);
    $(".cmtbtn", card("5")).click(); await tick();
    eq($$(".cm", card("5")).length, 100, "comments capped at 100 (newest kept)");
    ok(/^c50 /.test($(".cm .cm-t", card("5")).textContent), "the oldest 50 were dropped: " + $(".cm .cm-t", card("5")).textContent.slice(0, 12));
    eq($(".cm .cm-t", card("5")).textContent.length, 1000, "comment text clipped to 1000");
    eq($(".cm .cm-h b", card("5")).textContent, "Someone", "an invalid author id shows as Someone");
  });
  await test("a card with malformed dates, numbers or an odd id does not stop the board drawing", async function () {
    var errs = [], onErr = function (e) { errs.push(String(e && e.message)); };
    window.addEventListener("error", onErr);
    try {
      window.__remote("items/3", { name: "Gamma renamed", finishedAt: 20261103, addedAt: 7 });
      window.__remote("items/xa", { name: "No number A", priority: "nice", status: "todo", order: 8, addedAt: 7 });
      window.__remote("items/xb", { name: "No number B", priority: "nice", status: "todo", order: 9, addedAt: 8, value: 1e9 });
      await tick(250);
      ok($$(".arc-item .nm").some(function (n) { return n.textContent === "Gamma renamed"; }), "the archive redrew");
      ok(window.__doc("items/xa").num > 0 && window.__doc("items/xb").num > 0, "both new cards were numbered");
      ok($('[aria-label="Value 5 of 5"]', card("xb")), "an out-of-range value is clamped to 5");
      window.__remote('items/we"ird', { name: "Odd id", priority: "nice", status: "todo", order: 10, addedAt: "2026-11-06" });
      await tick(250);
      var odd = $$(".card").filter(function (c) { return c.dataset.id === 'we"ird'; })[0];
      ok(odd, "the odd-id card renders");
      $(".cmtbtn", odd).click(); await tick();
      ok($(".thread", $$(".card").filter(function (c) { return c.dataset.id === 'we"ird'; })[0]), "its comment thread opens");
      $(".cmtbtn", $$(".card").filter(function (c) { return c.dataset.id === 'we"ird'; })[0]).click(); await tick();
      eq(errs, [], "uncaught errors");
    } finally { window.removeEventListener("error", onErr); }
  });
  await test("saving a javascript: link is refused", async function () {
    $(".linkbtn", card("1")).click(); await tick();
    var box = $(".linkedit", card("1")); var inp = $("input", box);
    inp.value = "javascript:alert(1)"; $(".le-btn.primary", box).click(); await tick();
    ok(!$(".le-err", box).hidden, "error message shown");
    eq(window.__writes.filter(function (w) { return w[2] && "link" in w[2]; }).length, 0, "link writes");
  });

  // ---- moving without dragging ----
  await test("Move row: Down reorders the lane and saves only what changed", async function () {
    await openMover("1");
    $('[data-act="down"]', card("1")).click(); await tick();
    eq(lane("urgent"), ["Delta urgent", "Alpha task", "Echo urgent"]);
    var w = window.__writes.map(function (x) { return x[1] + ":" + JSON.stringify(x[2]); }).sort();
    eq(w, ['items/1:{"order":2}', 'items/4:{"order":1}'], "writes");
    eq(document.activeElement && document.activeElement.dataset.act, "down", "focus kept on Down");
    await closeMover("1");
  });
  await test("Alt+ArrowDown / Alt+ArrowUp move the focused card", async function () {
    var b = $(".movebtn", card("1")); b.focus();
    key(b, "ArrowDown", { altKey: true }); await tick();
    eq(lane("urgent"), ["Delta urgent", "Alpha task", "Echo urgent"], "after Alt+Down");
    key(document.activeElement, "ArrowUp", { altKey: true }); await tick();
    eq(lane("urgent"), ["Alpha task", "Delta urgent", "Echo urgent"], "after Alt+Up");
    ok(/Moved “Alpha task” to position 1 of 3 in Urgent/.test($("#liveRegion").textContent), "announced: " + $("#liveRegion").textContent);
  });
  await test("Move row: moving to another lane", async function () {
    await openMover("1");
    $('[data-act="lane-important"]', card("1")).click(); await tick();
    eq(lane("urgent"), ["Delta urgent", "Echo urgent"], "urgent");
    eq(lane("important"), ["Beta task", "Alpha task"], "important");
    await closeMover("1");
  });
  await test("moving is disabled while a filter is on", async function () {
    await openMover("1");
    search("alpha"); await tick();
    ok($$(".mover .mv", card("1")).every(function (b) { return b.disabled; }), "all move buttons disabled");
    ok($(".mv-note", card("1")), "explains why");
    search(""); await tick(); await closeMover("1");
  });

  // ---- edits, remote updates, drag ----
  await test("a remote update waits while a card field is being edited", async function () {
    var why = $(".why", card("1")); why.focus(); why.textContent = "half-typed";
    window.__remote("items/2", { name: "Beta renamed" }); await tick();
    eq($(".name", card("2")).textContent, "Beta task", "deferred while editing");
    eq($(".why", card("1")).textContent, "half-typed", "typing kept");
    why.blur(); await tick(100);
    eq($(".name", card("2")).textContent, "Beta renamed", "applied after editing");
    ok(window.__writes.some(function (w) { return w[1] === "items/1" && w[2] && w[2].notes === "half-typed"; }), "note saved");
  });
  await test("keyboard focus survives a remote update", async function () {
    var b = $(".colorbtn", card("5")); b.focus();
    window.__remote("items/2", { name: "Beta again" }); await tick();
    ok(document.activeElement && document.activeElement.classList.contains("colorbtn") && document.activeElement.closest(".card").dataset.id === "5", "focus moved to " + (document.activeElement && document.activeElement.className));
  });
  await test("a snapshot arriving mid-drag is applied on drop", async function () {
    var c1 = card("1");
    c1.dispatchEvent(new DragEvent("dragstart", { bubbles: true, dataTransfer: new DataTransfer() }));
    window.__remote("items/2", { status: "doing", name: "Beta during drag" }); await tick();
    var imp = $('[data-list="important"]'); imp.insertBefore(c1, imp.firstChild);
    c1.dispatchEvent(new DragEvent("dragend", { bubbles: true })); await tick();
    eq($(".name", card("2")).textContent, "Beta during drag", "queued update applied");
    eq(lane("important")[0], "Alpha task", "drop position kept");
  });

  // ---- archive, adders, controls ----
  await test("deleting from the archive is immediate, and Undo puts the card back", async function () {
    $("#archive").open = true;
    $(".arc-item .iconbtn.danger").click(); await tick();
    eq($$(".arc-item").length, 1, "gone at once");
    eq(window.__writes, [["delete", "items/3"]], "the doc is deleted right away");
    var toast = $("#toast");
    ok(!toast.hidden && /Deleted “Gamma done”/.test(toast.textContent), "toast: " + toast.textContent);
    eq(document.activeElement && document.activeElement.className, "tundo", "focus lands on Undo");
    $(".tundo", toast).click(); await tick();
    eq($$(".arc-item").length, 2, "restored");
    ok(toast.hidden, "toast closed");
    var back = window.__writes.filter(function (w) { return w[0] === "set" && w[1] === "items/3"; })[0];
    ok(back && back[2].name === "Gamma done" && back[2].status === "done" && back[2].finishedAt === "2026-11-03", "written back as it was: " + JSON.stringify(back && back[2]));
    eq($$(".arc-item .nm").map(function (n) { return n.textContent; }), ["Gamma done", "Zeta old done"], "archive order kept");
  });
  await test("deletes stack into one toast, which goes away when the Undo window ends", async function () {
    $(".iconbtn.danger", card("5")).click(); await tick();
    ok(!card("5"), "card 5 gone");
    $(".iconbtn.danger", card("4")).click(); await tick();
    var toast = $("#toast");
    ok(/Deleted 2 cards/.test(toast.textContent), "stacked: " + toast.textContent);
    eq(window.__writes, [["delete", "items/5"], ["delete", "items/4"]], "two deletes, nothing else");
    await tick(window.__undoMs + 150);
    ok(toast.hidden, "toast gone after the window");
    eq(lane("urgent"), ["Alpha task"], "cards stay deleted");
    eq(window.__writes.length, 2, "no further writes");
  });
  await test("Undo after stacked deletes restores every card, and Escape dismisses the toast", async function () {
    $(".iconbtn.danger", card("5")).click(); await tick();
    $(".iconbtn.danger", card("4")).click(); await tick();
    $(".tundo", $("#toast")).click(); await tick();
    eq(lane("urgent"), ["Alpha task", "Delta urgent", "Echo urgent"], "both back in place");
    eq(window.__writes.filter(function (w) { return w[0] === "set"; }).map(function (w) { return w[1]; }).sort(), ["items/4", "items/5"], "both written back");
    $(".iconbtn.danger", card("5")).click(); await tick();
    key(document.activeElement, "Escape");
    ok($("#toast").hidden, "Escape on the toast dismisses it");
    ok(!card("5"), "the delete stands");
  });
  await test("the + by a lane name opens a box that adds cards", async function () {
    $('[data-add-open="nice"]').click(); await tick();
    var inp = $('[data-add="nice"]'); ok(!inp.parentElement.hidden, "input open");
    inp.value = "From the plus"; key(inp, "Enter"); await tick();
    eq(lane("nice"), ["From the plus"]);
    ok(!inp.parentElement.hidden, "stays open for the next card");
    key(inp, "Escape"); await tick();
    ok(inp.parentElement.hidden, "Esc closes it");
  });
  await test("N opens the composer in the focused lane, Esc closes it", async function () {
    // focus on a card in Important: N opens that lane's composer
    var b = $(".movebtn", card("2")); b.focus();
    key(b, "n"); await tick();
    var imp = $('[data-add="important"]');
    ok(!imp.parentElement.hidden, "Important composer open");
    eq(document.activeElement, imp, "input focused");
    ok($('[data-add="urgent"]').parentElement.hidden, "other lanes untouched");
    // typing n inside the composer is just text
    key(imp, "n"); await tick();
    ok($('[data-add="nice"]').parentElement.hidden && $('[data-add="urgent"]').parentElement.hidden, "n in a field opens nothing");
    imp.value = "Typed in"; key(imp, "Enter"); await tick();
    ok(lane("important").indexOf("Typed in") >= 0, "card added");
    key(imp, "Escape"); await tick();
    ok(imp.parentElement.hidden, "Esc closes it");
    eq(document.activeElement, $('[data-add-open="important"]'), "focus returns to the +");
    // focus outside the board: N reopens the lane used last
    document.body.focus(); $("#searchInput").blur();
    key(document.body, "N"); await tick();
    ok(!imp.parentElement.hidden, "last lane reopened from the page body");
    key(imp, "Escape"); await tick();
    // modifiers and the search box leave it alone
    key(document.body, "n", { ctrlKey: true }); await tick();
    ok(imp.parentElement.hidden, "Ctrl+N ignored");
    var s = $("#searchInput"); s.focus(); key(s, "n"); await tick();
    ok(imp.parentElement.hidden && $('[data-add="urgent"]').parentElement.hidden, "n in the search box ignored");
    s.blur();
    // cleanup: remove the card the test added
    var added = $$(".card").filter(function (c) { return $(".name", c).textContent === "Typed in"; })[0];
    if (added) { $(".iconbtn.danger", added).click(); await tick(); await new Promise(function (r) { setTimeout(r, 400); }); }
  });
  await test("? Help on the title row opens a guide; Esc closes it and gives focus back", async function () {
    var b = $("#helpBtn"); ok(b && b.closest(".titlerow"), "help button sits on the title row");
    b.click(); await tick();
    var ov = $(".help-overlay"); ok(ov, "panel open"); eq(ov.getAttribute("role"), "dialog", "a dialog");
    ok(/Work on this/.test(ov.textContent) && /save to backlog/.test(ov.textContent) && /Undo/.test(ov.textContent), "covers cards, chat and tidying");
    eq(document.activeElement, $(".help-overlay .exp-btn"), "Close is focused");
    key(document.activeElement, "n"); await tick();
    ok($('[data-add="urgent"]').parentElement.hidden && $('[data-add="important"]').parentElement.hidden, "N does nothing while help is open");
    key(document.activeElement, "Escape"); await tick();
    ok(!$(".help-overlay"), "Esc closes it"); eq(document.activeElement, b, "focus back on ? Help");
    // still there with the controls collapsed
    $("#controlsToggle").click(); await tick();
    ok($("#helpBtn").offsetParent !== null, "visible when the controls are hidden");
    $("#controlsToggle").click(); await tick();
    ok(!$(".wrap").classList.contains("compact"), "controls restored");
  });
  await test("controls collapse, remember the choice, and flag active filters", async function () {
    var t = $("#controlsToggle");
    t.click(); await tick();
    ok($(".wrap").classList.contains("compact"), "collapsed");
    var stored = null; try { stored = localStorage.getItem("backlog.controlsCollapsed"); } catch (e) { stored = "unavailable"; }
    ok(stored === "1" || stored === "unavailable", "stored: " + stored);
    t.click(); search("alpha"); t.click(); await tick();
    ok(/filters on/.test(t.textContent), "label: " + t.textContent);
    t.click(); search(""); await tick();
    ok(!$(".wrap").classList.contains("compact"), "expanded again");
  });

  // ---- due dates ----
  await test("an overdue card shows a red chip and counts in the Overdue stat", async function () {
    var chip = $(".duechip", card("1"));
    ok(chip && chip.classList.contains("over"), "overdue chip on card 1");
    ok(/^Overdue \d+d$/.test(chip.textContent), "chip text: " + chip.textContent);
    var far = $(".duechip", card("2"));
    ok(far && !far.classList.contains("over") && !far.classList.contains("soon") && /^Due /.test(far.textContent), "future chip: " + (far && far.className + " " + far.textContent));
    var tile = $$(".stat").filter(function (s) { return /Overdue/i.test(s.textContent); })[0];
    ok(tile, "Overdue tile exists");
    eq($(".statn", tile).textContent, "1", "overdue count");
    ok($(".statn", tile).classList.contains("warn"), "overdue tile warns");
  });
  await test("setting and removing a due date", async function () {
    $(".dueadd", card("4")).click(); await tick();
    var box = $(".dueedit", card("4")); var inp = $("input", box);
    inp.value = "2030-05-06"; $("button.primary", box).click(); await tick();
    ok(window.__writes.some(function (w) { return w[1] === "items/4" && w[2] && w[2].due === "2030-05-06"; }), "due saved");
    ok($(".duechip", card("4")), "chip shown after saving");
    $(".duechip", card("1")).click(); await tick();
    var rm = $$(".dueedit button", card("1")).filter(function (b) { return b.textContent === "Remove"; })[0];
    ok(rm, "Remove button for an existing due date"); rm.click(); await tick();
    ok(window.__writes.some(function (w) { return w[1] === "items/1" && w[2] && w[2].due === ""; }), "due removed");
    ok($(".dueadd", card("1")), "back to the set-date button");
  });
  await test("an impossible due date from the db is ignored", async function () {
    window.__remote("items/5", { due: "2026-02-31" }); await tick();
    ok(!$(".duechip", card("5")) && $(".dueadd", card("5")), "no chip for 2026-02-31");
  });

  // ---- remembered view, archive cleanup ----
  await test("search, filters and sort are remembered in this browser", async function () {
    var stored = function () { try { return JSON.parse(localStorage.getItem("backlog.view") || "null"); } catch (e) { return "unavailable"; } };
    if (stored() === "unavailable") return; // storage blocked: nothing to remember
    $('#effortFilter .fchip[data-effort="S"]').click(); $("#sortToggle").click(); search("alp"); await tick();
    var v = stored();
    eq([v.efforts, v.sort, v.q], [["S"], "score", "alp"], "saved view");
    $("#clearFilters").click(); $("#sortToggle").click(); await tick();
    v = stored();
    eq([v.efforts, v.statuses, v.sort, v.q], [[], [], "manual", ""], "cleared view");
  });
  await test("the archive offers to remove cards done more than 30 days ago", async function () {
    // one archived card finished today, whatever day the suite runs on; the other is long past
    window.__remote("items/3", { finishedAt: new Date().toISOString().slice(0, 10) }); await tick(60);
    $("#archive").open = true;
    var tools = $("#arcTools");
    ok(!tools.hidden, "tools shown");
    var b = $(".arc-clean", tools); ok(b && /Remove 1 card done more than 30 days ago/.test(b.textContent), "button: " + (b && b.textContent));
    b.click(); await tick();
    eq(window.__writes.length, 0, "nothing deleted before confirming");
    $(".arc-keep", tools).click(); await tick();
    ok($(".arc-clean", tools), "Keep goes back");
    $(".arc-clean", tools).click(); await tick(); $("button.yes", tools).click(); await tick();
    eq(window.__writes, [["delete", "items/6"]], "only the old card");
    eq($$(".arc-item .nm").map(function (n) { return n.textContent; }), ["Gamma done"], "recent one kept");
    ok(tools.hidden, "tools hide when nothing qualifies");
  });

  // ---- themes ----
  var rootVar = function (t) { return document.documentElement.style.getPropertyValue("--" + t).trim(); };
  async function openTheme() { var m = $("#themeMenu"); if (m.hidden) $("#themeBtn").click(); await tick(); return m; }
  async function pick(sel) { var m = await openTheme(); $(sel, m).click(); await tick(); }
  async function themeReset() { await pick('[data-palette="warm"]'); await pick('[data-mode="auto"]'); $("#themeBtn").click(); await tick(); }

  await test("the theme menu lists six palettes, Warm by default", async function () {
    var m = await openTheme();
    eq($$(".th-opt", m).map(function (b) { return b.dataset.palette; }), ["warm", "ocean", "forest", "grape", "mono", "contrast"]);
    eq($('[aria-checked="true"]', m).dataset.palette, "warm", "checked");
    eq(rootVar("accent"), "", "Warm uses the stylesheet's own colors");
    eq($('[data-mode="auto"]', m).getAttribute("aria-pressed"), "true", "mode");
    $("#themeBtn").click(); await tick();
  });
  await test("picking a palette recolors the board and saves it on the board", async function () {
    await pick('[data-palette="ocean"]');
    var dark = matchMedia("(prefers-color-scheme: dark)").matches;
    eq(rootVar("accent"), dark ? "#5cc3f0" : "#0b6690", "ocean accent");
    eq(rootVar("urgent"), dark ? "#f28f80" : "#c8402f", "ocean urgent");
    var w = window.__writes.filter(function (x) { return x[1] === "meta/theme"; });
    eq(w.length, 1, "one write"); eq([w[0][0], w[0][2].palette, w[0][2].mode], ["set", "ocean", "auto"]);
    var cached = null; try { cached = JSON.parse(localStorage.getItem("backlog.theme")); } catch (e) { cached = "unavailable"; }
    ok(cached === "unavailable" || (cached && cached.palette === "ocean"), "cached: " + JSON.stringify(cached));
    eq($('#themeMenu [aria-checked="true"]').dataset.palette, "ocean", "menu shows the choice");
    await themeReset();
  });
  await test("Light and Dark override the system; Auto follows it", async function () {
    await pick('[data-palette="forest"]');
    await pick('[data-mode="dark"]');
    var root = document.documentElement;
    ok(root.classList.contains("mode-dark") && !root.classList.contains("mode-light"), "dark class");
    eq(rootVar("accent"), "#86cf88", "forest dark accent");
    eq(getComputedStyle(root).getPropertyValue("--bg").trim(), "#181715", "dark background");
    await pick('[data-mode="light"]');
    ok(root.classList.contains("mode-light") && !root.classList.contains("mode-dark"), "light class");
    eq(rootVar("accent"), "#2e6b30", "forest light accent");
    eq(getComputedStyle(root).getPropertyValue("--bg").trim(), "#f6f4ee", "light background");
    await pick('[data-mode="auto"]');
    ok(!root.classList.contains("mode-light") && !root.classList.contains("mode-dark"), "no override on Auto");
    await themeReset();
  });
  await test("a theme chosen on another device is applied; a bad one is ignored", async function () {
    window.__remote("meta/theme", { palette: "grape", mode: "light" }); await tick();
    eq(rootVar("accent"), "#7339ad", "grape light accent");
    ok(document.documentElement.classList.contains("mode-light"), "light mode from the board");
    window.__remote("meta/theme", { palette: "neon<script>", mode: "sideways" }); await tick();
    eq(rootVar("accent"), "", "unknown palette falls back to Warm");
    ok(!document.documentElement.classList.contains("mode-light"), "unknown mode falls back to Auto");
    await themeReset();
  });
  await test("text on Urgent buttons uses the palette's own readable color", async function () {
    await pick('[data-palette="mono"]'); await pick('[data-mode="dark"]'); $("#themeBtn").click(); await tick();
    $("#archive").open = true;
    $(".arc-clean", $("#arcTools")).click(); await tick();
    var yes = $("#arcTools button.yes");
    eq(getComputedStyle(yes).color, "rgb(17, 17, 17)", "dark text on Mono's light urgent");
    $(".arc-keep", $("#arcTools")).click(); await tick();
    await themeReset();
  });

  // ---- custom background / card colors ----
  async function setColor(key, hex) {
    var m = await openTheme(); var inp = $('input[data-custom="' + key + '"]', m);
    inp.value = hex; inp.dispatchEvent(new Event("input")); inp.dispatchEvent(new Event("change")); await tick();
  }
  async function resetColor(key) {
    var m = await openTheme(); var b = $('input[data-custom="' + key + '"]', m).parentElement.querySelector(".th-reset");
    if (!b.disabled) { b.click(); await tick(); }
  }
  await test("a custom background recolors the page and lane panels, saved per mode", async function () {
    await pick('[data-mode="dark"]');
    await setColor("bg", "#0d1b2a");
    eq(rootVar("bg"), "#0d1b2a", "page background");
    ok(/color-mix\(in srgb, #0d1b2a/.test(rootVar("surface-2")), "lane panels shaded from it: " + rootVar("surface-2"));
    ok(/color-mix\(in srgb, #0d1b2a/.test(rootVar("surface")), "tiles, inputs and menus follow it: " + rootVar("surface"));
    var cardSwatch = $('#themeMenu input[data-custom="card"]').value;
    ok(/^#[0-9a-f]{6}$/.test(cardSwatch) && cardSwatch !== "#201c16", "Cards swatch shows the painted color, not the old brown: " + cardSwatch);
    var w = window.__writes.filter(function (x) { return x[1] === "meta/theme"; }).pop();
    eq(w[2].custom, { light: {}, dark: { bg: "#0d1b2a" } }, "saved for dark mode only");
    eq(getComputedStyle(document.body).backgroundColor, "rgb(13, 27, 42)", "body painted");
    await pick('[data-mode="light"]');
    eq(rootVar("bg"), "", "light mode keeps its own background");
    await pick('[data-mode="dark"]'); await resetColor("bg");
    eq(rootVar("bg"), "", "Reset removes it");
    await themeReset();
  });
  await test("a custom card color recolors every card", async function () {
    await pick('[data-mode="light"]');
    await setColor("card", "#fff7d6");
    eq(rootVar("card"), "#fff7d6", "card token");
    var bg = getComputedStyle(card("4")).backgroundColor;
    ok(bg !== "" && bg !== "rgba(0, 0, 0, 0)", "card painted: " + bg);
    var arc = getComputedStyle($(".arc-item")).backgroundColor;
    eq(arc, "rgb(255, 247, 214)", "archive cards use it too");
    await resetColor("card");
    eq(rootVar("card"), "", "Reset removes it");
    await themeReset();
  });
  await test("a hard-to-read custom color shows a warning", async function () {
    await pick('[data-mode="dark"]');
    var m = await openTheme(); var inp = $('input[data-custom="bg"]', m);
    inp.value = "#f4f4f4"; inp.dispatchEvent(new Event("input")); await tick();
    var warn = inp.parentElement.nextElementSibling;
    ok(warn.classList.contains("th-warn") && !warn.hidden, "warning shown");
    ok(/hard to read/.test(warn.textContent), "says why: " + warn.textContent);
    inp.value = "#101820"; inp.dispatchEvent(new Event("input")); await tick();
    ok(warn.hidden, "dark color: no warning");
    inp.dispatchEvent(new Event("change")); await tick();
    await resetColor("bg"); await themeReset();
  });
  await test("custom colors from the board are applied; invalid ones are ignored", async function () {
    window.__remote("meta/theme", { palette: "warm", mode: "light", custom: { light: { bg: "#eef4ff", card: "url(x)" }, dark: { bg: "red" } } }); await tick();
    eq(rootVar("bg"), "#eef4ff", "valid bg applied");
    eq(rootVar("card"), "", "invalid card ignored");
    window.__remote("meta/theme", { palette: "warm", mode: "auto", custom: null }); await tick();
    eq(rootVar("bg"), "", "cleared");
    await themeReset();
  });

  // ---- team boards ----
  var P = window.__people;
  function teamCard(id, name, extra) {
    window.__remote("items/" + id, Object.assign({ name: name, priority: "nice", value: 3, effort: "M", notes: "", status: "todo", order: 9, addedAt: "2026-11-06" }, extra || {}));
  }
  await test("the board saves the viewer's id privately so Claude can attribute cards", async function () {
    ok(window.__allWrites.some(function (w) { return w[0] === "set" && w[1] === "data/users/" + P.me + "/whoami" && w[2].id === P.me; }), "whoami written");
  });
  await test("a solo board shows no team controls", async function () {
    eq($$(".assignadd, .assignchip, .byline").length, 0, "no people controls");
    ok($("#mineFilter").hidden, "Mine filter hidden");
  });
  await test("a teammate's card shows who added it and turns on team controls", async function () {
    teamCard("7", "Ana's task", { createdBy: P.ana }); await tick(60);
    var by = $(".byline", card("7"));
    ok(by && by.textContent === "by Ana Lee", "byline: " + (by && by.textContent));
    ok($(".assignadd", card("1")), "assign button on every card");
    ok(!$("#mineFilter").hidden, "Mine filter shown");
    eq($$(".byline", card("1")).length, 0, "no byline on my own cards");
  });
  await test("assigning a card to yourself, then to a teammate found by name", async function () {
    teamCard("7", "Ana's task", { createdBy: P.ana }); await tick(60);
    $(".assignadd", card("7")).click(); await tick();
    var me = $$(".assignbox .as-list button", card("7")).filter(function (b) { return b.textContent === "Me"; })[0];
    ok(me, "Me option"); me.click(); await tick();
    ok(window.__writes.some(function (w) { return w[1] === "items/7" && w[2] && w[2].assignee === P.me; }), "assigned to me");
    var chip = $(".assignchip", card("7"));
    ok(chip && chip.classList.contains("mine") && chip.textContent === "You", "chip: " + (chip && chip.textContent));
    chip.click(); await tick();
    var inp = $(".assignbox input", card("7")); inp.value = "ben"; inp.dispatchEvent(new Event("input")); await tick();
    var ben = $$(".assignbox .as-list button", card("7")).filter(function (b) { return b.textContent === "Ben Ortiz"; })[0];
    ok(ben, "search found Ben"); ben.click(); await tick();
    ok(window.__writes.some(function (w) { return w[1] === "items/7" && w[2] && w[2].assignee === P.ben; }), "assigned to Ben");
    eq($(".assignchip", card("7")).textContent, "Ben Ortiz");
  });
  await test("Mine shows only cards assigned to you", async function () {
    teamCard("7", "Ana's task", { createdBy: P.ana, assignee: P.me });
    teamCard("8", "Ben's task", { createdBy: P.ana, assignee: P.ben }); await tick(60);
    $("#mineFilter").click(); await tick();
    eq($$(".card .name").map(function (n) { return n.textContent; }), ["Ana's task"], "only mine");
    $("#clearFilters").click(); await tick();
    ok(!$("#mineFilter").classList.contains("active"), "Clear filters turns Mine off");
  });
  await test("Work on this saves a private pick and assigns the card to you", async function () {
    $(".workbtn", card("2")).click(); await tick();
    ok(window.__writes.some(function (w) { return w[0] === "set" && w[1] === "data/users/" + P.me + "/handoff" && w[2].itemId === "2"; }), "personal pick");
    ok(!window.__writes.some(function (w) { return w[1] === "handoff/current"; }), "shared slot untouched");
    ok(window.__writes.some(function (w) { return w[1] === "items/2" && w[2] && w[2].assignee === P.me; }), "assigned to me");
    ok($(".pickedbadge", card("2")), "picked badge");
    $(".pickedbadge .clr", card("2")).click(); await tick();
    ok(window.__writes.some(function (w) { return w[0] === "delete" && w[1] === "data/users/" + P.me + "/handoff"; }), "Clear removes my pick");
  });
  await test("cards added on the board record who added them", async function () {
    $('[data-add-open="important"]').click(); await tick();
    var inp = $('[data-add="important"]'); inp.value = "Board-made card"; key(inp, "Enter"); await tick();
    var w = window.__writes.filter(function (x) { return x[0] === "set" && /^items\/b/.test(x[1]); })[0];
    ok(w && w[2].createdBy === P.me, "createdBy: " + (w && w[2].createdBy));
    key(inp, "Escape"); await tick();
  });
  await test("a board marked as a team board shows team controls from the start", async function () {
    window.__remote("meta/team", { enabled: true }); await tick();
    ok($(".assignadd", card("1")) && !$("#mineFilter").hidden, "team controls on");
    window.__remote("meta/team", { enabled: false }); await tick();
    eq($$(".assignadd").length, 0, "off again");
  });

  // ---- comments ----
  await test("a comment thread: post, see who wrote what, remove", async function () {
    var P2 = window.__people;
    eq($(".cmtbtn", card("1")).getAttribute("aria-label"), "Comments (0)", "empty count");
    $(".cmtbtn", card("1")).click(); await tick();
    var th = $(".thread", card("1")); ok(th, "thread opened");
    ok(/No comments yet/.test(th.textContent), "empty state");
    eq(document.activeElement && document.activeElement.getAttribute("aria-label"), "Add a comment", "focus in the input");
    var inp = $(".thread input", card("1")); inp.value = "  Blocked on the API change  https://example.com/x  ";
    key(inp, "Enter"); await tick();
    var w = window.__writes.filter(function (x) { return x[1] === "items/1" && x[2] && x[2].comments; }).pop();
    ok(w && w[2].comments.length === 1 && w[2].comments[0].by === P2.me && w[2].comments[0].text === "Blocked on the API change https://example.com/x" && /^\d{4}-\d{2}-\d{2}T/.test(w[2].comments[0].at), "written: " + JSON.stringify(w && w[2]));
    var cm = $(".cm", card("1")); ok(cm, "rendered");
    eq($(".cm-h b", cm).textContent, "You", "my own name");
    ok($(".cm-t a.rlink", cm) && $(".cm-t a.rlink", cm).getAttribute("href") === "https://example.com/x", "links in comments are clickable");
    eq($(".cmtbtn", card("1")).getAttribute("aria-label"), "Comments (1)", "count on the button");
    ok($(".thread input", card("1")), "input stays for the next comment");
    // a teammate's comment arrives (once you stop typing): named, and (as the owner) removable
    if (document.activeElement) document.activeElement.blur();
    window.__remote("items/1", { comments: w[2].comments.concat([{ by: P2.ana, at: "2026-11-12T09:00:00.000Z", text: "<b>I can take this</b>" }]) }); await tick(80);
    var rows = $$(".cm", card("1")); eq(rows.length, 2, "both shown");
    eq($(".cm-h b", rows[1]).textContent, "Ana Lee", "teammate named");
    eq($(".cm-t", rows[1]).textContent, "<b>I can take this</b>", "shown as text, never HTML");
    eq($$(".cm-t b", card("1")).length, 0, "no markup injected");
    $(".cm-x", rows[0]).click(); await tick();
    var w2 = window.__writes.filter(function (x) { return x[1] === "items/1" && x[2] && x[2].comments; }).pop();
    eq(w2[2].comments.map(function (c) { return c.text; }), ["<b>I can take this</b>"], "mine removed, Ana's kept");
    $(".cmtbtn", card("1")).click(); await tick();
    ok(!$(".thread", card("1")), "thread closes again");
  });
  await test("a comment posted while a teammate's comment arrives keeps both", async function () {
    var P3 = window.__people;
    $(".cmtbtn", card("1")).click(); await tick();
    var inp = $(".thread input", card("1")); inp.focus(); inp.value = "Mine";
    window.__remote("items/1", { comments: [{ by: P3.ana, at: "2026-11-12T09:00:00.000Z", text: "Ana was first" }] }); await tick(80);
    eq($$(".cm", card("1")).length, 0, "the redraw waits while the input has focus");
    key(inp, "Enter"); await tick();
    var w = window.__writes.filter(function (x) { return x[1] === "items/1" && x[2] && x[2].comments; }).pop();
    eq(w[2].comments.map(function (c) { return c.text; }), ["Ana was first", "Mine"], "both kept");
    if (document.activeElement) document.activeElement.blur();
    $(".cmtbtn", card("1")).click(); await tick();
  });
  await test("a subtask change made on a stale card applies to the card as it is now", async function () {
    window.__remote("items/2", { subtasks: [{ text: "one", done: false }, { text: "two", done: false }] }); await tick(80);
    var add = $(".ck-add input", card("2")); ok(add, "the add-subtask input is there"); add.focus();
    window.__remote("items/2", { subtasks: [{ text: "two", done: false }, { text: "three", done: false }] }); await tick(80);
    eq($$(".ck-row .ck-t", card("2")).map(function (n) { return n.textContent; }), ["one", "two"], "the redraw waits while the input has focus");
    $$(".ck-row input[type=checkbox]", card("2"))[1].click(); await tick();
    var w = window.__writes.filter(function (x) { return x[1] === "items/2" && x[2] && x[2].subtasks; }).pop();
    eq(w[2].subtasks, [{ text: "two", done: true }, { text: "three", done: false }], "applied to the current list");
    if (document.activeElement) document.activeElement.blur();
  });
  await test("the Markdown export lists comments under the card", async function () {
    window.__remote("items/2", { comments: [{ by: window.__people.ana, at: "2026-11-12T09:00:00.000Z", text: "Needs the new API" }] }); await tick(80);
    $("#exportMd").click(); await tick(80);
    var ta = $(".exp-ta"); ok(ta, "the export fallback shows the Markdown");
    var md = ta.value;
    ok(/- 💬 Ana Lee \(2026-11-12\): Needs the new API/.test(md), "export line: " + md.split("\n").filter(function (l) { return /💬/.test(l); }).join(" | "));
    $$(".exp-btn").filter(function (b) { return b.textContent === "Close"; })[0].click(); await tick();
  });

  // ---- running numbers ----
  function label(id) { var c = card(id); return c ? $(".idtag", c).textContent : null; }
  await test("a card added on the board gets the next running number", async function () {
    $('[data-add-open="urgent"]').click(); await tick();
    var inp = $('[data-add="urgent"]'); inp.value = "Numbered card"; key(inp, "Enter"); await tick(80);
    key(inp, "Escape"); await tick();
    var w = window.__writes.filter(function (x) { return x[0] === "update" && x[2] && typeof x[2].num === "number"; })[0];
    ok(w, "a num was written");
    eq(w[2].num, 7, "next after the highest card (#6)");
    eq(window.__doc("counters/items").next, 8, "counter advanced");
    var id = w[1].split("/")[1];
    eq(label(id), "#7", "shown as #7, not its doc id");
  });
  await test("cards without a number are numbered oldest first", async function () {
    window.__remote("counters/items", { next: 40 });
    window.__remote("items/bOld", { name: "Older board card", priority: "nice", status: "todo", order: 5, addedAt: "2026-11-01" });
    window.__remote("items/bNew", { name: "Newer board card", priority: "nice", status: "todo", order: 6, addedAt: "2026-11-05" });
    await tick(120);
    eq([window.__doc("items/bOld").num, window.__doc("items/bNew").num], [40, 41]);
    eq([label("bOld"), label("bNew")], ["#40", "#41"]);
  });
  await test("two cards with the same number: the newer one is renumbered", async function () {
    window.__remote("counters/items", { next: 50 });
    window.__remote("items/bDup", { name: "Clashing card", priority: "nice", status: "todo", order: 7, addedAt: "2026-11-06", num: 2 });
    await tick(120);
    eq(window.__doc("items/2").num, undefined, "Claude's #2 keeps its number");
    eq(window.__doc("items/bDup").num, 50, "the clashing card got a fresh one");
  });
  await test("after #999 come #A1 … #A999, then #B1, and #AA1 after #Z999", async function () {
    var cases = [[999, "#999"], [1000, "#A1"], [1998, "#A999"], [1999, "#B1"], [26973, "#Z999"], [26974, "#AA1"]];
    cases.forEach(function (c, k) { window.__remote("items/n" + k, { name: "N" + k, priority: "nice", status: "todo", order: 20 + k, addedAt: "2026-11-01", num: c[0] }); });
    await tick(60);
    eq(cases.map(function (c, k) { return label("n" + k); }), cases.map(function (c) { return c[1]; }));
  });
  await test("while another board holds the counter, numbering waits and retries", async function () {
    window.__leaseBusy = true;
    window.__remote("items/bWait", { name: "Waiting card", priority: "nice", status: "todo", order: 9, addedAt: "2026-11-07" });
    await tick(100);
    ok(!window.__doc("items/bWait").num, "not numbered while the counter is busy");
    window.__leaseBusy = false;
    await tick(1500);
    ok(window.__doc("items/bWait").num > 0, "numbered once it's free");
  });

  // ---- images on cards ----
  function png(name, bytes) { return new File([new Uint8Array(bytes || 64)], name || "shot.png", { type: "image/png" }); }
  function imagesOf(id) { var d = window.__doc("items/" + id); return (d && d.images) || []; }
  // click 🖼 and "choose" files in the picker it opens
  async function pickFiles(cardId, files) {
    var orig = HTMLInputElement.prototype.click, picker = null;
    HTMLInputElement.prototype.click = function () { if (this.type === "file") picker = this; else orig.call(this); };
    try { $(".imgbtn", card(cardId)).click(); } finally { HTMLInputElement.prototype.click = orig; }
    ok(picker, "a file picker opened");
    ok(/image\/png/.test(picker.accept) && picker.multiple, "accepts images, several at once");
    var dt = new DataTransfer(); files.forEach(function (f) { dt.items.add(f); });
    picker.files = dt.files; picker.dispatchEvent(new Event("change")); await tick(80);
  }
  await test("adding an image saves its id on the card and shows a thumbnail", async function () {
    await pickFiles("1", [png("mockup.png")]);
    eq(window.__assets.uploads.length, 1, "one upload");
    eq(window.__assets.uploads[0].type, "image/png", "type passed explicitly");
    var imgs = imagesOf("1"); eq(imgs.length, 1, "saved on the card");
    var thumb = $(".imgstrip img", card("1"));
    ok(thumb && thumb.getAttribute("src") === "/_blob/" + imgs[0].id, "thumbnail from the stored id: " + (thumb && thumb.getAttribute("src")));
  });
  await test("wrong file types and oversized images are refused before uploading", async function () {
    await pickFiles("4", [new File(["hello"], "notes.txt", { type: "text/plain" })]);
    ok(/Only PNG, JPEG, GIF or WebP/.test($(".img-msg", card("4")).textContent), "type message");
    await pickFiles("4", [png("huge.png", 10 * 1024 * 1024 + 1)]);
    ok(/too big/.test($(".img-msg", card("4")).textContent), "size message");
    eq(window.__assets.uploads.length, 0, "nothing uploaded");
  });
  await test("an upload the store refuses shows why", async function () {
    window.__assets.failNext = "quota_or_state";
    await pickFiles("4", [png()]);
    ok(/storage is full/.test($(".img-msg", card("4")).textContent), $(".img-msg", card("4")).textContent);
    eq(imagesOf("4").length, 0);
  });
  await test("dropping an image on a card adds it", async function () {
    var dt = new DataTransfer(); dt.items.add(png("dropped.png"));
    var target = $(".why", card("5"));
    target.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
    ok(card("5").classList.contains("img-drop"), "drop highlight");
    target.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt })); await tick(80);
    eq(imagesOf("5").length, 1, "added by drop");
  });
  await test("pasting an image while editing a card adds it; pasting text does not", async function () {
    var why = $(".why", card("2")); why.focus();
    var dt = new DataTransfer(); dt.items.add(png("pasted.png"));
    why.dispatchEvent(new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: dt })); await tick(80);
    eq(imagesOf("2").length, 1, "image pasted");
    var t = new DataTransfer(); t.setData("text/plain", "just words");
    var ev = new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: t });
    $(".why", card("2")).dispatchEvent(ev); await tick(40);
    eq(window.__assets.uploads.length, 1, "text paste uploads nothing");
    ok(!ev.defaultPrevented, "text paste left to the editor");
    if (document.activeElement) document.activeElement.blur(); await tick(60);
  });
  await test("removing an image asks first, then deletes it", async function () {
    await pickFiles("1", [png()]); var id = imagesOf("1")[0].id;
    $(".img-x", card("1")).click(); await tick();
    $$(".img-ask button", card("1")).filter(function (b) { return b.textContent === "Keep"; })[0].click(); await tick();
    eq(imagesOf("1").length, 1, "Keep keeps it");
    $(".img-x", card("1")).click(); await tick();
    $(".img-ask .yes", card("1")).click(); await tick(60);
    eq(imagesOf("1").length, 0, "removed from the card");
    eq(window.__assets.deletes, [id], "file deleted");
  });
  await test("the viewer opens full size, steps through images and closes on Esc", async function () {
    await pickFiles("1", [png("a.png"), png("b.png")]);
    var thumbs = $$(".img-thumb", card("1")); eq(thumbs.length, 2, "two thumbnails");
    thumbs[0].click(); await tick();
    var ov = $(".lb-overlay"); ok(ov, "viewer open");
    ok(/1 \/ 2/.test($(".lb-cap").textContent), $(".lb-cap").textContent);
    key(document.activeElement, "ArrowRight"); await tick();
    ok(/2 \/ 2/.test($(".lb-cap").textContent), "next image");
    eq($(".lb-img").getAttribute("src"), "/_blob/" + imagesOf("1")[1].id);
    key(document.activeElement, "Escape"); await tick();
    ok(!$(".lb-overlay"), "closed");
    ok(document.activeElement && document.activeElement.classList.contains("img-thumb"), "focus back on the thumbnail");
  });
  await test("malformed image ids from the board are ignored", async function () {
    window.__remote("items/5", { images: [{ id: "../../etc/passwd" }, { id: "<img onerror=x>" }, { id: "0123456789abcdef0123456789abcdef" }] }); await tick(60);
    var srcs = $$(".imgstrip img", card("5")).map(function (i) { return i.getAttribute("src"); });
    eq(srcs, ["/_blob/0123456789abcdef0123456789abcdef"]);
  });
  await test("a card holds at most 8 images", async function () {
    var many = []; for (var i = 0; i < 10; i++) many.push(png("p" + i + ".png"));
    await pickFiles("4", many); await tick(150);
    eq(imagesOf("4").length, 8, "capped at 8");
    ok(/8 images at most/.test($(".img-msg", card("4")).textContent), "says why");
  });

  // ---- the default look: quiet panels, color kept for meaning ----
  function rgb(el, prop) { return getComputedStyle(el)[prop]; }
  function near(a, b) { // "rgb(…)" or "color(srgb …)" within 1 per channel
    function parts(c) {
      var m = (String(c).match(/[\d.]+/g) || []).map(Number); if (m.length < 3) return [NaN, NaN, NaN];
      if (/^color\(/.test(c)) m = m.slice(0, 3).map(function (v) { return v * 255; });
      return m.slice(0, 3);
    }
    var x = parts(a), y = parts(b); return x.every(function (v, i) { return Math.abs(v - y[i]) <= 1.01; });
  }
  // WCAG contrast of two computed colors ("rgb(…)" or "color(srgb …)")
  function contrastOf(a, b) {
    function lum(c) {
      var m = (String(c).match(/[\d.]+/g) || []).map(Number).slice(0, 3);
      if (!/^color\(/.test(c)) m = m.map(function (v) { return v / 255; });
      return m.map(function (v) { return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); })
        .reduce(function (acc, v, i) { return acc + v * [0.2126, 0.7152, 0.0722][i]; }, 0);
    }
    var x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  }
  await test("dark mode defaults to one warm-neutral tone: page, lanes, then cards", async function () {
    await pick('[data-palette="warm"]'); await pick('[data-mode="dark"]'); $("#themeBtn").click(); await tick();
    var cs = getComputedStyle(document.documentElement);
    eq([cs.getPropertyValue("--bg").trim(), cs.getPropertyValue("--surface-2").trim(), cs.getPropertyValue("--surface").trim()], ["#181715", "#1f1d1b", "#272522"]);
    eq(rgb(document.body, "backgroundColor"), "rgb(24, 23, 21)", "page");
    eq(rgb($(".col"), "backgroundColor"), "rgb(31, 29, 27)", "lane");
    eq(rgb(card("4"), "backgroundColor"), "rgb(39, 37, 34)", "card");
    eq(rgb($(".arc-item"), "backgroundColor"), "rgb(39, 37, 34)", "archive card");
    await themeReset();
  });
  await test("a card carries no priority stripe or tint; its lane names the priority", async function () {
    await pick('[data-mode="light"]'); $("#themeBtn").click(); await tick();
    var a = getComputedStyle(card("1")), b = getComputedStyle(card("2"));
    eq(a.borderLeftWidth, "1px", "no thick left edge");
    eq(a.backgroundColor, b.backgroundColor, "urgent and important cards share one surface");
    var pip = $('.col[data-col="urgent"] .pip'), pip2 = $('.col[data-col="important"] .pip');
    ok(rgb(pip, "backgroundColor") !== rgb(pip2, "backgroundColor"), "the lane dots still differ");
    await themeReset();
  });
  await test("every palette keeps the same plain cards in dark mode", async function () {
    await pick('[data-palette="ocean"]'); await pick('[data-mode="dark"]'); $("#themeBtn").click(); await tick();
    eq(rgb($(".arc-item"), "backgroundColor"), "rgb(39, 37, 34)", "card = panel color");
    eq(rootVar("accent"), "#5cc3f0", "Ocean's own accent");
    ok(contrastOf(rgb($(".linkchip", card("2")), "color"), rgb(card("2"), "backgroundColor")) >= 4.5, "its accent reads on a card");
    await themeReset();
  });
  await test("text stays readable on a custom card color", async function () {
    window.__remote("meta/theme", { palette: "warm", mode: "dark", custom: { dark: { bg: "#1b1f22", card: "#624f32" }, light: {} } }); await tick(80);
    var bg = rgb(card("1"), "backgroundColor");
    eq(bg, "rgb(98, 79, 50)", "the card takes the custom color");
    var note = contrastOf(rgb($(".why", card("1")), "color"), bg);
    ok(note >= 4.5, "note text contrast on the custom card: " + note.toFixed(2));
    var id = contrastOf(rgb($(".idtag", card("1")), "color"), bg);
    ok(id >= 4.5, "card number contrast: " + id.toFixed(2));
    eq(rgb($("#searchInput"), "color"), rgb(document.body, "color"), "text outside cards is unchanged");
    window.__remote("meta/theme", { palette: "warm", mode: "auto", custom: { light: {}, dark: {} } }); await tick(80);
    eq(rootVar("card-muted"), "", "resetting the color removes the text mix");
    await themeReset();
  });
  await test("Light mode shows light cards even when Claude itself is dark", async function () {
    document.documentElement.setAttribute("data-theme", "dark");
    await pick('[data-mode="light"]'); $("#themeBtn").click(); await tick();
    eq(rgb($(".arc-item"), "backgroundColor"), "rgb(255, 254, 251)", "light card");
    eq(rgb(document.body, "backgroundColor"), "rgb(246, 244, 238)", "light page");
    document.documentElement.removeAttribute("data-theme");
    await themeReset();
  });
  await test("icons are drawn, not emoji: card buttons hold no glyph text", async function () {
    var emoji = /[\u2190-\u21ff\u2300-\u27bf\u2b00-\u2bff\ud83c-\ud83e]/;
    var withGlyph = $$(".card button, .card .qw, .arc-item button, .toolbar button, .titlerow button").filter(function (b) { return emoji.test(b.textContent); });
    eq(withGlyph.map(function (b) { return b.className + ":" + b.textContent; }), [], "glyphs left in buttons");
    var cmt = $(".cmtbtn", card("1"));
    var before = getComputedStyle(cmt, "::before");
    ok(/url\(/.test(before.maskImage || before.webkitMaskImage || ""), "the comment button paints a mask icon: " + (before.maskImage || before.webkitMaskImage));
    eq(before.width, "16px", "icon size");
    eq($(".workbtn", card("1")).textContent, "Work on this", "the hand-off button keeps its words");
  });
  await test("the stats are one line of facts under the toolbar", async function () {
    var stats = $$(".stat");
    eq(stats.length, 6, "six facts");
    eq(stats.map(function (st) { return $(".statl", st).textContent; }), ["Active", "In progress", "Done · 7d", "Oldest active", "Avg age", "Overdue"]);
    var cs = getComputedStyle(stats[0]);
    eq(cs.borderTopWidth, "0px", "no tile outline");
    eq(cs.backgroundColor, "rgba(0, 0, 0, 0)", "no tile background");
    var tops = stats.map(function (st) { return Math.round(st.getBoundingClientRect().top); });
    ok(tops.every(function (t) { return t === tops[0]; }), "on one line at this width: " + tops.join(","));
  });
  await test("an empty board says how a card gets here", async function () {
    ok($("#boardEmpty").hidden, "hidden while there are cards");
    var docs = window.__seed(); Object.keys(docs).forEach(function (k) { if (docs[k].status !== "done") delete docs[k]; });
    window.__reset(docs); await tick(80);
    ok(!$("#boardEmpty").hidden, "shown on an empty board");
    ok(/save to backlog/.test($("#boardEmpty").textContent), "names the way in: " + $("#boardEmpty").textContent);
    window.__reset(); await tick(80);
    ok($("#boardEmpty").hidden, "hidden again");
  });

  // ---- help ----
  await test("Help leads with what to say in chat, and says how a new version reaches the board", async function () {
    $("#helpBtn").click(); await tick();
    var body = $(".help-overlay .help-body"); ok(body, "help open");
    eq($$("h3", body).map(function (h) { return h.textContent; }), ["In chat", "Hand work to Claude", "Move and prioritize", "Finish and tidy", "When a new version comes out", "Team boards"], "sections, in order");
    var codes = $$("code", body).map(function (c) { return c.textContent; });
    ["save to backlog: …", "do item #23", "start my backlog pick", "update backlog board", "claude plugin marketplace update backlog-board", "claude plugin update backlog-board@backlog-board"].forEach(function (c) {
      ok(codes.indexOf(c) >= 0, "names " + c);
    });
    ok(/cards, comments, images, colors and the board's name stay/.test(body.textContent), "says what an update keeps");
    // a long command wraps instead of pushing the dialog wider than a phone
    var card = $(".help-card"); card.style.width = "300px"; await tick();
    ok(body.scrollWidth <= body.clientWidth, "no sideways scroll at 300px: " + body.scrollWidth + " > " + body.clientWidth);
    card.style.width = "";
    key(document.activeElement || document.body, "Escape"); await tick();
    ok(!$(".help-overlay"), "closed");
  });

  // ---- the page itself ----
  await test("the page is complete in itself: standards mode, its own viewport and base reset", async function () {
    eq(document.compatMode, "CSS1Compat", "standards mode, however the page was published");
    ok($$('meta[name="viewport"]').some(function (m) { return /width=device-width/.test(m.content) && /viewport-fit=cover/.test(m.content); }), "a viewport meta");
    eq(document.title, "Backlog Board", "the title is found");
    eq(getComputedStyle(document.body).marginTop, "0px", "no body margin");
    var probe = document.createElement("img"); document.body.appendChild(probe);
    eq(getComputedStyle(probe).maxWidth, "100%", "images can't overflow");
    probe.remove();
    var own = [].some.call(document.styleSheets, function (sh) {
      return [].some.call(sh.cssRules, function (r) { return r.selectorText === ":root" && /safe-area-inset-top/.test(r.style.paddingTop); }) &&
        [].some.call(sh.cssRules, function (r) { return r.selectorText === ".wrap"; });
    });
    ok(own, "the board's own stylesheet pads the page for a phone's safe areas");
  });

  // ---- line breaks in a card's text ----
  await test("Shift+Enter starts a new line in a card's name; Enter saves it", async function () {
    var name = $(".name", card("2")); name.focus();
    var ev = new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true, cancelable: true });
    name.dispatchEvent(ev); await tick();
    ok(!ev.defaultPrevented, "Shift+Enter is left to the browser, which breaks the line");
    eq(document.activeElement, name, "still editing");
    eq(window.__writes.length, 0, "nothing saved yet");
    // what the browser leaves behind after Shift+Enter: a <br> between the lines
    name.innerHTML = "  Beta task<br>second   line  <br>";
    key(name, "Enter"); await tick();
    ok(document.activeElement !== name, "Enter ends the edit");
    var w = window.__writes.filter(function (x) { return x[1] === "items/2" && x[2] && typeof x[2].name === "string"; }).pop();
    eq(w && w[2].name, "Beta task\nsecond line", "saved with the break, each line tidied");
    var shown = $(".name", card("2"));
    eq(shown.textContent, "Beta task\nsecond line", "drawn from the saved text");
    eq(getComputedStyle(shown).whiteSpace, "pre-wrap", "the break is shown");
    ok(shown.getBoundingClientRect().height > 1.6 * parseFloat(getComputedStyle(shown).lineHeight), "the name takes two lines: " + shown.getBoundingClientRect().height);
  });
  await test("a note keeps its lines, with blank lines squeezed", async function () {
    var why = $(".why", card("2")); why.focus();
    why.innerHTML = "First point<br><br><br><br>Second point<br>   <br>";
    key(why, "Enter"); await tick();
    var w = window.__writes.filter(function (x) { return x[1] === "items/2" && x[2] && typeof x[2].notes === "string"; }).pop();
    eq(w && w[2].notes, "First point\n\nSecond point", "one blank line kept between, none at the end");
    eq($(".why", card("2")).textContent, "First point\n\nSecond point");
  });
  await test("the new-card box takes several lines: Shift+Enter breaks, Enter adds", async function () {
    $('[data-add-open="nice"]').click(); await tick();
    var box = $('[data-add="nice"]');
    eq(box.tagName, "TEXTAREA", "a field that can hold lines");
    box.value = "Plan the launch";
    var h1 = box.getBoundingClientRect().height;
    var ev = new KeyboardEvent("keydown", { key: "Enter", shiftKey: true, bubbles: true, cancelable: true });
    box.dispatchEvent(ev); await tick();
    ok(!ev.defaultPrevented, "Shift+Enter is left to the field");
    eq(lane("nice"), [], "nothing added yet");
    box.value = "Plan the launch\n  with the press list \n\n"; box.dispatchEvent(new Event("input", { bubbles: true })); await tick();
    ok(box.getBoundingClientRect().height > h1 + 10, "the box grew: " + h1 + " → " + box.getBoundingClientRect().height);
    key(box, "Enter"); await tick();
    eq(lane("nice"), ["Plan the launch\nwith the press list"], "added with its second line");
    eq(box.value, "", "ready for the next card");
    ok(box.getBoundingClientRect().height < h1 + 4, "back to one line");
    key(box, "Escape"); await tick();
  });
  await test("a name with two lines reads as one where a single line is needed", async function () {
    window.__remote("items/2", { name: "Beta task\nsecond line", notes: "why\nit matters" }); await tick(80);
    $("#exportMd").click(); await tick(80);
    var md = $(".exp-ta").value;
    ok(/^- \*\*Beta task second line\*\* — /m.test(md), "one export line for the card");
    ok(/^  - why it matters$/m.test(md), "one export line for the note");
    $$(".exp-btn").filter(function (b) { return b.textContent === "Close"; })[0].click(); await tick();
    eq($(".mover", card("2")), null, "mover closed");
    $(".movebtn", card("2")).click(); await tick();
    eq($(".mover", card("2")).getAttribute("aria-label"), "Move “Beta task second line”", "label on one line");
    $(".movebtn", card("2")).click(); await tick();
    $(".iconbtn.danger", card("2")).click(); await tick();
    eq($("#toast .tmsg").textContent, "Deleted “Beta task second line”", "toast on one line");
  });

  // ---- accessibility ----
  // ---- backup and restore ----
  // Hand the page a backup file the way the file picker would.
  // The test browser runs on virtual time, which a real file read does not follow, so a
  // stand-in FileReader answers with the fed text; the page's own code path is unchanged.
  function feedBackup(text) {
    window.FileReader = function () { var self = this; this.readAsText = function () { setTimeout(function () { self.result = text; if (self.onload) self.onload(); }, 0); }; };
    var inp = $("#restoreFile"), dt = new DataTransfer();
    dt.items.add(new File([text], "backup.json", { type: "application/json" }));
    inp.files = dt.files; inp.dispatchEvent(new Event("change"));
  }
  function dialog() { return $('.exp-overlay[role="dialog"]'); }
  function dialogButton(label) { return $$(".exp-btn", dialog()).filter(function (b) { return b.textContent === label; })[0]; }
  // The backup as text: the test page cannot save files, so the board shows it to copy.
  async function backupText() {
    $("#backupBtn").click(); await tick();
    $("#backupSave").click(); await tick(60);
    var ta = $(".exp-overlay .exp-ta"), text = ta ? ta.value : "";
    var close = $$(".exp-overlay .exp-btn").filter(function (b) { return b.textContent === "Close"; })[0];
    if (close) close.click();
    await tick();
    return text;
  }
  await test("Backup ▾ saves every card, the archive included, as JSON", async function () {
    ok($("#backupMenu").hidden, "menu starts closed");
    $("#backupBtn").click(); await tick();
    ok(!$("#backupMenu").hidden && $("#backupBtn").getAttribute("aria-expanded") === "true", "menu opens");
    key(document.body, "Escape"); await tick();
    ok($("#backupMenu").hidden && $("#backupBtn").getAttribute("aria-expanded") === "false", "Esc closes the menu");
    var b = JSON.parse(await backupText());
    eq([b.app, b.format, b.cards.length], ["backlog-board", 1, 6], "header");
    ok(/^\d{4}-\d{2}-\d{2}T/.test(b.exportedAt), "exportedAt: " + b.exportedAt);
    eq(b.cards.map(function (c) { return c.id; }).sort(), ["1", "2", "3", "4", "5", "6"], "every card");
    var one = b.cards.filter(function (c) { return c.id === "1"; })[0];
    eq([one.name, one.priority, one.value, one.effort, one.notes, one.status], ["Alpha task", "urgent", 4, "S", "note one", "todo"], "card 1");
    eq(b.cards.filter(function (c) { return c.status === "done"; }).length, 2, "archived cards are in it");
    ok(!$(".exp-overlay"), "the copy box closed");
    eq(window.__writes.length, 0, "saving a backup writes nothing");
  });
  await test("restoring adds the cards missing from the board and touches no card that exists", async function () {
    var text = await backupText();
    var docs = window.__seed(); delete docs["items/2"]; delete docs["items/6"]; docs["items/1"].name = "Alpha changed since";
    window.__reset(docs); await tick(60);
    eq(lane("important"), [], "card 2 is gone");
    feedBackup(text); await tick(150);
    ok(dialog(), "the restore dialog opened");
    var t = dialog().textContent;
    ok(/holds 6 cards \(4 open, 2 archived\)/.test(t), "says what the file holds: " + t);
    ok(/2 cards are not on this board and will be added\. The 4 already here stay exactly as they are\./.test(t), "says what will happen: " + t);
    eq(window.__writes.length, 0, "nothing is written before confirming");
    dialogButton("Add 2 cards").click(); await tick(80);
    eq(window.__writes.map(function (w) { return w[0] + " " + w[1]; }).sort(), ["set items/2", "set items/6"], "only the missing cards were written");
    eq(lane("important"), ["Beta task"], "card 2 is back");
    eq(lane("urgent")[0], "Alpha changed since", "an existing card keeps its current text");
    ok($$(".arc-item .nm").some(function (n) { return n.textContent === "Zeta old done"; }), "the archived card is back too");
    ok(/Added 2 cards to the board\./.test(dialog().textContent), "confirmation shown");
    dialogButton("Close").click(); await tick();
    ok(!dialog(), "dialog closed");
    eq(document.activeElement && document.activeElement.id, "backupBtn", "focus returns to the Backup button");
    // the same file again: nothing left to add
    feedBackup(text); await tick(150);
    ok(/already on this board, so there is nothing to add/.test(dialog().textContent), "second time: " + dialog().textContent);
    ok(!dialogButton("Add 2 cards"), "no Add button when nothing is missing");
    key(document.body, "Escape"); await tick();
    ok(!dialog(), "Esc closes it");
  });
  await test("a restore treats the file as untrusted: wrong files refused, bad entries dropped, text stays text", async function () {
    feedBackup("{ not json"); await tick(150);
    ok(/not a Backlog Board backup/.test(dialog().textContent), "bad JSON refused");
    key(document.body, "Escape"); await tick();
    feedBackup(JSON.stringify({ app: "something-else", cards: [{ id: "x1", name: "Nope" }] })); await tick(150);
    ok(/not a Backlog Board backup/.test(dialog().textContent), "another app's file refused");
    key(document.body, "Escape"); await tick();
    eq(window.__writes.length, 0, "nothing written for refused files");
    var big = new Array(6000).join("x");
    feedBackup(JSON.stringify({ app: "backlog-board", format: 1, exportedAt: "2026-11-20T10:00:00.000Z", cards: [
      { id: "r1", name: "<img src=x onerror=window.__pwned=1>", notes: big, priority: "urgent", status: "todo", order: 99, link: "javascript:alert(1)", color: "red;background:url(x)", value: 1e9, addedAt: 7, finishedAt: 9, comments: [{ by: "!!", at: 1, text: "<b>hi</b>" }], subtasks: [{ text: big }], extra: { deep: true } },
      { id: 'bad"id', name: "Bad id" }, { id: "r2" }, { id: "r1", name: "Duplicate id" }, "junk", null
    ] })); await tick(150);
    var t = dialog().textContent;
    ok(/was saved on .* and holds 1 card \(1 open, 0 archived\)/.test(t), "one valid card: " + t);
    ok(/5 entries in the file are not valid cards and are left out/.test(t), "five dropped: " + t);
    dialogButton("Add 1 card").click(); await tick(80);
    var w = window.__writes.filter(function (x) { return x[0] === "set" && x[1] === "items/r1"; }).pop();
    ok(w, "the card was written");
    eq([w[2].notes.length, w[2].color, w[2].value, w[2].addedAt, w[2].finishedAt, w[2].comments[0].by, w[2].subtasks[0].text.length, "extra" in w[2]], [2000, null, 5, "", null, null, 200, false], "cleaned before it is written");
    var c = card("r1"); ok(c, "it renders");
    eq($(".name", c).textContent, "<img src=x onerror=window.__pwned=1>", "the name is text");
    eq($$("img", c).length, 0, "no markup from the file"); ok(!window.__pwned, "nothing ran");
    eq($$(".linkchip", c).length, 0, "a javascript: link is not a link");
    dialogButton("Close").click(); await tick();
    // a backup from another board: its images stay behind
    feedBackup(JSON.stringify({ app: "backlog-board", format: 1, origin: "https://another-board.example", cards: [{ id: "r3", name: "From elsewhere", images: [{ id: "0123456789abcdef0123456789abcdef" }] }] })); await tick(150);
    ok(/comes from another board, so images attached to its cards are not included/.test(dialog().textContent), "foreign backup noted: " + dialog().textContent);
    dialogButton("Add 1 card").click(); await tick(80);
    eq(window.__writes.filter(function (x) { return x[0] === "set" && x[1] === "items/r3"; }).pop()[2].images, [], "its images are left behind");
    dialogButton("Close").click(); await tick();
    ok(!dialog(), "dialog closed");
  });
  await test("every card and archive button has an accessible name", async function () {
    var bad = $$(".card button, .arc-item button").filter(function (b) {
      return !(b.getAttribute("aria-label") || b.textContent.trim());
    });
    eq(bad.map(function (b) { return b.className; }), [], "unnamed buttons");
  });
  await test("value dots are at least 24x24", async function () {
    var r = $(".dots .d").getBoundingClientRect();
    ok(r.width >= 24 && r.height >= 24, "dot target " + r.width + "x" + r.height);
  });

  await test("the heading shows the board's saved name, as text", async function () {
    eq($("#boardName").textContent, "Backlog Board", "default name");
    window.__remote("meta/board", { name: "  YummiSave   Backlog <img src=x onerror=alert(1)> " }); await tick(60);
    eq($("#boardName").textContent, "YummiSave Backlog <img src=x onerror=alert(1)>", "shown as text, spaces collapsed");
    eq($$("#boardName img").length, 0, "no markup from the name");
    window.__remote("meta/board", { name: new Array(200).join("x") }); await tick(60);
    ok($("#boardName").textContent.length <= 60, "clipped to 60: " + $("#boardName").textContent.length);
    window.__remote("meta/board", { name: 42 }); await tick(60);
    eq($("#boardName").textContent, "Backlog Board", "a non-text name falls back to the default");
  });
  await test("an editor renames the board from its heading, and is told how Claude's list follows", async function () {
    window.__remote("meta/board", { name: "Backlog Board" }); await tick(60);
    window.__writes.length = 0;
    ok(!$("#renameBtn").hidden, "the rename button is offered");
    $("#renameBtn").click(); await tick();
    var inp = $("#boardName input"); ok(inp, "the heading turns into a field");
    eq(inp.value, "Backlog Board", "holding the current name");
    inp.value = "  Gamification   Backlog ";
    inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await tick(60);
    eq($("#boardName").textContent, "Gamification Backlog", "the heading shows the new name");
    var w = window.__writes.filter(function (x) { return x[1] === "meta/board"; });
    eq(w.length, 1, "one write"); eq([w[0][0], w[0][2].name], ["set", "Gamification Backlog"]);
    ok(!$("#nameHint").hidden && /rename the board/.test($("#nameHint").textContent), "hint: " + $("#nameHint").textContent);
    // Escape leaves the name alone; an emptied field goes back to the default
    window.__writes.length = 0;
    $("#boardName").click(); await tick();
    inp = $("#boardName input"); inp.value = "Something else";
    inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })); await tick(60);
    eq($("#boardName").textContent, "Gamification Backlog", "Escape cancels");
    eq(window.__writes.filter(function (x) { return x[1] === "meta/board"; }).length, 0, "no write on cancel");
    $("#renameBtn").click(); await tick();
    inp = $("#boardName input"); inp.value = "   ";
    inp.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })); await tick(60);
    eq($("#boardName").textContent, "Backlog Board", "an empty name is the default");
  });
  await test("the Markdown export is headed with the board's name", async function () {
    window.__remote("meta/board", { name: "YummiSave Backlog" }); await tick(60);
    $("#exportMd").click(); await tick(80);
    var ta = $(".exp-ta"); ok(ta, "the export fallback shows the Markdown");
    eq(ta.value.split("\n")[0], "# YummiSave Backlog", "first line");
    $$(".exp-btn").filter(function (b) { return b.textContent === "Close"; })[0].click(); await tick();
    window.__remote("meta/board", { name: "Backlog Board" }); await tick(60);
  });

  var pre = document.createElement("pre"); pre.id = "test-results"; pre.hidden = true;
  pre.textContent = JSON.stringify(results);
  document.body.appendChild(pre);
})();
