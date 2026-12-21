import qrcode from "qrcode-generator";
import { useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { browserName } from "../../lib/events";
import { saveScreenName } from "../settings/screenName";
import { checkSignals, getSignals, addFree, addPlaylistFile, addSource, findFree, lookHarder, setupFinish, startSetupFinish, type FreeFeed, type SetupFinish } from "../../api";
import { useData } from "../../app/data";
import { navigate } from "../../app/router";
import { setupMessages } from "../../i18n/messages/setup.ts";
import { bind } from "../../i18n/runtime.ts";
import { actionName } from "../../lib/actionName";
import { copy } from "../../strings";
import { focusRing } from "../../app/remote";
import { ChevronIcon } from "../../ui/icons";
import { noteAfterFetch } from "./fetchNote";
import { guideAfterFree, hitsAfterLook } from "./lookHits";
import { HomeList } from "./HomeList";
import { GetListings } from "../settings/GuideSources";
import { guideSourcesMessages } from "../../i18n/messages/guideSources.ts";
import { sameZone } from "./zone";
import { foundHeading, setupSummary } from "./summary";
import "../manage.css";
import "./setup.css";

const t = bind(setupMessages);
const g = bind(guideSourcesMessages);

// How long setup looks before it says nothing answered. Discovery answers in a
// few seconds when a tuner is there.
const SEARCH_WINDOW_MS = 15_000;

type Step = "sources" | "finish";
const steps: { id: Step; readonly title: string }[] = [
  {
    id: "sources",
    get title() {
      return copy.sources.title;
    },
  },
  {
    id: "finish",
    get title() {
      return t("setup.ready");
    },
  },
];

/** First run: find a tuner, then the server finishes setup on its own. */
export function Setup() {
  const { devices: knownDevices, channels, settings, rediscover, refresh, saveSettings } = useData();
  const devices = knownDevices.filter((device) => !device.retired);
  const [step, setStep] = useState<Step>("sources");
  const [address, setAddress] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [hits, setHits] = useState<{ kind: string; name: string; addr: string }[]>([]);
  const [feeds, setFeeds] = useState<FreeFeed[]>([]);
  const [freeGuide, setFreeGuide] = useState("");
  const [findingFree, setFindingFree] = useState(false);
  const [playlistURL, setPlaylistURL] = useState("");
  const [xtreamUser, setXtreamUser] = useState("");
  const [xtreamPass, setXtreamPass] = useState("");
  const [progress, setProgress] = useState<SetupFinish | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [finishError, setFinishError] = useState("");
  const [held, setHeld] = useState(false);
  const [gaveUp, setGaveUp] = useState(false);
  const hold = useRef(false);
  const lookN = useRef(0);
  const freeN = useRef(0);
  const continueRef = useRef<HTMLButtonElement>(null);
  const lookRef = useRef<HTMLButtonElement>(null);
  const addressRef = useRef<HTMLInputElement>(null);
  const watchRef = useRef<HTMLButtonElement>(null);
  const autoFocus = useRef<HTMLElement | null>(null);
  const found = devices.length > 0 || channels.length > 0;
  const ready = Boolean(progress?.ready);

  const stay = () => {
    hold.current = true;
    setHeld(true);
  };

  useEffect(() => {
    if (window.location.pathname !== "/setup") navigate("/setup", true);
  }, []);

  useEffect(() => {
    if (devices.length === 0) void rediscover();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (found) return;
    const timer = window.setTimeout(() => setGaveUp(true), SEARCH_WINDOW_MS);
    return () => window.clearTimeout(timer);
  }, [found]);
  const noneFound = gaveUp && !found;

  useEffect(() => {
    if (step !== "sources" || hold.current) return;
    if (!found) return;
    const timer = window.setTimeout(() => {
      if (!hold.current) setStep("finish");
    }, 4000);
    return () => window.clearTimeout(timer);
  }, [step, found]);

  useEffect(() => {
    if (step !== "finish") return;
    let stop = false;
    void (async () => {
      try {
        let status = await setupFinish();
        if (!stop && !status.running && !status.ready) status = await startSetupFinish();
        if (!stop) setProgress(status);
        while (!stop && status.running) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          if (stop) return;
          status = await setupFinish();
          if (!stop) setProgress(status);
        }
        if (!stop && !status.ready) setFinishError(t("setup.didNotFinish"));
      } catch (e: unknown) {
        if (!stop) setFinishError(e instanceof Error ? e.message : t("setup.didNotFinish"));
      }
    })();
    return () => {
      stop = true;
    };
  }, [step, attempt]);

  // The summary counts what the server just finished, not what loaded before it.
  useEffect(() => {
    if (ready) void refresh(["channels", "devices"]);
  }, [ready]); // eslint-disable-line react-hooks/exhaustive-deps

  // A remote starts on the next thing to press, unless it is already somewhere on the page.
  useEffect(() => {
    if (document.documentElement.dataset.layout !== "tv") return;
    const frame = window.requestAnimationFrame(() => {
      const active = document.activeElement;
      const placed = active instanceof HTMLElement && active !== document.body && active.closest(".setup");
      // Focus this effect put on Look harder moves on to Continue once a tuner turns up.
      if (placed && active !== autoFocus.current) return;
      const target = step === "finish" ? watchRef.current : found ? continueRef.current : noneFound ? addressRef.current : lookRef.current;
      if (!target) return;
      autoFocus.current = target;
      focusRing(target);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [step, ready, found, noneFound]);

  const connect = useRef<HTMLDialogElement>(null);
  const index = steps.findIndex((s) => s.id === step);

  async function watch() {
    if (busy || !ready) return;
    setBusy(true);
    setFinishError("");
    try {
      await saveSettings({ setupComplete: "1" });
      await refresh(["channels", "devices", "airings"]);
      const id = progress?.channelId;
      navigate(id ? `/watch?channel=${id}` : "/");
    } catch {
      setFinishError(t("setup.saveProblem"));
    } finally {
      setBusy(false);
    }
  }

  const lead = noneFound ? t("setup.leadNoneFound") : !found ? t("setup.leadSearching") : held ? t("setup.leadHeld") : t("setup.leadFound");
  const heading = devices.length > 0 ? foundHeading(devices) : noneFound ? t("setup.noneFound") : t("setup.looking");

  return (
    <div className="setup manage" data-setup={step}>
      <div className="setup-inner">
        <header className="setup-head">
          <div className="setup-brand"><span className="brand-tally" aria-hidden="true" />Broadwave</div>
          <h1>{t("setup.title")}</h1>
          <ol className="setup-steps">
            {steps.map((s, i) => (
              <li key={s.id} className={i < index ? "done" : i === index ? "on" : ""}>
                <button
                  type="button"
                  disabled={s.id === "finish" && (!found || busy)}
                  aria-current={i === index ? "step" : undefined}
                  onClick={() => {
                    if (s.id === "sources" && step === "finish") stay();
                    if (s.id !== step) {
                      setProgress(null);
                      setFinishError("");
                    }
                    setStep(s.id);
                  }}
                >
                  {s.title}
                </button>
              </li>
            ))}
          </ol>
          <SignalPath connected={found} ready={ready} streamed={found && !devices.some((d) => d.tunerCount > 0)} />
        </header>

        {step === "sources" ? (
          <section className="setup-card" aria-labelledby="setup-sources-title" onPointerDownCapture={stay} onKeyDownCapture={stay}>
            <div className="setup-card-head">
              <h2 id="setup-sources-title">{heading}</h2>
              <p className="dim">{lead}</p>
            </div>
            {!found ? (
              <details className="setup-gear">
                <summary>{t("setup.gear")}</summary>
                <ol>
                  <li>{t("setup.cable")}</li>
                  <li>{t("setup.lan")}</li>
                  <li>{t("setup.watchAnywhere")}</li>
                </ol>
                <p className="dim">{t("setup.gearAlt")}</p>
              </details>
            ) : null}
            {devices.length > 0 ? (
              <ul className="setup-found">
                {devices.map((d) => (
                  <li key={d.deviceId}>
                    <span className="setup-found-mark" aria-hidden="true">
                      <Check />
                    </span>
                    <span className="setup-found-text">
                      <strong>{d.friendlyName || d.modelNumber}</strong>
                      <span className="dim">
                        {d.tunerCount > 0 ? t("setup.tuners", { count: d.tunerCount }) : t("setup.streamed")}
                        {" · "}
                        {t("setup.channels", { count: channels.filter((c) => c.deviceId === d.deviceId).length })}
                      </span>
                    </span>
                    <span className="ok">{t("setup.found")}</span>
                  </li>
                ))}
              </ul>
            ) : noneFound && !busy ? null : (
              <p className="setup-searching" role="status">
                <span className="setup-spinner" aria-hidden="true" />
                {t("setup.searching")}
              </p>
            )}

            <div className={noneFound ? "setup-block setup-block-first" : "setup-block"}>
              <h3>{noneFound ? t("setup.addByAddress") : t("setup.notSeeing")}</h3>
              <form
                className="setup-address"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!address.trim() || busy) return;
                  setBusy(true);
                  void rediscover(address.trim())
                    .catch((e: unknown) => setNote(e instanceof Error ? e.message : t("setup.nothingAtAddress")))
                    .finally(() => setBusy(false));
                }}
              >
                <div className="field">
                  <label htmlFor="setup-address">{copy.sources.address}</label>
                  <div className="setup-inline">
                    <input
                      ref={addressRef}
                      id="setup-address"
                      value={address}
                      onChange={(e) => setAddress(e.target.value)}
                      autoComplete="off"
                      spellCheck={false}
                      placeholder={copy.sources.addressPlaceholder}
                      aria-describedby="setup-address-hint"
                    />
                    <button type="submit" className="btn" disabled={!address.trim() || busy}>
                      {copy.sources.lookup}
                    </button>
                  </div>
                  <span className="hint" id="setup-address-hint">
                    {copy.sources.addressHint}
                  </span>
                </div>
              </form>
              {noneFound ? (
                <div className="setup-causes">
                  <h4>{t("setup.causesTitle")}</h4>
                  <ul>
                    <li>{t("setup.causeNetwork")}</li>
                    <li>{t("setup.causeDocker")}</li>
                    <li>{t("setup.causePower")}</li>
                  </ul>
                </div>
              ) : null}
              <div className="setup-row">
                <button
                  ref={lookRef}
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => {
                    const mine = ++lookN.current;
                    setBusy(true);
                    void lookHarder()
                      .then((res) => {
                        setHits((shown) => hitsAfterLook(mine, lookN.current, shown, true, res.found) ?? shown);
                        if (mine === lookN.current && (res.found ?? []).length === 0) setGaveUp(true);
                      })
                      .catch(() => {
                        setHits((shown) => hitsAfterLook(mine, lookN.current, shown, false, undefined) ?? shown);
                        if (mine === lookN.current) setGaveUp(true);
                      })
                      .finally(() => {
                        if (mine === lookN.current) setBusy(false);
                      });
                  }}
                >
                  {copy.sources.look}
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => {
                    const mine = ++freeN.current;
                    setBusy(true);
                    setFindingFree(true);
                    setFreeGuide("");
                    void findFree()
                      .then((res) => {
                        if (mine !== freeN.current) return;
                        setFeeds((shown) => hitsAfterLook(mine, freeN.current, shown, true, res.found) ?? shown);
                        const guide = guideAfterFree(true, res.found, res.guide);
                        if (guide != null) setFreeGuide(guide);
                        setNote((n) => noteAfterFetch(n, true, copy.sources.freeEmpty));
                      })
                      .catch(() => {
                        setFeeds((shown) => hitsAfterLook(mine, freeN.current, shown, false, undefined) ?? shown);
                        if (mine === freeN.current) setNote((n) => noteAfterFetch(n, false, copy.sources.freeEmpty));
                      })
                      .finally(() => {
                        if (mine !== freeN.current) return;
                        setBusy(false);
                        setFindingFree(false);
                      });
                  }}
                >
                  {copy.sources.free}
                </button>
              </div>
              {/* The guide below says it all once FastChannels did not answer. */}
              <p className="hint" role="status">
                {findingFree ? copy.sources.freeLooking : freeGuide ? "" : copy.sources.freeHint}
              </p>
              {hits.length > 0 || feeds.length > 0 ? (
                <ul className="setup-list">
                  {hits.map((hit) => (
                    <li key={`${hit.kind}-${hit.addr}`}>
                      <strong>{hit.name}</strong>
                      <button type="button" className="btn small" aria-label={actionName(copy.sources.add, hit.name)} onClick={() => void addHit(hit, rediscover, setNote, refresh)}>
                        {copy.sources.add}
                      </button>
                      <span className="dim">{hit.addr}</span>
                    </li>
                  ))}
                  {feeds.map((feed) => (
                    <li key={feed.playlist}>
                      <strong>{feed.name}</strong>
                      <button
                        type="button"
                        className="btn small"
                        aria-label={actionName(copy.sources.add, feed.name)}
                        onClick={() => {
                          setBusy(true);
                          void addFree(feed)
                            .then((res) => {
                              setNote(res.message || t("setup.addedLineup"));
                              return refresh(["devices", "channels"]);
                            })
                            .catch((e: unknown) => setNote(e instanceof Error ? e.message : t("setup.feedFailed")))
                            .finally(() => setBusy(false));
                        }}
                      >
                        {copy.sources.add}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
              {freeGuide ? <pre className="hint setup-pre">{freeGuide}</pre> : null}
            </div>

            <details className="setup-other">
              {/* The remote walks focusable things only, and a summary is not one by default. */}
              <summary tabIndex={0}>
                <span className="setup-other-title">{t("setup.otherSources")}</span>
                <span className="hint">{t("setup.otherSourcesHint")}</span>
              </summary>
              <form
                className="setup-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  setBusy(true);
                  const kind = xtreamUser ? "xtream" : "m3u";
                  void addSource(kind, "", playlistURL, "", "", "", xtreamUser, xtreamPass)
                    .then(() => refresh(["devices", "channels"]))
                    .then(() => setNote(t("setup.playlistAdded")))
                    .catch((e: unknown) => setNote(e instanceof Error ? e.message : t("setup.playlistFailed")))
                    .finally(() => setBusy(false));
                }}
              >
                <label className="field">
                  {t("setup.playlistOrXtream")}
                  <input value={playlistURL} onChange={(e) => setPlaylistURL(e.target.value)} placeholder={t("setup.playlistPlaceholder")} spellCheck={false} />
                </label>
                <div className="setup-pair">
                  <label className="field">
                    {t("setup.username")}
                    <input value={xtreamUser} onChange={(e) => setXtreamUser(e.target.value)} autoComplete="off" />
                  </label>
                  <label className="field">
                    {t("setup.password")}
                    <input type="password" value={xtreamPass} onChange={(e) => setXtreamPass(e.target.value)} autoComplete="off" />
                  </label>
                </div>
                <button type="submit" className="btn" disabled={busy || playlistURL.trim() === ""}>
                  {t("setup.addPlaylist")}
                </button>
                <label className="field setup-file">
                  {copy.sources.file}
                  <input
                    type="file"
                    accept=".m3u,.m3u8"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setBusy(true);
                      void addPlaylistFile("", "", file)
                        .then(() => refresh(["devices", "channels"]))
                        .then(() => setNote(t("setup.playlistAdded")))
                        .catch((err: unknown) => setNote(err instanceof Error ? err.message : t("setup.fileFailed")))
                        .finally(() => setBusy(false));
                    }}
                  />
                </label>
              </form>
            </details>
            {note ? <p className="setup-note" role={/did not|not finish|nothing|no free/i.test(note) ? "alert" : "status"}>{note}</p> : null}
            <div className="setup-block">
              <HomeList hideAdded />
            </div>
          </section>
        ) : null}

        {step === "finish" ? (
          <FinishStep
            hasTuner={devices.some((device) => device.tunerCount > 0)}
            progress={progress}
            note={finishError}
            summary={setupSummary(devices, channels.length)}
            saved={{ user: settings.sdUser, passwordSaved: settings.sdPasswordSet === "1", lineup: settings.sdLineup, url: settings.guideUrl }}
            onListings={() => {
              void setupFinish().then(setProgress, () => undefined);
              void refresh(["channels", "airings", "settings"]);
            }}
          />
        ) : null}
      </div>
      <div className="setup-foot">
        <div className="setup-foot-inner">
          {step === "sources" ? (
            <button ref={continueRef} type="button" className="btn primary big" disabled={!found || busy} onClick={() => setStep("finish")}>
              {t("setup.continue")} <ChevronIcon />
            </button>
          ) : ready ? (
            <>
              <button type="button" className="btn" onClick={() => connect.current?.showModal()}>{t("setup.connect")}</button>
              <button disabled={busy} ref={watchRef} type="button" className="btn primary big" onClick={() => void watch()}>
                {t("setup.watch")} <ChevronIcon />
              </button>
              <dialog className="setup-room-dialog" ref={connect} aria-labelledby="setup-pair-title">
                <ConnectScreen />
              </dialog>
            </>
          ) : finishError ? (
            <button ref={watchRef} type="button" className="btn primary big" onClick={() => {
              setProgress(null);
              setFinishError("");
              setAttempt((n) => n + 1);
            }}>{t("setup.tryFinish")}</button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function SignalPath({ connected, ready, streamed }: { connected: boolean; ready: boolean; streamed: boolean }) {
  const stages = [
    ...(streamed ? [] : [{ label: t("setup.antenna"), path: "M12 12v9m-4 0h8M8 7a6 6 0 0 0 0 8m8-8a6 6 0 0 1 0 8M5 4a10 10 0 0 0 0 14M19 4a10 10 0 0 1 0 14M12 11v1" }]),
    { label: streamed ? t("setup.source") : t("setup.tuner"), path: "M3 11h18v8H3zM3 11l3-6h12l3 6M7 15h1m3 0h1" },
    { label: t("setup.server"), path: "M3 5h18v6H3zM3 14h18v6H3zM7 8h1m-1 9h1" },
    { label: t("setup.screen"), path: "M2 4h20v14H2zM8 21h8" },
  ];
  return (
    <ol className="setup-path" aria-label={t("setup.signalPath")}>
      {stages.map(({ label, path }, i) => (
        <li key={label} data-lit={ready || (connected && i < stages.length - 1)}>
          <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
          {label}
        </li>
      ))}
    </ol>
  );
}

function Check() {
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

function FinishStep({
  hasTuner,
  progress,
  note,
  summary,
  saved,
  onListings,
}: {
  hasTuner: boolean;
  progress: SetupFinish | null;
  note: string;
  summary: string;
  saved: ComponentProps<typeof GetListings>["saved"];
  onListings: () => void;
}) {
  const ready = progress?.ready ?? "";
  const guideStep = progress?.steps.find((s) => s.id === "guide");
  const needsGuide = Boolean(ready && progress?.needsGuide && guideStep?.state !== "done");
  return (
    <section className="setup-card setup-finish" aria-labelledby="setup-ready-title" aria-busy={progress?.running ? true : undefined} data-ready={ready ? "1" : "0"}>
      <div className="setup-summary">
        <span className={ready ? "setup-summary-mark done" : "setup-summary-mark"} aria-hidden="true">
          {ready ? <Check /> : <span className="setup-spinner" />}
        </span>
        <div>
          <h2 id="setup-ready-title">{ready ? summary : t("setup.settingUp")}</h2>
          <p className="dim">{ready ? t("setup.readyToWatch") : t("setup.settingUpLead")}</p>
        </div>
      </div>
      {(progress?.steps ?? []).length > 0 ? (
        <ul className="setup-checks" aria-label={t("setup.stepsAria")}>
          {(progress?.steps ?? []).map((item) => item.id === "signal" && hasTuner && (item.state === "check" || item.state === "skipped") ? (
            <SignalCheck key={item.id} initial={item} ready={Boolean(ready)} />
          ) : (
            <li key={item.id} data-state={item.state} data-check={item.id}>
              <span className="setup-check-mark" aria-hidden="true">
                {item.state === "done" ? <Check /> : item.state === "check" ? "!" : item.state === "running" ? <span className="setup-spinner" /> : "–"}
              </span>
              <span className="setup-check-text">
                <strong>{item.title}</strong>
                {item.detail ? <span className="dim">{item.detail}</span> : null}
              </span>
              <span className="setup-check-word">{stateWord(item.state)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {note ? <p className="setup-note" role={/did not|not finish|nothing|no free/i.test(note) ? "alert" : "status"}>{note}</p> : null}
      {ready && progress?.timeZone ? <ZoneNote zone={progress.timeZone} offset={progress.utcOffset ?? 0} /> : null}
      {needsGuide ? (
        <div className="setup-listings">
          <h3>{g("gs.title")}</h3>
          <GetListings saved={saved} onLoaded={onListings} lede />
        </div>
      ) : null}
    </section>
  );
}

function ConnectScreen() {
  const [name, setName] = useState(() => browserName());
  const url = window.location.origin;
  const loopback = /^(localhost|127\.|\[::1\]$)/.test(window.location.hostname);
  const svg = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(`broadwave://connect?url=${encodeURIComponent(url)}`);
    qr.make();
    return qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true });
  }, [url]);
  return (
    <form method="dialog" onSubmit={() => { if (name !== browserName()) setName(saveScreenName(name)); }}>
      <div className="setup-connect">
        <h3 id="setup-pair-title">{t("setup.connect")}</h3>
        {loopback ? (
          <p className="dim">{t("setup.loopback")}</p>
        ) : (
          <div className="apps-row">
            <div className="qr" dangerouslySetInnerHTML={{ __html: svg }} role="img" aria-label={t("setup.qr")} />
            <div className="setup-connect-text">
              <p className="dim">{t("setup.scan")}</p>
              <p className="big-url">{url}</p>
            </div>
          </div>
        )}
      </div>
      <label className="field">
        <span>{t("setup.thisScreen")}</span>
        <input maxLength={40} placeholder={t("setup.room")} value={name} onChange={(event) => setName(event.target.value)} />
      </label>
      <p className="dim">{t("setup.nameHint")}</p>
      <button type="submit" className="btn primary">{t("setup.done")}</button>
    </form>
  );
}

function SignalCheck({ initial, ready }: { initial: SetupFinish["steps"][number]; ready: boolean }) {
  const [status, setStatus] = useState<{ state: string; detail: string }>();
  const state = status?.state ?? initial.state;
  const missing = !status && initial.detail === "No signal reading.";
  const detail = status?.detail ?? (missing ? t("setup.noReading") : initial.detail);
  const running = state === "running";
  useEffect(() => {
    if (!running) return;
    let stop = false;
    let timer = 0;
    async function poll() {
      try {
        const result = await getSignals();
        if (stop) return;
        if (result.running) {
          timer = window.setTimeout(poll, 2000);
          return;
        }
        const read = result.channels.filter((row) => row.verdict);
        const poor = read.find((row) => row.verdict === "Weak" || row.verdict === "Lost");
        if (!read.length) setStatus({ state: "skipped", detail: t("setup.noReading") });
        else if (poor) setStatus({ state: "check", detail: poor.number + " · " + poor.verdict });
        else setStatus({ state: "done", detail: t("setup.signalGood") });
      } catch {
        if (!stop) setStatus({ state: "skipped", detail: t("setup.signalFailed") });
      }
    }
    timer = window.setTimeout(poll, 1000);
    return () => { stop = true; window.clearTimeout(timer); };
  }, [running]);
  async function retry() {
    setStatus({ state: "starting", detail: t("setup.working") });
    try {
      await checkSignals();
      setStatus({ state: "running", detail: t("setup.working") });
    } catch {
      setStatus({ state: "skipped", detail: t("setup.checkLater") });
    }
  }
  return (
    <li data-state={missing ? "skipped" : state} data-check="signal">
      <span className="setup-check-mark" aria-hidden="true">{state === "done" ? <Check /> : state === "check" && !missing ? "!" : "–"}</span>
      <span className="setup-check-text">
        <strong>{initial.title}</strong>
        <span className="dim" role="status">{detail} {state === "check" && !missing ? t("setup.weak") : null}</span>
        {ready && state !== "done" ? (
          <button type="button" className="btn small" disabled={running || state === "starting"} onClick={() => void retry()}>
            {t("setup.retrySignal")}
          </button>
        ) : null}
      </span>
      <span className="setup-check-word">{missing || state === "skipped" ? t("setup.unavailable") : stateWord(state)}</span>
    </li>
  );
}

/** The server's zone, and how to fix it when it is not the zone this browser is in. */
function ZoneNote({ zone, offset }: { zone: string; offset: number }) {
  const browser = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const same = sameZone(zone, offset, browser, new Date());
  return (
    <p className={same ? "setup-zone dim" : "setup-zone setup-zone-off"} role={same ? undefined : "alert"}>
      {same ? g("gs.zoneSame", { zone }) : g("gs.zoneDiffers", { server: zone, browser })}
    </p>
  );
}

function stateWord(state: string) {
  if (state === "running") return t("setup.working");
  if (state === "done") return t("setup.done");
  if (state === "check") return t("setup.needsLook");
  if (state === "skipped") return t("setup.skipped");
  return "";
}

async function addHit(
  hit: { kind: string; addr: string },
  rediscover: (ip?: string) => Promise<void>,
  setNote: (note: string) => void,
  refresh: (what?: ("devices" | "channels")[]) => Promise<void>,
) {
  if (hit.kind === "fastchannels" || hit.kind === "pluto" || hit.kind === "samsung") {
    await addFree({ kind: hit.kind, addr: hit.addr.includes("://") ? hit.addr : `http://${hit.addr}` });
    await refresh(["devices", "channels"]);
    setNote(t("setup.sourceAdded"));
    return;
  }
  await rediscover(hit.addr);
}
