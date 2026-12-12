"use strict";
const $ = (id) => document.getElementById(id);
const paths = {
  plus: "M12 5v14M5 12h14",
  up: "M12 20V4m-7 7 7-7 7 7",
  x: "m6 6 12 12M6 18 18 6",
  down: "m6 9 6 6 6-6",
  go: "M6 18 18 6M6 6h12v12",
  spark:
    "M10 3C11 10 12 11 19 12Q11 13 10 21Q9 13 1 12Q9 11 10 3ZM19 1v6m-3-3h6M19 17v5m-2.5-2.5h5",
  branch:
    "M5 8v8m0 0c0-6 14-1 14-8M5 8a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM5 22a3 3 0 1 0 0-6 3 3 0 1 0 0 6ZM19 8a3 3 0 1 0 0-6 3 3 0 1 0 0 6Z",
  box: "m12 2 9 5v10l-9 5-9-5V7Zm-9 5 9 5 9-5M12 12v10m-4-17.5 9 5",
  info: "M22 12a10 10 0 1 0-20 0 10 10 0 1 0 20 0ZM12 11v6m0-10v.5",
  menu: "M3 5h18M3 12h18M3 19h18",
  study: "M4 20V4q0-2 2-2h13v16H6a2 2 0 0 0 0 4h13M9 7h6M9 11h4",
  shield: "M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM8 12l3 3 5-6",
  clip: "m21 10-10 10a6 6 0 0 1-8-8l10-10a4 4 0 0 1 6 6L9 18a2 2 0 0 1-3-3l9-9",
  chat: "M3 20V6q0-3 3-3h12q3 0 3 3v9q0 3-3 3H7Z",
  calendar: "M3 5h18v16H3ZM7 3v5m10-5v5M3 10h18m-14 5h3m4 0h3",
  person: "M16 8a4.5 4.5 0 1 0-9 0 4.5 4.5 0 1 0 9 0ZM3.5 21q0-6 8-6t8 6",
  sliders: "M3 7h4m4 0h10M3 17h10m4 0h4M7 4h4v6H7ZM13 14h4v6h-4Z",
  copy: "M9 8h12v13H9zM5 16H3V3h12v2",
  stop: "M6 6h12v12H6Z",
  file: "M5 2h10l4 4v16H5ZM14 2v5h5M9 12h6m-6 4h6",
};
function node(tag, text = "", cls = "") {
  const n = document.createElement(tag);
  n.textContent = text;
  n.className = cls;
  return n;
}
function drawIcon(el, name) {
  el.setAttribute("aria-hidden", "true");
  el.innerHTML =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    paths[name] +
    '"/></svg>';
}
function icon(name) {
  const el = node("i");
  drawIcon(el, name);
  return el;
}
document
  .querySelectorAll("[data-icon]")
  .forEach((el) => drawIcon(el, el.dataset.icon));
function button(text, action, cls = "mini", symbol) {
  const n = node("button", text, cls);
  n.onclick = action;
  n.type = "button";
  if (symbol) n.prepend(icon(symbol));
  return n;
}
function tile(parent, symbol, title, description, action) {
  const b = button("", action, "tile", symbol);
  const c = node("span");
  c.append(node("strong", title), node("p", description));
  b.append(c, icon("go"));
  parent.append(b);
}
function ribbon() {
  const c = $("wave"),
    w = c.clientWidth,
    h = c.clientHeight;
  if (!w || !h) return;
  const scale = Math.min(3, window.devicePixelRatio || 1.5);
  c.width = w * scale;
  c.height = h * scale;
  const g = c.getContext("2d");
  g.scale((w * scale) / 420, (h * scale) / 230);
  const ink = g.createLinearGradient(0, 0, 420, 0);
  [
    [0, 0],
    [0.18, 0.38],
    [0.48, 1],
    [0.85, 0.85],
    [1, 0],
  ].forEach(([p, a]) => ink.addColorStop(p, "rgba(0,47,167," + a + ")"));
  g.strokeStyle = ink;
  g.lineWidth = 0.85;
  for (let i = 0; i < 53; i++) {
    const t = i / 52;
    g.beginPath();
    g.moveTo(0, 143 - 40 * t);
    g.bezierCurveTo(100, 135 + 80 * t, 132, -80 + 425 * t, 242, 126 - 52 * t);
    g.bezierCurveTo(316, 277 - 421 * t, 350, -38 + 235 * t, 426, 102 + 45 * t);
    g.stroke();
  }
}
new ResizeObserver(ribbon).observe($("wave"));
const prompts = [
  [
    "branch",
    "Simula una incidència",
    "Què passa si s’avaria la ressonància?",
    "Simula l’escenari E01. Quina cita queda afectada i quines alternatives hi ha?",
  ],
  [
    "calendar",
    "Explica una franja",
    "Per què la RM no pot començar a les 13:15?",
    "Comprova la franja de P001 per a A05 de la visita S el 02/02/2027 a les 13:15. Per què no hi cap? Compara-la amb les 13:00.",
  ],
  [
    "person",
    "Canvia la disponibilitat",
    "P003 només pot venir dimarts i divendres.",
    "P003 només pot venir dimarts i divendres de 08:00 a 12:00. Genera la restricció i explica’n l’impacte.",
  ],
  [
    "sliders",
    "Defineix prioritats",
    "Com podem reduir els dies presencials?",
    "Prioritza minimitzar els dies presencials i, després, el temps d’espera. Converteix-ho en objectius per al planificador.",
  ],
];
prompts.forEach(([symbol, title, desc, prompt]) =>
  tile($("suggestions"), symbol, title, desc, () => prefill(prompt)),
);
let info,
  current,
  view = "chat",
  controller = null;
const conversations = [];
const scenarios = [
  "Avaria de ressonància",
  "Cancel·lació del consentiment",
  "Equip PET fora de servei",
  "Retard d’un informe",
  "Canvi de disponibilitat",
  "Saturació del grup PET",
];
const pageNames = { chat: "Assistent", scenarios: "Escenaris", tools: "Eines" };
function modal(title, ...items) {
  $("heading").textContent = title;
  $("body").replaceChildren(...items);
  $("panel").showModal();
}
$("close").onclick = () => $("panel").close();
$("shade").onclick = () => document.body.classList.remove("open");
$("menu").onclick = () => document.body.classList.toggle("open");
document.addEventListener("keydown", (ev) => {
  if (ev.key === "Escape") $("shade").click();
});
function show(mode) {
  $("shade").click();
  view = mode;
  $("chat").hidden = mode !== "chat";
  $("catalog").hidden = mode === "chat";
  $("crumb").textContent = pageNames[mode];
  document
    .querySelectorAll("nav button")
    .forEach((n) => n.classList.toggle("active", n.dataset.view === view));
  if (view !== "chat") {
    $("filter").value = "";
    $("pageTitle").textContent = pageNames[mode];
    $("catalog").scrollTop = 0;
    $("subtitle").textContent =
      mode === "tools"
        ? "Executa les eines amb JSON editable. Les proves locals no consumeixen tokens."
        : "Cada simulació parteix de l’agenda inicial del 31 de gener de 2027.";
    list();
  } else scrollEnd();
}
document
  .querySelectorAll("nav button")
  .forEach((n) => (n.onclick = () => show(n.dataset.view)));
$("presets").onclick = () => show("scenarios");
$("filter").oninput = list;
function list() {
  const parent = $("items");
  parent.replaceChildren();
  if (!info) {
    parent.append(node("p", "No s’han pogut carregar les dades."));
    return;
  }
  const q = $("filter").value.toLowerCase();
  if (view === "tools") {
    info.tools.forEach((t) => {
      if ([t.name, t.title, t.description].join(" ").toLowerCase().includes(q))
        tile(parent, "box", t.title, t.description, () => openTool(t));
    });
  } else {
    info.scenarios.forEach((s, i) => {
      const label = s.scenario_id + " · " + scenarios[i];
      if ((label + s.accio + s.target_id).toLowerCase().includes(q))
        tile(parent, "branch", label, s.accio, () =>
          openTool(find("simula_escenari"), { escenari: s.scenario_id }, label),
        );
    });
  }
  if (!parent.childElementCount)
    parent.append(node("p", "No hi ha coincidències."));
}
const pretty = (v) => JSON.stringify(v, null, 2);
const find = (name) => info?.tools.find((t) => t.name === name);
async function request(path, data) {
  const r = await fetch(
    "/api/ai/" + path,
    data
      ? {
          headers: { "Content-Type": "application/json" },
          method: "POST",
          body: JSON.stringify(data),
        }
      : {},
  );
  const result = await r.json();
  if (!r.ok) throw Error(result.error || "Error de connexió.");
  return result;
}
function download(data, name) {
  const a = node("a");
  a.href = URL.createObjectURL(
    new Blob([pretty(data)], { type: "application/json" }),
  );
  a.download = name + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
function proposal(data) {
  const patch = data.patch;
  const card = node("div", "", "proposal"),
    dl = node("dl");
  card.append(node("strong", "Proposta pendent de revisió"), dl);
  const row = (name, value) => {
    if (value !== undefined) dl.append(node("dt", name), node("dd", value));
  };
  const days = [
    "",
    "Dilluns",
    "Dimarts",
    "Dimecres",
    "Dijous",
    "Divendres",
    "Dissabte",
    "Diumenge",
  ];
  const goals = {
    visit_days: "Dies presencials",
    waiting_minutes: "Espera",
    travel: "Desplaçaments",
    confirmed_changes: "Canvis de cites confirmades",
    d0_deviation: "Desviació de D0",
  };
  const labels = {
    LIMIT_AVAILABILITY: "Disponibilitat obligatòria",
    PREFER_AVAILABILITY: "Preferència horària",
    BLOCK_RESOURCE: "Bloqueig de recurs",
    BLOCK_GROUP: "Bloqueig de grup",
    CANCEL_APPOINTMENT: "Cancel·lació",
    RESULT_DELAY: "Retard d’informe",
    TEMPORAL_WINDOW: "Finestra de visita",
    OPTIMIZATION_PROFILE: "Prioritats d’optimització",
  };
  row("Canvi", labels[patch.type] || patch.type);
  row("Identificador", patch.target_id || patch.visit_id);
  if (patch.reference) row("Referència", patch.reference);
  if (patch.days_of_week)
    row("Dies", patch.days_of_week.map((i) => days[i]).join(", "));
  if (patch.date_from)
    row("Període", [...new Set([patch.date_from, patch.date_to])].join(" – "));
  if (patch.start_time)
    row("Horari", patch.start_time + " – " + patch.end_time);
  if (patch.minimize_in_order)
    row("Ordre", patch.minimize_in_order.map((k) => goals[k]).join(" → "));
  if (patch.min_offset_days != null)
    row(
      "Interval",
      patch.min_offset_days + " a " + patch.max_offset_days + " dies",
    );
  if (data.amb_retard)
    row("Nova previsió", data.amb_retard.replace("T", " · "));
  if (data.cites_afectades)
    row(
      "Cites afectades",
      data.cites_afectades.join(", ") || "Cap a l’agenda inicial",
    );
  if (data.sense_PET_obligatori)
    row("Sense PET", data.sense_PET_obligatori.length + " participants");
  if (data.minuts_actuals_setmana !== undefined && patch.strength === "HARD")
    row(
      "Minuts setmanals",
      data.minuts_actuals_setmana + " → " + data.minuts_franges_indicades,
    );
  card.append(
    button(
      "Exporta proposta",
      () =>
        download({ patch, requires_review: true, applied: false }, "proposta"),
      "mini",
      "file",
    ),
  );
  return card;
}
function output(parent, event, showProposal = true) {
  const value = event.result;
  const data = value.simulacio || value;
  if (data.patch && showProposal) parent.append(proposal(data));
  parent.append(
    node("pre", pretty(value)),
    button("Descarrega JSON", () => download(value, event.name)),
  );
}
function openTool(t, args = t.example, title = t.title) {
  const label = node("label", "Arguments JSON · " + t.name);
  label.htmlFor = "args";
  const editor = node("textarea", "", "json");
  editor.id = "args";
  editor.value = pretty(args);
  editor.rows = Math.min(12, editor.value.split("\n").length + 1);
  const result = node("div");
  function parse() {
    try {
      return JSON.parse(editor.value);
    } catch {
      throw Error("El JSON no és vàlid.");
    }
  }
  const run = button(
    "Executa localment",
    async () => {
      run.disabled = true;
      result.replaceChildren();
      try {
        const data = await request("tools/" + t.name, {
          args: parse(),
          plans: current.plans,
        });
        result.append(node("h3", "Resultat local"));
        output(result, { ...data, name: t.name });
        result.scrollIntoView({ block: "nearest" });
      } catch (e) {
        result.append(node("p", e.message, "warn"));
      } finally {
        run.disabled = false;
      }
    },
    "primary",
  );
  const explain = button(
    "Pregunta a Flow AI",
    () => {
      try {
        const input = parse();
        const quote =
          t.name === "extreu_finestra"
            ? " Text original: " + input.fragment
            : "";
        prefill(
          "Utilitza l’eina " +
            t.name +
            " amb aquests arguments i explica el resultat. " +
            pretty(input) +
            quote,
        );
      } catch (e) {
        result.replaceChildren(node("p", e.message, "warn"));
      }
    },
    "mini",
    "spark",
  );
  modal(title, node("p", t.description), label, editor, run, explain, result);
}
function prefill(text) {
  if (controller) {
    modal(
      "Consulta en curs",
      node("p", "Espera que acabi o atura la consulta des de l’assistent."),
    );
    return;
  }
  $("panel").close();
  show("chat");
  $("question").value = text;
  $("question").focus();
}
const sample = [
  {
    status: "FEASIBLE",
    appointments: ["P001 · AP002 · 02/02/2027 13:00"],
    metrics: { visit_days: 2, waiting_minutes: 50 },
    evidence: [
      {
        rule_id: "R07",
        candidate: "13:15",
        detail:
          "La reserva de 60 minuts acabaria a les 14:15. El recurs tanca a les 14:00.",
      },
    ],
  },
  {
    status: "FEASIBLE",
    appointments: ["P001 · AP002 · 04/02/2027 08:00"],
    metrics: { visit_days: 3, waiting_minutes: 20 },
    evidence: [],
  },
];
$("attach").onclick = () => {
  const input = node("input");
  input.type = "file";
  input.accept = ".json";
  input.multiple = true;
  const status = node("p");
  const choose = (plans) => {
    current.plans = plans;
    attachment();
    prefill(
      plans.length === 2
        ? "Compara els dos plans adjunts i explica els avantatges de cada alternativa."
        : "Explica el resultat del planificador adjunt i les restriccions implicades.",
    );
  };
  input.onchange = async () => {
    try {
      const files = Array.from(input.files);
      if (!files.length) return;
      if (files.length > 2 || files.reduce((sum, f) => sum + f.size, 0) > 30000)
        throw Error();
      const plans = (
        await Promise.all(files.map(async (f) => JSON.parse(await f.text())))
      ).flat();
      await request("tools/compara_plans", { plans, args: {} });
      choose(plans);
    } catch {
      status.textContent =
        "Revisa l’esquema. Admetem un o dos plans JSON de fins a 30 kB en total.";
    }
  };
  modal(
    "Adjunta plans",
    node(
      "p",
      "Selecciona resultats sintètics del planificador. S’enviaran a OpenAI quan facis la consulta. Els plans d’exemple són il·lustratius.",
    ),
    input,
    status,
    button("Carrega exemples", () => choose(sample), "primary"),
    button("Descarrega plantilla", () => download(sample, "plans-exemple")),
    node("pre", pretty(sample[0])),
  );
};
function attachment() {
  const n = current.plans.length;
  $("attached").hidden = !n;
  $("attached").replaceChildren(
    node("span", n === 1 ? "1 pla adjunt" : n + " plans adjunts"),
    button(
      "Treu",
      () => {
        current.plans = [];
        attachment();
      },
      "mini",
      "x",
    ),
  );
}
function scrollEnd() {
  $("scroll").scrollTop = $("scroll").scrollHeight;
}
function historyList() {
  const box = $("recent");
  box.replaceChildren();
  conversations.forEach((c) => {
    if (!c.title) return;
    const b = button("", () => select(c), "", "chat");
    b.title = c.title;
    b.append(node("span", c.title));
    box.append(b);
  });
  if (!box.childElementCount)
    box.append(node("p", "Encara no hi ha consultes.", "empty"));
}
function select(c) {
  if (controller) return;
  current = c;
  show("chat");
  $("question").value = "";
  $("landing").hidden = !!c.title;
  $("thread").replaceChildren(c.thread);
  c.thread.hidden = !c.title;
  attachment();
  historyList();
  scrollEnd();
}
function reset() {
  if (controller) return;
  select({ messages: [], plans: [], thread: node("div") });
}
$("new").onclick = reset;
$("study").onclick = () => {
  if (!info) return;
  const s = info.summary;
  modal(
    "NEURO-RUTA 02",
    node(
      "p",
      "Dades sintètiques de Sant Pau per a BitsxLaMarató 2026. Ús exclusiu per a la hackató.",
    ),
    node("pre", pretty(s)),
    button("Consulta les regles", () =>
      openTool(find("regles"), { regla: "" }),
    ),
  );
};
$("model").onclick = () =>
  modal(
    "GPT-6 Luna",
    node("p", "Raonament alt · Responses API"),
    node(
      "p",
      info?.configured
        ? "El servidor té una clau configurada. Les consultes a OpenAI poden generar costos."
        : "Revisa OPENAI_API_KEY al fitxer .env i reinicia el servidor.",
    ),
    node(
      "p",
      "S’envien el missatge, fins a vuit missatges anteriors, els plans adjunts i els resultats de les eines utilitzades. Les converses del laboratori es perden en recarregar la pàgina.",
    ),
    node(
      "p",
      "Les eines locals no modifiquen cites ni envien comunicacions. Les franges són candidates pendents de validació.",
    ),
  );
function messageText(text) {
  const el = node("div", "", "message");
  text.split(/(\*\*[^*\n]+\*\*|\x60[^\x60\n]+\x60)/g).forEach((part) => {
    if (part.startsWith("**") && part.endsWith("**"))
      el.append(node("strong", part.slice(2, -2)));
    else if (part.startsWith("\x60") && part.endsWith("\x60"))
      el.append(node("code", part.slice(1, -1)));
    else el.append(document.createTextNode(part));
  });
  return el;
}
function busy(state) {
  $("send").replaceChildren(icon(state ? "stop" : "up"));
  $("send").setAttribute("aria-label", state ? "Atura" : "Envia la consulta");
  ["question", "new", "attach"].forEach((id) => ($(id).disabled = state));
  document
    .querySelectorAll("#recent button")
    .forEach((n) => (n.disabled = state));
}
async function* records(stream) {
  const reader = stream.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    const lines = (buffer + value).split("\n");
    buffer = lines.pop();
    for (const line of lines) if (line) yield JSON.parse(line);
  }
  if (buffer.trim()) yield JSON.parse(buffer);
}
$("composer").onsubmit = async (ev) => {
  ev.preventDefault();
  if (controller) {
    controller.abort();
    return;
  }
  const q = $("question").value.trim();
  if (!q || !info) {
    $("question").focus();
    return;
  }
  const c = current;
  if (!c.title) {
    c.title = q.slice(0, 70);
    conversations.unshift(c);
    conversations.splice(15);
    historyList();
    $("landing").hidden = true;
    c.thread.hidden = false;
  }
  $("question").value = "";
  controller = new AbortController();
  busy(true);
  const reply = node("article", "", "assistant"),
    mark = node("div", "Flow AI", "wordmark");
  mark.prepend(icon("spark"));
  const progress = node("div", "Analitzant la consulta…", "loading");
  reply.append(mark, progress);
  c.thread.append(node("div", q, "user"), reply);
  scrollEnd();
  let answered = false;
  try {
    const r = await fetch("/api/ai/chat", {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: q,
        history: c.messages.slice(-8),
        plans: c.plans,
      }),
    });
    if (!r.ok) throw Error((await r.json()).error);
    for await (const e of records(r.body)) {
      if (e.type === "error") throw Error(e.text);
      if (e.type === "tool") {
        const details = node("details", "", "trace");
        const label = [
          find(e.name)?.title || e.name,
          e.args?.regla || e.args?.escenari || e.args?.hora,
        ]
          .filter(Boolean)
          .join(" · ");
        details.append(
          node(
            "summary",
            label + (e.result.error ? " · Revisa les dades" : " · Veure dades"),
          ),
          node("pre", pretty(e.args)),
        );
        output(details, e, false);
        progress.before(details);
        const data = e.result.simulacio || e.result;
        if (data.patch) progress.before(proposal(data));
        progress.textContent = "Preparant l’explicació…";
      } else if (e.type === "answer") {
        answered = true;
        const copy = button(
          "Copia",
          async () => {
            try {
              await navigator.clipboard.writeText(e.text);
              copy.textContent = "Copiat";
            } catch {
              copy.textContent = "Copia el text manualment";
            }
          },
          "mini",
          "copy",
        );
        const meta = node("div", "", "meta");
        meta.append(
          copy,
          node(
            "span",
            e.calls +
              " " +
              (e.calls === 1 ? "crida" : "crides") +
              " · " +
              e.tokens.toLocaleString("ca-ES") +
              " tokens",
          ),
        );
        reply.append(messageText(e.text), meta);
        c.messages.push(
          { role: "user", content: q },
          { role: "assistant", content: e.text.slice(0, 4000) },
        );
      }
      scrollEnd();
    }
    if (!answered) throw Error("La resposta s’ha interromput.");
  } catch (err) {
    const msg =
      err.name === "AbortError"
        ? "Consulta aturada."
        : err instanceof TypeError
          ? "No s’ha pogut connectar amb el servidor."
          : err.message;
    reply.append(
      node("p", msg, "warn"),
      button("Recupera la consulta", () => prefill(q)),
    );
  } finally {
    progress.remove();
    controller = null;
    busy(false);
    scrollEnd();
    $("question").focus();
  }
};
$("question").onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) {
    e.preventDefault();
    $("composer").requestSubmit();
  }
};
reset();
request("info")
  .then((data) => {
    info = data;
    $("count").textContent = info.tools.length;
    $("cases").textContent = info.scenarios.length;
    $("dot").classList.toggle("on", info.configured);
    if (!info.configured)
      $("landing").append(
        node(
          "p",
          "Falta la clau d’OpenAI. Les eines locals continuen disponibles.",
          "warn",
        ),
      );
    if (view !== "chat") list();
  })
  .catch((e) => {
    $("landing").replaceChildren(node("p", e.message, "warn"));
  });
