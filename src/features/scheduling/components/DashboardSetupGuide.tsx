"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { FiArrowRight, FiCheck, FiFlag, FiGrid, FiShare2, FiUsers, FiX } from "react-icons/fi";

import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { cx } from "@/components/ui/utils";
import { usePointerTilt } from "@/components/ui/usePointerTilt";
import { setupCreationQuery, setupCreationValue } from "@/features/scheduling/components/useSetupCreation";
import { setupCatalogShareValue, type OnboardingStep } from "@/lib/networking/onboarding-status";
import type { Messages } from "@/features/scheduling/i18n/messages";

type DashboardSetupGuideProps = {
  copy: Messages["setupGuide"];
  step: OnboardingStep | null;
  isInSetupFlow: boolean;
};

const createQuery = `?${setupCreationQuery}=${setupCreationValue}`;

export function DashboardSetupGuide({ copy, step, isInSetupFlow }: DashboardSetupGuideProps) {
  const [dismissedStep, setDismissedStep] = useState<OnboardingStep | null>(null);
  const titleId = useId();
  const launcherRef = useRef<HTMLButtonElement>(null);
  const focusLauncherOnClose = useRef(false);
  const stepTilt = usePointerTilt<HTMLLIElement>();

  const needsVisiblePersonnel = step === "enable-professional";
  const canShareCatalog = step === "catalog";
  const hasPersonnel = needsVisiblePersonnel || step === "service" || canShareCatalog;
  const completed = Number(hasPersonnel) + Number(canShareCatalog);
  const canShow = step !== null && step !== "complete" && !isInSetupFlow;
  const isOpen = canShow && dismissedStep !== step;
  const showLauncher = canShow && !isOpen;
  let nextHref = `/personal${createQuery}`;
  let nextLabel: string = copy.createPersonnel;
  if (needsVisiblePersonnel) {
    nextHref = "/personal";
    nextLabel = copy.managePersonnel;
  } else if (step === "service") {
    nextHref = `/servicios${createQuery}`;
    nextLabel = copy.createService;
  } else if (canShareCatalog) {
    nextHref = `/servicios?${setupCreationQuery}=${setupCatalogShareValue}`;
    nextLabel = copy.shareCatalog;
  }

  useEffect(() => {
    if (showLauncher && focusLauncherOnClose.current) {
      focusLauncherOnClose.current = false;
      launcherRef.current?.focus();
    }
  }, [showLauncher]);

  function dismiss() {
    focusLauncherOnClose.current = true;
    setDismissedStep(step);
  }

  function handleDialogKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      dismiss();
      return;
    }

    if (event.key !== "Tab") return;

    const controls = event.currentTarget.querySelectorAll<HTMLElement>("button:not(:disabled), a[href]");
    const first = controls[0];
    const last = controls[controls.length - 1];
    if (event.shiftKey && event.target === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && event.target === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  const steps = [
    { id: "personnel", icon: FiUsers, done: hasPersonnel, title: needsVisiblePersonnel ? copy.enablePersonnel : copy.personnel, hint: needsVisiblePersonnel ? copy.enablePersonnelHint : copy.personnelHint },
    { id: "service", icon: FiGrid, done: canShareCatalog, title: copy.service, hint: copy.serviceHint },
    { id: "catalog", icon: FiShare2, done: false, title: copy.shareCatalog, hint: copy.catalogHint }
  ];

  return (
    <>
      {showLauncher ? (
        <Button
          ref={launcherRef}
          size="icon"
          className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 size-12 !rounded-full shadow-lg motion-safe:animate-[button-bounce_950ms_ease-in-out_infinite] motion-safe:transition-transform motion-safe:hover:scale-110 sm:right-6 sm:size-14 [&_svg]:size-5"
          aria-label={copy.reopen}
          aria-haspopup="dialog"
          title={copy.reopen}
          icon={<FiFlag />}
          onClick={() => setDismissedStep(null)}
        />
      ) : null}
      <Modal isOpen={isOpen} className="!p-0" aria-labelledby={titleId}>
        <div onKeyDown={handleDialogKeyDown}>
          <div className="relative grid gap-3 bg-brand-soft px-5 pt-6 pb-5 sm:px-7">
            <Button className="absolute top-3 right-3" size="icon" variant="ghost" aria-label={copy.close} icon={<FiX />} autoFocus onClick={dismiss} />
            <span className="grid size-12 place-items-center rounded-xl bg-brand text-2xl text-on-brand shadow-sm" aria-hidden="true">
              <FiFlag />
            </span>
            <h2 id={titleId} className="pr-6 text-2xl font-bold text-primary sm:text-3xl">{copy.title}</h2>
          </div>
          <div className="grid gap-4 px-5 py-5 sm:px-7">
            <div className="grid gap-2">
              <p className="text-xs font-semibold text-muted">{copy.progress.replace("{completed}", String(completed))}</p>
              <div className="grid grid-cols-3 gap-2" aria-hidden="true">
                {[1, 2, 3].map((step) => <span key={step} className={cx("h-2.5 rounded-full border border-brand", completed >= step ? "bg-brand" : "bg-transparent")} />)}
              </div>
            </div>
            <ol className="grid gap-2">
              {steps.map(({ id, icon: Icon, done, title, hint }) => (
                <li
                  key={id}
                  {...stepTilt}
                  aria-disabled={id === "catalog" && !canShareCatalog ? true : undefined}
                  className={cx(
                    "flex items-start gap-3 rounded-xl border p-3",
                    stepTilt.className,
                    id === "catalog" && !canShareCatalog ? "opacity-50" : "",
                    done ? "border-subtle bg-surface" : "border-subtle bg-surface-strong"
                  )}
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand-soft text-lg text-brand-strong" aria-hidden="true">
                    {done ? <FiCheck /> : <Icon />}
                  </span>
                  <div>
                    <p className="text-sm font-bold text-primary">{title}{done ? <span className="sr-only">. {copy.completed}</span> : null}</p>
                    <p className="mt-0.5 text-sm leading-5 text-muted">{hint}</p>
                  </div>
                </li>
              ))}
            </ol>
            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button variant="ghost" onClick={dismiss}>{copy.later}</Button>
              <Link
                href={nextHref}
                onNavigate={() => setDismissedStep(step)}
                className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-brand px-4 text-sm font-semibold !text-on-brand shadow-sm transition-colors hover:bg-brand-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                {nextLabel} <FiArrowRight aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </Modal>
    </>
  );
}
