import {
  autoUpdate,
  computePosition,
  flip,
  inline,
  offset,
  shift,
} from "@floating-ui/dom";

const openDelay = 120;
const closeDelay = 160;
const exitDuration = 220;

interface ActiveCard {
  trigger: HTMLElement;
  card: HTMLElement;
  stop: () => void;
}

let active: ActiveCard | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

function triggerOf(target: EventTarget | null) {
  if (!(target instanceof Element)) return null;
  if ("editing" in document.documentElement.dataset) return null;
  return target.closest<HTMLElement>("[data-card]");
}

function cardOf(trigger: HTMLElement) {
  return document.getElementById(`card-${trigger.dataset.card}`);
}

function insideActive(target: EventTarget | null) {
  return (
    target instanceof Node &&
    active !== null &&
    (active.card.contains(target) || active.trigger.contains(target))
  );
}

function place(trigger: HTMLElement, card: HTMLElement) {
  void computePosition(trigger, card, {
    placement: "top",
    strategy: "fixed",
    middleware: [
      inline(),
      offset(10),
      flip({ padding: 12 }),
      shift({ padding: 12 }),
    ],
  }).then(({ x, y, placement }) => {
    card.style.left = `${x}px`;
    card.style.top = `${y}px`;
    card.dataset.side = placement.split("-")[0];
  });
}

function fit(card: HTMLElement) {
  const blurb = card.querySelector<HTMLElement>(".hover-card-blurb");
  if (!blurb) return;
  blurb.style.width = "";
  const range = document.createRange();
  range.selectNodeContents(blurb);
  const lines = range.getClientRects();
  if (lines.length < 2) return;
  const scale = card.getBoundingClientRect().width / card.offsetWidth || 1;
  const width = Math.max(...[...lines].map((line) => line.width));
  blurb.style.width = `${Math.ceil(width / scale) + 1}px`;
}

function close() {
  clearTimeout(timer);
  if (!active) return;
  const { trigger, card, stop } = active;
  active = null;
  delete card.dataset.open;
  if (trigger.hasAttribute("aria-expanded")) {
    trigger.setAttribute("aria-expanded", "false");
  } else {
    trigger.removeAttribute("aria-describedby");
  }
  setTimeout(() => {
    if (card.dataset.open !== undefined) return;
    card.hidden = true;
    stop();
  }, exitDuration);
}

function open(trigger: HTMLElement) {
  clearTimeout(timer);
  if (active?.trigger === trigger) return;
  const card = cardOf(trigger);
  if (!card) return;
  close();
  card.hidden = false;
  fit(card);
  const stop = autoUpdate(trigger, card, () => place(trigger, card));
  active = { trigger, card, stop };
  if (trigger.hasAttribute("aria-expanded")) {
    trigger.setAttribute("aria-expanded", "true");
  } else {
    trigger.setAttribute("aria-describedby", card.id);
  }
  requestAnimationFrame(() => {
    if (active?.card === card) card.dataset.open = "";
  });
}

function schedule(action: () => void, delay: number) {
  clearTimeout(timer);
  timer = setTimeout(action, delay);
}

document.addEventListener("pointerover", (event) => {
  if (event.pointerType !== "mouse") return;
  const trigger = triggerOf(event.target);
  if (trigger) {
    schedule(() => open(trigger), active ? 0 : openDelay);
  } else if (insideActive(event.target)) {
    clearTimeout(timer);
  }
});

document.addEventListener("pointerout", (event) => {
  if (event.pointerType !== "mouse") return;
  if (insideActive(event.relatedTarget)) return;
  if (triggerOf(event.relatedTarget)) return;
  schedule(close, closeDelay);
});

document.addEventListener("focusin", (event) => {
  const trigger = triggerOf(event.target);
  if (trigger?.matches(":focus-visible")) open(trigger);
  else if (!insideActive(event.target)) close();
});

document.addEventListener("click", (event) => {
  const trigger = triggerOf(event.target);
  if (trigger instanceof HTMLButtonElement) {
    open(trigger);
    return;
  }
  if (!insideActive(event.target)) close();
});

function cardLinks(card: HTMLElement) {
  return [...card.querySelectorAll<HTMLElement>("a[href], button")];
}

document.addEventListener("keydown", (event) => {
  if (event.key !== "Tab" || !active) return;
  const { trigger, card } = active;
  const links = cardLinks(card);
  if (links.length === 0) return;
  const focused = document.activeElement;
  if (focused === trigger && !event.shiftKey) {
    event.preventDefault();
    links[0]!.focus();
  } else if (focused === links[0] && event.shiftKey) {
    event.preventDefault();
    trigger.focus();
  } else if (focused === links.at(-1) && !event.shiftKey) {
    close();
    trigger.focus();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || !active) return;
  const { trigger } = active;
  close();
  if (document.activeElement && !trigger.contains(document.activeElement)) {
    trigger.focus();
  }
});
