import { useRef, useState } from "react";
import { bind } from "../../i18n/runtime";
import { mvMessages } from "../../i18n/messages/mv";
import { ChevronDownIcon, CloseIcon, VolumeIcon } from "../../ui/icons";
import { useDialogFocus } from "../../ui/useDialogFocus";
import type { Channel } from "../../types";
import "./lineup.css";

const t = bind(mvMessages);

type Choice = { channel: Channel; title: string; game?: number };

type Props = {
  choices: Choice[];
  initial: number[];
  sound: number;
  close: () => void;
  play: (ids: number[], audio: number) => void;
};

export function Lineup({ choices, initial, sound, close, play }: Props) {
  const root = useRef<HTMLDivElement>(null);
  useDialogFocus(root, close);
  const [picked, setPicked] = useState(() => initial.map((id) => ({ id, game: choices.find((c) => c.channel.id === id)?.game })));
  const [audio, setAudio] = useState(sound);
  const [search, setSearch] = useState("");
  // A game can end while the chooser is open. Never tune its replacement silently.
  const byId = new Map(choices.map((choice) => [choice.channel.id, choice]));
  const ids = picked.filter(({ id, game }) => byId.has(id) && byId.get(id)?.game === game).map(({ id }) => id);
  const setIds = (next: number[]) => setPicked(next.map((id) => ({ id, game: byId.get(id)?.game })));
  const focus = ids.includes(audio) ? audio : ids[0];
  const term = search.trim().toLowerCase();
  const matches = choices.filter(({ channel: c, title }) =>
    !ids.includes(c.id) && `${c.displayNumber} ${c.displayName} ${title}`.toLowerCase().includes(term));
  const move = (i: number, to: number) => {
    if (to < 0 || to >= ids.length) return;
    const next = ids.slice();
    [next[i], next[to]] = [next[to], next[i]];
    setIds(next);
  };
  const refocus = (id: number) => {
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(`[data-pick="${id}"]`)?.focus());
  };
  return (
    <div className="lineup-shade" onClick={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="lineup" ref={root} role="dialog" aria-modal="true" aria-label={t("mv.edit")}>
        <header>
          <h2>{t("mv.edit")}</h2>
          <button type="button" className="btn" onClick={close} aria-label={t("mv.closeEditor")}><CloseIcon /></button>
        </header>
        <div className="lineup-body">
          <p className="dim">{t("mv.build")}</p>
          {picked.length !== ids.length ? <p role="status">{t("mv.changed")}</p> : null}
          <ol>
            {ids.map((id, i) => {
              const { title, channel } = byId.get(id)!;
              const label = `${channel.displayNumber} ${title}`;
              return (
                <li key={id} className={id === focus ? "audible" : ""}>
                  <strong><span>{i + 1}</span> {label}</strong>
                  <div>
                    <button type="button" className="btn" aria-label={t("mv.playSound", { label })} aria-pressed={id === focus} data-pick={id} onClick={() => setAudio(id)}><VolumeIcon muted={id !== focus} /></button>
                    <button type="button" className="btn shift-up" aria-label={t("mv.earlier", { label })} aria-disabled={i === 0} onClick={() => move(i, i - 1)}><ChevronDownIcon /></button>
                    <button type="button" className="btn" aria-label={t("mv.later", { label })} aria-disabled={i === ids.length - 1} onClick={() => move(i, i + 1)}><ChevronDownIcon /></button>
                    <button type="button" className="btn" aria-label={t("mv.drop", { label })} onClick={() => {
                      const next = ids.filter((n) => n !== id);
                      setIds(next);
                      if (id === focus) setAudio(next[0] ?? 0);
                      refocus(next[i] ?? next[i-1] ?? id);
                    }}><CloseIcon /></button>
                  </div>
                </li>
              );
            })}
          </ol>
          {choices.length > 8 || search ? (
            <input type="search" aria-label={t("mv.search")} placeholder={t("mv.search")} value={search} onChange={(e) => setSearch(e.target.value)} />
          ) : null}
          {ids.length === 4 && matches.length ? <p className="dim">{t("mv.full")}</p> : null}
          {!matches.length && term ? <p className="dim">{t("mv.notFound")}</p> : null}
          {matches.map(({ channel, title }) => (
            <button type="button" className="lineup-add" data-pick={channel.id} key={channel.id} disabled={ids.length >= 4} onClick={() => {
              setIds([...ids, channel.id]);
              if (!ids.length) setAudio(channel.id);
              refocus(channel.id);
            }}>
              <span aria-hidden="true">+</span> {channel.displayNumber} {title}
            </button>
          ))}
        </div>
        <footer>
          <span role="status">{t("mv.picked", { count: ids.length })}</span>
          <button type="button" className="btn primary" disabled={ids.length < 2} onClick={() => play(ids, focus)}>{t("mv.start")}</button>
        </footer>
      </div>
    </div>
  );
}
