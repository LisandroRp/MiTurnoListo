"use client";

import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { setAdvertisingConsent } from "@/lib/analytics/meta";

export function MetaPixelConsent({ consent }: { consent: "granted" | "denied" | null }) {
  const [settingsOpen, setSettingsOpen] = useState(false);

  function choose(value: "granted" | "denied") {
    setAdvertisingConsent(value);
    setSettingsOpen(false);
  }

  if (consent !== null && !settingsOpen) {
    return (
      <div className="fixed bottom-3 left-3 z-40">
        <Button size="sm" variant="secondary" onClick={() => setSettingsOpen(true)}>
          Preferencias de publicidad
        </Button>
      </div>
    );
  }

  return (
    <aside aria-label="Preferencias de publicidad" className="fixed inset-x-3 bottom-3 z-40 max-w-md">
      <Card className="p-4 shadow-lg">
        <p className="font-semibold text-primary">Medición de publicidad</p>
        <p className="mt-1 text-sm text-muted">
          Con tu permiso usamos Meta Pixel para medir visitas y registros de campañas de Facebook e Instagram.
          Podés cambiar tu elección en cualquier momento.
        </p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Button size="sm" variant="secondary" onClick={() => choose("denied")}>Rechazar</Button>
          <Button size="sm" variant="secondary" onClick={() => choose("granted")}>Aceptar</Button>
        </div>
      </Card>
    </aside>
  );
}
