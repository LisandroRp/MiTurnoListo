"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { FiArrowRight } from "react-icons/fi";

import { BrandMark } from "@/components/composed/BrandMark";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { resendRegistrationConfirmation } from "@/features/auth/actions/registration-confirmation";

export function RegistrationConfirmation({ resendAfter }: { resendAfter: number }) {
  const router = useRouter();
  const [deadline, setDeadline] = useState(resendAfter);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [sending, setSending] = useState(false);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    let timer: number;

    function updateCountdown() {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setSeconds(remaining);
      if (remaining > 0) timer = window.setTimeout(updateCountdown, 250);
    }

    timer = window.setTimeout(updateCountdown, 0);
    return () => window.clearTimeout(timer);
  }, [deadline]);

  async function resend() {
    setSending(true);
    setFeedback("");
    try {
      const result = await resendRegistrationConfirmation();
      if (result.resendAfter !== undefined) {
        setDeadline(result.resendAfter);
        setSeconds(Math.max(0, Math.ceil((result.resendAfter - Date.now()) / 1000)));
      }

      if (result.status === "sent") {
        setFeedback("Listo. Te enviamos otro correo de confirmación.");
      } else if (result.status === "expired") {
        router.replace("/login?mode=confirm");
      } else if (result.status === "rate_limited") {
        setFeedback("Todavía es pronto para reenviar el correo. Intentá cuando termine la cuenta regresiva.");
      } else if (result.status === "error") {
        setFeedback("No pudimos reenviar el correo. Intentá de nuevo en unos segundos.");
      }
    } catch {
      setFeedback("No pudimos reenviar el correo. Intentá de nuevo en unos segundos.");
    } finally {
      setSending(false);
    }
  }

  return (
    <main className="grid min-h-screen place-items-center bg-page px-4 py-8">
      <Card className="w-full max-w-md overflow-hidden rounded-2xl! p-0! shadow-lg!">
        <div className="grid justify-items-center border-b border-subtle bg-brand-soft px-6 py-7 sm:px-9">
          <BrandMark variant="full" size="lg" align="center" priority />
        </div>

        <div className="grid gap-6 p-6 text-center sm:p-9">
          <div className="grid gap-2">
            <h1 className="text-balance text-3xl font-bold tracking-tight text-primary">
              ¡Felicitaciones! Tu cuenta ya está creada
            </h1>
            <p className="text-sm leading-6 text-muted">
              Revisá tu correo y abrí el enlace que te enviamos para activar tu cuenta.
            </p>
          </div>

          <Link
            href="/login"
            className="inline-flex h-12 items-center justify-center gap-2 rounded-lg bg-brand px-4 font-semibold text-on-brand shadow-sm transition-colors hover:bg-brand-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            Iniciar sesión <FiArrowRight aria-hidden="true" />
          </Link>

          <div className="grid gap-2 border-t border-subtle pt-5">
            <p className="text-sm text-muted">¿No te llegó? Revisá también la carpeta de spam.</p>
            <Button
              variant="secondary"
              className="mx-auto w-full max-w-60 transition-colors enabled:hover:border-brand enabled:hover:bg-brand-soft enabled:hover:text-brand-strong disabled:hover:bg-surface"
              disabled={seconds !== 0}
              isLoading={sending}
              onClick={() => void resend()}
            >
              {seconds !== null && seconds > 0 ? `Reenviar correo en ${seconds} s` : "Reenviar correo"}
            </Button>
            <p role="status" className="text-sm font-medium text-muted-strong">{feedback}</p>
          </div>
        </div>
      </Card>
    </main>
  );
}
