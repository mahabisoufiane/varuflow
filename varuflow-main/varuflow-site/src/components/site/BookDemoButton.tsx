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
          <button type="button" className="menu-button" onClick={() => dialog.current?.close()}>{t("close")}</button>
          <h2 className="large">{t("title")}</h2>
          <p>{t("sub")}</p>
          {open && <DemoForm />}
        </div>
      </dialog>
    </>
  );
}
