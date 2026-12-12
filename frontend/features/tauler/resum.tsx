"use client";
import Link from "next/link";
import { useState } from "react";
import {
  Users,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  ListChecks,
} from "lucide-react";
import { useApi } from "@/lib/api";
import {
  capitalitza,
  mesLlarg,
  diaSetmanaIso,
  parseData,
  sumaDies,
  dataLlarga,
} from "@/lib/format";
import { useIdentitat } from "@/lib/rol";
import type { Agenda, EstatGeneral } from "@/types/api";

function Mes({ avui }: { avui: string }) {
  const [first, setFirst] = useState(avui.slice(0, 7) + "-01");
  const date = parseData(first);
  const month = date.getUTCMonth();
  const change = (by: number) =>
    new Date(Date.UTC(date.getUTCFullYear(), month + by, 1))
      .toISOString()
      .slice(0, 10);
  const last = sumaDies(change(1), -1);
  const { data } = useApi<Agenda>(`/api/agenda?desde=${first}&fins=${last}`);
  const days = new Set(data?.cites.map((c) => c.inici.slice(0, 10)));
  return (
    <section className="mini-calendar" aria-label="Calendari de cites">
      <header>
        <button aria-label="Mes anterior" onClick={() => setFirst(change(-1))}>
          <ChevronLeft size={17} />
        </button>
        <button
          title="Torna al mes de la simulació"
          onClick={() => setFirst(avui.slice(0, 7) + "-01")}
        >
          {capitalitza(mesLlarg(month))} {date.getUTCFullYear()}
        </button>
        <button aria-label="Mes següent" onClick={() => setFirst(change(1))}>
          <ChevronRight size={17} />
        </button>
      </header>
      <div className="dates">
        {["Dl", "Dt", "Dc", "Dj", "Dv", "Ds", "Dg"].map((d) => (
          <span key={d}>{d}</span>
        ))}
        {Array.from({ length: Number(last.slice(8)) }, (_, i) => {
          const d = sumaDies(first, i);
          return (
            <Link
              key={d}
              href={"/agenda?dia=" + d}
              aria-label={dataLlarga(d) + (days.has(d) ? ", amb cites" : "")}
              data-event={days.has(d)}
              aria-current={d === avui ? "date" : undefined}
              style={i === 0 ? { gridColumnStart: diaSetmanaIso(d) } : {}}
            >
              {i + 1}
            </Link>
          );
        })}
      </div>
    </section>
  );
}

export function ResumVisual({
  avui,
  estat,
  pendents,
  critiques,
  sensePla,
}: {
  avui: string;
  estat: EstatGeneral;
  pendents: number;
  critiques: number;
  sensePla: number;
}) {
  const coord = useIdentitat().identitat.rol === "coordinacio";
  const cards = [
    {
      label: "Participants",
      icon: Users,
      value: estat.comptes.participants,
      href: coord ? "/participants" : "#rutes",
      detail: sensePla
        ? sensePla + " amb agenda incompleta"
        : "Totes les agendes completes",
    },
    {
      label: "Prioritats",
      icon: ListChecks,
      value: pendents,
      href: "#alertes",
      detail: critiques ? critiques + " de crítiques" : "Cap de crítica",
    },
    {
      label: "Cites vigents",
      icon: CalendarCheck,
      value: estat.comptes.cites,
      href: "/agenda",
      detail: "Consulta l’agenda de l’assaig",
    },
  ];
  return (
    <div className="overview">
      <Mes avui={avui} />
      {cards.map(({ label, icon: Icon, value, href, detail }, i) => (
        <Link href={href} key={label} className={"summary-card tone" + i}>
          <div>
            <Icon size={20} />
            {label}
            <ArrowUpRight size={19} />
          </div>
          <svg
            viewBox="0 0 300 110"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {Array.from({ length: 18 }, (_, n) => (
              <path
                key={n}
                d={
                  [
                    `M-12 ${64 + n * 1.1} C60 ${-58 + n * 5} 90 ${175 - n * 4} 160 ${54 - n * 1.6} S260 ${102 - n * 2} 318 ${38 + n * 2}`,
                    `M-15 ${30 + n * 3} Q50 ${155 - n * 3} 125 ${43 + n} T320 ${59 - n * 2}`,
                    `M-10 ${64 - n} C55 ${158 - n * 7} 132 ${-60 + n * 5} 191 ${37 + n * 2} S254 ${122 - n * 5} 320 ${14 + n}`,
                  ][i]
                }
                stroke="currentColor"
                opacity={0.15 + n / 80}
                strokeWidth=".9"
                fill="none"
              />
            ))}
          </svg>
          <footer>
            <strong>{value}</strong>
            <span>{detail}</span>
          </footer>
        </Link>
      ))}
    </div>
  );
}
