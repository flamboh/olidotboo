import * as Lightbox from "@ramka/react/lightbox";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from "react";
import { bentoLayout } from "@/lib/bento";
import "./design-gallery.css";
import "./entry-icon.css";

export interface GalleryWork {
  id: string;
  title: string;
  icon: string;
  href: string;
  description: string;
  descriptionLink?: { text: string; href: string };
  editPaths?: { title: string; description: string };
  video?: { webm: string; mp4: string };
  image: {
    src: string;
    srcset: string;
    placeholder: string;
    width: number;
    height: number;
  };
}

type MorphPhase = "idle" | "opening" | "open" | "closing";
type Box = { left: number; top: number; width: number; height: number };

interface MorphSession {
  phase: "opening" | "closing";
  mediaEl: HTMLElement;
  innerNodes: HTMLElement[];
  backdrop: HTMLElement | null;
  chromeNodes: HTMLElement[];
  from: Box;
  to: Box;
  layout: Box;
  fromRadius: number;
  toRadius: number;
  fromOpacity: [number, number];
  toOpacity: [number, number];
  fadeOutMedia: boolean;
  startTime: number;
  lastTickTime: number;
  duration: number;
  ease: (x: number) => number;
  viewport: [number, number];
  lastQ: number;
  rafId: number;
}

type VideoWithFrameCallback = HTMLVideoElement & {
  requestVideoFrameCallback?: (
    callback: (now: number, metadata: { mediaTime: number }) => void,
  ) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

const heroSizes = "(max-width: 640px) 100vw, 360px";
const tileSizes = "(max-width: 640px) 50vw, 240px";
const openMorphDuration = 320;
const closeMorphDuration = 280;
const keepOpenTargets =
  ".design-lightbox-media, .design-lightbox-caption, button, a";
const closingBlockedKeys = new Set([
  "Escape",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "Home",
  "End",
  "PageUp",
  "PageDown",
  "Tab",
  "Enter",
  " ",
  "+",
  "=",
  "-",
  "_",
  "0",
]);

function cubicBezierEasing(x1: number, y1: number, x2: number, y2: number) {
  const sample = (t: number, p1: number, p2: number) =>
    (1 - 3 * p2 + 3 * p1) * t * t * t + (3 * p2 - 6 * p1) * t * t + 3 * p1 * t;
  return (x: number) => {
    if (x <= 0) return 0;
    if (x >= 1) return 1;
    let lo = 0;
    let hi = 1;
    let t = x;
    for (let i = 0; i < 24; i++) {
      const cx = sample(t, x1, x2);
      if (Math.abs(cx - x) < 1e-6) break;
      if (cx < x) lo = t;
      else hi = t;
      t = (lo + hi) / 2;
    }
    return sample(t, y1, y2);
  };
}

const snappyEase = cubicBezierEasing(0.38, 0.66, 0, 1);
const reverseEase = cubicBezierEasing(0.22, 0.61, 0.36, 1);
const fmt = (n: number) => Number(n.toFixed(4));
const lerp = (a: number, b: number, q: number) => a + (b - a) * q;
const lerpBox = (a: Box, b: Box, q: number): Box => ({
  left: lerp(a.left, b.left, q),
  top: lerp(a.top, b.top, q),
  width: Math.max(1, lerp(a.width, b.width, q)),
  height: Math.max(1, lerp(a.height, b.height, q)),
});

function timelineNow() {
  const current = document.timeline?.currentTime;
  return typeof current === "number" ? current : performance.now();
}

function toBox(rect: DOMRect): Box {
  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  };
}

function readBorderRadiusPx(element: HTMLElement | null) {
  if (!element) return 0;
  const parsed = Number.parseFloat(getComputedStyle(element).borderRadius);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function morphInnerElements(media: HTMLElement) {
  return Array.from(media.children).filter(
    (node): node is HTMLElement =>
      node instanceof HTMLElement &&
      !node.hasAttribute("data-ramka-media-poster"),
  );
}

function applyMorphFrame(session: MorphSession, progress: number) {
  const q = session.ease(Math.max(0, Math.min(1, progress)));
  const box = lerpBox(session.from, session.to, q);
  const lw = Math.max(1, session.layout.width);
  const lh = Math.max(1, session.layout.height);
  const sx = box.width / lw;
  const sy = box.height / lh;
  const radius = lerp(session.fromRadius, session.toRadius, q);

  session.mediaEl.style.transform = `translate(${fmt(box.left - session.layout.left)}px, ${fmt(box.top - session.layout.top)}px) scale(${fmt(sx)}, ${fmt(sy)})`;
  session.mediaEl.style.borderRadius = `${fmt(radius / Math.max(sx, 0.05))}px / ${fmt(radius / Math.max(sy, 0.05))}px`;

  const k = Math.max(sx, sy);
  const innerTransform = `translate(${fmt((((box.width - k * lw) / 2) * lw) / box.width)}px, ${fmt((((box.height - k * lh) / 2) * lh) / box.height)}px) scale(${fmt((k * lw) / box.width)}, ${fmt((k * lh) / box.height)})`;
  for (const inner of session.innerNodes)
    inner.style.transform = innerTransform;

  if (session.fadeOutMedia) {
    session.mediaEl.style.opacity = String(fmt(Math.max(0, 1 - q / 0.65)));
  }
  if (session.backdrop) {
    session.backdrop.style.opacity = String(
      fmt(lerp(session.fromOpacity[0], session.toOpacity[0], q)),
    );
  }
  const chromeOpacity = String(
    fmt(lerp(session.fromOpacity[1], session.toOpacity[1], q)),
  );
  for (const chrome of session.chromeNodes)
    chrome.style.opacity = chromeOpacity;
  session.lastQ = q;
}

function clearMorphStyles(session: MorphSession) {
  for (const prop of [
    "transform",
    "transform-origin",
    "border-radius",
    "opacity",
  ]) {
    session.mediaEl.style.removeProperty(prop);
  }
  for (const inner of session.innerNodes) {
    inner.style.removeProperty("transform");
    inner.style.removeProperty("transform-origin");
  }
  session.backdrop?.style.removeProperty("opacity");
  for (const chrome of session.chromeNodes)
    chrome.style.removeProperty("opacity");
}

function prefersReducedMotion() {
  return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function Description({ work }: { work: GalleryWork }) {
  const link = work.descriptionLink;
  const index = link ? work.description.indexOf(link.text) : -1;
  if (!link || index === -1) return <>{work.description}</>;
  return (
    <>
      {work.description.slice(0, index)}
      <a href={link.href} target="_blank" rel="noopener noreferrer">
        {link.text}
      </a>
      {work.description.slice(index + link.text.length)}
    </>
  );
}

function Caption({ work }: { work: GalleryWork }): ReactNode {
  return (
    <>
      <a
        className="design-lightbox-title"
        href={work.href}
        target="_blank"
        rel="noopener noreferrer"
        data-edit={work.editPaths?.title}
      >
        {work.title}
      </a>
      <span
        className="design-lightbox-description"
        data-edit={work.editPaths?.description}
      >
        <Description work={work} />
      </span>
    </>
  );
}

function Chevron({ path }: { path: string }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

type WorkVideo = NonNullable<GalleryWork["video"]>;

const seekableSources = new Map<string, Promise<string>>();
const resolvedSeekableSources = new Map<string, string>();
const presentedTimes = new WeakMap<HTMLVideoElement, number>();
let cachedWebmSupport: boolean | null = null;

function preferredVideoSrc(video: WorkVideo) {
  if (cachedWebmSupport === null) {
    cachedWebmSupport = Boolean(
      document.createElement("video").canPlayType("video/webm"),
    );
  }
  return cachedWebmSupport ? video.webm : video.mp4;
}

function trackPresentedFrames(video: HTMLVideoElement) {
  const target = video as VideoWithFrameCallback;
  if (typeof target.requestVideoFrameCallback !== "function") return;
  let handle: number | null = null;
  const schedule = () => {
    if (handle !== null || video.paused) return;
    handle = target.requestVideoFrameCallback!((_, metadata) => {
      handle = null;
      presentedTimes.set(video, metadata.mediaTime);
      if (!video.paused) schedule();
    });
  };
  const stop = () => {
    if (handle !== null) {
      target.cancelVideoFrameCallback?.(handle);
      handle = null;
    }
  };
  video.addEventListener("play", schedule);
  video.addEventListener("playing", schedule);
  video.addEventListener("pause", stop);
  if (!video.paused) schedule();
  return () => {
    stop();
    video.removeEventListener("play", schedule);
    video.removeEventListener("playing", schedule);
    video.removeEventListener("pause", stop);
  };
}

function seekableSource(video: WorkVideo) {
  const src = preferredVideoSrc(video);
  let url = seekableSources.get(src);
  if (!url) {
    url = fetch(src)
      .then((response) => (response.ok ? response.blob() : Promise.reject()))
      .then((blob) => URL.createObjectURL(blob))
      .catch(() => src)
      .then((resolved) => {
        resolvedSeekableSources.set(src, resolved);
        return resolved;
      });
    seekableSources.set(src, url);
  }
  return url;
}

async function loadSeekableSource(element: HTMLVideoElement, video: WorkVideo) {
  element.setAttribute("muted", "");
  const cached = resolvedSeekableSources.get(preferredVideoSrc(video));
  if (cached) {
    if (!element.getAttribute("src")) element.src = cached;
    return;
  }
  const url = await seekableSource(video);
  if (!element.getAttribute("src")) element.src = url;
}

function autoplayWhenVisible(
  video: HTMLVideoElement | null,
  source: WorkVideo,
) {
  if (!video) return;
  video.setAttribute("muted", "");
  if (prefersReducedMotion()) return;
  let active = true;
  let intersecting = false;
  const markPlaying = () => (video.dataset.playing = "");
  const stopTracking = trackPresentedFrames(video);
  video.addEventListener("playing", markPlaying);
  const observer = new IntersectionObserver(([entry]) => {
    intersecting = Boolean(entry?.isIntersecting);
    if (intersecting) {
      loadSeekableSource(video, source)
        .then(() => {
          if (active && intersecting && video.dataset.held === undefined) {
            return video.play();
          }
        })
        .catch(() => {});
    } else video.pause();
  });
  observer.observe(video);
  return () => {
    active = false;
    observer.disconnect();
    stopTracking?.();
    video.removeEventListener("playing", markPlaying);
  };
}

function revealWhenLoaded(image: HTMLImageElement | null) {
  if (!image) return;
  const reveal = () => (image.dataset.loaded = "");
  if (image.complete && image.naturalWidth > 0) {
    reveal();
    return;
  }
  image.addEventListener("load", reveal, { once: true });
  return () => image.removeEventListener("load", reveal);
}

const preloadedImages = new Set<string>();

function preloadFullImage(image: GalleryWork["image"]) {
  if (preloadedImages.has(image.src)) return;
  preloadedImages.add(image.src);
  const loader = new Image();
  loader.sizes = "100vw";
  loader.srcset = image.srcset;
  loader.src = image.src;
}

function preloadWhenIdle(works: GalleryWork[]) {
  const preloadAll = () =>
    works.forEach((work) => preloadFullImage(work.image));
  const schedule = () => {
    if ("requestIdleCallback" in window) requestIdleCallback(preloadAll);
    else setTimeout(preloadAll, 200);
  };
  if (document.readyState === "complete") {
    schedule();
    return;
  }
  window.addEventListener("load", schedule, { once: true });
  return () => window.removeEventListener("load", schedule);
}

function hasMetadata(video: HTMLVideoElement) {
  return video.readyState >= HTMLMediaElement.HAVE_METADATA;
}

function seekWhenReady(video: HTMLVideoElement, time: number) {
  if (hasMetadata(video)) {
    video.currentTime = time;
    return;
  }
  video.addEventListener("loadedmetadata", () => (video.currentTime = time), {
    once: true,
  });
}

function drawFreezeCanvas(
  source: HTMLVideoElement | HTMLCanvasElement,
  srcWidth: number,
  srcHeight: number,
  maxWidth = 0,
) {
  const scale = maxWidth > 0 && srcWidth > maxWidth ? maxWidth / srcWidth : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(srcWidth * scale));
  canvas.height = Math.max(1, Math.round(srcHeight * scale));
  canvas.className = "design-video-freeze";
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function captureVideoFrame(video: HTMLVideoElement, maxWidth = 0) {
  if (
    video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
    video.videoWidth === 0 ||
    video.videoHeight === 0
  ) {
    return null;
  }
  return drawFreezeCanvas(video, video.videoWidth, video.videoHeight, maxWidth);
}

function slideInMedia(index: number, direction: 1 | -1) {
  if (prefersReducedMotion()) return;
  const media = document
    .querySelectorAll(".design-lightbox-slide")
    [index]?.querySelector(".design-lightbox-media");
  media?.animate(
    { opacity: [0.65, 1], translate: [`${direction * 1.5}rem 0`, "0 0"] },
    { duration: 280, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
  );
}

function pinCaptionToMedia(content: HTMLElement) {
  if (document.documentElement.hasAttribute("data-design-morph")) return;
  const media = content.querySelector(
    "[data-ramka-item][data-active] .design-lightbox-media",
  );
  if (!media) return;
  const bottom = media.getBoundingClientRect().bottom;
  const top = content.getBoundingClientRect().top;
  content.style.setProperty("--caption-top", `${bottom - top}px`);
}

function pinCaptionOnResize(content: HTMLElement | null) {
  if (!content) return;
  const observer = new ResizeObserver(() => pinCaptionToMedia(content));
  observer.observe(content);
  return () => observer.disconnect();
}

function isEmptyTarget(target: EventTarget | null) {
  return target instanceof Element && !target.closest(keepOpenTargets);
}

function afterVideoFrame(video: HTMLVideoElement, callback: () => void) {
  const target = video as VideoWithFrameCallback;
  if (typeof target.requestVideoFrameCallback === "function") {
    let called = false;
    const finish = () => {
      if (called) return;
      called = true;
      clearTimeout(timer);
      callback();
    };
    const timer = setTimeout(finish, 250);
    const handle = target.requestVideoFrameCallback(finish);
    return () => {
      called = true;
      clearTimeout(timer);
      target.cancelVideoFrameCallback?.(handle);
    };
  }
  let rafA = 0;
  let rafB = 0;
  rafA = requestAnimationFrame(() => {
    rafB = requestAnimationFrame(callback);
  });
  return () => {
    cancelAnimationFrame(rafA);
    cancelAnimationFrame(rafB);
  };
}

export default function DesignGallery({ works }: { works: GalleryWork[] }) {
  const gridRef = useRef<HTMLDivElement>(null);
  const [selectedId, setSelectedId] = useState(works[0]?.id);
  const activeId = useRef(works[0]?.id);
  const activeIndex = useRef(0);
  const pendingSeek = useRef<number | null>(null);
  const emptyPress = useRef<{ x: number; y: number } | null>(null);
  const morphPhase = useRef<MorphPhase>("idle");
  const morphSession = useRef<MorphSession | null>(null);
  const instantClosing = useRef(false);
  const openClickMeta = useRef({ x: 0, y: 0, time: 0, keyboard: false });
  const openFreezeCleanup = useRef<(() => void) | null>(null);
  const deferredCapture = useRef<{
    timer: ReturnType<typeof setTimeout>;
    run: () => void;
  } | null>(null);
  const navRaf = useRef(0);
  const suppressGridClickUntil = useRef(0);
  const openingPending = useRef(false);
  const calmCleanup = useRef<(() => void) | null>(null);
  const calmTileRef = useRef<HTMLElement | null>(null);
  const pendingHandoff = useRef<{
    release: () => void;
    cancel: () => void;
  } | null>(null);
  const [openToken, setOpenToken] = useState(0);

  const [lightbox] = useState(() => Lightbox.createHandle());
  const workIds = useMemo(() => works.map((work) => work.id), [works]);
  const layout = bentoLayout(works.length);
  const hiddenWorks = works.slice(layout.tiles.length);

  const gridTile = (id: string | undefined) =>
    gridRef.current?.querySelector<HTMLElement>(`[data-work="${id}"]`) ?? null;
  const gridMedia = (id: string | undefined) =>
    gridRef.current?.querySelector<HTMLElement>(
      `[data-work="${id}"] .design-media`,
    ) ?? null;
  const lastGridTile = () => {
    const tiles =
      gridRef.current?.querySelectorAll<HTMLElement>(".design-tile");
    return tiles && tiles.length > 0 ? tiles[tiles.length - 1]! : null;
  };
  const gridVideo = (id: string | undefined) =>
    gridRef.current?.querySelector<HTMLVideoElement>(
      `[data-work="${id}"] video`,
    ) ?? null;
  const lightboxVideos = () =>
    document.querySelectorAll<HTMLVideoElement>(
      "[data-ramka-content] [data-ramka-item] video",
    );
  const activeLightboxMedia = () =>
    document.querySelector<HTMLElement>(
      "[data-ramka-content] [data-ramka-item][data-active] .design-lightbox-media",
    );
  const activeLightboxVideo = () =>
    document.querySelector<HTMLVideoElement>(
      "[data-ramka-content] [data-ramka-item][data-active] video",
    );

  const cancelNavRaf = () => {
    if (navRaf.current) {
      cancelAnimationFrame(navRaf.current);
      navRaf.current = 0;
    }
  };

  const stopMorphSession = (clearStyles = true) => {
    const session = morphSession.current;
    if (!session) return;
    cancelAnimationFrame(session.rafId);
    morphSession.current = null;
    if (clearStyles) clearMorphStyles(session);
  };

  const clearOpenFreeze = () => {
    openFreezeCleanup.current?.();
    openFreezeCleanup.current = null;
  };

  const clearDeferredCapture = (flush = false) => {
    const pending = deferredCapture.current;
    if (!pending) return;
    clearTimeout(pending.timer);
    deferredCapture.current = null;
    if (flush) pending.run();
  };

  const clearCalmReturn = () => {
    calmCleanup.current?.();
    calmCleanup.current = null;
    const tile = calmTileRef.current;
    if (tile) {
      delete tile.dataset.returning;
      delete tile.dataset.returnLabel;
      delete tile.dataset.labelFade;
      calmTileRef.current = null;
    }
    if (gridRef.current) delete gridRef.current.dataset.focusReturn;
  };

  const prepareCalmReturn = (id: string | undefined) => {
    clearCalmReturn();
    const grid = gridRef.current;
    const tile = gridTile(id) ?? lastGridTile();
    if (!grid || !tile) return;
    calmTileRef.current = tile;
    if (!openClickMeta.current.keyboard) grid.dataset.focusReturn = "";
    if (!prefersReducedMotion()) {
      tile.dataset.returning = "";
      tile.dataset.returnLabel = "";
      tile.dataset.labelFade = "";
    }
  };

  const settleCalmReturn = () => {
    const grid = gridRef.current;
    const tile = calmTileRef.current;
    if (!grid || !tile) return;

    const clearTileReturn = () => {
      delete tile.dataset.returning;
      delete tile.dataset.returnLabel;
      delete tile.dataset.labelFade;
    };

    if (openClickMeta.current.keyboard) {
      let fadeTimer: ReturnType<typeof setTimeout> | undefined;
      const raf = requestAnimationFrame(() => {
        delete tile.dataset.returning;
        delete tile.dataset.returnLabel;
        fadeTimer = setTimeout(() => delete tile.dataset.labelFade, 400);
      });
      calmCleanup.current = () => {
        cancelAnimationFrame(raf);
        clearTimeout(fadeTimer);
      };
      return;
    }

    const ac = new AbortController();
    const pointerAc = new AbortController();
    let startPointer: { x: number; y: number } | null = null;
    let labelDelayTimer: ReturnType<typeof setTimeout> | undefined;
    let labelFadeTimer: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      clearTimeout(labelDelayTimer);
      clearTimeout(labelFadeTimer);
      ac.abort();
      pointerAc.abort();
    };

    document.addEventListener(
      "keydown",
      (event) => {
        if (event.key !== "Tab") return;
        cleanup();
        calmCleanup.current = null;
        calmTileRef.current = null;
        delete grid.dataset.focusReturn;
        clearTileReturn();
      },
      { capture: true, signal: ac.signal },
    );
    grid.addEventListener("focusout", () => delete grid.dataset.focusReturn, {
      once: true,
      signal: ac.signal,
    });
    tile.addEventListener(
      "pointerleave",
      () => {
        clearTileReturn();
        pointerAc.abort();
      },
      { signal: pointerAc.signal },
    );
    tile.addEventListener(
      "pointermove",
      (event) => {
        if (!startPointer) {
          startPointer = { x: event.clientX, y: event.clientY };
          return;
        }
        if (
          Math.hypot(
            event.clientX - startPointer.x,
            event.clientY - startPointer.y,
          ) >= 6
        ) {
          clearTileReturn();
          pointerAc.abort();
        }
      },
      { signal: pointerAc.signal },
    );

    if (matchMedia("(hover: none)").matches && !prefersReducedMotion()) {
      labelDelayTimer = setTimeout(() => {
        delete tile.dataset.returnLabel;
        labelFadeTimer = setTimeout(() => delete tile.dataset.labelFade, 420);
      }, 140);
    }

    calmCleanup.current = cleanup;
  };

  const setupTileHandoff = (
    video: HTMLVideoElement,
    freeze: HTMLCanvasElement | null,
  ) => {
    pendingHandoff.current?.cancel();
    let released = false;
    let finished = false;
    let stopFrameWait: (() => void) | null = null;
    let seekTimer: ReturnType<typeof setTimeout> | undefined;
    let playSafetyTimer: ReturnType<typeof setTimeout> | undefined;
    let fallbackReleaseTimer: ReturnType<typeof setTimeout> | undefined;

    const clearFreeze = () => {
      clearTimeout(playSafetyTimer);
      stopFrameWait?.();
      stopFrameWait = null;
      freeze?.remove();
      if (pendingHandoff.current === handoff) pendingHandoff.current = null;
    };

    const finishPlayback = () => {
      if (finished) return;
      finished = true;
      clearTimeout(seekTimer);
      clearTimeout(fallbackReleaseTimer);
      video.removeEventListener("seeked", onSeeked);
      delete video.dataset.held;
      const box = video.getBoundingClientRect();
      if (
        !(box.bottom > 0 && box.top < window.innerHeight) ||
        prefersReducedMotion()
      ) {
        clearFreeze();
        return;
      }
      video.dataset.playing = "";
      if (freeze) playSafetyTimer = setTimeout(clearFreeze, 600);
      video
        .play()
        .then(() => {
          if (freeze && pendingHandoff.current === handoff) {
            stopFrameWait = afterVideoFrame(video, clearFreeze);
          }
        })
        .catch(() => clearFreeze());
    };

    const onSeeked = () => {
      if (
        !video.seeking &&
        video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
      ) {
        finishPlayback();
      }
    };

    const handoff = {
      release: () => {
        if (released) return;
        released = true;
        clearTimeout(fallbackReleaseTimer);
        if (
          !video.seeking &&
          video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
        ) {
          finishPlayback();
        } else {
          video.addEventListener("seeked", onSeeked);
          seekTimer = setTimeout(finishPlayback, 700);
        }
      },
      cancel: () => {
        released = true;
        finished = true;
        clearTimeout(seekTimer);
        clearTimeout(playSafetyTimer);
        clearTimeout(fallbackReleaseTimer);
        video.removeEventListener("seeked", onSeeked);
        delete video.dataset.held;
        clearFreeze();
      },
    };

    fallbackReleaseTimer = setTimeout(handoff.release, 1200);
    pendingHandoff.current = handoff;
  };

  const prepareVideoCloseHandoff = (
    mediaEl: Element | null,
    tileMedia: HTMLElement | null,
    deferCapture = false,
  ) => {
    clearDeferredCapture(false);
    const target = mediaEl?.querySelector<HTMLVideoElement>("video") ?? null;
    const source = gridVideo(activeId.current);
    if (!target || !source || !tileMedia) {
      lightboxVideos().forEach((video) => {
        if (!video.paused) video.pause();
      });
      return;
    }

    const completeCapture = () => {
      const existingFreeze =
        mediaEl?.querySelector<HTMLCanvasElement>(".design-video-freeze") ??
        null;
      const hasLiveTarget =
        !existingFreeze &&
        hasMetadata(target) &&
        target.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA;
      const time = hasLiveTarget
        ? target.currentTime
        : (pendingSeek.current ?? source.currentTime);
      lightboxVideos().forEach((video) => {
        if (!video.paused) video.pause();
      });
      if (!existingFreeze) clearOpenFreeze();
      if (!source.paused) source.pause();
      source.dataset.held = "";
      let tileFreeze: HTMLCanvasElement | null = null;
      if (!prefersReducedMotion()) {
        tileMedia
          .querySelectorAll(".design-video-freeze")
          .forEach((node) => node.remove());
        const maxTileWidth = Math.max(
          320,
          Math.ceil(
            tileMedia.getBoundingClientRect().width *
              Math.min(window.devicePixelRatio || 1, 2) *
              1.5,
          ),
        );
        if (existingFreeze) {
          tileFreeze = drawFreezeCanvas(
            existingFreeze,
            existingFreeze.width,
            existingFreeze.height,
            maxTileWidth,
          );
        } else if (
          hasMetadata(target) &&
          target.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA
        ) {
          tileFreeze = captureVideoFrame(target, maxTileWidth);
        }
        if (tileFreeze) tileMedia.appendChild(tileFreeze);
      }
      seekWhenReady(source, time);
      setupTileHandoff(source, tileFreeze);
    };

    if (deferCapture && !prefersReducedMotion()) {
      const timer = setTimeout(() => {
        deferredCapture.current = null;
        completeCapture();
      }, 90);
      deferredCapture.current = { timer, run: completeCapture };
    } else {
      completeCapture();
    }
  };

  const finishInstantClose = () => {
    cancelNavRaf();
    clearDeferredCapture(true);
    clearOpenFreeze();
    morphPhase.current = "idle";
    instantClosing.current = true;
    document.documentElement.dataset.lightboxInstantClose = "";
    stopMorphSession(true);
    delete document.documentElement.dataset.designMorph;
    if (
      lightbox.isOpen ||
      Boolean(document.querySelector("[data-ramka-content]"))
    ) {
      lightbox.close();
    } else {
      instantClosing.current = false;
      delete document.documentElement.dataset.lightboxInstantClose;
      pendingHandoff.current?.release();
      settleCalmReturn();
    }
  };

  const playActiveLightboxVideo = () => {
    lightboxVideos().forEach((video) => {
      const active = video
        .closest("[data-ramka-item]")
        ?.hasAttribute("data-active");
      if (active && !prefersReducedMotion()) video.play().catch(() => {});
      else video.pause();
    });
  };

  const startMorphSession = (
    config: Omit<MorphSession, "lastQ" | "rafId">,
    onComplete: () => void,
  ) => {
    stopMorphSession(false);
    config.mediaEl.style.transformOrigin = "0 0";
    for (const inner of config.innerNodes) inner.style.transformOrigin = "0 0";
    const session: MorphSession = { ...config, lastQ: 0, rafId: 0 };
    morphSession.current = session;
    morphPhase.current = session.phase;
    document.documentElement.dataset.designMorph = session.phase;

    if (session.phase === "opening" || timelineNow() <= session.startTime) {
      applyMorphFrame(session, 0);
    }

    const tick = () => {
      if (morphSession.current !== session) return;
      const now = timelineNow();
      session.lastTickTime = now;
      const progress = Math.min(
        1,
        Math.max(0, (now - session.startTime) / session.duration),
      );
      applyMorphFrame(session, progress);
      if (progress >= 1) {
        onComplete();
        return;
      }
      session.rafId = requestAnimationFrame(tick);
    };

    session.rafId = requestAnimationFrame(tick);
  };

  const startCloseMorph = () => {
    if (morphPhase.current === "idle" || morphPhase.current === "closing") {
      return;
    }
    cancelNavRaf();
    const openSession =
      morphPhase.current === "opening" ? morphSession.current : null;
    const wasOpening = morphPhase.current === "opening";
    prepareCalmReturn(activeId.current);

    if (prefersReducedMotion()) {
      lightboxVideos().forEach((video) => video.pause());
      finishInstantClose();
      return;
    }

    const content = document.querySelector<HTMLElement>("[data-ramka-content]");
    const backdrop = document.querySelector<HTMLElement>(
      "[data-ramka-backdrop]",
    );
    const mediaEl = openSession?.mediaEl ?? activeLightboxMedia();
    const ownTile = gridTile(activeId.current);
    const tile = ownTile ?? lastGridTile();
    const tileMedia =
      gridMedia(activeId.current) ??
      tile?.querySelector<HTMLElement>(".design-media") ??
      null;

    if (!content || !mediaEl || !tile || !tileMedia) {
      lightboxVideos().forEach((video) => video.pause());
      finishInstantClose();
      return;
    }

    let from: Box;
    let to: Box;
    let layoutRect: Box;
    let fromRadius: number;
    let toRadius: number;
    let fromOpacity: [number, number];
    let chromeNodes: HTMLElement[];
    let innerNodes: HTMLElement[];
    let startTime = timelineNow();

    if (
      openSession &&
      window.innerWidth === openSession.viewport[0] &&
      window.innerHeight === openSession.viewport[1]
    ) {
      cancelAnimationFrame(openSession.rafId);
      morphSession.current = null;
      const q = openSession.lastQ;
      from = lerpBox(openSession.from, openSession.to, q);
      to = openSession.from;
      layoutRect = openSession.layout;
      fromRadius = lerp(openSession.fromRadius, openSession.toRadius, q);
      toRadius = openSession.fromRadius;
      fromOpacity = [
        lerp(openSession.fromOpacity[0], openSession.toOpacity[0], q),
        lerp(openSession.fromOpacity[1], openSession.toOpacity[1], q),
      ];
      chromeNodes = openSession.chromeNodes;
      innerNodes = openSession.innerNodes;
      startTime = openSession.lastTickTime;
    } else {
      const currentRect = toBox(mediaEl.getBoundingClientRect());
      chromeNodes = Array.from(
        content.querySelectorAll<HTMLElement>(".design-lightbox-chrome"),
      );
      const readOp = (el: HTMLElement | undefined | null) => {
        const v = el ? Number.parseFloat(getComputedStyle(el).opacity) : 1;
        return Number.isFinite(v) ? v : 1;
      };
      fromOpacity = [readOp(backdrop), readOp(chromeNodes[0])];
      stopMorphSession(true);
      tile.scrollIntoView({ behavior: "instant", block: "nearest" });
      layoutRect = toBox(mediaEl.getBoundingClientRect());
      to = toBox(tileMedia.getBoundingClientRect());
      toRadius = readBorderRadiusPx(tileMedia);
      const rawProgress = Math.max(
        0,
        Math.min(
          1,
          (currentRect.width - to.width) /
            Math.max(1, layoutRect.width - to.width),
        ),
      );
      from = currentRect;
      fromRadius = lerp(toRadius, readBorderRadiusPx(mediaEl), rawProgress);
      innerNodes = morphInnerElements(mediaEl);
    }

    const progress = Math.max(
      0,
      Math.min(
        1,
        (from.width - to.width) / Math.max(1, layoutRect.width - to.width),
      ),
    );
    if (
      layoutRect.width <= 0 ||
      to.width <= 0 ||
      (wasOpening && progress < 0.03)
    ) {
      prepareVideoCloseHandoff(mediaEl, tileMedia, false);
      finishInstantClose();
      return;
    }

    morphPhase.current = "closing";
    document.documentElement.dataset.designMorph = "closing";
    prepareVideoCloseHandoff(mediaEl, tileMedia, true);

    startMorphSession(
      {
        phase: "closing",
        mediaEl,
        innerNodes,
        backdrop,
        chromeNodes,
        from,
        to,
        layout: layoutRect,
        fromRadius,
        toRadius,
        fromOpacity,
        toOpacity: [0, 0],
        fadeOutMedia: !ownTile,
        startTime,
        lastTickTime: startTime,
        duration: wasOpening
          ? Math.round(180 + progress * 100)
          : closeMorphDuration,
        ease: wasOpening ? reverseEase : snappyEase,
        viewport: [window.innerWidth, window.innerHeight],
      },
      finishInstantClose,
    );
  };

  const isDoubleClickOfOpen = (event: { clientX: number; clientY: number }) =>
    performance.now() - openClickMeta.current.time < 350 &&
    Math.hypot(
      event.clientX - openClickMeta.current.x,
      event.clientY - openClickMeta.current.y,
    ) < 20;

  const startCloseRef = useRef<() => void>(() => {});
  startCloseRef.current = startCloseMorph;

  useLayoutEffect(() => {
    if (openToken === 0 || !openingPending.current) return;
    openingPending.current = false;
    const content = document.querySelector<HTMLElement>("[data-ramka-content]");
    const backdrop = document.querySelector<HTMLElement>(
      "[data-ramka-backdrop]",
    );
    const mediaEl = activeLightboxMedia();
    if (!content || !mediaEl) {
      morphPhase.current = "open";
      return;
    }

    pinCaptionToMedia(content);

    const targetVideo = activeLightboxVideo();
    const sourceVideo = gridVideo(activeId.current);
    const seekTime = pendingSeek.current;
    pendingSeek.current = null;

    if (targetVideo && !prefersReducedMotion()) {
      clearOpenFreeze();
      const openFreeze = sourceVideo ? captureVideoFrame(sourceVideo) : null;
      if (seekTime !== null) seekWhenReady(targetVideo, seekTime);
      if (openFreeze) {
        mediaEl
          .querySelectorAll(".design-video-freeze")
          .forEach((node) => node.remove());
        mediaEl.appendChild(openFreeze);
        let removed = false;
        let stopWait: (() => void) | null = null;
        const removeOpenFreeze = () => {
          if (removed) return;
          removed = true;
          clearTimeout(safety);
          stopWait?.();
          stopWait = null;
          openFreeze.remove();
          if (openFreezeCleanup.current === removeOpenFreeze) {
            openFreezeCleanup.current = null;
          }
        };
        const autoRemove = () => {
          if (morphPhase.current !== "closing") removeOpenFreeze();
        };
        const safety = setTimeout(autoRemove, 400);
        openFreezeCleanup.current = removeOpenFreeze;
        targetVideo
          .play()
          .then(() => {
            if (!removed) stopWait = afterVideoFrame(targetVideo, autoRemove);
          })
          .catch(() => autoRemove());
      } else {
        targetVideo.play().catch(() => {});
      }
    }

    if (prefersReducedMotion()) {
      morphPhase.current = "open";
      return;
    }

    const tile = gridTile(activeId.current) ?? lastGridTile();
    const tileMedia =
      gridMedia(activeId.current) ??
      tile?.querySelector<HTMLElement>(".design-media") ??
      null;
    const from = tileMedia ? toBox(tileMedia.getBoundingClientRect()) : null;
    const layoutRect = toBox(mediaEl.getBoundingClientRect());
    if (!from || from.width <= 0 || layoutRect.width <= 0 || !tileMedia) {
      morphPhase.current = "open";
      return;
    }

    const now = timelineNow();
    startMorphSession(
      {
        phase: "opening",
        mediaEl,
        innerNodes: morphInnerElements(mediaEl),
        backdrop,
        chromeNodes: Array.from(
          content.querySelectorAll<HTMLElement>(".design-lightbox-chrome"),
        ),
        from,
        to: layoutRect,
        layout: layoutRect,
        fromRadius: readBorderRadiusPx(tileMedia),
        toRadius: readBorderRadiusPx(mediaEl),
        fromOpacity: [0, 0],
        toOpacity: [1, 1],
        fadeOutMedia: false,
        startTime: now,
        lastTickTime: now,
        duration: openMorphDuration,
        ease: snappyEase,
        viewport: [window.innerWidth, window.innerHeight],
      },
      () => {
        stopMorphSession(true);
        delete document.documentElement.dataset.designMorph;
        morphPhase.current = "open";
        pinCaptionToMedia(content);
        playActiveLightboxVideo();
      },
    );
  }, [openToken]);

  useEffect(() => {
    const stopPreload = preloadWhenIdle(works);

    const onKeyDown = (event: KeyboardEvent) => {
      const phase = morphPhase.current;
      if (phase === "idle") return;
      if (phase === "closing") {
        if (
          event.key === "Escape" ||
          (!event.metaKey &&
            !event.ctrlKey &&
            !event.altKey &&
            closingBlockedKeys.has(event.key))
        ) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopImmediatePropagation();
        startCloseRef.current();
      }
    };

    const onPointerDown = (event: PointerEvent) => {
      const phase = morphPhase.current;
      const target = event.target instanceof Element ? event.target : null;
      if (phase === "closing") {
        if (target?.closest(".design-lightbox, .design-grid")) {
          event.preventDefault();
          event.stopImmediatePropagation();
        }
        return;
      }
      if (phase !== "opening" || !target?.closest(".design-lightbox")) return;
      if (isDoubleClickOfOpen(event)) return;
      if (!target.closest(".design-lightbox-close") && !isEmptyTarget(target)) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      emptyPress.current = null;
      suppressGridClickUntil.current = performance.now() + 400;
      startCloseRef.current();
    };

    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    return () => {
      stopPreload?.();
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      cancelNavRaf();
      stopMorphSession(true);
      clearOpenFreeze();
      clearDeferredCapture(false);
      delete document.documentElement.dataset.designMorph;
      delete document.documentElement.dataset.lightboxInstantClose;
      calmCleanup.current?.();
      calmCleanup.current = null;
      pendingHandoff.current?.cancel();
      pendingHandoff.current = null;
    };
  }, [works]);

  const openWork = (id: string, event: MouseEvent<HTMLButtonElement>) => {
    cancelNavRaf();
    pendingHandoff.current?.cancel();
    pendingHandoff.current = null;
    clearCalmReturn();
    stopMorphSession(true);
    clearOpenFreeze();
    clearDeferredCapture(false);
    instantClosing.current = false;
    delete document.documentElement.dataset.lightboxInstantClose;
    delete document.documentElement.dataset.designMorph;
    openClickMeta.current = {
      x: event.clientX,
      y: event.clientY,
      time: performance.now(),
      keyboard: event.detail === 0,
    };
    activeId.current = id;
    activeIndex.current = works.findIndex((work) => work.id === id);
    setSelectedId(id);
    const source = gridVideo(id);
    pendingSeek.current = source
      ? (presentedTimes.get(source) ?? source.currentTime)
      : null;
  };

  return (
    <Lightbox.Root
      handle={lightbox}
      itemIds={workIds}
      value={selectedId}
      loop
      viewTransition={false}
      morphTo="closest"
      scrollTriggerIntoView={[
        { type: "onOpenComplete", behavior: "instant", block: "nearest" },
        { type: "onClose", behavior: "instant", block: "nearest" },
      ]}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          openingPending.current = true;
          setOpenToken((count) => count + 1);
        }
      }}
      onValueChange={(id, { index, source }) => {
        if (morphPhase.current === "closing") return;
        if (morphPhase.current === "opening") {
          stopMorphSession(true);
          clearOpenFreeze();
          delete document.documentElement.dataset.designMorph;
          morphPhase.current = "open";
        }
        const previous = activeIndex.current;
        activeId.current = id;
        activeIndex.current = index;
        setSelectedId(id);
        if (source === "button" || source === "keyboard") {
          const wrapped =
            works.length > 2 && Math.abs(index - previous) === works.length - 1;
          const forward = index > previous !== wrapped;
          slideInMedia(index, forward ? 1 : -1);
        }
        if (source !== "trigger") {
          cancelNavRaf();
          navRaf.current = requestAnimationFrame(() => {
            navRaf.current = 0;
            if (morphPhase.current !== "open") return;
            const content = document.querySelector<HTMLElement>(
              "[data-ramka-content]",
            );
            if (content) pinCaptionToMedia(content);
            playActiveLightboxVideo();
          });
        }
      }}
      onOpenChangeComplete={(opened) => {
        if (!opened) {
          cancelNavRaf();
          stopMorphSession(true);
          clearOpenFreeze();
          morphPhase.current = "idle";
          instantClosing.current = false;
          delete document.documentElement.dataset.designMorph;
          delete document.documentElement.dataset.lightboxInstantClose;
          pendingHandoff.current?.release();
          settleCalmReturn();
        }
      }}
      onBeforeClose={({ destination }) => {
        if (instantClosing.current) {
          lightboxVideos().forEach((video) => video.pause());
          return;
        }
        prepareCalmReturn(activeId.current);
        const tileMedia =
          gridMedia(activeId.current) ??
          lastGridTile()?.querySelector<HTMLElement>(".design-media") ??
          null;
        prepareVideoCloseHandoff(
          destination ?? activeLightboxMedia(),
          tileMedia,
        );
      }}
    >
      <div className="design-gallery">
        <div
          className="design-grid"
          ref={gridRef}
          onClickCapture={(event) => {
            if (
              (morphPhase.current !== "idle" ||
                performance.now() < suppressGridClickUntil.current) &&
              (event.target as Element).closest(".design-tile")
            ) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
          style={
            {
              "--columns": layout.columns,
              "--mobile-columns": layout.mobileColumns,
            } as CSSProperties
          }
        >
          {layout.tiles.map((tile, index) => {
            const work = works[index]!;
            const isHero = tile.desktop.columns > 1;
            const overflow =
              index === layout.tiles.length - 1 ? hiddenWorks : [];
            return (
              <Lightbox.Trigger
                key={work.id}
                itemId={work.id}
                overflowItemIds={overflow.map((hidden) => hidden.id)}
                className="design-tile"
                data-work={work.id}
                aria-label={
                  overflow.length > 0
                    ? `Open ${work.title} and ${overflow.length} more`
                    : `Open ${work.title}`
                }
                crossfade={overflow.length > 0 ? "both" : undefined}
                onClick={(event) => openWork(work.id, event)}
                onPointerEnter={() => preloadFullImage(work.image)}
                onFocus={() => preloadFullImage(work.image)}
                style={
                  {
                    "--span-columns": tile.desktop.columns,
                    "--span-rows": tile.desktop.rows,
                    "--mobile-span-columns": tile.mobile.columns,
                    "--mobile-span-rows": tile.mobile.rows,
                  } as CSSProperties
                }
              >
                {({ imageRef, morphRef }) => (
                  <>
                    <span className="design-media" ref={morphRef}>
                      <img
                        className="design-placeholder"
                        src={work.image.placeholder}
                        alt=""
                        aria-hidden="true"
                        loading="lazy"
                        decoding="async"
                        width={work.image.width}
                        height={work.image.height}
                        draggable={false}
                      />
                      <img
                        ref={(image) => {
                          imageRef(image);
                          return revealWhenLoaded(image);
                        }}
                        src={work.image.src}
                        srcSet={work.image.srcset}
                        sizes={isHero ? heroSizes : tileSizes}
                        width={work.image.width}
                        height={work.image.height}
                        alt={work.description}
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                      />
                      {work.video && (
                        <video
                          ref={(element) =>
                            autoplayWhenVisible(element, work.video!)
                          }
                          muted
                          loop
                          playsInline
                          aria-hidden="true"
                        />
                      )}
                      {overflow.length > 0 && (
                        <span className="design-more" aria-hidden="true">
                          +{overflow.length}
                        </span>
                      )}
                    </span>
                    <span className="design-tile-label" aria-hidden="true">
                      <img
                        className="entry-icon"
                        src={work.icon}
                        width={36}
                        height={36}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                      />
                      <span
                        className="design-tile-title"
                        data-edit={work.editPaths?.title}
                      >
                        {work.title}
                      </span>
                    </span>
                  </>
                )}
              </Lightbox.Trigger>
            );
          })}
        </div>
      </div>

      <Lightbox.Portal className="design-lightbox">
        <Lightbox.Backdrop
          className="design-lightbox-backdrop"
          onClickCapture={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (isDoubleClickOfOpen(event)) return;
            startCloseMorph();
          }}
        />
        <Lightbox.Content
          ref={pinCaptionOnResize}
          className="design-lightbox-content"
          aria-label="Things I made"
          onPointerDown={(event) => {
            emptyPress.current = isEmptyTarget(event.target)
              ? { x: event.clientX, y: event.clientY }
              : null;
          }}
          onClickCapture={(event) => {
            if (morphPhase.current === "closing") {
              event.preventDefault();
              event.stopPropagation();
              return;
            }
            if (!(event.target as Element).closest(".design-lightbox-close")) {
              return;
            }
            event.preventDefault();
            event.stopPropagation();
            startCloseMorph();
          }}
          onClick={(event) => {
            const start = emptyPress.current;
            emptyPress.current = null;
            if (!isEmptyTarget(event.target)) return;
            if (isDoubleClickOfOpen(event)) return;
            if (
              !start ||
              Math.hypot(event.clientX - start.x, event.clientY - start.y) >= 10
            ) {
              return;
            }
            event.preventDefault();
            event.stopPropagation();
            startCloseMorph();
          }}
        >
          <Lightbox.Slides
            className="design-lightbox-slides"
            aria-label="Things I made"
            aria-roledescription="carousel"
            preload={1}
          >
            {works.map((work, index) => (
              <Lightbox.Slide className="design-lightbox-slide" key={work.id}>
                <Lightbox.Item
                  index={index}
                  itemId={work.id}
                  caption={<Caption work={work} />}
                  aria-roledescription="slide"
                  aria-label={`${index + 1} of ${works.length}`}
                >
                  <Lightbox.Zoom>
                    <Lightbox.Media
                      className="design-lightbox-media"
                      width={work.image.width}
                      height={work.image.height}
                    >
                      {work.video ? (
                        <video
                          ref={(element) => {
                            if (element) {
                              loadSeekableSource(element, work.video!);
                            }
                          }}
                          muted
                          loop
                          playsInline
                          poster={work.image.src}
                          width={work.image.width}
                          height={work.image.height}
                          aria-label={work.description}
                        />
                      ) : (
                        <img
                          src={work.image.src}
                          srcSet={work.image.srcset}
                          sizes="100vw"
                          width={work.image.width}
                          height={work.image.height}
                          alt={work.description}
                          draggable={false}
                        />
                      )}
                    </Lightbox.Media>
                  </Lightbox.Zoom>
                </Lightbox.Item>
              </Lightbox.Slide>
            ))}
          </Lightbox.Slides>

          <div className="design-lightbox-top design-lightbox-chrome">
            <Lightbox.Counter className="design-lightbox-counter">
              {({ current, total }) => `${current} / ${total}`}
            </Lightbox.Counter>
            <Lightbox.Close className="design-lightbox-button design-lightbox-close">
              Close
            </Lightbox.Close>
          </div>
          <Lightbox.Previous
            className="design-lightbox-button design-lightbox-nav design-lightbox-chrome"
            aria-label="Previous"
          >
            <Chevron path="M15 5l-7 7 7 7" />
          </Lightbox.Previous>
          <Lightbox.Next
            className="design-lightbox-button design-lightbox-nav design-lightbox-chrome"
            aria-label="Next"
          >
            <Chevron path="M9 5l7 7-7 7" />
          </Lightbox.Next>
          <div className="design-lightbox-bottom design-lightbox-chrome">
            <Lightbox.Caption className="design-lightbox-caption" />
          </div>
        </Lightbox.Content>
      </Lightbox.Portal>
    </Lightbox.Root>
  );
}
