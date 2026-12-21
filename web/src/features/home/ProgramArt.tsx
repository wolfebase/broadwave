import { useEffect, useRef, useState, type CSSProperties } from "react";
import type { Airing, Recording } from "../../types";
import { LiveFrame } from "../../ui/LiveFrame";
import { FootballScene } from "./FootballScene";
import { footballArt } from "./football";
import { homeCategory, programArt } from "./programIdentity";
import "./programArt.css";

type Source = { airing?: Airing; station: string };
type ArtProps = Source & { liveChannel?: number; featured?: boolean; policy: "wait" | "safe" | "all" };

// The art proxy can answer 200 with a generic SVG. Inspect its content type
// before displaying the response, without probing or requesting it twice.
function GuideImage({ src, featured }: { src: string; featured: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [url, setUrl] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let object = "";
    async function load() {
      try {
        const response = await fetch(src, { signal: controller.signal });
        if (!response.ok) return;
        const body = await response.blob();
        if (controller.signal.aborted || !/^image\/(jpeg|png)\b/.test(body.type)) return;
        object = URL.createObjectURL(body);
        setUrl(object);
      } catch {
        // The local artwork remains visible.
      }
    }
    let observer: IntersectionObserver | undefined;
    if (featured || !ref.current || typeof IntersectionObserver === "undefined") void load();
    else {
      observer = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        observer?.disconnect();
        void load();
      }, { rootMargin: "160px" });
      observer.observe(ref.current);
    }
    return () => {
      controller.abort();
      observer?.disconnect();
      if (object) URL.revokeObjectURL(object);
    };
  }, [featured, src]);

  const [shape, setShape] = useState("");
  return (
    <span ref={ref} className="guide-picture" data-shape={shape}>
      {url ? (
        <>
          <img className="picture-main" src={url} alt="" decoding="async" onLoad={({ currentTarget: image }) => {
            const { naturalWidth: w, naturalHeight: h } = image;
            if (w >= 80 && h >= 60) setShape(w < h ? "portrait" : w < 240 ? "small" : w >= 1280 && w / h >= 1.5 ? "wide" : "standard");
          }} />
          {shape ? <img className="picture-wash" src={url} alt="" /> : null}
        </>
      ) : null}
    </span>
  );
}

function Design({ airing, station }: { airing?: Parameters<typeof programArt>[0]; station: string }) {
  const { motif, hue, turn, mark, duel } = programArt(airing, station);
  const style = { "--hue": hue, "--turn": turn } as CSSProperties;
  return (
    <span className="design" data-motif={motif} style={style}>
      <span className="design-focus">
        <span className="design-object" />
        {mark ? <span className="design-mark" dir="auto">{mark}</span> : null}
        {duel ? <span className="duel"><b dir="auto">{duel[0]}</b><b dir="auto">{duel[1]}</b></span> : null}
      </span>
    </span>
  );
}

export function RecordingArt({ recording }: { recording: Recording }) {
  return (
    <span className="program-art" aria-hidden="true">
      <Design airing={recording} station={recording.guideNumber} />
    </span>
  );
}

export function ProgramArt({ airing, station, liveChannel, policy, featured = false }: ArtProps) {
  const football = footballArt(airing);
  if (football && featured) return <FootballScene game={football} featured />;
  const safe = airing && !["sports", "other"].includes(homeCategory(airing)) && airing.category?.trim() && !/^unknown$/i.test(airing.category.trim());
  const allow = policy === "all" || (policy === "safe" && safe);
  const width = featured && (!airing?.imageWidth || airing.imageWidth > 640) ? 1920 : 640;
  const artURL = airing?.imageUrl && !football && allow ? `/media/art/airing/${airing.id}?w=${width}` : "";
  return (
    <span aria-hidden="true" className="program-art">
      {football ? <FootballScene game={football} /> : <Design airing={airing} station={station} />}
      {artURL ? <GuideImage src={artURL} key={artURL} featured={featured} /> : null}
      {liveChannel && allow && !football && (!featured || !artURL) ? (
        <LiveFrame key={airing?.id ?? liveChannel} id={liveChannel} since={airing?.start} className={featured ? "art-sharp" : "nc-frame"} width={featured ? 1280 : 480} />
      ) : null}
    </span>
  );
}
