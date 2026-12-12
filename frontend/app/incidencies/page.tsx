"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Carregant } from "@/components/ui";

/** Les incidències ara es gestionen a Planificació. */
export default function Redireccio() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/planificacio");
  }, [router]);
  return <Carregant />;
}
