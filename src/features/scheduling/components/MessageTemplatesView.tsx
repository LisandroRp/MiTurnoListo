"use client";

import { useEffect, useRef, useState } from "react";
import { FiArrowLeft, FiCheck, FiCheckCircle, FiChevronDown, FiShare2, FiPlus, FiSave, FiTrash2 } from "react-icons/fi";
import { FaWhatsapp } from "react-icons/fa";

import { SectionHeader } from "@/components/composed/SectionHeader";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Modal } from "@/components/ui/Modal";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { SelectField } from "@/components/ui/SelectField";
import { TextAreaField } from "@/components/ui/TextAreaField";
import { TextField } from "@/components/ui/TextField";
import { cx } from "@/components/ui/utils";
import { getStarterMessageTemplates, isValidMessageTemplate, messageTemplateVariables, renderMessageTemplate, type MessageTemplate } from "@/features/scheduling/message-templates";
import type { Locale, Service } from "@/features/scheduling/types";
import { deleteMessageTemplate, getMessageTemplates, saveMessageTemplate } from "@/lib/networking/endpoints/message-templates";

const copy = {
  es: {
    channel: "¿Qué WhatsApp usás para atender a tus clientes?",
    share: "Compartir por WhatsApp",
    firstStep: ["Personalizá el mensaje", "Revisá el texto y el link de reserva en la vista previa."],
    chatSteps: [
      ["Abrí WhatsApp", "Tocá «Compartir por WhatsApp» para llevar el mensaje al chat."],
      ["Elegí a quién enviarlo", "Seleccioná un contacto, revisá el texto y tocá Enviar."]
    ],
    businessSteps: [
      ["Copiá el mensaje", "Tocá «Copiar mensaje» debajo de la vista previa."],
      ["Activá la respuesta automática", "Pegá el texto en el mensaje de ausencia de WhatsApp Business."]
    ],
    setupTitle: "Cómo activar las respuestas automáticas en WhatsApp Business",
    setupHint: "Con esta configuración, la respuesta también puede llegar a clientes habituales y a quienes escriban por otros motivos. WhatsApp no garantiza una respuesta por cada mensaje seguido.",
    setupSteps: [
      ["Abrí WhatsApp Business y entrá en ", "Herramientas → Mensaje de ausencia"],
      ["Activá ", "Enviar mensaje de ausencia"],
      ["Pegá el texto que copiaste en ", "Mensaje de ausencia"],
      ["Elegí ", "Programar → Enviar siempre"],
      ["Seleccioná ", "Destinatarios → Todos"],
      ["Tocá ", "Guardar"]
    ],
    eyebrow: "Comunicación", title: "Mensajes de WhatsApp", description: "Prepará tus mensajes de WhatsApp, copialos y compartilos con tus clientes.",
    starters: "Para empezar", saved: "Mis plantillas", new: "Crear plantilla", editor: "Personalizá tu mensaje", name: "Nombre de la plantilla", body: "Mensaje",
    variables: "Insertar datos del negocio", variableHint: "Estos datos se completan automáticamente en la vista previa y al copiar.",
    target: "Link para compartir", catalog: "Catálogo del negocio", service: "Elegí un servicio para completar su nombre y link.",
    save: "Guardar plantilla", saveCopy: "Guardar como nueva", remove: "Eliminar", cancel: "Cancelar", deleteTitle: "¿Eliminar esta plantilla?",
    deleteHint: "Se eliminará de las plantillas guardadas de tu negocio.", preview: "Vista previa", previewHint: "Revisá el texto antes de copiarlo o compartirlo.",
    copy: "Copiar mensaje", copying: "Copiando…", copied: "¡Copiado!", copyError: "No pudimos copiarlo. Seleccioná y copiá el texto de la vista previa.",
    loadError: "No pudimos cargar tus plantillas guardadas. Podés usar las de ejemplo y copiar mensajes mientras tanto.", retry: "Reintentar",
    saveError: "No pudimos guardar la plantilla. Intentá de nuevo.", deleteError: "No pudimos eliminar la plantilla.", savedNotice: "Plantilla guardada.", deletedNotice: "Plantilla eliminada.",
    loading: "Cargando tus plantillas…", empty: "Todavía no guardaste plantillas. Personalizá una de ejemplo o creá la tuya.",
    validation: "Completá un nombre (hasta 80 caracteres) y un mensaje (hasta 3000).", noSlug: "Configurá el link público de tu negocio en Perfil antes de copiar el mensaje.",
    manual: "Al compartir, WhatsApp recibe el texto. Evitá incluir datos sensibles. Vos elegís el chat y confirmás el envío.", online: "Tu negocio", draftName: "Mi mensaje", missingService: "Elegí un servicio para usar {{servicio}}.",
    unsaved: "Tenés cambios sin guardar. ¿Querés descartarlos para cambiar de plantilla?"
  },
  en: {
    channel: "Which WhatsApp app do you use with customers?",
    share: "Share via WhatsApp",
    firstStep: ["Customize your message", "Check the text and booking link in the preview."],
    chatSteps: [
      ["Open WhatsApp", "Tap “Share via WhatsApp” to open your message in WhatsApp."],
      ["Choose a recipient", "Select a contact, review the text and tap Send."]
    ],
    businessSteps: [
      ["Copy the message", "Tap “Copy message” to copy the text with your link."],
      ["Enable automatic replies", "Paste the text into your WhatsApp Business away message."]
    ],
    setupTitle: "How to enable automatic replies in WhatsApp Business",
    setupHint: "This reply can also reach returning customers and people asking about other topics. WhatsApp may not reply to every consecutive message.",
    setupSteps: [
      ["Open WhatsApp Business and go to ", "Tools → Away message"],
      ["Turn on ", "Send away message"],
      ["Paste the text you copied into ", "Away message"],
      ["Choose ", "Schedule → Always send"],
      ["Select ", "Recipients → Everyone"],
      ["Tap ", "Save"]
    ],
    eyebrow: "Communication", title: "WhatsApp messages", description: "Prepare your WhatsApp messages, copy them and share them with customers.",
    starters: "Get started", saved: "My templates", new: "Create template", editor: "Customize your message", name: "Template name", body: "Message",
    variables: "Insert business details", variableHint: "These values are filled automatically in the preview and copied message.",
    target: "Link to share", catalog: "Business catalog", service: "Choose a service to fill its name and link.",
    save: "Save template", saveCopy: "Save as new", remove: "Delete", cancel: "Cancel", deleteTitle: "Delete this template?",
    deleteHint: "It will be removed from your business's saved templates.", preview: "Preview", previewHint: "Review your message before copying or sharing it.",
    copy: "Copy message", copying: "Copying…", copied: "Copied!", copyError: "Unable to copy. Select and copy the preview text manually.",
    loadError: "Unable to load your saved templates. You can still use the examples and copy messages.", retry: "Retry",
    saveError: "Unable to save the template. Please try again.", deleteError: "Unable to delete the template.", savedNotice: "Template saved.", deletedNotice: "Template deleted.",
    loading: "Loading your templates…", empty: "No saved templates yet. Customize an example or create your own.",
    validation: "Enter a name (up to 80 characters) and a message (up to 3000).", noSlug: "Configure your business's public link in Profile before copying the message.",
    manual: "Sharing passes the text to WhatsApp. Avoid sensitive details. You choose the chat and confirm sending.", online: "Your business", draftName: "My message", missingService: "Choose a service to use {{servicio}}.",
    unsaved: "You have unsaved changes. Discard them and switch templates?"
  }
};

type MessageTemplatesViewProps = { businessId: string; businessName: string; businessSlug: string; services: Service[]; locale: Locale };

export function MessageTemplatesView({ businessId, businessName, businessSlug, services, locale }: MessageTemplatesViewProps) {
  const text = copy[locale];
  const [channel, setChannel] = useState<"personal" | "business">("personal");
  const isBusiness = channel === "business";
  const steps = [text.firstStep, ...(isBusiness ? text.businessSteps : text.chatSteps)];
  const starters = getStarterMessageTemplates(locale);
  const [draft, setDraft] = useState<MessageTemplate>(starters[0]);
  const baseline = useRef(starters[0]);
  const [saved, setSaved] = useState<MessageTemplate[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [copyState, setCopyState] = useState<"idle" | "copying" | "copied">("idle");
  const [copyError, setCopyError] = useState("");
  const copyTimers = useRef<number[]>([]);
  const copyActive = useRef(false);
  const copyMounted = useRef(true);
  const [origin, setOrigin] = useState("");
  const [serviceId, setServiceId] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const availableServices = services.filter((service) => service.isVisible && !service.isArchived);
  const service = availableServices.find((item) => item.id === serviceId);
  const link = origin && businessSlug ? `${origin}/${encodeURIComponent(businessSlug)}${service ? `/${encodeURIComponent(service.publicSlug || service.id)}` : ""}` : "";
  const preview = renderMessageTemplate(draft.body, { negocio: businessName, link, servicio: service?.name ?? "" });
  const isSaved = saved.some((item) => item.id === draft.id);
  const missingService = draft.body.includes("{{servicio}}") && !service;

  const canShare = Boolean(preview.trim() && businessSlug && origin && !missingService);

  function shareMessage() {
    if (!canShare) return;
    window.open("https://wa.me/?text=" + encodeURIComponent(preview), "_blank", "noopener,noreferrer");
  }

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setOrigin(window.location.origin);
      setIsLoading(true);
      void getMessageTemplates(businessId).then((items) => {
        if (active) { setSaved(items); setLoadFailed(false); }
      }).catch(() => {
        if (active) setLoadFailed(true);
      }).finally(() => { if (active) setIsLoading(false); });
    }, 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [businessId, loadAttempt]);

  useEffect(() => {
    copyMounted.current = true;
    return () => {
      copyMounted.current = false;
      copyTimers.current.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  function selectTemplate(template: MessageTemplate) {
    const changed = draft.title !== baseline.current.title || draft.body !== baseline.current.body;
    if (changed && !window.confirm(text.unsaved)) return;
    baseline.current = template;
    setDraft(template);
    setNotice(""); setError("");
  }

  function insertVariable(variable: string) {
    const field = inputRef.current;
    const start = field?.selectionStart ?? draft.body.length;
    const end = field?.selectionEnd ?? start;
    const token = `{{${variable}}}`;
    const nextBody = draft.body.slice(0, start) + token + draft.body.slice(end);
    if (nextBody.length > 3000) return;
    setDraft({ ...draft, body: nextBody });
    window.requestAnimationFrame(() => { field?.focus(); field?.setSelectionRange(start + token.length, start + token.length); });
  }

  async function save(asNew = false) {
    setNotice(""); setError("");
    if (!isValidMessageTemplate(draft.title, draft.body)) { setError(text.validation); return; }
    setBusy(true);
    const template = { ...draft, id: isSaved && !asNew ? draft.id : crypto.randomUUID(), title: draft.title.trim(), body: draft.body.trim() };
    try {
      await saveMessageTemplate(businessId, template);
      setSaved((items) => [template, ...items.filter((item) => item.id !== template.id)]);
      baseline.current = template; setDraft(template); setNotice(text.savedNotice);
    } catch { setError(text.saveError); }
    finally { setBusy(false); }
  }

  async function remove() {
    setBusy(true); setError("");
    try {
      await deleteMessageTemplate(businessId, draft.id);
      setSaved((items) => items.filter((item) => item.id !== draft.id));
      baseline.current = starters[0]; setDraft(starters[0]); setDeleteOpen(false); setNotice(text.deletedNotice);
    } catch { setError(text.deleteError); setDeleteOpen(false); }
    finally { setBusy(false); }
  }

  async function copyMessage() {
    if (copyActive.current) return;
    copyActive.current = true;
    copyTimers.current.forEach((timer) => window.clearTimeout(timer));
    setCopyError("");
    setCopyState("copying");
    const startedAt = Date.now();
    try {
      await navigator.clipboard.writeText(preview);
      if (!copyMounted.current) return;
      copyTimers.current = [window.setTimeout(() => {
        setCopyState("copied");
        copyTimers.current = [window.setTimeout(() => {
          setCopyState("idle");
          copyActive.current = false;
        }, 1800)];
      }, Math.max(0, 400 - (Date.now() - startedAt)))];
    } catch {
      if (!copyMounted.current) return;
      setCopyState("idle");
      copyActive.current = false;
      setCopyError(text.copyError);
    }
  }

  return (
    <div className="grid gap-6">
      <SectionHeader icon={<FaWhatsapp className="text-success" />} eyebrow={text.eyebrow} title={text.title} description={text.description} actions={<Button icon={<FiPlus />} disabled={busy} onClick={() => selectTemplate({ id: "new", title: text.draftName, body: "" })}>{text.new}</Button>} />
      <Card className="grid min-w-0 gap-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <h2 className="text-base font-bold text-primary">{text.channel}</h2>
          <div className="w-full lg:w-80 lg:shrink-0">
            <SegmentedControl<"personal" | "business">
              label={text.channel}
              options={[{ value: "personal", label: "WhatsApp" }, { value: "business", label: "WhatsApp Business" }]}
              value={channel}
              onChange={setChannel}
              size="md"
              variant="tabs"
            />
          </div>
        </div>
        <ol className="grid gap-4 border-t border-subtle pt-4 md:grid-cols-3 md:gap-6" aria-live="polite">
          {steps.map(([title, description], index) => (
            <li key={title} className="flex items-start gap-3">
              <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-success-soft text-sm font-bold text-success">{index + 1}</span>
              <div>
                <h3 className="text-sm font-bold text-primary">{title}</h3>
                <p className="mt-1 text-sm leading-5 text-muted">{description}</p>
              </div>
            </li>
          ))}
        </ol>
        {isBusiness && (
          <details className="group rounded-lg bg-brand-soft">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-brand-strong focus-visible:outline-focus [&::-webkit-details-marker]:hidden">
              {text.setupTitle}
              <FiChevronDown aria-hidden="true" className="size-4 shrink-0 group-open:rotate-180 motion-safe:transition-transform" />
            </summary>
            <div className="grid gap-3 px-4 pb-4 text-sm leading-6">
              <ol className="grid list-decimal gap-1 pl-5 text-primary">
                {text.setupSteps.map(([instruction, option]) => (
                  <li key={option}>{instruction}<strong>{option}</strong>.</li>
                ))}
              </ol>
              <p className="text-muted">{text.setupHint}</p>
            </div>
          </details>
        )}
      </Card>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.8fr)]">
        <div className="grid min-w-0 gap-5">
          <Card>
            <h2 className="text-sm font-bold text-primary">{text.starters}</h2>
            <div className="mt-3 flex flex-wrap gap-2">{starters.map((item) => <Button key={item.id} size="sm" variant={draft.id === item.id ? "primary" : "secondary"} disabled={busy} onClick={() => selectTemplate(item)}>{item.title}</Button>)}</div>
            <div className="mt-5 border-t border-subtle pt-4">
              <h2 className="text-sm font-bold text-primary">{text.saved}</h2>
              {isLoading ? <p role="status" className="mt-3 animate-pulse text-sm text-muted">{text.loading}</p> : loadFailed ? <div className="mt-3 grid gap-2"><p role="alert" className="text-sm text-danger">{text.loadError}</p><Button size="sm" variant="secondary" onClick={() => setLoadAttempt((value) => value + 1)}>{text.retry}</Button></div> : saved.length ? <div className="mt-3 flex flex-wrap gap-2">{saved.map((item) => <Button key={item.id} size="sm" variant={draft.id === item.id ? "primary" : "secondary"} disabled={busy} onClick={() => selectTemplate(item)} className="max-w-full"><span className="truncate">{item.title}</span></Button>)}</div> : <p className="mt-3 text-sm leading-6 text-muted">{text.empty}</p>}
            </div>
          </Card>
          <Card className="grid gap-4">
            <h2 className="text-lg font-bold text-primary">{text.editor}</h2>
            <TextField name="template-title" label={text.name} value={draft.title} maxLength={80} disabled={busy} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
            <SelectField name="template-service" label={text.target} value={serviceId} onChange={(event) => setServiceId(event.target.value)} options={[{ value: "", label: text.catalog }, ...availableServices.map((item) => ({ value: item.id, label: item.name }))]} />
            <div><p className="text-xs font-semibold text-muted">{text.variables}</p><div className="mt-2 flex flex-wrap gap-2">{messageTemplateVariables.map((variable) => <Button key={variable} size="sm" variant="secondary" disabled={busy} onClick={() => insertVariable(variable)}>{`{{${variable}}}`}</Button>)}</div><p className="mt-2 text-xs leading-5 text-muted">{text.variableHint}</p></div>
            <TextAreaField name="template-body" label={text.body} value={draft.body} maxLength={3000} disabled={busy} className="min-h-56" onChange={(event) => setDraft({ ...draft, body: event.target.value })} ref={inputRef} />
            <p className="text-right text-xs text-muted">{draft.body.length}/3000</p>
            {missingService ? <p className="text-sm text-warning">{text.missingService} {text.service}</p> : null}
            {!businessSlug ? <p className="text-sm text-warning">{text.noSlug}</p> : null}
            {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
            {notice ? <p role="status" className="flex items-center gap-2 text-sm text-success"><FiCheckCircle aria-hidden="true" />{notice}</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button icon={<FiSave />} isLoading={busy} disabled={isLoading || loadFailed} onClick={() => void save()}>{text.save}</Button>
              {isSaved ? <><Button variant="secondary" disabled={busy} onClick={() => void save(true)}>{text.saveCopy}</Button><Button variant="ghost" disabled={busy} icon={<FiTrash2 />} onClick={() => setDeleteOpen(true)}>{text.remove}</Button></> : null}
            </div>
          </Card>
        </div>
        <div className="order-first grid gap-4 lg:sticky lg:top-6 lg:order-last">
          <div><h2 className="text-lg font-bold text-primary">{text.preview}</h2><p className="mt-1 text-sm text-muted">{text.previewHint}</p></div>
          <div className="mx-auto w-full max-w-sm overflow-hidden rounded-[2rem] border-4 border-subtle bg-chat-background shadow-lg">
            <div className="flex items-center gap-3 border-b border-subtle bg-success-soft px-4 py-5 text-chat-heading">
              <FiArrowLeft aria-hidden="true" />
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface text-xl text-success">
                <FaWhatsapp aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="truncate font-bold">{businessName}</p>
                <p className="text-xs">{text.online}</p>
              </div>
            </div>
            <div className="min-h-80 p-4">
              <div className={cx("ml-3 rounded-2xl rounded-tr-sm border border-success/15 bg-success-soft p-4 shadow-sm", !preview && "min-h-20")}>
                <p className="select-text whitespace-pre-wrap break-words text-sm leading-6 text-primary" dir="auto">
                  {preview.split(/(\*[^*\n]+\*)/g).map((part, index) => part.startsWith("*") && part.endsWith("*") && part.length > 2 ? <strong key={index}>{part.slice(1, -1)}</strong> : part)}
                </p>
                <div className="mt-2 flex items-center justify-end gap-1 text-[0.65rem] text-muted"><span>12:00</span><FiCheck aria-hidden="true" /><FiCheck aria-hidden="true" /></div>
              </div>
            </div>
            <div className="mx-auto mb-3 h-1 w-20 rounded-full bg-subtle" />
          </div>
          <Button
            variant="solidSuccess"
            size="lg"
            icon={copyState === "copied" ? <FiCheck className="size-5" /> : <FaWhatsapp className="size-5" />}
            isLoading={copyState === "copying"}
            disabled={copyState !== "idle" || !canShare}
            aria-live="polite"
            onClick={() => void copyMessage()}
          >
            {copyState === "copying" ? text.copying : copyState === "copied" ? text.copied : text.copy}
          </Button>
          {copyError ? <p role="alert" className="text-center text-sm text-danger">{copyError}</p> : null}
          <Button size="lg" variant="secondary" icon={<FiShare2 />} disabled={!canShare} onClick={shareMessage}>
            {text.share}
          </Button>
          <p className="text-center text-xs leading-5 text-muted">{text.manual}</p>
        </div>
      </div>
      <Modal isOpen={deleteOpen}><h2 className="text-lg font-bold text-primary">{text.deleteTitle}</h2><p className="mt-3 text-sm text-muted">{text.deleteHint}</p><div className="mt-5 flex justify-end gap-3"><Button variant="secondary" autoFocus disabled={busy} onClick={() => setDeleteOpen(false)}>{text.cancel}</Button><Button variant="danger" isLoading={busy} onClick={() => void remove()}>{text.remove}</Button></div></Modal>
    </div>
  );
}
