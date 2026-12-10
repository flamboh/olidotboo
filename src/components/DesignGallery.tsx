import * as Lightbox from "@ramka/react/lightbox";
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from "react";
import { flushSync } from "react-dom";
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

type OpenPhase = "idle" | "preparing" | "morphing" | "reversing";

type ActiveViewTransitionDocument = Document & {
  activeViewTransition?: {
    ready: Promise<void>;
    finished: Promise<void>;
    skipTransition: () => void;
  };
};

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

const staleTransitionAttributes = [
  "data-ramka-view-transition",
  "data-ramka-crossfade",
  "data-ramka-vt-preset",
  "data-ramka-vt-isolate",
];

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
const presentedTimes = new WeakMap<HTMLVideoElement, number>();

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
  const probe = document.createElement("video");
  const src = probe.canPlayType("video/webm") ? video.webm : video.mp4;
  let url = seekableSources.get(src);
  if (!url) {
    url = fetch(src)
      .then((response) => (response.ok ? response.blob() : Promise.reject()))
      .then((blob) => URL.createObjectURL(blob))
      .catch(() => src);
    seekableSources.set(src, url);
  }
  return url;
}

async function loadSeekableSource(element: HTMLVideoElement, video: WorkVideo) {
  element.setAttribute("muted", "");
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

function captureVideoFrame(video: HTMLVideoElement) {
  if (
    video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
    video.videoWidth === 0 ||
    video.videoHeight === 0
  ) {
    return null;
  }
  const canvas = document.createElement("canvas");
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  canvas.className = "design-video-freeze";
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function cloneFreezeCanvas(source: HTMLCanvasElement) {
  const canvas = document.createElement("canvas");
  canvas.width = source.width;
  canvas.height = source.height;
  canvas.className = "design-video-freeze";
  canvas.setAttribute("aria-hidden", "true");
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.drawImage(source, 0, 0);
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

function whenSeeked(video: HTMLVideoElement, time: number, timeout: number) {
  return new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      video.removeEventListener("seeked", done);
      resolve();
    };
    const timer = setTimeout(done, timeout);
    video.addEventListener("seeked", done);
    seekWhenReady(video, time);
  });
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
  const openPhase = useRef<OpenPhase>("idle");
  const openGeneration = useRef(0);
  const cancelledOpenFrame = useRef(0);
  const instantClosing = useRef(false);
  const abortPreparing = useRef<(() => void) | null>(null);
  const openClickMeta = useRef({ x: 0, y: 0, time: 0, keyboard: false });
  const openingSafetyTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const calmCleanup = useRef<(() => void) | null>(null);
  const calmTileRef = useRef<HTMLElement | null>(null);
  const pendingHandoff = useRef<{
    release: () => void;
    cancel: () => void;
  } | null>(null);
  const [suppressVt, setSuppressVt] = useState(false);

  const [lightbox] = useState(() => Lightbox.createHandle());
  const layout = bentoLayout(works.length);
  const hiddenWorks = works.slice(layout.tiles.length);

  const gridTile = (id: string | undefined) =>
    gridRef.current?.querySelector<HTMLElement>(`[data-work="${id}"]`) ?? null;

  const gridMedia = (id: string | undefined) =>
    gridRef.current?.querySelector<HTMLElement>(
      `[data-work="${id}"] .design-media`,
    ) ?? null;

  const gridVideo = (id: string | undefined) =>
    gridRef.current?.querySelector<HTMLVideoElement>(
      `[data-work="${id}"] video`,
    ) ?? null;

  const lightboxVideos = () =>
    document.querySelectorAll<HTMLVideoElement>(
      "[data-ramka-content] [data-ramka-item] video",
    );

  const activeLightboxVideo = () =>
    document.querySelector<HTMLVideoElement>(
      "[data-ramka-content] [data-ramka-item][data-active] video",
    );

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
    const tile = gridTile(id);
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
    let fallbackReleaseTimer: ReturnType<typeof setTimeout> | undefined;

    const clearFreeze = () => {
      stopFrameWait?.();
      stopFrameWait = null;
      freeze?.remove();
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
      video
        .play()
        .then(() => {
          if (freeze) {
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

    const release = () => {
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
    };

    const cancel = () => {
      released = true;
      finished = true;
      clearTimeout(seekTimer);
      clearTimeout(fallbackReleaseTimer);
      video.removeEventListener("seeked", onSeeked);
      delete video.dataset.held;
      clearFreeze();
    };

    fallbackReleaseTimer = setTimeout(release, 1200);
    pendingHandoff.current = { release, cancel };
  };

  const instantCloseWithoutFlash = () => {
    clearTimeout(openingSafetyTimer.current);
    openPhase.current = "idle";
    instantClosing.current = true;
    prepareCalmReturn(activeId.current);
    document.documentElement.dataset.lightboxInstantClose = "";
    const vt = (document as ActiveViewTransitionDocument).activeViewTransition;
    vt?.skipTransition();
    if (lightbox.isOpen) {
      flushSync(() => setSuppressVt(true));
      lightbox.close();
    } else {
      instantClosing.current = false;
      delete document.documentElement.dataset.lightboxInstantClose;
      setSuppressVt(false);
      settleCalmReturn();
    }
  };

  const watchCancelledOpen = () => {
    cancelAnimationFrame(cancelledOpenFrame.current);
    const generation = openGeneration.current;
    const until = performance.now() + 1500;
    const root = document.documentElement;
    const clearStaleMarkers = () => {
      if (generation !== openGeneration.current) return;
      if (instantClosing.current || lightbox.isOpen) return;
      delete root.dataset.lightboxInstantClose;
      const running = (document as ActiveViewTransitionDocument)
        .activeViewTransition;
      if (running) {
        running.finished.then(clearStaleMarkers, clearStaleMarkers);
        return;
      }
      for (const name of staleTransitionAttributes) {
        root.removeAttribute(name);
      }
      document
        .querySelectorAll<HTMLElement>(
          '.design-gallery [style*="view-transition-name"], .design-lightbox [style*="view-transition-name"]',
        )
        .forEach((element) => {
          if (
            element.style.getPropertyValue("view-transition-name") ===
            "lightbox-morph"
          ) {
            element.style.removeProperty("view-transition-name");
          }
        });
    };
    const tick = () => {
      if (generation !== openGeneration.current) return;
      if (performance.now() > until) {
        clearStaleMarkers();
        return;
      }
      root.dataset.lightboxInstantClose = "";
      if (lightbox.isOpen && !instantClosing.current) {
        instantCloseWithoutFlash();
      }
      cancelledOpenFrame.current = requestAnimationFrame(tick);
    };
    tick();
  };

  const dismissDuringOpen = () => {
    if (openPhase.current === "reversing" || openPhase.current === "idle") {
      return;
    }
    cancelOpen();
    watchCancelledOpen();
  };

  const cancelOpen = () => {
    if (openPhase.current === "preparing") {
      if (abortPreparing.current) {
        clearTimeout(openingSafetyTimer.current);
        openPhase.current = "idle";
        prepareCalmReturn(activeId.current);
        settleCalmReturn();
        abortPreparing.current();
        return;
      }
      openPhase.current = "reversing";
      requestAnimationFrame(() => {
        if (openPhase.current !== "reversing") return;
        if (
          !document.documentElement.hasAttribute("data-ramka-vt") &&
          lightbox.isOpen
        ) {
          instantCloseWithoutFlash();
        }
      });
      return;
    }

    instantCloseWithoutFlash();
  };

  const isDoubleClickOfOpen = (event: { clientX: number; clientY: number }) =>
    performance.now() - openClickMeta.current.time < 350 &&
    Math.hypot(
      event.clientX - openClickMeta.current.x,
      event.clientY - openClickMeta.current.y,
    ) < 20;

  const bindEarlyDismissRef = useRef<() => void>(() => {});
  bindEarlyDismissRef.current = dismissDuringOpen;
  const isDoubleClickRef = useRef<
    (event: { clientX: number; clientY: number }) => boolean
  >(() => false);
  isDoubleClickRef.current = isDoubleClickOfOpen;

  useEffect(() => {
    const stopPreload = preloadWhenIdle(works);
    const onKeyDown = (event: KeyboardEvent) => {
      if (openPhase.current === "idle" || event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      bindEarlyDismissRef.current();
    };
    let swallowClickUntil = 0;
    const onClick = (event: Event) => {
      if (performance.now() > swallowClickUntil) return;
      swallowClickUntil = 0;
      if (event instanceof UIEvent && event.detail === 0) return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    const dismiss = () => {
      swallowClickUntil = performance.now() + 700;
      bindEarlyDismissRef.current();
    };
    const onPointerDown = (event: PointerEvent) => {
      swallowClickUntil = 0;
      if (openPhase.current === "idle" || !(event.target instanceof Element)) {
        return;
      }
      if (event.button !== 0) return;
      if (isDoubleClickRef.current(event)) return;
      const content = document.querySelector("[data-ramka-content]");
      if (content?.contains(event.target)) return;
      if (event.target.closest(".design-tile")) return;
      if (!content) {
        dismiss();
        return;
      }
      const under = (element: Element) => {
        const box = element.getBoundingClientRect();
        return (
          event.clientX >= box.left &&
          event.clientX <= box.right &&
          event.clientY >= box.top &&
          event.clientY <= box.bottom
        );
      };
      const close = content.querySelector(".design-lightbox-close");
      const occupied = [
        ...content.querySelectorAll(
          "[data-ramka-item][data-active] .design-lightbox-media, .design-lightbox-nav, .design-lightbox-caption",
        ),
      ].some(under);
      if ((close && under(close)) || !occupied) dismiss();
    };
    document.addEventListener("keydown", onKeyDown, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("click", onClick, true);
    return () => {
      stopPreload?.();
      document.removeEventListener("keydown", onKeyDown, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("click", onClick, true);
      clearTimeout(openingSafetyTimer.current);
      cancelAnimationFrame(cancelledOpenFrame.current);
      openGeneration.current += 1;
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
    instantClosing.current = false;
    delete document.documentElement.dataset.lightboxInstantClose;
    if (suppressVt) setSuppressVt(false);
    clearTimeout(openingSafetyTimer.current);
    openGeneration.current += 1;
    cancelAnimationFrame(cancelledOpenFrame.current);
    openPhase.current = "preparing";
    openClickMeta.current = {
      x: event.clientX,
      y: event.clientY,
      time: performance.now(),
      keyboard: event.detail === 0,
    };
    openingSafetyTimer.current = setTimeout(() => {
      if (openPhase.current !== "reversing") openPhase.current = "idle";
    }, 1200);
    activeId.current = id;
    activeIndex.current = works.findIndex((work) => work.id === id);
    const source = gridVideo(id);
    pendingSeek.current = source
      ? (presentedTimes.get(source) ?? source.currentTime)
      : null;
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

  return (
    <Lightbox.Root
      handle={lightbox}
      loop
      viewTransition={suppressVt ? false : "snappy"}
      morphTo="closest"
      scrollTriggerIntoView={[
        { type: "onOpenComplete", behavior: "instant", block: "nearest" },
        { type: "onClose", behavior: "instant", block: "nearest" },
      ]}
      onValueChange={(id, { index, source }) => {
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
      onBeforeOpen={async ({ destination, signal }) => {
        const isReversing = () => openPhase.current === "reversing";
        if (isReversing() || signal.aborted) {
          clearTimeout(openingSafetyTimer.current);
          openPhase.current = "idle";
          throw new DOMException("Aborted", "AbortError");
        }
        const target = destination?.querySelector("video");
        const time = pendingSeek.current;
        pendingSeek.current = null;
        await new Promise<void>((resolve, reject) => {
          const abort = () => {
            abortPreparing.current = null;
            signal.removeEventListener("abort", abort);
            reject(new DOMException("Aborted", "AbortError"));
          };
          abortPreparing.current = abort;
          signal.addEventListener("abort", abort, { once: true });
          const seek =
            target && time !== null
              ? whenSeeked(target, time, 400)
              : Promise.resolve();
          seek.then(() => {
            if (abortPreparing.current !== abort) return;
            abortPreparing.current = null;
            signal.removeEventListener("abort", abort);
            resolve();
          });
        });
        if (isReversing()) {
          clearTimeout(openingSafetyTimer.current);
          openPhase.current = "idle";
          throw new DOMException("Aborted", "AbortError");
        }
        openPhase.current = "morphing";
      }}
      onOpenChangeComplete={(opened) => {
        if (!opened) {
          clearTimeout(openingSafetyTimer.current);
          openPhase.current = "idle";
          instantClosing.current = false;
          delete document.documentElement.dataset.lightboxInstantClose;
          if (suppressVt) setSuppressVt(false);
          pendingHandoff.current?.release();
          settleCalmReturn();
          return;
        }
        clearTimeout(openingSafetyTimer.current);
        if (openPhase.current === "reversing") {
          instantCloseWithoutFlash();
          return;
        }
        openPhase.current = "idle";
        const target = activeLightboxVideo();
        if (target && pendingSeek.current !== null) {
          seekWhenReady(target, pendingSeek.current);
        }
        pendingSeek.current = null;
        playActiveLightboxVideo();
      }}
      onBeforeClose={({ destination }) => {
        if (instantClosing.current) {
          lightboxVideos().forEach((video) => video.pause());
          return;
        }
        prepareCalmReturn(activeId.current);
        const target = destination?.querySelector("video");
        const source = gridVideo(activeId.current);
        const sourceMedia = gridMedia(activeId.current);
        if (target && source && sourceMedia && hasMetadata(target)) {
          const freeze = !prefersReducedMotion()
            ? captureVideoFrame(target)
            : null;
          const time = target.currentTime;
          lightboxVideos().forEach((video) => video.pause());
          let tileFreeze: HTMLCanvasElement | null = null;
          if (freeze && destination) {
            destination
              .querySelectorAll(".design-video-freeze")
              .forEach((node) => node.remove());
            sourceMedia
              .querySelectorAll(".design-video-freeze")
              .forEach((node) => node.remove());
            destination.appendChild(freeze);
            tileFreeze = cloneFreezeCanvas(freeze);
            if (tileFreeze) sourceMedia.appendChild(tileFreeze);
          }
          source.pause();
          source.dataset.held = "";
          source.currentTime = time;
          setupTileHandoff(source, tileFreeze);
        } else {
          lightboxVideos().forEach((video) => video.pause());
        }
      }}
    >
      <div className="design-gallery">
        <div
          className="design-grid"
          ref={gridRef}
          onClickCapture={(event) => {
            if (
              openPhase.current !== "idle" &&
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
        <Lightbox.Backdrop className="design-lightbox-backdrop" />
        <Lightbox.Content
          ref={pinCaptionOnResize}
          className="design-lightbox-content"
          aria-label="Things I made"
          onPointerDown={(event) => {
            emptyPress.current = isEmptySpace(event)
              ? { x: event.clientX, y: event.clientY }
              : null;
          }}
          onClickCapture={(event) => {
            if (openPhase.current === "idle") return;
            if (!(event.target as Element).closest(".design-lightbox-close")) {
              return;
            }
            event.preventDefault();
            event.stopPropagation();
            dismissDuringOpen();
          }}
          onClick={(event) => {
            const start = emptyPress.current;
            emptyPress.current = null;
            if (!start || !isEmptySpace(event)) return;
            if (isDoubleClickOfOpen(event)) return;
            const moved = Math.hypot(
              event.clientX - start.x,
              event.clientY - start.y,
            );
            if (moved >= 10) return;
            if (openPhase.current !== "idle") dismissDuringOpen();
            else lightbox.close();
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
