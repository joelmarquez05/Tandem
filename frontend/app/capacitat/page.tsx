"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Carregant } from "@/components/ui";

/** La capacitat ara es mostra a Recursos. */
export default function Redireccio() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/recursos");
  }, [router]);
  return <Carregant />;
}
