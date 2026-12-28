import { useEffect, useRef, useState, type RefObject } from "react";

type Video = HTMLVideoElement & {
  webkitEnterFullscreen?: () => void;
  webkitExitFullscreen?: () => void;
  webkitDisplayingFullscreen?: boolean;
  webkitPresentationMode?: string;
  webkitSetPresentationMode?: (mode: "fullscreen" | "inline") => void;
};

type Mode = "inline" | "element" | "video" | "window";

/** Keep the same stream and video through rotation and the native Done button. */
export function useFullscreen(root: RefObject<HTMLElement | null>, videoRef: RefObject<HTMLVideoElement | null>) {
  const [mode, setMode] = useState<Mode>("inline");
  const attempt = useRef<symbol | null>(null);

  useEffect(() => {
    const video: Video | null = videoRef.current;
    const onChange = () => {
      if (root.current && document.fullscreenElement === root.current) setMode("element");
      else setMode((old) => old === "element" ? "inline" : old);
    };
    const begin = () => setMode("video");
    const end = () => setMode((old) => old === "video" ? "inline" : old);
    const presentation = () => video?.webkitPresentationMode === "fullscreen" ? begin() : end();
    document.addEventListener("fullscreenchange", onChange);
    video?.addEventListener("webkitbeginfullscreen", begin);
    video?.addEventListener("webkitendfullscreen", end);
    video?.addEventListener("webkitpresentationmodechanged", presentation);
    return () => {
      attempt.current = null;
      document.removeEventListener("fullscreenchange", onChange);
      video?.removeEventListener("webkitbeginfullscreen", begin);
      video?.removeEventListener("webkitendfullscreen", end);
      video?.removeEventListener("webkitpresentationmodechanged", presentation);
    };
  }, [root, videoRef]);

  function exit() {
    attempt.current = null;
    if (document.fullscreenElement && document.fullscreenElement === root.current) {
      void document.exitFullscreen().catch(() => undefined);
      return;
    }
    const video: Video | null = videoRef.current;
    try {
      if (mode === "video") {
        if (video?.webkitExitFullscreen) video.webkitExitFullscreen();
        else video?.webkitSetPresentationMode?.("inline");
      }
    } catch {
      // Done may already have returned the video to the page.
    }
    setMode("inline");
  }

  function toggle() {
    if (mode !== "inline") return exit();
    const el = root.current;
    if (!el) return;
    const id = Symbol();
    attempt.current = id;
    const nativeOrWindow = () => {
      if (id !== attempt.current || el !== root.current) return;
      const video: Video | null = videoRef.current;
      // Call from the tap itself. Waiting for a render loses Safari's user activation.
      try {
        setMode("window");
        if (video?.webkitEnterFullscreen) video.webkitEnterFullscreen();
        else if (video?.webkitSetPresentationMode) video.webkitSetPresentationMode("fullscreen");
        else return;
        // Native events take over on success. A browser can silently ignore
        // the request before metadata arrives, so still maximize the page.
        if (video.webkitDisplayingFullscreen || video.webkitPresentationMode === "fullscreen") setMode("video");
      } catch {
        setMode("window");
      }
    };
    const iphoneVideo = /iPhone|iPod/.test(navigator.userAgent) && (videoRef.current as Video | null)?.webkitEnterFullscreen;
    if (iphoneVideo || !el.requestFullscreen || document.fullscreenEnabled === false) return nativeOrWindow();
    try {
      void el.requestFullscreen().catch(nativeOrWindow);
    } catch {
      nativeOrWindow();
    }
  }

  return { active: mode !== "inline", fallback: mode === "window", toggle, exit };
}
