"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUp,
  ArrowUpRight,
  Copy,
  FileDown,
  Sparkles,
  Square,
  SlidersHorizontal,
  Download,
  RotateCcw,
  Paperclip,
} from "lucide-react";
import { Calaix, Boto, avisar, controlCls } from "@/components/ui";
import { apiSend, API_URL, headers, refrescarTot, useApi } from "@/lib/api";

type Tool = {
  name: string;
  title: string;
  description: string;
  example: Record<string, unknown>;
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
  patch?: Record<string, unknown>;
  esborrany?: Draft;
  escenari?: { id: string; accio: string };
  impacte?: { cites_afectades: string[]; participants: string[] };
};
type Trace = {
  type: "tool";
  name: string;
  args: Record<string, unknown>;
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
};
const stringify = (v: unknown) => JSON.stringify(v, null, 2);
function downloadText(text: string, filename = "tandem-document.txt") {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
function download(v: unknown) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([stringify(v)], { type: "application/json" }),
  );
  link.download = "tandem-resultat.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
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
  return <pre>{stringify(draft)}</pre>;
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
      <details>
        <summary className="cursor-pointer font-bold text-ruta-fosc">
          {title} · {r.error ? "Revisa la consulta" : "Veure dades"}
        </summary>
        <pre className="my-2 max-h-60 overflow-auto whitespace-pre-wrap break-all rounded-lg bg-white p-2 text-xs">
          {stringify({ arguments: trace.args, resultat: r })}
        </pre>
        <button onClick={() => download(r)} className="flex items-center gap-1">
          <Download size={14} />
          Descarrega JSON
        </button>
      </details>
      {r.error && (
        <p role="alert" className="text-conflicte">
          {r.error}
        </p>
      )}
      {r.impacte && (
        <p className="mt-1">
          {r.impacte.cites_afectades.length} cites afectades ·{" "}
          {r.impacte.participants.length} participants
        </p>
      )}
      {r.patch && (
        <button
          className="mt-2 text-ruta-fosc underline"
          onClick={() =>
            download({ patch: r.patch, requires_review: true, applied: false })
          }
        >
          Exporta proposta
        </button>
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

function toolExample(tool: Tool, path: string) {
  const [, area, id] = path.split("/");
  const args = { ...tool.example };
  if (area === "propostes" && id && "proposta" in args) args.proposta = id;
  if (area === "incidencies" && id && "incidencia" in args)
    args.incidencia = id;
  if (area === "participants" && id && "participant" in args)
    args.participant = id;
  return args;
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
      ? `Compara les alternatives de ${id}. Explica la recomanació, les diferències d’espera i els conflictes comprovats.`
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
  path,
  perfil = "coordinacio",
}: {
  open: boolean;
  close: () => void;
  study: string;
  path: string;
  perfil?: PerfilCopilot;
}) {
  const coord = perfil === "coordinacio";
  const { data: info, error } = useApi<{ tools: Tool[]; configured: boolean }>(
    open ? "/api/ai/info" : null,
  );
  const [lines, setLines] = useState<Line[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [tool, setTool] = useState<Tool | null>(null);
  const [args, setArgs] = useState("");
  const [plans, setPlans] = useState<unknown[]>([]);
  const [warning, setWarning] = useState("");
  const cancel = useRef<AbortController | null>(null);
  const log = useRef<HTMLDivElement>(null);
  useEffect(() => () => cancel.current?.abort(), []);
  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lines, open]);
  const titles = new Map(info?.tools.map((t) => [t.name, t.title]));
  async function send() {
    if (busy || (!tool && (!q.trim() || !info?.configured))) return;
    const message = q.trim();
    const controller = new AbortController();
    cancel.current = controller;
    const history = lines
      .filter((x) => !x.error && x.content)
      .slice(-8)
      .map((x) => ({ role: x.role, content: x.content.slice(0, 4000) }));
    setWarning("");
    setBusy(true);
    if (!tool) setQ("");
    const conversation: Line[] = [
      ...lines,
      { role: "user", content: tool ? tool.title : message },
    ];
    const traces: Trace[] = [];
    function render(content = "", error = false, tokens?: number) {
      setLines([
        ...conversation,
        { role: "assistant", content, error, tokens, traces: [...traces] },
      ]);
    }
    render();
    try {
      if (tool) {
        const input = JSON.parse(args);
        const { result } = await apiSend<{ result: Result }>(
          "POST",
          "/api/ai/tools/" + tool.name,
          { args: input, plans },
        );
        traces.push({ type: "tool", name: tool.name, args: input, result });
        render("Consulta local completada.");
        return;
      }
      const response = await fetch(API_URL + "/api/ai/chat", {
        method: "POST",
        headers: headers(),
        body: JSON.stringify({ message, history, plans, page: path }),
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
            ? "Revisa el format JSON."
            : e instanceof TypeError
              ? "No hi ha connexió amb l’API."
              : e instanceof Error
                ? e.message
                : "No s’ha pogut completar la consulta.",
        true,
      );
      if (!tool) setQ(message);
    } finally {
      setBusy(false);
      cancel.current = null;
    }
  }
  return (
    <Calaix obert={open} tancar={close} titol="Flow AI">
      <div className="copilot">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="font-bold">{coord ? `${study} · GPT-6 Luna` : study}</span>
          <button
            className="flex items-center gap-1"
            disabled={busy}
            onClick={() => {
              setQ("");
              setTool(null);
              setPlans([]);
              setLines([]);
              setWarning("");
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
              {prompts(path, perfil).map((p) => (
                <button
                  key={p}
                  className="mb-2 flex w-full items-center justify-between gap-4 rounded-xl border border-linia bg-white p-4 text-left hover:border-ruta"
                  onClick={() => {
                    setQ(p);
                    setTool(null);
                  }}
                >
                  {p}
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
                  : "Analitzant la consulta…"}
              </p>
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
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 font-semibold text-tinta-2 hover:text-tinta hover:underline"
                    onClick={() => downloadText(l.content, "tandem-esborrany.txt")}
                  >
                    <FileDown size={13} aria-hidden="true" />
                    Descarrega .txt
                  </button>
                  {l.tokens && (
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
            No s’han pogut carregar les eines.
          </p>
        )}
        {info && !info.configured && (
          <p className="text-sm">
            {coord
              ? "Sense clau d’OpenAI. Les eines locals estan disponibles."
              : "L’assistent encara no està configurat en aquest servidor. Mentrestant, pots contactar amb l’equip."}
          </p>
        )}
        {warning && (
          <p role="alert" className="text-conflicte">
            {warning}
          </p>
        )}
        {coord && (
        <div className="flex items-center gap-2">
          <SlidersHorizontal size={17} />
          <select
            disabled={busy}
            aria-label="Mode de consulta"
            className={controlCls}
            value={tool?.name || ""}
            onChange={(e) => {
              const t =
                info?.tools.find((t) => t.name === e.target.value) || null;
              setTool(t);
              setArgs(stringify(t ? toolExample(t, path) : {}));
            }}
          >
            <option value="">
              Assistent · {info?.tools.length || 0} eines
            </option>
            <optgroup label="Proves locals sense consumir tokens">
              {info?.tools.map((t) => (
                <option key={t.name} value={t.name}>
                  {t.title}
                </option>
              ))}
            </optgroup>
          </select>
        </div>
        )}
        {tool && <p className="text-sm text-tinta-2">{tool.description}</p>}
        <div className="rounded-2xl border border-linia-forta bg-white p-3 focus-within:border-ruta">
          <textarea
            rows={tool ? 5 : 3}
            aria-label="Consulta a Flow AI"
            maxLength={4000}
            className="w-full resize-none outline-none!"
            value={tool ? args : q}
            disabled={busy}
            onChange={(e) =>
              tool ? setArgs(e.target.value) : setQ(e.target.value)
            }
            onKeyDown={(e) => {
              if (
                !tool &&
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
          <div className="flex items-center justify-between gap-2">
            {!coord ? (
              <span />
            ) : plans.length ? (
              <button onClick={() => setPlans([])}>
                Treu els plans ({plans.length})
              </button>
            ) : (
              <label className="flex cursor-pointer items-center gap-2 text-sm">
                <Paperclip size={15} />
                Adjunta plans JSON
                <input
                  type="file"
                  className="sr-only"
                  multiple
                  accept=".json"
                  disabled={busy}
                  onChange={async (e) => {
                    const files = Array.from(e.target.files || []);
                    e.target.value = "";
                    if (!files.length) return;
                    try {
                      if (
                        files.length > 2 ||
                        files.reduce((n, f) => n + f.size, 0) > 30000
                      )
                        throw Error();
                      const values = (
                        await Promise.all(
                          files.map(async (f) => JSON.parse(await f.text())),
                        )
                      ).flat();
                      await apiSend("POST", "/api/ai/tools/compara_plans", {
                        plans: values,
                        args: {},
                      });
                      setPlans(values);
                      setTool(null);
                      setWarning("");
                      setQ(
                        "Explica els plans adjunts i compara les mètriques.",
                      );
                    } catch {
                      setWarning(
                        "Calen un o dos plans vàlids de fins a 30 kB en total.",
                      );
                    }
                  }}
                />
              </label>
            )}
            <Boto
              variant="principal"
              disabled={
                busy ? !!tool : !tool && (!q.trim() || !info?.configured)
              }
              onClick={() => (busy ? cancel.current?.abort() : void send())}
            >
              {busy ? (
                <>
                  <Square size={14} />
                  Atura
                </>
              ) : tool ? (
                "Executa localment"
              ) : (
                <>
                  <ArrowUp size={16} />
                  Envia
                </>
              )}
            </Boto>
          </div>
        </div>
        <p className="text-xs text-tinta-3">
          {perfil === "participant"
            ? "Respostes automàtiques amb dades de prova. No substitueixen l’equip de l’estudi."
            : "Només dades sintètiques. L’assistent usa OpenAI. Cap canvi d’agenda sense validació."}
        </p>
      </div>
    </Calaix>
  );
}
