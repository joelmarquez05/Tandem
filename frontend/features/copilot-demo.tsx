"use client";

import { useState } from "react";
import { Boto } from "@/components/ui";
import { apiSend, refrescarTot } from "@/lib/api";

export const DEMO_PROMPTS = [
  { id: "e01", prompt: "Si s’avaria la ressonància (E01), quina cita queda afectada i quan es podria reprogramar?" },
  { id: "recordatori", prompt: "Prepara un recordatori per a la família de P001 amb la data, l’hora i el lloc de la propera cita." },
] as const;

export type DemoPrompt = (typeof DEMO_PROMPTS)[number];
export type Reminder = { booking_id: string; missatge: string };
export type ReminderChannel = "sms" | "la-meva-salut";

export const DEMO_E01 = `En l’**escenari de demostració E01**, el dimarts 2 de febrer de 2027 l’equip de ressonància RM01 queda fora de servei de 09:00 a 13:00.

La cita afectada és l’**AP002 de P001**, programada aquell dimarts de 09:00 a 09:50.

Una franja candidata és el **dijous 4 de febrer, de 08:00 a 08:50**, a la sala de ressonància de l’edifici B. És una proposta de la demo. Coordinació ha de validar que encaixa amb la resta de la visita abans de canviar la cita.`;

const CHANNELS: Record<ReminderChannel, string> = {
  sms: "SMS",
  "la-meva-salut": "La Meva Salut",
};

export function reminderDeliveryText(channel: ReminderChannel) {
  return `Enviament simulat a P001 per ${CHANNELS[channel]} registrat.`;
}

export function ReminderDelivery({
  reminder,
  sent,
  onSent,
}: {
  reminder: Reminder;
  sent?: ReminderChannel;
  onSent: (channel: ReminderChannel) => void;
}) {
  const [channel, setChannel] = useState<ReminderChannel | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  async function confirm() {
    if (!channel || sending) return;
    setSending(true);
    setError("");
    try {
      await apiSend("POST", "/api/ai/demo/recordatori", { ...reminder, canal: channel });
      onSent(channel);
      void refrescarTot();
    } catch (e) {
      setError(e instanceof Error ? e.message : "No s’ha pogut registrar l’enviament simulat.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mt-4 rounded-xl border border-linia bg-white p-3 text-sm">
      {sent ? (
        <p role="status" className="font-semibold text-valid">{reminderDeliveryText(sent)}</p>
      ) : (
        <>
          <p className="mb-2 font-semibold">
            {channel ? `Confirmes l’enviament simulat a P001 per ${CHANNELS[channel]}?` : "Vols enviar el missatge? Selecciona el canal"}
          </p>
          <div className="flex flex-wrap gap-2">
            {channel ? (
              <>
                <Boto mida="sm" variant="principal" carregant={sending} disabled={sending} onClick={confirm}>Confirma l’enviament</Boto>
                <Boto mida="sm" disabled={sending} onClick={() => { setChannel(null); setError(""); }}>Cancel·la</Boto>
              </>
            ) : (
              <>
                <Boto mida="sm" onClick={() => setChannel("sms")}>SMS</Boto>
                <Boto mida="sm" onClick={() => setChannel("la-meva-salut")}>La Meva Salut</Boto>
              </>
            )}
          </div>
          {error && <p role="alert" className="mt-2 text-conflicte">{error}</p>}
        </>
      )}
    </div>
  );
}
