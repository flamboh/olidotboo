import {
  normaliseText,
  parseTokens,
  serialiseSegments,
  type Segment,
} from "@/lib/tokens";
import "./editor.css";

const endpoint = "/__edit/content";
const modeKey = "editor-active";
const savedKey = "editor-saved";
const introLines = ".intro > p";
const root = document.documentElement;

const saved = new Map<string, string>();
const pending = new Map<string, string>();
let savedIntro: string[] = [];
let active = false;
let saving = false;
let leaving = false;
let message = "";

const toggle = button("[Edit]", () => void toggleMode());
toggle.setAttribute("aria-label", "Edit the text on this page");
const bar = document.createElement("div");
const insertRow = document.createElement("div");
const count = document.createElement("span");
const saveButton = button("[Save]", () => void save());
const discardButton = button("[Discard]", discard);

function button(label: string, onClick: () => void) {
  const element = document.createElement("button");
  element.type = "button";
  element.textContent = label;
  element.addEventListener("mousedown", (event) => event.preventDefault());
  element.addEventListener("click", onClick);
  return element;
}

function chipTemplates() {
  const template = document.querySelector<HTMLTemplateElement>(
    "[data-intro-tokens]",
  );
  return [...(template?.content.children ?? [])].filter(
    (chip): chip is HTMLElement =>
      chip instanceof HTMLElement && Boolean(chip.dataset.token),
  );
}

function tokenNames() {
  return chipTemplates().map((chip) => chip.dataset.token!);
}

function fieldOf(target: EventTarget | Node | null) {
  if (!(target instanceof Node)) return null;
  const element = target instanceof Element ? target : target.parentElement;
  return element?.closest<HTMLElement>("[data-edit]") ?? null;
}

function isIntroLine(field: Element) {
  return field.matches(introLines);
}

function segmentsOf(node: Node): Segment[] {
  const segments: Segment[] = [];
  node.childNodes.forEach((child) => {
    if (child instanceof Text) {
      segments.push({ type: "text", value: child.data });
    } else if (!(child instanceof HTMLElement)) {
      return;
    } else if (child.dataset.token) {
      segments.push({ type: "token", name: child.dataset.token });
    } else if (child.tagName === "BR") {
      segments.push({ type: "text", value: " " });
    } else {
      segments.push(...segmentsOf(child));
    }
  });
  return segments;
}

function currentIntro() {
  return [...document.querySelectorAll(introLines)]
    .map((line) => normaliseText(serialiseSegments(segmentsOf(line))))
    .filter(Boolean);
}

function introChanged() {
  return JSON.stringify(currentIntro()) !== JSON.stringify(savedIntro);
}

function changeCount() {
  return pending.size + (introChanged() ? 1 : 0);
}

function valueOf(field: Element) {
  return normaliseText(field.textContent ?? "");
}

function textNodes(field: Element) {
  const walker = document.createTreeWalker(field, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  while (walker.nextNode()) texts.push(walker.currentNode as Text);
  return texts;
}

function setText(field: Element, value: string) {
  const texts = textNodes(field);
  const target = texts.find((text) => text.data.trim()) ?? texts[0];
  if (!target) {
    field.textContent = value;
    return;
  }
  for (const text of texts) text.data = text === target ? value : "";
}

function restore(field: HTMLElement) {
  if (field === document.activeElement) return;
  const value = pending.get(field.dataset.edit ?? "");
  if (value !== undefined && valueOf(field) !== value) setText(field, value);
}

function trimEdges(field: HTMLElement) {
  const texts = textNodes(field);
  for (const text of texts) {
    if (/^\s/.test(text.data)) text.data = text.data.trimStart();
    if (text.data) break;
  }
  for (const text of texts.reverse()) {
    if (/\s$/.test(text.data)) text.data = text.data.trimEnd();
    if (text.data) break;
  }
}

function prepare(scope: Element | Document) {
  const within = (selector: string) => [
    ...(scope instanceof HTMLElement && scope.matches(selector) ? [scope] : []),
    ...scope.querySelectorAll<HTMLElement>(selector),
  ];
  within("[data-token]").forEach((chip) => {
    chip.contentEditable = "false";
  });
  within("[data-edit]").forEach((field) => {
    field.contentEditable = "plaintext-only";
    field.spellcheck = true;
    trimEdges(field);
    restore(field);
  });
}

function release() {
  document
    .querySelectorAll<HTMLElement>("[data-edit], [data-token]")
    .forEach((element) => {
      element.removeAttribute("contenteditable");
      element.removeAttribute("spellcheck");
    });
}

const observer = new MutationObserver((records) => {
  const changed = new Set<HTMLElement>();
  for (const record of records) {
    record.addedNodes.forEach((node) => {
      if (node instanceof Element) prepare(node);
    });
    const field = fieldOf(record.target);
    if (field) changed.add(field);
  }
  changed.forEach(restore);
});

function render() {
  const changes = changeCount();
  const noun = changes === 1 ? "change" : "changes";
  count.textContent =
    message || (changes ? `${changes} unsaved ${noun}` : "No unsaved changes");
  saveButton.disabled = changes === 0 || saving;
  discardButton.disabled = changes === 0 || saving;
}

function record(field: HTMLElement) {
  message = "";
  const path = field.dataset.edit;
  if (path && !isIntroLine(field)) {
    const value = valueOf(field);
    if (value === saved.get(path)) pending.delete(path);
    else pending.set(path, value);
    document
      .querySelectorAll(`[data-edit="${CSS.escape(path)}"]`)
      .forEach((twin) => {
        if (twin !== field && valueOf(twin) !== value) setText(twin, value);
      });
  }
  render();
}

function flatten(node: unknown, prefix: string) {
  if (typeof node === "string") saved.set(prefix, node);
  if (typeof node !== "object" || node === null) return;
  for (const [key, value] of Object.entries(node)) {
    flatten(value, prefix ? `${prefix}.${key}` : key);
  }
}

async function enter() {
  const response = await fetch(endpoint);
  if (!response.ok) return;
  const content = (await response.json()) as { intro: string[] };
  saved.clear();
  flatten({ ...content, intro: undefined }, "");
  savedIntro = content.intro;
  active = true;
  root.dataset.editing = "";
  sessionStorage.setItem(modeKey, "1");
  prepare(document);
  observer.observe(document.body, {
    childList: true,
    characterData: true,
    subtree: true,
  });
  toggle.textContent = "[Done]";
  toggle.setAttribute("aria-label", "Leave edit mode");
  bar.hidden = false;
  render();
}

function reload() {
  leaving = true;
  location.reload();
}

async function toggleMode() {
  if (!active) return enter();
  const changes = changeCount();
  if (changes) {
    const noun = changes === 1 ? "change" : "changes";
    if (!confirm(`Leave edit mode and discard ${changes} unsaved ${noun}?`)) {
      return;
    }
    sessionStorage.removeItem(modeKey);
    return reload();
  }
  active = false;
  observer.disconnect();
  release();
  delete root.dataset.editing;
  sessionStorage.removeItem(modeKey);
  toggle.textContent = "[Edit]";
  toggle.setAttribute("aria-label", "Edit the text on this page");
  bar.hidden = true;
  insertRow.hidden = true;
}

function discard() {
  const changes = changeCount();
  if (!changes) return;
  const noun = changes === 1 ? "change" : "changes";
  if (confirm(`Discard ${changes} unsaved ${noun}?`)) reload();
}

async function save() {
  if (!active || saving || !changeCount()) return;
  const edits = new Map(pending);
  const intro = currentIntro();
  saving = true;
  message = "Saving…";
  render();
  sessionStorage.setItem(savedKey, "1");
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...Object.fromEntries(edits), intro }),
    });
    const result = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    if (!response.ok) throw new Error(result.error ?? `${response.status}`);
    edits.forEach((value, path) => {
      saved.set(path, value);
      if (pending.get(path) === value) pending.delete(path);
    });
    savedIntro = intro;
    setTimeout(() => sessionStorage.removeItem(savedKey), 3000);
    message = "Saved";
  } catch (error) {
    sessionStorage.removeItem(savedKey);
    message = `Could not save: ${error instanceof Error ? error.message : error}`;
  }
  saving = false;
  render();
}

function introSelection() {
  const selection = getSelection();
  if (!selection?.rangeCount) return;
  const range = selection.getRangeAt(0);
  const line = fieldOf(range.commonAncestorContainer);
  return line && isIntroLine(line) ? { line, range, selection } : undefined;
}

function placeCaret(node: Node, offset: number) {
  const selection = getSelection();
  if (!selection) return;
  const range = document.createRange();
  range.setStart(node, offset);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

function chip(name: string) {
  const template = chipTemplates().find((chip) => chip.dataset.token === name);
  if (!template) return document.createTextNode(`{${name}}`);
  const clone = template.cloneNode(true) as HTMLElement;
  prepare(clone);
  return clone;
}

function insertSegments(range: Range, segments: Segment[]) {
  range.deleteContents();
  const fragment = document.createDocumentFragment();
  for (const segment of segments) {
    fragment.appendChild(
      segment.type === "text"
        ? document.createTextNode(segment.value)
        : chip(segment.name),
    );
  }
  const last = fragment.lastChild;
  range.insertNode(fragment);
  if (last?.parentNode) {
    const index = [...last.parentNode.childNodes].indexOf(last as ChildNode);
    placeCaret(last.parentNode, index + 1);
  }
}

function insertToken(name: string) {
  const current = introSelection();
  if (!current) return;
  insertSegments(current.range, [{ type: "token", name }]);
  record(current.line);
}

function splitLine(line: HTMLElement) {
  const current = introSelection();
  if (!current || current.line !== line) return;
  current.range.deleteContents();
  const tail = document.createRange();
  tail.setStart(current.range.endContainer, current.range.endOffset);
  tail.setEnd(line, line.childNodes.length);
  const next = document.createElement("p");
  next.dataset.edit = "intro";
  next.appendChild(tail.extractContents());
  line.parentNode?.insertBefore(next, line.nextSibling);
  prepare(next);
  next.focus();
  placeCaret(next, 0);
  record(next);
}

function caretAtStart(line: HTMLElement) {
  const current = introSelection();
  if (!current || current.line !== line || !current.range.collapsed) {
    return false;
  }
  const before = document.createRange();
  before.setStart(line, 0);
  before.setEnd(current.range.startContainer, current.range.startOffset);
  return segmentsOf(before.cloneContents()).every(
    (segment) => segment.type === "text" && segment.value === "",
  );
}

function mergeWithPrevious(line: HTMLElement) {
  const previous = line.previousElementSibling;
  if (!(previous instanceof HTMLElement) || !isIntroLine(previous)) {
    return false;
  }
  const offset = previous.childNodes.length;
  while (line.firstChild) previous.appendChild(line.firstChild);
  line.remove();
  previous.focus();
  placeCaret(previous, offset);
  record(previous);
  return true;
}

function chipBesideCaret(line: HTMLElement, direction: "before" | "after") {
  const current = introSelection();
  if (!current || current.line !== line || !current.range.collapsed) return;
  const { startContainer, startOffset } = current.range;
  const step = (node: Node | null) =>
    direction === "before" ? node?.previousSibling : node?.nextSibling;
  let node: Node | null | undefined;
  if (startContainer instanceof Text) {
    const edge = direction === "before" ? 0 : startContainer.data.length;
    if (startOffset !== edge || startContainer.parentNode !== line) return;
    node = step(startContainer);
  } else if (startContainer === line) {
    const index = direction === "before" ? startOffset - 1 : startOffset;
    node = line.childNodes[index];
  }
  while (node instanceof Text && node.data === "") node = step(node);
  return node instanceof HTMLElement && node.dataset.token ? node : undefined;
}

function onKeydown(event: KeyboardEvent) {
  if (!active) return;
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "s") {
    event.preventDefault();
    event.stopPropagation();
    void save();
    return;
  }
  const field = fieldOf(event.target);
  if (!field) return;
  event.stopPropagation();
  if (event.key === "Escape") {
    field.blur();
  } else if (event.key === "Enter") {
    event.preventDefault();
    if (isIntroLine(field)) splitLine(field);
    else field.blur();
  } else if (
    (event.key === "Backspace" || event.key === "Delete") &&
    isIntroLine(field)
  ) {
    const side = event.key === "Backspace" ? "before" : "after";
    const chip = chipBesideCaret(field, side);
    if (chip) {
      event.preventDefault();
      chip.remove();
      record(field);
    } else if (
      side === "before" &&
      caretAtStart(field) &&
      mergeWithPrevious(field)
    ) {
      event.preventDefault();
    }
  }
}

function onClipboard(event: ClipboardEvent) {
  if (!active || !event.clipboardData) return;
  const current = introSelection();
  if (!current) return;
  const { line, range } = current;
  if (event.type === "paste") {
    const text = event.clipboardData.getData("text/plain");
    event.preventDefault();
    insertSegments(range, parseTokens(text.replace(/\s+/g, " "), tokenNames()));
    record(line);
    return;
  }
  if (range.collapsed) return;
  event.preventDefault();
  event.clipboardData.setData(
    "text/plain",
    serialiseSegments(segmentsOf(range.cloneContents())),
  );
  if (event.type !== "cut") return;
  range.deleteContents();
  record(line);
}

function swallow(event: Event) {
  if (!active) return;
  const target = event.target instanceof Element ? event.target : null;
  if (!target?.closest("[data-edit], [data-token]")) return;
  event.stopPropagation();
  if (event.type !== "keypress") event.preventDefault();
}

function showInsertRow(event: FocusEvent) {
  const next = event.type === "focusin" ? event.target : event.relatedTarget;
  const field = fieldOf(next);
  insertRow.hidden = !(active && field && isIntroLine(field));
}

function buildBar() {
  bar.className = "editor-bar";
  bar.hidden = true;
  bar.setAttribute("role", "region");
  bar.setAttribute("aria-label", "Text editor");
  insertRow.className = "editor-row editor-insert";
  insertRow.hidden = true;
  insertRow.appendChild(document.createTextNode("Insert"));
  for (const template of chipTemplates()) {
    const name = template.dataset.token!;
    const label = name === "internet" ? name : valueOf(template);
    insertRow.appendChild(button(`[${label}]`, () => insertToken(name)));
  }
  const statusRow = document.createElement("div");
  statusRow.className = "editor-row";
  count.className = "editor-count";
  count.setAttribute("role", "status");
  for (const item of [count, saveButton, discardButton]) {
    statusRow.appendChild(item);
  }
  bar.appendChild(insertRow);
  bar.appendChild(statusRow);
  document.body.appendChild(bar);
}

export function startEditor() {
  const themeToggle = document.querySelector("[data-theme-toggle]");
  if (!themeToggle) return;
  const row = document.createElement("div");
  row.className = "editor-masthead-row";
  themeToggle.parentNode?.insertBefore(row, themeToggle);
  row.appendChild(toggle);
  row.appendChild(themeToggle);
  buildBar();

  window.addEventListener("keydown", onKeydown, true);
  for (const type of ["click", "auxclick", "keyup", "keypress"]) {
    window.addEventListener(type, swallow, true);
  }
  document.addEventListener("input", (event) => {
    const field = active ? fieldOf(event.target) : null;
    if (field) record(field);
  });
  for (const type of ["copy", "cut", "paste"] as const) {
    document.addEventListener(type, onClipboard);
  }
  document.addEventListener("focusin", showInsertRow);
  document.addEventListener("focusout", showInsertRow);
  window.addEventListener("beforeunload", (event) => {
    if (active && !leaving && !saving && changeCount()) event.preventDefault();
  });

  if (!sessionStorage.getItem(modeKey)) return;
  if (sessionStorage.getItem(savedKey)) message = "Saved";
  sessionStorage.removeItem(savedKey);
  void enter();
}
