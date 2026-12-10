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

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

type FrameCallbackMetadata = {
  mediaTime: number;
};

type VideoWithFrameCallback = HTMLVideoElement & {
  requestVideoFrameCallback?: (
    callback: (now: number, metadata: FrameCallbackMetadata) => void,
  ) => number;
  cancelVideoFrameCallback?: (handle: number) => void;
};

const heroSizes = "(max-width: 640px) 100vw, 360px";
const tileSizes = "(max-width: 640px) 50vw, 240px";
const openMorphDuration = 320;
const closeMorphDuration = 280;
const snappyCssEasing = "cubic-bezier(0.38, 0.66, 0, 1)";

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
const reverseCssEasing = "cubic-bezier(0.22, 0.61, 0.36, 1)";
const fmt = (n: number) => Number(n.toFixed(4));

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

function buildCoverMorphKeyframes(
  from: Box,
  to: Box,
  layout: Box,
  fromRadius: number,
  toRadius: number,
  duration: number,
  ease: (x: number) => number,
) {
  const steps = Math.min(60, Math.max(20, Math.round(duration / 8)));
  const mediaFrames: Keyframe[] = [];
  const radiusFrames: Keyframe[] = [];
  const innerFrames: Keyframe[] = [];
  const lw = Math.max(1, layout.width);
  const lh = Math.max(1, layout.height);

  for (let i = 0; i <= steps; i++) {
    const offset = i / steps;
    const q = ease(offset);
    const left = from.left + (to.left - from.left) * q;
    const top = from.top + (to.top - from.top) * q;
    const w = Math.max(1, from.width + (to.width - from.width) * q);
    const h = Math.max(1, from.height + (to.height - from.height) * q);
    const sx = w / lw;
    const sy = h / lh;
    const tx = left - layout.left;
    const ty = top - layout.top;
    mediaFrames.push({
      offset,
      transform: `translate(${fmt(tx)}px, ${fmt(ty)}px) scale(${fmt(sx)}, ${fmt(sy)})`,
    });
    const r = fromRadius + (toRadius - fromRadius) * q;
    const rx = r / Math.max(sx, 0.05);
    const ry = r / Math.max(sy, 0.05);
    radiusFrames.push({
      offset,
      borderRadius: `${fmt(rx)}px / ${fmt(ry)}px`,
    });
    const k = Math.max(w / lw, h / lh);
    const isx = (k * lw) / w;
    const isy = (k * lh) / h;
    const idx = (((w - k * lw) / 2) * lw) / w;
    const idy = (((h - k * lh) / 2) * lh) / h;
    innerFrames.push({
      offset,
      transform: `translate(${fmt(idx)}px, ${fmt(idy)}px) scale(${fmt(isx)}, ${fmt(isy)})`,
    });
  }

  return { mediaFrames, radiusFrames, innerFrames };
}

function morphInnerElements(media: HTMLElement) {
  return Array.from(media.children).filter(
    (node): node is HTMLElement =>
      node instanceof HTMLElement &&
      !node.hasAttribute("data-ramka-media-poster"),
  );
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
  const src = preferredVideoSrc(video);
  const cached = resolvedSeekableSources.get(src);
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
  const markPlaying = () => (video.dataset.playing = "");
  const stopTracking = trackPresentedFrames(video);
  video.addEventListener("playing", markPlaying);
  const observer = new IntersectionObserver(([entry]) => {
    if (entry?.isIntersecting) {
      loadSeekableSource(video, source)
        .then(() => {
          if (video.dataset.held === undefined) return video.play();
        })
        .catch(() => {});
    } else video.pause();
  });
  observer.observe(video);
  return () => {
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

function captureVideoFrame(video: HTMLVideoElement, maxWidth = 0) {
  if (
    video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
    video.videoWidth === 0 ||
    video.videoHeight === 0
  ) {
    return null;
  }
  const scale =
    maxWidth > 0 && video.videoWidth > maxWidth
      ? maxWidth / video.videoWidth
      : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  canvas.className = "design-video-freeze";
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function cloneFreezeCanvas(source: HTMLCanvasElement, maxWidth = 0) {
  const scale =
    maxWidth > 0 && source.width > maxWidth ? maxWidth / source.width : 1;
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(source.width * scale));
  canvas.height = Math.max(1, Math.round(source.height * scale));
  canvas.className = "design-video-freeze";
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function slideInMedia(index: number, direction: 1 | -1) {
  if (prefersReducedMotion()) return;
  const media = document
    .querySelectorAll(".design-lightbox-slide")
    [index]?.querySelector(".design-lightbox-media");
  media?.animate(
    { opacity: [0, 1], translate: [`${direction * 2}rem 0`, "0 0"] },
    { duration: 320, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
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

const keepOpenTargets =
  ".design-lightbox-media, .design-lightbox-caption, button, a";

function isEmptySpace(event: MouseEvent) {
  return (
    event.target !== event.currentTarget &&
    !(event.target as Element).closest(keepOpenTargets)
  );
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
  const activeId = useRef(works[0]?.id);
  const activeIndex = useRef(0);
  const pendingSeek = useRef<number | null>(null);
  const emptyPress = useRef<{ x: number; y: number } | null>(null);
  const morphPhase = useRef<MorphPhase>("idle");
  const morphGen = useRef(0);
  const instantClosing = useRef(false);
  const openClickMeta = useRef({ x: 0, y: 0, time: 0, keyboard: false });
  const activeMorphAnimations = useRef<Animation[]>([]);
  const styledMorphNodes = useRef<HTMLElement[]>([]);
  const morphFallbackTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const openFreezeCleanup = useRef<(() => void) | null>(null);
  const deferredVideoCapture = useRef<(() => void) | null>(null);
  const deferredVideoCaptureTimer =
    useRef<ReturnType<typeof setTimeout>>(undefined);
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

  const clearMorphAnimations = () => {
    clearTimeout(morphFallbackTimer.current);
    for (const animation of activeMorphAnimations.current) {
      animation.cancel();
    }
    activeMorphAnimations.current = [];
    for (const node of styledMorphNodes.current) {
      node.style.removeProperty("transform-origin");
      node.style.removeProperty("will-change");
    }
    styledMorphNodes.current = [];
  };

  const clearOpenFreeze = () => {
    openFreezeCleanup.current?.();
    openFreezeCleanup.current = null;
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
    const grid = gridRef.current;
    if (grid) delete grid.dataset.focusReturn;
  };

  const prepareCalmReturn = (id: string | undefined) => {
    clearCalmReturn();
    const grid = gridRef.current;
    const tile = gridTile(id) ?? lastGridTile();
    if (!grid || !tile) return;
    calmTileRef.current = tile;
    if (!openClickMeta.current.keyboard) {
      grid.dataset.focusReturn = "";
    }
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

    if (openClickMeta.current.keyboard) {
      let raf = 0;
      let fadeTimer: ReturnType<typeof setTimeout> | undefined;
      raf = requestAnimationFrame(() => {
        delete tile.dataset.returning;
        delete tile.dataset.returnLabel;
        fadeTimer = setTimeout(() => {
          delete tile.dataset.labelFade;
        }, 400);
      });
      calmCleanup.current = () => {
        cancelAnimationFrame(raf);
        clearTimeout(fadeTimer);
      };
      return;
    }

    let startPointer: { x: number; y: number } | null = null;
    let labelDelayTimer: ReturnType<typeof setTimeout> | undefined;
    let labelFadeTimer: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      clearTimeout(labelDelayTimer);
      clearTimeout(labelFadeTimer);
      document.removeEventListener("keydown", onKeyDown, true);
      tile.removeEventListener("pointermove", onPointerMove);
      tile.removeEventListener("pointerleave", onPointerLeave);
      grid.removeEventListener("focusout", onFocusOut);
    };

    const clearTileReturn = () => {
      delete tile.dataset.returning;
      delete tile.dataset.returnLabel;
      delete tile.dataset.labelFade;
    };

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      cleanup();
      calmCleanup.current = null;
      calmTileRef.current = null;
      delete grid.dataset.focusReturn;
      clearTileReturn();
    };

    const onFocusOut = () => {
      delete grid.dataset.focusReturn;
      grid.removeEventListener("focusout", onFocusOut);
    };

    const onPointerLeave = () => {
      clearTileReturn();
      tile.removeEventListener("pointermove", onPointerMove);
      tile.removeEventListener("pointerleave", onPointerLeave);
    };

    const onPointerMove = (event: PointerEvent) => {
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
        tile.removeEventListener("pointermove", onPointerMove);
        tile.removeEventListener("pointerleave", onPointerLeave);
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    tile.addEventListener("pointermove", onPointerMove);
    tile.addEventListener("pointerleave", onPointerLeave);
    grid.addEventListener("focusout", onFocusOut);

    if (matchMedia("(hover: none)").matches && !prefersReducedMotion()) {
      labelDelayTimer = setTimeout(() => {
        delete tile.dataset.returnLabel;
        labelFadeTimer = setTimeout(() => {
          delete tile.dataset.labelFade;
        }, 420);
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

    const clearFreeze = () => {
      clearTimeout(playSafetyTimer);
      stopFrameWait?.();
      stopFrameWait = null;
      freeze?.remove();
      if (pendingHandoff.current === handoff) {
        pendingHandoff.current = null;
      }
    };

    const finishPlayback = () => {
      if (finished) return;
      finished = true;
      clearTimeout(seekTimer);
      clearTimeout(fallbackReleaseTimer);
      video.removeEventListener("seeked", onSeeked);
      delete video.dataset.held;
      const box = video.getBoundingClientRect();
      const visible = box.bottom > 0 && box.top < window.innerHeight;
      if (!visible || prefersReducedMotion()) {
        clearFreeze();
        return;
      }
      video.dataset.playing = "";
      if (freeze) {
        playSafetyTimer = setTimeout(clearFreeze, 600);
      }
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

    fallbackReleaseTimer = setTimeout(handoff.release, 1200);
    pendingHandoff.current = handoff;
  };

  const flushDeferredVideoCapture = () => {
    clearTimeout(deferredVideoCaptureTimer.current);
    deferredVideoCaptureTimer.current = undefined;
    const task = deferredVideoCapture.current;
    deferredVideoCapture.current = null;
    task?.();
  };

  const cancelDeferredVideoCapture = () => {
    clearTimeout(deferredVideoCaptureTimer.current);
    deferredVideoCaptureTimer.current = undefined;
    deferredVideoCapture.current = null;
  };

  const prepareVideoCloseHandoff = (
    mediaEl: Element | null,
    tileMedia: HTMLElement | null,
    deferCapture = false,
  ) => {
    cancelDeferredVideoCapture();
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
      if (!existingFreeze) {
        clearOpenFreeze();
      }
      if (!source.paused) source.pause();
      source.dataset.held = "";
      let tileFreeze: HTMLCanvasElement | null = null;
      if (!prefersReducedMotion()) {
        tileMedia
          .querySelectorAll(".design-video-freeze")
          .forEach((node) => node.remove());
        const tileBox = tileMedia.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const maxTileWidth = Math.max(
          320,
          Math.ceil(tileBox.width * dpr * 1.5),
        );
        if (existingFreeze) {
          tileFreeze = cloneFreezeCanvas(existingFreeze, maxTileWidth);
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
      deferredVideoCapture.current = completeCapture;
      deferredVideoCaptureTimer.current = setTimeout(() => {
        deferredVideoCaptureTimer.current = undefined;
        const task = deferredVideoCapture.current;
        deferredVideoCapture.current = null;
        task?.();
      }, 90);
    } else {
      completeCapture();
    }
  };

  const finishInstantClose = () => {
    flushDeferredVideoCapture();
    morphGen.current += 1;
    clearOpenFreeze();
    morphPhase.current = "idle";
    instantClosing.current = true;
    document.documentElement.dataset.lightboxInstantClose = "";
    clearMorphAnimations();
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

  const startCloseMorph = () => {
    if (morphPhase.current === "idle" || morphPhase.current === "closing") {
      return;
    }
    const wasOpening = morphPhase.current === "opening";
    const gen = ++morphGen.current;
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
    const mediaEl = activeLightboxMedia();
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

    const currentRect = toBox(mediaEl.getBoundingClientRect());
    const currentBackdropOpacity = backdrop
      ? Number.parseFloat(getComputedStyle(backdrop).opacity)
      : 0;
    const chromeNodes = Array.from(
      content.querySelectorAll<HTMLElement>(".design-lightbox-chrome"),
    );
    const currentChromeOpacity = chromeNodes[0]
      ? Number.parseFloat(getComputedStyle(chromeNodes[0]).opacity)
      : 0;

    clearMorphAnimations();

    tile.scrollIntoView({ behavior: "instant", block: "nearest" });
    const layoutRect = toBox(mediaEl.getBoundingClientRect());
    const toRect = toBox(tileMedia.getBoundingClientRect());
    const layoutRadius = readBorderRadiusPx(mediaEl);
    const toRadius = readBorderRadiusPx(tileMedia);

    const widthSpan = Math.max(1, layoutRect.width - toRect.width);
    const progress = Math.max(
      0,
      Math.min(1, (currentRect.width - toRect.width) / widthSpan),
    );

    if (
      layoutRect.width <= 0 ||
      toRect.width <= 0 ||
      (wasOpening && progress < 0.03)
    ) {
      prepareVideoCloseHandoff(mediaEl, tileMedia, false);
      finishInstantClose();
      return;
    }

    morphPhase.current = "closing";
    document.documentElement.dataset.designMorph = "closing";
    prepareVideoCloseHandoff(mediaEl, tileMedia, true);

    const duration = wasOpening
      ? Math.round(180 + progress * 100)
      : closeMorphDuration;
    const easeFn = wasOpening ? reverseEase : snappyEase;
    const cssEase = wasOpening ? reverseCssEasing : snappyCssEasing;
    const fromRadius = toRadius + (layoutRadius - toRadius) * progress;
    const { mediaFrames, radiusFrames, innerFrames } = buildCoverMorphKeyframes(
      currentRect,
      toRect,
      layoutRect,
      fromRadius,
      toRadius,
      duration,
      easeFn,
    );

    const innerNodes = morphInnerElements(mediaEl);
    const nodesToStyle = [mediaEl, ...innerNodes];
    for (const node of nodesToStyle) {
      node.style.transformOrigin = "0 0";
      node.style.willChange = "transform";
    }
    styledMorphNodes.current = nodesToStyle;

    const anims: Animation[] = [];
    const primary = mediaEl.animate(mediaFrames, {
      duration,
      easing: "linear",
      fill: "forwards",
    });
    anims.push(primary);
    anims.push(
      mediaEl.animate(radiusFrames, {
        duration,
        easing: "linear",
        fill: "forwards",
      }),
    );
    for (const inner of innerNodes) {
      anims.push(
        inner.animate(innerFrames, {
          duration,
          easing: "linear",
          fill: "forwards",
        }),
      );
    }
    if (!ownTile) {
      anims.push(
        mediaEl.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: Math.round(duration * 0.65),
          easing: cssEase,
          fill: "forwards",
        }),
      );
    }
    if (backdrop) {
      const startOpacity = Number.isFinite(currentBackdropOpacity)
        ? currentBackdropOpacity
        : 1;
      anims.push(
        backdrop.animate([{ opacity: startOpacity }, { opacity: 0 }], {
          duration,
          easing: cssEase,
          fill: "forwards",
        }),
      );
    }
    const chromeStart = Number.isFinite(currentChromeOpacity)
      ? currentChromeOpacity
      : 1;
    for (const chrome of chromeNodes) {
      anims.push(
        chrome.animate([{ opacity: chromeStart }, { opacity: 0 }], {
          duration,
          easing: cssEase,
          fill: "forwards",
        }),
      );
    }

    const tlNow = document.timeline?.currentTime;
    if (typeof tlNow === "number") {
      for (const anim of anims) {
        anim.startTime = tlNow;
      }
    }

    activeMorphAnimations.current = anims;
    const finishIfCurrent = () => {
      if (morphGen.current !== gen) return;
      finishInstantClose();
    };
    morphFallbackTimer.current = setTimeout(finishIfCurrent, duration + 250);
    primary.finished.then(finishIfCurrent, () => {});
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
    const gen = ++morphGen.current;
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
        const autoRemoveOpenFreeze = () => {
          if (morphPhase.current === "closing") return;
          removeOpenFreeze();
        };
        const safety = setTimeout(autoRemoveOpenFreeze, 400);
        openFreezeCleanup.current = removeOpenFreeze;
        if (seekTime !== null) {
          seekWhenReady(targetVideo, seekTime);
        }
        targetVideo
          .play()
          .then(() => {
            if (!removed) {
              stopWait = afterVideoFrame(targetVideo, autoRemoveOpenFreeze);
            }
          })
          .catch(() => autoRemoveOpenFreeze());
      } else {
        if (seekTime !== null) seekWhenReady(targetVideo, seekTime);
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
    const fromRect = tileMedia
      ? toBox(tileMedia.getBoundingClientRect())
      : null;
    const layoutRect = toBox(mediaEl.getBoundingClientRect());

    if (
      !fromRect ||
      fromRect.width <= 0 ||
      layoutRect.width <= 0 ||
      !tileMedia
    ) {
      morphPhase.current = "open";
      return;
    }

    clearMorphAnimations();
    morphPhase.current = "opening";
    document.documentElement.dataset.designMorph = "opening";

    const fromRadius = readBorderRadiusPx(tileMedia);
    const toRadius = readBorderRadiusPx(mediaEl);
    const { mediaFrames, radiusFrames, innerFrames } = buildCoverMorphKeyframes(
      fromRect,
      layoutRect,
      layoutRect,
      fromRadius,
      toRadius,
      openMorphDuration,
      snappyEase,
    );

    const innerNodes = morphInnerElements(mediaEl);
    const nodesToStyle = [mediaEl, ...innerNodes];
    for (const node of nodesToStyle) {
      node.style.transformOrigin = "0 0";
      node.style.willChange = "transform";
    }
    styledMorphNodes.current = nodesToStyle;

    const chromeNodes = Array.from(
      content.querySelectorAll<HTMLElement>(".design-lightbox-chrome"),
    );

    const anims: Animation[] = [];
    const primary = mediaEl.animate(mediaFrames, {
      duration: openMorphDuration,
      easing: "linear",
      fill: "both",
    });
    anims.push(primary);
    anims.push(
      mediaEl.animate(radiusFrames, {
        duration: openMorphDuration,
        easing: "linear",
        fill: "both",
      }),
    );
    for (const inner of innerNodes) {
      anims.push(
        inner.animate(innerFrames, {
          duration: openMorphDuration,
          easing: "linear",
          fill: "both",
        }),
      );
    }
    if (backdrop) {
      anims.push(
        backdrop.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: openMorphDuration,
          easing: snappyCssEasing,
          fill: "both",
        }),
      );
    }
    for (const chrome of chromeNodes) {
      anims.push(
        chrome.animate([{ opacity: 0 }, { opacity: 1 }], {
          duration: openMorphDuration,
          easing: snappyCssEasing,
          fill: "both",
        }),
      );
    }

    activeMorphAnimations.current = anims;
    const finishOpen = () => {
      if (morphGen.current !== gen) return;
      clearMorphAnimations();
      delete document.documentElement.dataset.designMorph;
      morphPhase.current = "open";
      pinCaptionToMedia(content);
      playActiveLightboxVideo();
    };
    morphFallbackTimer.current = setTimeout(
      finishOpen,
      openMorphDuration + 250,
    );
    primary.finished.then(finishOpen, () => {});
  }, [openToken]);

  useEffect(() => {
    const stopPreload = preloadWhenIdle(works);
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        (morphPhase.current !== "opening" && morphPhase.current !== "open")
      ) {
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      startCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      stopPreload?.();
      document.removeEventListener("keydown", onKeyDown, true);
      clearMorphAnimations();
      clearOpenFreeze();
      cancelDeferredVideoCapture();
      delete document.documentElement.dataset.designMorph;
      delete document.documentElement.dataset.lightboxInstantClose;
      calmCleanup.current?.();
      calmCleanup.current = null;
      pendingHandoff.current?.cancel();
      pendingHandoff.current = null;
    };
  }, [works]);

  const openWork = (id: string, event: MouseEvent<HTMLButtonElement>) => {
    pendingHandoff.current?.cancel();
    pendingHandoff.current = null;
    clearCalmReturn();
    clearMorphAnimations();
    clearOpenFreeze();
    cancelDeferredVideoCapture();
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
    const source = gridVideo(id);
    pendingSeek.current = source
      ? (presentedTimes.get(source) ?? source.currentTime)
      : null;
  };

  return (
    <Lightbox.Root
      handle={lightbox}
      itemIds={workIds}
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
        if (morphPhase.current === "opening") {
          morphGen.current += 1;
          clearMorphAnimations();
          clearOpenFreeze();
          delete document.documentElement.dataset.designMorph;
          morphPhase.current = "open";
        }
        const previous = activeIndex.current;
        activeId.current = id;
        activeIndex.current = index;
        if (source === "button" || source === "keyboard") {
          const wrapped =
            works.length > 2 && Math.abs(index - previous) === works.length - 1;
          const forward = index > previous !== wrapped;
          slideInMedia(index, forward ? 1 : -1);
        }
        requestAnimationFrame(() => {
          const content = document.querySelector<HTMLElement>(
            "[data-ramka-content]",
          );
          if (content) pinCaptionToMedia(content);
          playActiveLightboxVideo();
        });
      }}
      onOpenChangeComplete={(opened) => {
        if (!opened) {
          morphGen.current += 1;
          clearMorphAnimations();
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
          onPointerDownCapture={(event) => {
            if (morphPhase.current !== "opening") return;
            if (isDoubleClickOfOpen(event)) return;
            event.preventDefault();
            event.stopPropagation();
            suppressGridClickUntil.current = performance.now() + 400;
            startCloseMorph();
          }}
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
            if (morphPhase.current === "opening") {
              const isCloseButton = Boolean(
                (event.target as Element).closest(".design-lightbox-close"),
              );
              if (
                (isCloseButton || isEmptySpace(event)) &&
                !isDoubleClickOfOpen(event)
              ) {
                event.preventDefault();
                event.stopPropagation();
                emptyPress.current = null;
                suppressGridClickUntil.current = performance.now() + 400;
                startCloseMorph();
                return;
              }
            }
            emptyPress.current = isEmptySpace(event)
              ? { x: event.clientX, y: event.clientY }
              : null;
          }}
          onClickCapture={(event) => {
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
            if (!isEmptySpace(event)) return;
            if (isDoubleClickOfOpen(event)) return;
            if (start) {
              const moved = Math.hypot(
                event.clientX - start.x,
                event.clientY - start.y,
              );
              if (moved >= 10) return;
            } else if (morphPhase.current !== "opening") {
              return;
            }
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
