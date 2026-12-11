import * as Lightbox from "@ramka/react/lightbox";
import {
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

const heroSizes = "(max-width: 640px) 100vw, 360px";
const tileSizes = "(max-width: 640px) 50vw, 240px";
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

function hideReturnedFocusRing(grid: HTMLElement | null) {
  if (!grid) return;
  grid.dataset.focusReturn = "";
  const reveal = (event: Event) => {
    if (event instanceof KeyboardEvent && event.key !== "Tab") return;
    delete grid.dataset.focusReturn;
    document.removeEventListener("keydown", reveal, true);
    grid.removeEventListener("focusout", reveal);
  };
  document.addEventListener("keydown", reveal, true);
  grid.addEventListener("focusout", reveal);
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

export default function DesignGallery({ works }: { works: GalleryWork[] }) {
  const gridRef = useRef<HTMLDivElement>(null);
  const activeId = useRef(works[0]?.id);
  const activeIndex = useRef(0);
  const pendingSeek = useRef<number | null>(null);
  const emptyPress = useRef<{ x: number; y: number } | null>(null);
  const opening = useRef(false);
  const closeQueued = useRef(false);
  const openingTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const finishOpening = () => {
    clearTimeout(openingTimer.current);
    opening.current = false;
    if (!closeQueued.current) return false;
    closeQueued.current = false;
    lightbox.close();
    return true;
  };

  const startOpening = () => {
    opening.current = true;
    closeQueued.current = false;
    clearTimeout(openingTimer.current);
    openingTimer.current = setTimeout(finishOpening, 900);
  };

  const queueEscape = (grid: HTMLElement | null) => {
    if (!grid) return;
    const hold = (event: KeyboardEvent) => {
      if (!opening.current || event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      closeQueued.current = true;
    };
    const holdClick = (event: PointerEvent) => {
      if (!opening.current || !(event.target instanceof Element)) return;
      const content = document.querySelector("[data-ramka-content]");
      if (content?.contains(event.target)) return;
      if (event.target.closest(".design-tile")) return;
      if (!content) {
        closeQueued.current = true;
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
      if ((close && under(close)) || !occupied) closeQueued.current = true;
    };
    document.addEventListener("keydown", hold, true);
    document.addEventListener("click", holdClick, true);
    return () => {
      document.removeEventListener("keydown", hold, true);
      document.removeEventListener("click", holdClick, true);
    };
  };

  const resumeAfterClose = (video: HTMLVideoElement) => {
    const started = performance.now();
    let seen = false;
    video.dataset.held = "";
    const check = () => {
      const elapsed = performance.now() - started;
      const morphing =
        Boolean(
          (document as Document & { activeViewTransition?: unknown })
            .activeViewTransition,
        ) ||
        document
          .getAnimations()
          .some((animation) =>
            (
              animation.effect as KeyframeEffect | null
            )?.pseudoElement?.startsWith("::view-transition"),
          );
      seen ||= morphing;
      const waiting = seen ? morphing : elapsed < 700;
      if (waiting && elapsed < 6000) {
        requestAnimationFrame(check);
        return;
      }
      delete video.dataset.held;
      const box = video.getBoundingClientRect();
      const visible = box.bottom > 0 && box.top < window.innerHeight;
      if (visible && !prefersReducedMotion()) video.play().catch(() => {});
    };
    requestAnimationFrame(check);
  };

  const [lightbox] = useState(() => Lightbox.createHandle());
  const layout = bentoLayout(works.length);
  const hiddenWorks = works.slice(layout.tiles.length);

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

  const openWork = (id: string) => {
    startOpening();
    activeId.current = id;
    activeIndex.current = works.findIndex((work) => work.id === id);
    pendingSeek.current = gridVideo(id)?.currentTime ?? null;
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
      viewTransition="spring"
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
      onBeforeOpen={async ({ destination }) => {
        const target = destination?.querySelector("video");
        const time = pendingSeek.current;
        pendingSeek.current = null;
        if (target && time !== null) await whenSeeked(target, time, 400);
      }}
      onOpenChangeComplete={(opened) => {
        if (!opened) return;
        if (finishOpening()) return;
        const target = activeLightboxVideo();
        if (target && pendingSeek.current !== null) {
          seekWhenReady(target, pendingSeek.current);
        }
        pendingSeek.current = null;
        playActiveLightboxVideo();
      }}
      onBeforeClose={({ destination }) => {
        hideReturnedFocusRing(gridRef.current);
        lightboxVideos().forEach((video) => video.pause());
        const target = destination?.querySelector("video");
        const source = gridVideo(activeId.current);
        if (target && source && hasMetadata(target)) {
          source.pause();
          source.currentTime = target.currentTime;
          resumeAfterClose(source);
        }
      }}
    >
      <div className="design-gallery">
        <div
          className="design-grid"
          ref={(grid) => {
            gridRef.current = grid;
            if (!grid) return;
            const stopPreload = preloadWhenIdle(works);
            const stopEscape = queueEscape(grid);
            return () => {
              stopPreload?.();
              stopEscape?.();
            };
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
                onClick={() => openWork(work.id)}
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
            if (!opening.current) return;
            if (!(event.target as Element).closest(".design-lightbox-close"))
              return;
            event.preventDefault();
            event.stopPropagation();
            closeQueued.current = true;
          }}
          onClick={(event) => {
            const start = emptyPress.current;
            emptyPress.current = null;
            if (!start || !isEmptySpace(event)) return;
            const moved = Math.hypot(
              event.clientX - start.x,
              event.clientY - start.y,
            );
            if (moved >= 10) return;
            if (opening.current) closeQueued.current = true;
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
                            if (element)
                              loadSeekableSource(element, work.video!);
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
