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
