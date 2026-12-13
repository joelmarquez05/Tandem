"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUp,
  ArrowUpRight,
  Copy,
  Sparkles,
  Square,
  RotateCcw,
} from "lucide-react";
import { Calaix, Boto, avisar } from "@/components/ui";
import { apiGet, apiSend, API_URL, headers, refrescarTot, useApi } from "@/lib/api";
import {
  DEMO_E01,
  DEMO_PROMPTS,
  ReminderDelivery,
  reminderDeliveryText,
  type DemoPrompt,
  type Reminder,
  type ReminderChannel,
} from "./copilot-demo";

type Tool = {
  name: string;
  title: string;
};
type Draft = {
  tipus: string;
  booking_id?: string;
  participant_id?: string;
  resource_id?: string;
  data_inici?: string;
  data_fi?: string;
  inici?: string;
  fi?: string;
  dies?: number;
  activity_id?: string;
  visit_id?: string;
  disponibilitat?: { dia_setmana: number; inici: string; fi: string }[];
};
type Result = {
  error?: string;
  esborrany?: Draft;
  escenari?: { id: string; accio: string };
};
type Trace = {
  type: "tool";
  name: string;
  result: Result;
};
type Event =
  | Trace
  | { type: "answer" | "error"; text: string; tokens?: number };
type Line = {
  role: "user" | "assistant";
  content: string;
  traces?: Trace[];
  error?: boolean;
  tokens?: number;
  demo?: boolean;
  reminder?: Reminder;
  sent?: ReminderChannel;
};
function waitForDemo(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    function onAbort() {
      window.clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort", onAbort, { once: true });
  });
}
function Review({ draft }: { draft: Draft }) {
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
  switch (draft.tipus) {
    case "LIMIT_AVAILABILITY":
      return (
        <>
          <strong>
            {draft.participant_id} · Substitueix la disponibilitat setmanal
          </strong>
          <ul>
            {draft.disponibilitat?.map((slot) => (
              <li key={slot.dia_setmana}>
                {days[slot.dia_setmana]} de {slot.inici} a {slot.fi}
              </li>
            ))}
          </ul>
        </>
      );
    case "BLOCK_RESOURCE":
      return (
        <>
          <strong>Bloqueig de {draft.resource_id}</strong>
          <p>
            Del {draft.data_inici} al {draft.data_fi}, de {draft.inici} a{" "}
            {draft.fi}.
          </p>
        </>
      );
    case "RESULT_DELAY":
      return (
        <>
          <strong>{draft.participant_id} · Retard de l’informe</strong>
          <p>
            {draft.visit_id} · {draft.activity_id} · {draft.dies}{" "}
            {draft.dies === 1 ? "dia" : "dies"}
          </p>
        </>
      );
    case "CANCEL_APPOINTMENT":
      return <strong>Cancel·lació de la cita {draft.booking_id}</strong>;
  }
  return <p>Incidència de tipus «{draft.tipus}».</p>;
}
function TraceView({
  trace,
  title,
  close,
  ready,
}: {
  trace: Trace;
  title: string;
  close: () => void;
  ready: boolean;
}) {
  const r = trace.result;
  const scenario = r.escenari?.id;
  const action = r.esborrany;
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState("");
  const [review, setReview] = useState(false);
  async function register() {
    setLoading(true);
    setErr("");
    try {
      const url = scenario
        ? "/api/incidencies/escenari/" + encodeURIComponent(scenario)
        : "/api/incidencies";
      const i = await apiSend<{ id: string }>("POST", url, action || {});
      close();
      void refrescarTot();
      router.push("/incidencies/" + i.id);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "No s’ha pogut registrar.");
      setLoading(false);
    }
  }
  return (
    <div className="my-2 rounded-xl bg-ruta-clar/60 p-3 text-sm">
      <p className="font-semibold text-ruta-fosc">{title}</p>
      {r.error && (
        <p role="alert" className="text-conflicte">
          No s’ha pogut completar aquesta acció.
        </p>
      )}
      {ready && (scenario || action) && (
        <div className="mt-3">
          {!review ? (
            <Boto mida="sm" onClick={() => setReview(true)}>
              Revisa la incidència
            </Boto>
          ) : (
            <>
              {scenario ? (
                <p>
                  {scenario} · {r.escenari?.accio}
                </p>
              ) : (
                action && <Review draft={action} />
              )}
              <p className="my-2">
                Es crearà una incidència oberta. L’agenda es mantindrà fins que
                validis una alternativa.
              </p>
              <Boto
                mida="sm"
                variant="principal"
                carregant={loading}
                disabled={loading}
                onClick={register}
              >
                Registra la incidència
              </Boto>
              <Boto
                mida="sm"
                variant="fantasma"
                disabled={loading}
                onClick={() => setReview(false)}
              >
                Cancel·la
              </Boto>
              {err && <p role="alert">{err}</p>}
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** Qui fa servir l’assistent: coordinació hi té totes les eines; la resta, la conversa. */
export type PerfilCopilot = "coordinacio" | "equip" | "participant";

function prompts(path: string, perfil: PerfilCopilot) {
  if (perfil === "participant")
    return [
      "Quan és la meva propera visita i quant durarà?",
      "On he d’anar el dia de la visita?",
      "Com puc canviar una cita?",
    ];
  if (perfil === "equip")
    return [
      "Quines cites hi ha aquesta setmana?",
      "Quines regles s’apliquen als trasllats? Cita la pàgina del protocol.",
      "Explica la visita de selecció i les seves activitats.",
    ];
  const [, area, id] = path.split("/");
  const contextual: Record<string, string> = {
    propostes: id
      ? `Compara les alternatives de ${id}. Explica les diferències d’espera i els conflictes comprovats.`
      : "Quines propostes estan pendents de validació?",
    participants: id
      ? `Resum de ${id}, amb disponibilitat i properes cites.`
      : "Quins participants necessiten acompanyant?",
    incidencies: id
      ? `Analitza la incidència ${id}. Qui queda afectat?`
      : "Quines incidències tenim obertes?",
    capacitat: "Quants minuts lliures té el grup PET aquest mes?",
    protocol:
      "Quines regles s’apliquen als trasllats? Cita la pàgina del protocol.",
    planificacio: "Quines propostes estan pendents de validació?",
    agenda: "Resumeix les properes cites de l’assaig.",
  };
  return [
    "Redacta un informe breu per al monitor extern amb l’estat de l’assaig, les incidències i les validacions.",
    "Redacta un full informatiu planer de les properes cites per a P001 i la seva família.",
    contextual[area] || "Quines alertes necessiten atenció avui?",
  ];
}
export function Copilot({
  open,
  close,
  study,
  studyId,
  path,
  perfil = "coordinacio",
}: {
  open: boolean;
  close: () => void;
  study: string;
  studyId?: string;
  path: string;
  perfil?: PerfilCopilot;
}) {
  const coord = perfil === "coordinacio";
  const demoAvailable = coord && studyId === "NEURO-RUTA-02";
  const { data: info, error } = useApi<{ tools: Tool[]; configured: boolean }>(
    open ? "/api/ai/info" : null,
  );
  const [lines, setLines] = useState<Line[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const cancel = useRef<AbortController | null>(null);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => () => cancel.current?.abort(), []);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lines, open]);
  const titles = new Map(info?.tools.map((t) => [t.name, t.title]));
  const suggestions = demoAvailable ? DEMO_PROMPTS : prompts(path, perfil).map((prompt) => ({ prompt }));

  async function sendDemo(example: DemoPrompt) {
    if (busy || cancel.current) return;
    const controller = new AbortController();
    cancel.current = controller;
    const { signal } = controller;
    const conversation: Line[] = [...lines, { role: "user", content: example.prompt }];
    const render = (line: Omit<Line, "role">) => setLines([...conversation, { role: "assistant", ...line }]);
    setBusy(true);
    setQ("");
    render({ content: "" });
    try {
      await waitForDemo(3750, signal);
      const reminder = example.id === "recordatori"
        ? await apiGet<Reminder>("/api/ai/demo/recordatori")
        : undefined;
      signal.throwIfAborted();
      const content = reminder?.missatge ?? DEMO_E01;
      if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        const words = content.match(/\S+\s*/g) ?? [];
        for (let count = 4; count < words.length; count += 4) {
          render({ content: words.slice(0, count).join("") });
          await waitForDemo(65, signal);
        }
      }
      render({ content, demo: true, reminder });
    } catch (e) {
      render({
        content: signal.aborted ? "Consulta aturada." : e instanceof Error ? e.message : "No s’ha pogut completar la consulta.",
        error: true,
      });
    } finally {
      setBusy(false);
      cancel.current = null;
    }
  }

  async function send() {
    const message = q.trim();
    if (busy || cancel.current || !message || !info?.configured) return;
    const controller = new AbortController();
    cancel.current = controller;
    const turns = lines.filter((x) => !x.error && x.content);
    const demoAnswer = turns.find((x) => x.demo);
    const recent = turns.slice(-8);
    const history = (demoAnswer && !recent.includes(demoAnswer) ? [demoAnswer, ...turns.slice(-7)] : recent)
      .map((x) => ({
        role: x.role,
        content: (x.sent ? x.content + "\n\n" + reminderDeliveryText(x.sent) : x.content).slice(0, 4000),
      }));
    setBusy(true);
    setQ("");
    const userLine: Line = { role: "user", content: message };
    const traces: Trace[] = [];
    function render(content = "", error = false, tokens?: number) {
      const assistantLine: Line = { role: "assistant", content, error, tokens, traces: [...traces] };
      setLines((current) => [
        ...current.slice(0, lines.length),
        userLine,
        assistantLine,
      ]);
    }
    render();
    try {
      const response = await fetch(API_URL + "/api/ai/chat", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ message, history, page: path, demo: Boolean(demoAnswer) }),
        signal: controller.signal,
      });
      if (!response.ok || !response.body) {
        const e = await response.json();
        throw new Error(
          typeof e.detail === "string"
            ? e.detail
            : e.error || "Revisa els camps de la consulta.",
        );
      }
      const reader = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader();
      let buffer = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        const records = (buffer + value).split("\n");
        buffer = records.pop() || "";
        for (const part of records.filter(Boolean)) {
          const e: Event = JSON.parse(part);
          if (e.type === "tool") {
            traces.push(e);
            render();
          } else if (e.type === "error") throw Error(e.text);
          else {
            render(e.text, false, e.tokens);
            return;
          }
        }
      }
      throw Error("Resposta interrompuda.");
    } catch (e) {
      render(
        controller.signal.aborted
          ? "Consulta aturada."
          : e instanceof SyntaxError
            ? "No s’ha pogut llegir la resposta de l’assistent."
            : e instanceof TypeError
              ? "No hi ha connexió amb l’API."
              : e instanceof Error
                ? e.message
                : "No s’ha pogut completar la consulta.",
        true,
      );
      setQ(message);
    } finally {
      setBusy(false);
      cancel.current = null;
    }
  }
  return (
    <Calaix obert={open} tancar={close} titol="TrIA">
      <div className="copilot">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-bold">{study}</span>
          <button
            className="flex items-center gap-1"
            disabled={busy}
            onClick={() => {
              setQ("");
              setLines([]);
            }}
          >
            <RotateCcw size={14} />
            Nova consulta
          </button>
        </div>
        <div
          ref={log}
          aria-live="polite"
          className="min-h-0 flex-1 overflow-y-auto py-5"
        >
          {lines.length === 0 && (
            <div className="my-3">
              <Sparkles size={32} className="mb-4 text-ruta" />
              <h3 className="mb-4 text-2xl font-bold tracking-tight">
                {perfil === "participant" ? "En què et puc ajudar?" : "Què vols explorar?"}
              </h3>
              {perfil === "participant" && (
                <p className="mb-4 text-tinta-2">
                  Pregunta pels teus dies de visita, on has d’anar o com demanar un canvi. Els dubtes de salut, consulta’ls sempre amb l’equip.
                </p>
              )}
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion.prompt}
                  className="mb-2 flex w-full items-center justify-between gap-4 rounded-xl border border-linia bg-white p-4 text-left hover:border-ruta"
                  onClick={() => "id" in suggestion ? void sendDemo(suggestion) : setQ(suggestion.prompt)}
                >
                  {suggestion.prompt}
                  <ArrowUpRight size={17} className="shrink-0" />
                </button>
              ))}
            </div>
          )}
          {lines.map((l, i) => (
            <div
              key={i}
              className={
                l.role === "user"
                  ? "ml-10 mb-4 rounded-2xl bg-paper-2 p-4"
                  : "mb-5"
              }
            >
              {coord && l.traces?.map((t, j) => (
                <TraceView
                  key={j}
                  trace={t}
                  title={titles.get(t.name) || t.name}
                  close={close}
                  ready={!busy && !l.error && i === lines.length - 1}
                />
              ))}
              <p
                className={
                  l.error ? "text-conflicte" : "whitespace-pre-wrap break-words"
                }
              >
                {l.content
                  ? l.content
                      .split(/\*\*([^*]+)\*\*/g)
                      .map((s, k) => (k % 2 ? <strong key={k}>{s}</strong> : s))
                  : "Preparant la resposta…"}
              </p>
              {l.reminder && (
                <ReminderDelivery
                  reminder={l.reminder}
                  sent={l.sent}
                  onSent={(sent) => setLines((current) => current.map((line) => line.reminder === l.reminder ? { ...line, sent } : line))}
                />
              )}
              {l.role === "assistant" && l.content && !l.error && !busy && (
                <div className="mt-2.5 flex flex-wrap items-center gap-3 text-xs text-tinta-2">
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-semibold text-ruta hover:underline"
                    onClick={async () => {
                      await navigator.clipboard.writeText(l.content);
                      avisar("Document copiat al porta-retalls");
                    }}
                  >
                    <Copy size={13} aria-hidden="true" />
                    Copia
                  </button>
                  {perfil !== "participant" && l.tokens && (
                    <small className="ml-auto text-tinta-3">
                      {l.tokens.toLocaleString("ca-ES")} tokens
                    </small>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
        {error && (
          <p role="alert" className="text-conflicte">
            No s’ha pogut connectar amb l’assistent.
          </p>
        )}
        {info && !info.configured && (
          <p className="text-sm">
            {coord
              ? "L’assistent encara no està configurat en aquest servidor."
              : "L’assistent encara no està configurat en aquest servidor. Mentrestant, pots contactar amb l’equip."}
          </p>
        )}
        <div className="rounded-2xl border border-linia-forta bg-white p-3 focus-within:border-ruta">
          <textarea
            rows={3}
            aria-label="Consulta a TrIA"
            maxLength={4000}
            className="w-full resize-none outline-none!"
            value={q}
            disabled={busy}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing
              ) {
                e.preventDefault();
                void send();
              }
            }}
            placeholder={
              perfil === "participant"
                ? "Escriu la teva pregunta…"
                : coord
                  ? "Pregunta per l’assaig o descriu un canvi…"
                  : "Pregunta per l’assaig o pel protocol…"
            }
          />
          <div className="flex justify-end">
            <Boto
              variant="principal"
              disabled={!busy && (!q.trim() || !info?.configured)}
              onClick={() => (busy ? cancel.current?.abort() : void send())}
            >
              {busy ? (
                <>
                  <Square size={14} />
                  Atura
                </>
              ) : (
                <>
                  <ArrowUp size={16} />
                  Envia
                </>
              )}
            </Boto>
          </div>
        </div>
        {perfil === "participant" && (
          <p className="text-xs text-tinta-3">Respostes automàtiques amb dades de prova. No substitueixen l’equip de l’estudi.</p>
        )}
      </div>
    </Calaix>
  );
}
