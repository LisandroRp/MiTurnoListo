import { useEffect, useState } from "react";
import Image from "next/image";
import QRCode from "qrcode";
import Link from "next/link";
import { FaWhatsapp } from "react-icons/fa";
import { FiArrowRight, FiCopy, FiCreditCard, FiDownload, FiEyeOff, FiGrid, FiLink, FiMaximize2, FiMinimize2, FiRefreshCw, FiUserPlus, FiUsers, FiWifiOff, FiX } from "react-icons/fi";

import { checkCatalog, type CatalogCheck, type EmptyCatalogReason } from "@/features/scheduling/check-catalog";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { cx } from "@/components/ui/utils";
import { Messages } from "@/features/scheduling/i18n/messages";

const issueIcons = {
  noStaff: FiUsers, hiddenStaff: FiEyeOff, noPublicServices: FiGrid,
  noAssignments: FiUserPlus, noPayment: FiCreditCard, checkFailed: FiWifiOff
};

type ShareResourceModalProps = {
  catalog?: boolean;
  validateCatalog?: boolean | null;
  retryOnboardingStatus?: () => void;
  emptyCatalogReason?: EmptyCatalogReason;
  onAssignStaff?: () => void;
  isOpen?: boolean;
  messages: Messages;
  title: string;
  description: string;
  qrAlt: string;
  url: string;
  onClose: () => void;
  onCopy: () => void;
};

export function ShareResourceModal({
  catalog = false,
  validateCatalog = false,
  retryOnboardingStatus,
  emptyCatalogReason = "noPublicServices",
  onAssignStaff,
  isOpen = true,
  messages,
  title,
  description,
  qrAlt,
  url,
  onClose,
  onCopy
}: ShareResourceModalProps) {
  const [verification, setVerification] = useState<{ url: string; result: CatalogCheck } | null>(null);
  const result = verification?.url === url ? verification.result : "checking";
  const check = validateCatalog === null
    ? (retryOnboardingStatus ? "checkFailed" : "checking")
    : !validateCatalog ? "ready" : result === "noPublicServices" ? emptyCatalogReason : result;
  useEffect(() => {
    if (!validateCatalog || !isOpen || result !== "checking") return;
    let active = true;
    void checkCatalog(new URL(url).pathname.slice(1)).then((result) => {
      if (active) setVerification({ url, result });
    });
    return () => { active = false; };
  }, [validateCatalog, isOpen, url, result]);

  function retryVerification() {
    if (validateCatalog === null) return retryOnboardingStatus?.();
    setVerification(null);
  }

  const canShare = check === "ready" || check === "noFutureSlots";
  const issue = !canShare && check !== "checking" ? messages.services.catalogIssues[check] : null;
  const IssueIcon = !canShare && check !== "checking" ? issueIcons[check] : null;
  const issueHref = check === "noStaff" || check === "hiddenStaff" ? "/personal"
    : check === "noPayment" ? "/metodos-de-pago" : null;
  const [qrDataUrl, setQrDataUrl] = useState<string | null>("");
  const [isQrExpanded, setIsQrExpanded] = useState(false);

  useEffect(() => {
    if (!isOpen || !canShare) return;
    let isActive = true;

    void QRCode.toDataURL(url, {
      type: "image/png",
      margin: 2,
      width: 360
    }).then((dataUrl) => {
      if (isActive) {
        setQrDataUrl(dataUrl);
      }
    }).catch(() => {
      if (isActive) setQrDataUrl(null);
    });

    return () => {
      isActive = false;
    };
  }, [url, isOpen, canShare]);

  function downloadQr() {
    if (!qrDataUrl) return;
    const link = document.createElement("a");
    link.href = qrDataUrl;
    link.download = "catalogo.png";
    link.click();
  }

  const qrSizeClass = isQrExpanded ? "h-64 w-64 sm:h-72 sm:w-72" : "h-36 w-36 sm:h-44 sm:w-44";

  return (
    <Modal
      isOpen={isOpen}
      overlayClassName="@container px-3 py-4 sm:px-6"
      className={cx(
        "grid max-h-[calc(100dvh-2rem)] max-w-xl overflow-hidden !p-0",
        catalog && "min-h-[min(100cqw,36rem,calc(100dvh-2rem))]!",
        !canShare && "grid-rows-[auto_minmax(0,1fr)]"
      )}
    >
        <div className="flex items-start justify-between gap-4 border-b border-subtle px-4 py-4 sm:px-5">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-[0.18em] text-muted">{messages.actions.share}</p>
            <h2 className="mt-2 text-2xl font-bold leading-tight text-primary sm:text-3xl">{title}</h2>
            {canShare && <p className="mt-2 text-sm leading-6 text-muted">{description}</p>}
          </div>
          <Button size="icon" variant="ghost" aria-label={messages.actions.cancel} onClick={onClose}>
            <FiX />
          </Button>
        </div>

        {check === "checking" ? (
          <div role="status" className="grid content-center-safe justify-items-center gap-4 overflow-y-auto p-5 text-center">
            <span aria-hidden="true" className="size-9 rounded-full border-4 border-brand border-t-transparent motion-safe:animate-spin" />
            <p className="text-[15px] font-normal text-muted">{validateCatalog === null ? messages.services.loadingSetup : messages.services.checking}</p>
          </div>
        ) : issue && IssueIcon ? (
          <div className="grid content-center-safe justify-items-center gap-6 overflow-y-auto px-6 py-8 text-center">
            <div role="alert" className="grid max-w-sm justify-items-center">
              <span className="mb-4 grid size-16 place-items-center rounded-full bg-brand-soft text-brand-strong">
                <IssueIcon className="size-7" aria-hidden="true" />
              </span>
              <h3 className="text-xl font-bold text-primary">{issue.title}</h3>
              <p className="mt-2 text-sm leading-6 text-muted">{issue.description}</p>
            </div>
            {issueHref ? (
              <Link href={issueHref} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-brand px-4 py-2 text-sm font-semibold text-on-brand! shadow-sm transition-colors hover:bg-brand-hover">
                {issue.action}<FiArrowRight aria-hidden="true" />
              </Link>
            ) : (
              <Button onClick={check === "checkFailed" ? retryVerification : check === "noAssignments" ? onAssignStaff : onClose}>
                {issue.action}{check === "checkFailed" ? <FiRefreshCw aria-hidden="true" /> : <FiArrowRight aria-hidden="true" />}
              </Button>
            )}
          </div>
        ) : (
          <div className="grid justify-items-center gap-4 overflow-y-auto p-4 sm:p-5">
            {qrDataUrl ? (
              <Image
                src={qrDataUrl}
                alt={qrAlt}
                width={300}
                height={300}
                unoptimized
                className={cx(
                  "rounded-xl border border-subtle bg-surface p-3 shadow-sm transition-all duration-500",
                  qrSizeClass
                )}
              />
            ) : (
              <div className={cx("grid place-items-center rounded-xl border border-subtle bg-surface text-sm text-muted", qrSizeClass)}>
                {qrDataUrl === null ? messages.services.qrError : messages.services.generatingQr}
              </div>
            )}
            <Button
              variant="ghost"
              disabled={!qrDataUrl}
              size="sm"
              icon={isQrExpanded ? <FiMinimize2 /> : <FiMaximize2 />}
              onClick={() => setIsQrExpanded((current) => !current)}
            >
              {isQrExpanded ? messages.services.shrinkQr : messages.services.expandQr}
            </Button>
          </div>
        )}
        {canShare && (catalog ? (
          <div className="grid gap-3 border-subtle bg-surface p-5 pt-0">
            {check === "noFutureSlots" && <p role="status" className="text-sm text-warning">{messages.services.noFutureSlots}</p>}
            <Link
              href="/mensajes?setup=share-catalog"
              className={cx(
                "flex items-center justify-center gap-2 rounded-lg bg-success p-3 font-semibold text-white! hover:brightness-90 motion-safe:transition-[filter] motion-safe:duration-150",
                validateCatalog && "button-bounce"
              )}
            >
              <FaWhatsapp className="size-5" aria-hidden="true" /> {messages.services.whatsappShare}
            </Link>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="secondary" className="px-2!" icon={<FiCopy />} onClick={onCopy}>
                {messages.services.copyPublicLink}
              </Button>
              <Button variant="secondary" className="px-2!" icon={<FiDownload />} disabled={!qrDataUrl} onClick={downloadQr}>
                {messages.services.downloadQr}
              </Button>
            </div>
            <a className="flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-sm font-semibold transition-colors hover:bg-brand-soft hover:text-brand-strong! focus-visible:bg-brand-soft" href={url} target="_blank" rel="noopener noreferrer">
              <FiLink aria-hidden="true" /> {messages.services.viewCatalog}
            </a>
          </div>
        ) : (
          <div className="flex flex-col-reverse gap-3 border-t border-subtle bg-surface px-4 py-4 sm:flex-row sm:justify-end sm:px-5">
            <Button variant="secondary" onClick={onClose}>
              {messages.actions.cancel}
            </Button>
            <Button icon={<FiCopy />} onClick={onCopy}>
              {messages.services.copyPublicLink}
            </Button>
          </div>
        ))}
    </Modal>
  );
}
