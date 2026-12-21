import { useEffect, useMemo, useState } from "react";
import qrcode from "qrcode-generator";
import { bind } from "../../i18n/runtime.ts";
import { settingsUiMessages } from "../../i18n/messages/settingsUi.ts";
import { events } from "../../lib/events";
import type { PairTicket } from "../../types";
import { checkRemote, createPairCode } from "./pairApi";
import { formatPairCode } from "./pairCode";

const t = bind(settingsUiMessages);

function resultText(state: string): string {
  switch (state) {
    case "checking": return t("away.checking");
    case "here": return t("away.here");
    case "ready": return t("away.ready");
    case "wrong_server": return t("away.wrong");
    case "redirected": return t("away.redirected");
    case "unprotected": return t("away.open");
    case "origin": return t("away.origin");
    default: return t("away.unreachable");
  }
}

function ScanCode({ address, code }: { address: string; code: string }) {
  const svg = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(`broadwave://join?server=${encodeURIComponent(address)}&code=${encodeURIComponent(code)}`);
    qr.make();
    return qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  }, [address, code]);
  return <div className="away-scan" role="img" aria-label={t("away.scan")} dangerouslySetInnerHTML={{ __html: svg }} />;
}

export function RemotePairing({ address, here }: { address: string; here: boolean }) {
  const [attempt, setAttempt] = useState(0);
  const [check, setCheck] = useState("checking");
  const [ticket, setTicket] = useState<PairTicket | null>(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (here) return;
    const controller = new AbortController();
    const { signal } = controller;
    void checkRemote(signal).then((res) => {
      if (!signal.aborted) setCheck(res.remoteUrl === address ? res.state : "wrong_server");
    }).catch(() => {
      if (!signal.aborted) setCheck("unreachable");
    });
    return () => controller.abort();
  }, [address, here, attempt]);

  useEffect(() => {
    if (!ticket) return;
    const off = events().on("pair.claimed", (data) => {
      if ((data as { id?: string })?.id !== ticket.id) return;
      setNotice(t("away.done"));
      setTicket(null);
    });
    const tick = window.setInterval(() => {
      const time = Date.now();
      setNow(time);
      if (time >= Date.parse(ticket.expiresAt)) {
        setNotice(t("away.expired"));
        setTicket(null);
      }
    }, 1000);
    return () => { off(); window.clearInterval(tick); };
  }, [ticket]);

  async function issue() {
    setBusy(true);
    setNotice("");
    try {
      const result = await createPairCode({ scopes: ["watch"] });
      setNow(Date.now());
      setTicket(result);
    } catch (error) {
      const limited = error instanceof Error && "status" in error && error.status === 429;
      setNotice(limited ? t("away.limited") : t("away.failed"));
    } finally {
      setBusy(false);
    }
  }

  const state = here ? "here" : check;
  const ready = here || state === "ready";
  const left = ticket ? Math.max(0, Math.ceil((Date.parse(ticket.expiresAt) - now) / 1000)) : 0;
  const time = Math.floor(left / 60) + ":" + String(left % 60).padStart(2, "0");
  return (
    <section className="cf-card away-pair" aria-labelledby="away-connect">
      <h4 id="away-connect" className="cf-title">{t("away.title")}</h4>
      <strong className="away-host">{address.replace(/^https:\/\//, "")}</strong>
      <div className="set-inline">
        <span role="status" className={ready || state === "checking" ? "set-row-hint" : "error"}>{resultText(state)}</span>
        {!here && !ticket ? <button className="btn small ghost" type="button" disabled={state === "checking" || busy} onClick={() => {
          setCheck("checking");
          setAttempt((value) => value + 1);
        }}>{t("away.check")}</button> : null}
      </div>
      {ready ? <div className="away-steps">
        <div>
          {ticket ? <>
            <p role="status" className="pair-code set-code">{formatPairCode(ticket.code)}</p>
            <p className="set-row-hint">{t("away.valid", { time })}</p>
          </> : null}
          <p>{t("away.how")}</p>
          {ticket ? <p className="set-row-hint">{t("away.scan")}</p> : null}
          {notice ? <p role="status">{notice}</p> : null}
          {!ticket ? <button className="btn primary" type="button" disabled={busy} onClick={() => void issue()}>{t("away.code")}</button> : null}
        </div>
        {ticket ? <ScanCode address={address} code={ticket.code} /> : null}
      </div> : null}
    </section>
  );
}
