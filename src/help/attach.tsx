/**
 * A request's files, as the web form and a reply send them.
 *
 * Each file goes to the desk the moment it is picked (`port.uploadFile`), and
 * the form or reply then names the ids it was answered. A file the desk didn't
 * take stays listed with why, until it is removed; it is never sent. Nothing is
 * judged here but the count and the size the desk takes: the type is judged by
 * the server, by the file's bytes.
 */
import { CircleAlert, Paperclip, X } from "lucide-react";
import { useId, useRef, useState, type ReactNode } from "react";

import { useHelpI18n, type HelpKey } from "./i18n.tsx";
import { FILE_MAX_BYTES, FILES_MOST, type SentFile, type UploadRefusal } from "./port.ts";
import { usePort } from "./store.ts";

/** What the picker offers: the desk's mail types (pictures, PDFs, archives, text, office, audio and video). */
export const FILE_ACCEPT = "image/*,.heic,application/pdf,.zip,application/zip,text/plain,.txt,.csv,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.odt,.ods,video/mp4,video/webm,audio/*";

export type AttachItem =
  | { key: string; state: "sending"; name: string; size: number }
  | { key: string; state: "sent"; name: string; size: number; file: SentFile }
  | { key: string; state: "refused"; name: string; size: number; reason: UploadRefusal | "most" };

const REFUSED: Record<UploadRefusal | "most", HelpKey> = {
  kind: "fileKind",
  "too-big": "fileTooBig",
  found: "fileFound",
  cap: "fileCap",
  quota: "fileQuota",
  off: "fileOff",
  unreachable: "fileUnreachable",
  most: "fileMost",
};

export interface Attachments {
  items: AttachItem[];
  /** The ids the next write names: the files the desk took. */
  ids: string[];
  /** A file is still on its way. */
  sending: boolean;
  /** The picker's own button opens it; `open` is for another button. */
  open: () => void;
  clear: () => void;
  /** The hidden file input; render it once, anywhere in the form. */
  input: ReactNode;
  /** The files picked so far, each with its state and a way to remove it. */
  list: ReactNode;
}

export function useAttachments(initial: readonly SentFile[] = []): Attachments {
  const { t, bytes } = useHelpI18n();
  const port = usePort();
  const id = useId();
  const picker = useRef<HTMLInputElement | null>(null);
  const [items, setItems] = useState<AttachItem[]>(() => initial.map((file) => ({ key: file.id, state: "sent", name: file.name, size: file.size, file })));
  const [said, setSaid] = useState("");
  const counter = useRef(0);

  const pick = (files: FileList | null) => {
    if (files === null) return;
    let room = FILES_MOST - items.filter((i) => i.state !== "refused").length;
    const added: AttachItem[] = [];
    for (const file of Array.from(files)) {
      const key = `${id}-${String(++counter.current)}`;
      if (room <= 0) {
        added.push({ key, state: "refused", name: file.name, size: file.size, reason: "most" });
        continue;
      }
      if (file.size > FILE_MAX_BYTES) {
        added.push({ key, state: "refused", name: file.name, size: file.size, reason: "too-big" });
        continue;
      }
      room -= 1;
      added.push({ key, state: "sending", name: file.name, size: file.size });
      void port.uploadFile(file).then(
        (out) => {
          setItems((now) => now.map((i) => (i.key !== key ? i : out.ok ? { key, state: "sent", name: out.file.name, size: out.file.size, file: out.file } : { key, state: "refused", name: file.name, size: file.size, reason: out.reason })));
          setSaid(out.ok ? t("fileAdded", { name: file.name }) : t("fileNotTaken", { name: file.name, why: t(REFUSED[out.reason]) }));
        },
        () => setItems((now) => now.map((i) => (i.key !== key ? i : { key, state: "refused", name: file.name, size: file.size, reason: "unreachable" }))),
      );
    }
    setItems((now) => [...now, ...added]);
    const refusedNow = added.find((i) => i.state === "refused");
    if (refusedNow?.state === "refused") setSaid(t("fileNotTaken", { name: refusedNow.name, why: t(REFUSED[refusedNow.reason]) }));
    if (picker.current !== null) picker.current.value = "";
  };

  const remove = (item: AttachItem) => {
    setItems((now) => now.filter((i) => i.key !== item.key));
    setSaid(t("fileRemoved", { name: item.name }));
  };

  return {
    items,
    ids: items.flatMap((i) => (i.state === "sent" ? [i.file.id] : [])),
    sending: items.some((i) => i.state === "sending"),
    open: () => picker.current?.click(),
    clear: () => setItems([]),
    input: <input ref={picker} type="file" multiple accept={FILE_ACCEPT} className="sr" tabIndex={-1} aria-hidden="true" onChange={(e) => pick(e.target.files)} />,
    list: (
      <>
        {items.length === 0 ? null : (
          <ul className="attach-list" aria-label={t("attachTitle")}>
            {items.map((item) => (
              <li key={item.key} className="attach-item" data-state={item.state}>
                <span className="attach-chip">
                  {item.state === "refused" ? <CircleAlert size={15} aria-hidden="true" /> : <Paperclip size={15} aria-hidden="true" />}
                  <bdi className="attach-name">{item.name}</bdi>
                  <span className="mono">{item.state === "sending" ? t("fileSending") : bytes(item.size)}</span>
                  <button type="button" className="attach-remove" aria-label={t("removeFile", { name: item.name })} onClick={() => remove(item)}>
                    <X size={15} aria-hidden="true" />
                  </button>
                </span>
                {item.state === "refused" ? <span className="err attach-why">{t(REFUSED[item.reason])}</span> : null}
              </li>
            ))}
          </ul>
        )}
        <p className="sr" role="status">
          {said}
        </p>
      </>
    ),
  };
}

/** The web form's field: its label, the desk's words for what it takes, the dashed "Add a file", the files. */
export function AttachField({ attachments, addId, error }: { attachments: Attachments; addId: string; error: string | null }) {
  const { t } = useHelpI18n();
  const id = useId();
  return (
    <div className="field attach" role="group" aria-labelledby={`${id}-l`} aria-describedby={error === null ? `${id}-h` : `${id}-h ${id}-e`}>
      <div className="attach-head">
        <span id={`${id}-l`} className="label">
          {t("attachTitle")}
        </span>
        <span id={`${id}-h`} className="hint">
          {t("attachHint")}
        </span>
      </div>
      {attachments.input}
      <button type="button" id={addId} className="btn dashed attach-add" onClick={attachments.open}>
        <Paperclip size={16} aria-hidden="true" />
        {t("addFile")}
      </button>
      {attachments.list}
      {error === null ? null : (
        <p className="err" id={`${id}-e`}>
          <CircleAlert size={16} aria-hidden="true" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
