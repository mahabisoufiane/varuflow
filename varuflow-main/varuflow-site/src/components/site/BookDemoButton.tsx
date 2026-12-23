"use client";

// Opens the demo form on top of the page. /demo stays as the direct way in.
import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { DemoForm } from "./DemoForm";

export function BookDemoButton({ label }: { label: string }) {
  const t = useTranslations("demo");
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="button line" onClick={() => { setOpen(true); dialog.current?.showModal(); }}>{label}</button>
      <dialog ref={dialog} className="demo-dialog" aria-label={t("title")} onClose={() => setOpen(false)} onClick={(e) => { if (e.target === dialog.current) dialog.current.close(); }}>
        <div>
          <button type="button" className="close" aria-label={t("close")} onClick={() => dialog.current?.close()}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 4l12 12M16 4L4 16" /></svg></button>
          <h2 className="large">{t("title")}</h2>
          <p>{t("sub")}</p>
          {open && <DemoForm />}
        </div>
      </dialog>
    </>
  );
}
