// The page's moving parts. No libraries, nothing is sent anywhere, and the page reads fine without it.
(() => {
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const replay = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };

  // ---------- the workflow in the hero ----------
  const demo = $("#demo");
  const stage = $(".stage", demo);
  const svg = $("svg", stage);
  const text = $("#demo-text");
  const box = $(".result", demo);
  const decide = $(".decide", demo);
  const node = (id) => $(`[data-node=${id}]`, stage);
  const EDGES = [["ticket", "privacy"], ["privacy", "route"], ["route", "writer", "urgent"], ["route", "queue", "else"],
                 ["writer", "review"], ["review", "sent", "approved"], ["writer", "policy", "", "tool"]];
  const REPLY = "Hi, sorry about the double charge. I've started a refund for the second payment. It reaches your card in 3 to 5 working days.";
  const flows = {};
  demo.hidden = false;

  function drawEdges() {
    const at = stage.getBoundingClientRect();
    const tall = matchMedia("(max-width: 1000px)").matches;
    const lines = EDGES.map(([from, to, out, kind]) => {
      const a = node(from).getBoundingClientRect(), b = node(to).getBoundingClientRect();
      const port = out ? $(`[data-out=${out}]`, node(from)).getBoundingClientRect() : a;
      let d;
      if (tall || kind) { // top to bottom
        const x1 = (out ? port.left + port.width / 2 : kind ? a.right - 24 : a.left + a.width / 2) - at.left;
        const x2 = b.left + b.width / 2 - at.left, y1 = a.bottom - at.top, y2 = b.top - at.top, m = (y1 + y2) / 2;
        d = `M${x1} ${y1}C${x1} ${m} ${x2} ${m} ${x2} ${y2}`;
      } else {
        const x1 = a.right - at.left, y1 = port.top + port.height / 2 - at.top;
        const x2 = b.left - at.left, y2 = b.top + b.height / 2 - at.top, m = (x1 + x2) / 2;
        d = `M${x1} ${y1}C${m} ${y1} ${m} ${y2} ${x2} ${y2}`;
      }
      return { key: `${from}-${to}`, d, kind };
    });
    for (const { key, d, kind } of lines) {
      if (!flows[key]) {
        const make = (cls) => { const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("class", cls); svg.append(p); return p; };
        flows[key] = [make(kind || "line"), ...(kind ? [] : [make("flow")])];
        flows[key][1]?.setAttribute("pathLength", "1");
      }
      flows[key].forEach((p) => p.setAttribute("d", d));
    }
  }
  drawEdges();
  new ResizeObserver(drawEdges).observe(stage);
  document.fonts?.ready.then(drawEdges);

  function say(status, detail = "", ask = false) {
    $(".status", box).textContent = status;
    $(".detail", box).textContent = detail;
    box.classList.toggle("ask", ask);
    decide.hidden = !ask;
    replay($(".detail", box), "fresh");
  }
  const lanes = $$(".lanes i", stage);
  const LANE = { ticket: 0, privacy: 1, route: 2, writer: 3, queue: 3, review: 4, sent: 5 };
  const mark = (id, cls, label) => {
    node(id).className = `nd ${cls}`;
    $(".state", node(id)).textContent = label;
    if (cls === "running" || cls === "waiting") lanes.forEach((l, i) => { if (id in LANE) l.classList.toggle("lit", i === LANE[id]); });
    if (id === "review" && cls === "ok") lanes[LANE.review].classList.remove("lit"); // answered
  };
  const STEPS = ["ticket", "privacy", "route", "writer", "review", "sent", "queue", "policy"];
  let current = 0; // a newer run makes the older one stop

  // Same rules as the app's Hide Personal Data step, shortened to emails and phone numbers.
  const hide = (s) => s.replace(/\b[\w.%+-]+@[\w.-]+\.[A-Za-z]{2,}\b/g, "[EMAIL]").replace(/\+?\d[\d\s().-]{7,}\d/g, "[PHONE]");

  async function run() {
    const me = ++current;
    const wait = (ms) => new Promise((ok, stop) => setTimeout(() => (me === current ? ok() : stop(null)), calm.matches ? 0 : ms));
    const step = async (id, ms, status, detail) => { mark(id, "running", "running"); say(status, detail); await wait(ms); mark(id, "ok", "ok"); };
    const follow = async (from, to, out) => { if (out) $(`[data-out=${out}]`, node(from)).classList.add("on"); flows[`${from}-${to}`][1].classList.add("on"); await wait(480); };
    STEPS.forEach((id) => mark(id, "", ""));
    lanes.forEach((l) => l.classList.remove("lit"));
    $$(".on", stage).forEach((el) => el.classList.remove("on"));
    const message = text.value.trim() || text.defaultValue;
    text.value = message;
    const clean = hide(message);
    try {
      await step("ticket", 600, "New ticket", message);
      await follow("ticket", "privacy");
      await step("privacy", 900, clean === message ? "No personal data found" : "Personal data hidden before the AI sees it", clean);
      await follow("privacy", "route");
      const urgent = clean.toLowerCase().includes("charged twice");
      await step("route", 800, "Urgent?", 'The rule: the message contains "charged twice".');
      if (!urgent) {
        lanes.forEach((l) => l.classList.remove("lit"));
        ["writer", "review", "sent", "policy"].forEach((id) => mark(id, "skipped", ""));
        await follow("route", "queue", "else");
        mark("queue", "ok", "ok");
        return say("Done. It went to the normal queue", "No AI call was needed for this one.");
      }
      mark("queue", "skipped", "");
      await follow("route", "writer", "urgent");
      mark("policy", "running", "searching");
      await step("writer", 1500, "Writing a reply", "The agent looks up the refund policy first.");
      mark("policy", "ok", "used");
      await follow("writer", "review");
      mark("review", "waiting", "waiting");
      say("Approval needed: send this reply?", REPLY, true);
    } catch (stopped) { if (stopped) throw stopped; }
  }

  async function answer(choice) {
    const me = ++current;
    const chosen = choice === "approved";
    mark("review", "ok", choice);
    $(`[data-out=${choice}]`, node("review")).classList.add("on");
    if (chosen) {
      flows["review-sent"][1].classList.add("on");
      await new Promise((ok) => setTimeout(ok, calm.matches ? 0 : 480));
      if (me !== current) return;
      mark("sent", "ok", "ok");
      say("Done. The reply is on its way", REPLY);
    } else {
      mark("sent", "skipped", "");
      say("Stopped. Nothing was sent", "Your answer is kept in the audit log, with your comment if you leave one.");
    }
    box.tabIndex = -1;
    box.focus({ preventScroll: true }); // the button that had the focus is gone
  }
  const byPerson = () => box.setAttribute("aria-live", "polite"); // the first run starts by itself: don't announce it
  $(".runbar", demo).addEventListener("submit", (e) => { e.preventDefault(); byPerson(); run(); });
  $("[data-sample]", demo).addEventListener("click", (e) => {
    const b = e.currentTarget, next = b.dataset.sample;
    const normal = b.textContent.includes("normal");
    b.dataset.sample = normal ? text.defaultValue : "Do you ship to Norway? Call me on +44 20 7946 0958";
    b.textContent = normal ? "Try an urgent one" : "Try a normal one";
    text.value = next;
    byPerson();
    run();
  });
  decide.addEventListener("click", (e) => { const b = e.target.closest("[data-answer]"); if (b) { byPerson(); answer(b.dataset.answer); } });
  say("Ready", "Press Run to follow a message through the workflow.");
  const seen = new IntersectionObserver((entries) => {
    if (!entries.some((x) => x.isIntersecting)) return;
    seen.disconnect();
    setTimeout(() => { if (!current) run(); }, calm.matches ? 0 : 900);
  }, { threshold: 0.3 });
  seen.observe(stage);

  // ---------- connection lines behind the page ----------
  const wires = document.createElement("canvas");
  wires.className = "wires";
  wires.setAttribute("aria-hidden", "true");
  document.body.prepend(wires);
  const pen = wires.getContext("2d");
  // Each bundle runs down the page and crosses to its next place (a part of the page's width) every SPAN pixels.
  const BUNDLES = [[.02, .3, .04, .55, .01, .22], [.6, .93, .7, .97, .5, .9], [.97, .62, .99, .35, .95, .7]];
  const SPAN = 820, LINES = 9, GAP = 13;
  const mouse = { x: -999, y: -999 };
  let W = 0, H = 0, queued = false;
  function wireX(places, line, y) {
    const at = (y - line * 24) / SPAN, k = Math.floor(at), n = places.length;
    const t = Math.min(1, Math.max(0, (at - k - .3) / .7)), ease = t * t * (3 - 2 * t);
    const from = places[((k % n) + n) % n], to = places[(((k + 1) % n) + n) % n];
    return (from + (to - from) * ease) * W + (line - LINES / 2) * GAP;
  }
  function draw(now) {
    const top = scrollY * (calm.matches ? 1 : .6); // slower than the page, so it sits further back
    pen.clearRect(0, 0, W, H);
    const trace = (places, line, y1, y2) => {
      pen.beginPath();
      for (let y = y1; y < y2; y += 16) pen.lineTo(wireX(places, line, y + top), y);
      pen.lineTo(wireX(places, line, y2 + top), y2);
      pen.stroke();
    };
    const light = pen.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, 260);
    light.addColorStop(0, "rgba(255,255,255,.42)");
    light.addColorStop(1, `rgba(255,255,255,${W < 760 ? .09 : .13})`);
    pen.lineWidth = 1;
    pen.strokeStyle = light;
    const bundles = W < 760 ? BUNDLES.slice(1) : BUNDLES;
    for (const b of bundles) for (let i = 0; i < LINES; i++) trace(b, i, 0, H);
    if (calm.matches) return;
    pen.lineWidth = 1.5;
    bundles.forEach((b, n) => {
      for (let i = n; i < LINES; i += 3) { // a few lines carry a pulse
        const y = ((now * (.09 + i * .012) + i * 517 + n * 293) % (H + 500)) - 120;
        for (let part = 0; part < 6; part++) { // the tail fades out
          pen.strokeStyle = `rgba(255,255,255,${.08 + part * .1})`;
          trace(b, i, y + part * 18, y + part * 18 + 18);
        }
      }
    });
  }
  const redraw = () => { if (!queued) { queued = true; requestAnimationFrame((now) => { queued = false; draw(now); }); } };
  function fit() {
    const sharp = Math.min(devicePixelRatio || 1, 2);
    W = wires.clientWidth; H = wires.clientHeight;
    wires.width = W * sharp; wires.height = H * sharp;
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    redraw();
  }
  new ResizeObserver(fit).observe(wires);
  addEventListener("scroll", redraw, { passive: true });
  addEventListener("pointermove", (e) => { if (e.pointerType === "mouse") { mouse.x = e.clientX; mouse.y = e.clientY; redraw(); } }, { passive: true });
  calm.addEventListener("change", redraw);
  setInterval(() => { if (!document.hidden && !calm.matches) redraw(); }, 33); // 30 pictures a second is plenty

  // ---------- a tour of the app window ----------
  const tour = $(".tour");
  const shot = $(".app-shot img", tour);
  const stops = $$(".stops button", tour);
  // zoom, and the middle of the view as a part of the picture's width and height
  const VIEWS = [[1, .5, .5], [2.1, .09, .3], [1.6, .47, .37], [2.1, .9, .2], [1.6, .47, .84]];
  const roomy = matchMedia("(min-width: 1001px) and (min-height: 640px)");
  const wide = matchMedia("(min-width: 1001px)");
  let stop = 0;
  $(".stops", tour).hidden = false;
  function look(i) {
    stop = i;
    const [zoom, x, y] = VIEWS[wide.matches ? i : 0];
    const shift = (at) => Math.min(0, Math.max(1 - zoom, .5 - zoom * at)) * 100;
    shot.style.transform = zoom === 1 ? "" : `translate(${shift(x)}%, ${shift(y)}%) scale(${zoom})`;
    stops.forEach((b, n) => b.setAttribute("aria-pressed", String(n === i)));
  }
  const pinned = () => tour.classList.contains("pinned");
  const track = () => tour.offsetHeight - innerHeight + 68; // how far the page scrolls while the picture stays
  function follow() {
    if (!pinned()) return;
    const done = (68 - tour.getBoundingClientRect().top) / track();
    const i = Math.min(stops.length - 1, Math.max(0, Math.floor(done * stops.length)));
    if (i !== stop) look(i);
  }
  const setPin = () => { tour.classList.toggle("pinned", roomy.matches && !calm.matches); look(stop); follow(); };
  for (const q of [roomy, wide, calm]) q.addEventListener("change", setPin);
  addEventListener("scroll", follow, { passive: true });
  stops.forEach((b, i) => b.addEventListener("click", () => {
    if (!pinned()) return look(i);
    scrollTo({ top: tour.getBoundingClientRect().top + scrollY - 68 + track() * (i + .5) / stops.length, behavior: "smooth" });
  }));
  setPin();

  // ---------- the copilot ----------
  const el = (tag, cls, ...inside) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...inside); return e; };
  const pilot = $("#pilot"), mini = $(".mini", pilot), proposal = $(".proposal", pilot);
  const BASE = [["AI Agent", "Reply writer"], ["Human Approval", "Manager OK"], ["Output", "Send reply"]];
  const ASKS = [
    { ask: "Post every approved reply to our #support channel", says: "Adds a Slack step after the approval, so the team sees every reply that goes out.", at: 2, step: ["Slack", "Tell the team"], field: "Channel", to: "#support" },
    { ask: "Don't send anything before 9 in the morning", says: "Adds a Wait step, so approved replies go out at 9:00.", at: 2, step: ["Wait", "Until morning"], field: "Until", to: "09:00" },
    { ask: "Make the replies sound less formal", says: "Changes the instructions of Reply writer. No steps are added.", at: 0, field: "Role / instructions", from: "You are a support agent.", to: "You are a friendly support agent. Write the way people talk." },
  ];
  $("#copilot-shot").hidden = true;
  pilot.hidden = $("#pilot-note").hidden = false;
  let asked = null;
  function steps(state) { // "" | planned | applied
    const rows = BASE.map(([kind, name]) => ({ kind, name }));
    if (asked && state) {
      const note = state === "applied" ? (asked.step ? "added" : "changed") : asked.step ? "new step" : "will change";
      if (asked.step) rows.splice(asked.at, 0, { kind: asked.step[0], name: asked.step[1], note });
      else rows[asked.at].note = note;
    }
    mini.replaceChildren(...rows.map((r) => el("li", `nd ${r.note ? `${state} fresh` : ""}`, el("span", "kind", r.kind), el("b", "", r.name), el("span", "state", r.note || ""))));
  }
  const press = (label, cls, act) => { const b = el("button", `btn small ${cls}`, label); b.type = "button"; b.addEventListener("click", act); return b; };
  function propose(focus) {
    steps("planned");
    const value = el("dd", "", ...(asked.from ? [el("del", "", asked.from)] : []), asked.to);
    const apply = press("Apply", "primary", () => {
      steps("applied");
      const undo = press("Undo", "", () => propose(true));
      proposal.replaceChildren(el("p", "fresh", "Applied. One undo takes it all back."), el("div", "actions", undo));
      undo.focus({ preventScroll: true });
    });
    proposal.replaceChildren(el("div", "fresh", el("p", "", asked.says), el("dl", "", el("dt", "", asked.field), value), apply));
    if (focus) apply.focus({ preventScroll: true });
  }
  ASKS.forEach((a) => {
    const b = el("button", "", a.ask);
    b.type = "button";
    b.setAttribute("aria-pressed", "false");
    b.addEventListener("click", () => { asked = a; $$(".asks button", pilot).forEach((x) => x.setAttribute("aria-pressed", String(x === b))); propose(); });
    $(".asks", pilot).append(b);
  });
  steps("");
  proposal.append(el("p", "muted", "Choose a request to see what it would change."));

  // ---------- fallbacks ----------
  const fallback = $("#fallback"), chain = $$(".chain li", fallback);
  fallback.hidden = false;
  function tryChain() {
    const on = chain.map((li) => $("button", li).getAttribute("aria-pressed") === "true");
    const winner = on.indexOf(true);
    chain.forEach((li, i) => {
      li.classList.toggle("reached", winner < 0 || i <= winner);
      li.classList.toggle("answers", i === winner);
      $(".state", li).textContent = !on[i] ? "down" : i === winner ? "answers" : "ready";
    });
    const name = (i) => $("b", chain[i]).textContent;
    $(".verdict", fallback).textContent = winner < 0 ? "Nobody is left to answer, so the step stops with an error."
      : winner ? `${name(winner)} answers, and the workflow carries on.` : `${name(0)} answers. The others are only used if it fails.`;
  }
  chain.forEach((li) => $("button", li).addEventListener("click", (e) => {
    const b = e.currentTarget;
    b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true"));
    tryChain();
  }));
  tryChain();

  // ---------- the terminal: one element per line, so CSS can play them ----------
  const term = $(".term code");
  const lines = [[]];
  for (const n of [...term.childNodes]) {
    n.textContent.split("\n").forEach((part, i) => {
      if (i) lines.push([]);
      if (part) lines.at(-1).push(n.nodeType === 1 ? el(n.localName, "", part) : part);
    });
  }
  term.replaceChildren(...lines.map((parts, i) => { const l = el("span", "ln", ...parts); l.style.setProperty("--i", i); return l; }));
  term.lastChild.classList.add("last");

  // ---------- code that follows the canvas ----------
  const view = $(".codeview");
  const pre = $("pre", view);
  const rename = $("#rename");
  const block = (id) => $(`[data-code=${id}]`, view);
  const pick = (id) => $(`[data-pick=${id}]`, view);
  let picked = "route";
  $(".picker", view).hidden = false;
  $(".rename", view).hidden = false;
  // The step's name is in its @node line and in the first line of its docstring: give both an element of their own.
  for (const b of $$("[data-code]", view)) {
    const label = $("b", pick(b.dataset.code)).textContent;
    const [, before, between, after] = b.textContent.match(/^([^]*?label=)'[^']*'([^]*?-> dict:\n    """)([^]*)$/);
    const part = (key, value) => { const el = document.createElement("span"); el.dataset[key] = ""; el.textContent = value; return el; };
    b.replaceChildren(before, part("name", `'${label}'`), between, part("doc", label), after.slice(label.length));
  }
  function choose(id, smooth = true) {
    picked = id;
    $$("[data-pick]", view).forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.pick === id)));
    $$("[data-code]", view).forEach((b) => b.classList.toggle("on", b.dataset.code === id));
    pre.scrollTo({ top: block(id).offsetTop - 14, left: 0, behavior: smooth && !calm.matches ? "smooth" : "auto" });
    rename.value = $("b", pick(id)).textContent;
  }
  $(".picker", view).addEventListener("click", (e) => { const b = e.target.closest("[data-pick]"); if (b) choose(b.dataset.pick); });
  rename.addEventListener("input", () => {
    const name = rename.value;
    $("b", pick(picked)).textContent = name;
    // written the way Python writes text
    const quote = name.includes("'") && !name.includes('"') ? '"' : "'";
    const mark = (s) => { const m = document.createElement("mark"); m.textContent = s; return m; };
    const written = quote + name.replace(/\\/g, "\\\\").replaceAll(quote, `\\${quote}`) + quote;
    $("[data-name]", block(picked)).replaceChildren(mark(written));
    $("[data-doc]", block(picked)).replaceChildren(mark(name.replace(/["\\]/g, "'")));
  });
  choose(picked, false);

  // ---------- tabs ----------
  const list = $(".tabs");
  const tabs = $$("[role=tab]", list);
  const thumb = document.createElement("span");
  thumb.className = "thumb";
  list.prepend(thumb);
  list.hidden = false;
  const place = () => { const t = tabs.find((x) => x.ariaSelected === "true"); thumb.style.width = `${t.offsetWidth}px`; thumb.style.transform = `translateX(${t.offsetLeft}px)`; };
  function show(tab, animate = true) {
    for (const t of tabs) {
      const on = t === tab, panel = document.getElementById(t.getAttribute("aria-controls"));
      t.setAttribute("aria-selected", String(on));
      t.tabIndex = on ? 0 : -1;
      panel.hidden = !on;
      panel.classList.toggle("shown", on && animate);
    }
    place();
    list.scrollTo({ left: tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2, behavior: calm.matches ? "auto" : "smooth" });
  }
  for (const t of tabs) {
    const panel = document.getElementById(t.getAttribute("aria-controls"));
    panel.setAttribute("role", "tabpanel");
    panel.setAttribute("aria-labelledby", t.id);
    t.addEventListener("click", () => show(t));
  }
  list.addEventListener("keydown", (e) => {
    const i = tabs.indexOf(document.activeElement), n = tabs.length;
    const next = { ArrowRight: (i + 1) % n, ArrowLeft: (i + n - 1) % n, Home: 0, End: n - 1 }[e.key];
    if (i < 0 || next === undefined) return;
    e.preventDefault();
    show(tabs[next]);
    tabs[next].focus({ preventScroll: true });
  });
  show(tabs[0], false);
  new ResizeObserver(place).observe(list);
  document.fonts?.ready.then(place);

  // ---------- node search ----------
  const find = $("#find");
  const groups = $$(".group");
  const total = $$(".group li").length;
  $(".find").hidden = false;
  const filter = () => {
    const words = find.value.toLowerCase().split(/\s+/).filter(Boolean);
    let hits = 0;
    for (const g of groups) {
      let any = false;
      for (const li of $$("li", g)) {
        const on = words.every((w) => `${$("h3", g).textContent} ${li.textContent}`.toLowerCase().includes(w));
        li.hidden = !on;
        if (on) { any = true; hits++; }
      }
      g.hidden = !any;
    }
    $(".find p").textContent = !words.length ? "" : hits ? `${hits} of ${total}` : "No node matches. Any web API works through HTTP Request.";
  };
  find.addEventListener("input", () => (document.startViewTransition && !calm.matches ? document.startViewTransition(filter) : filter()));

  // ---------- where you are, in the top bar ----------
  const links = $$(".top nav a");
  const spy = new IntersectionObserver((entries) => {
    for (const x of entries) {
      const link = links.find((a) => a.hash === `#${x.target.id}`);
      if (x.isIntersecting) link.setAttribute("aria-current", "true"); else link.removeAttribute("aria-current");
    }
  }, { rootMargin: "-45% 0px -54% 0px" });
  links.forEach((a) => spy.observe($(a.hash)));
})();
