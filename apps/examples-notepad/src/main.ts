import { connectWinnowApp, type WinnowClient } from "@winnow/app-sdk-js";
import "./styles.css";

const defaultDocumentUri = "Documents:/notepad.txt";
const defaultFileName = "notepad.txt";
const defaultContent = "Hello!";
const notepadIconUrl =
  "data:image/svg+xml," +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="6" y="4" width="20" height="24" rx="3" fill="#f8fbff"/><path d="M20 4h3l3 3v21H6V4h14z" fill="#eef6ff"/><path d="M20 4v7h6" fill="#cce6ff"/><path d="M10 13h12M10 17h12M10 21h9" stroke="#2b6ea6" stroke-width="1.8" stroke-linecap="round"/><rect x="6" y="4" width="20" height="24" rx="3" fill="none" stroke="#3d8dcc" stroke-width="1.6"/></svg>'
  );

const app = document.getElementById("app");
if (!app) throw new Error("Missing app root.");

let osClient: WinnowClient | null = null;
let documentUri = defaultDocumentUri;
let fileName = defaultFileName;
let savedContent = "";
let versionId: string | undefined;
let dirty = false;
let wordWrap = true;
let zoom = 100;
let activeMenu: "file" | "edit" | "view" | null = null;
let activeDocumentId = "doc-1";
let nextDocumentNumber = 2;

interface NotepadDocument {
  id: string;
  name: string;
  uri: string;
  content: string;
  savedContent: string;
  versionId?: string;
  dirty: boolean;
  notFoundContent: string;
}

const documents: NotepadDocument[] = [
  {
    id: activeDocumentId,
    name: defaultFileName,
    uri: defaultDocumentUri,
    content: "",
    savedContent: "",
    versionId: undefined,
    dirty: false,
    notFoundContent: defaultContent
  }
];

app.className = "notepad-app";

const chrome = document.createElement("header");
chrome.className = "app-chrome";

const tabStrip = document.createElement("div");
tabStrip.className = "tab-strip";

const tabsContainer = document.createElement("div");
tabsContainer.className = "doc-tabs";
tabsContainer.dataset.testid = "notepad-tabs";

const newTab = document.createElement("button");
newTab.type = "button";
newTab.className = "new-tab";
newTab.title = "New document";
newTab.setAttribute("aria-label", "New document");
newTab.textContent = "+";

tabStrip.append(tabsContainer, newTab);

const menuBar = document.createElement("nav");
menuBar.className = "menu-bar";
menuBar.setAttribute("aria-label", "Notepad commands");

const menus = {
  file: createMenu("file", [
    { label: "New", shortcut: "Ctrl+N", action: () => newDocument() },
    { label: "Open", shortcut: "Ctrl+O", action: () => void openDocumentViaDialog() },
    { label: "Save", shortcut: "Ctrl+S", action: () => void saveDocument() },
    { label: "Save as", shortcut: "Ctrl+Shift+S", action: () => void saveDocumentAs() },
    { label: "Reload saved", shortcut: "Ctrl+R", action: () => void reloadDocument({ confirmDiscard: true }) }
  ]),
  edit: createMenu("edit", [
    { label: "Undo", shortcut: "Ctrl+Z", action: () => execEditorCommand("undo") },
    { label: "Redo", shortcut: "Ctrl+Y", action: () => execEditorCommand("redo") },
    { label: "Cut", shortcut: "Ctrl+X", action: () => void cutSelection() },
    { label: "Copy", shortcut: "Ctrl+C", action: () => void copySelection() },
    { label: "Paste", shortcut: "Ctrl+V", action: () => void pasteFromClipboard() },
    { label: "Find", shortcut: "Ctrl+F", action: () => showFindPanel(false) },
    { label: "Replace", shortcut: "Ctrl+H", action: () => showFindPanel(true) }
  ]),
  view: createMenu("view", [
    { label: "Word wrap", shortcut: "Ctrl+Shift+W", action: () => toggleWordWrap() },
    { label: "Zoom in", shortcut: "Ctrl++", action: () => setZoom(zoom + 10) },
    { label: "Zoom out", shortcut: "Ctrl+-", action: () => setZoom(zoom - 10) },
    { label: "Reset zoom", shortcut: "Ctrl+0", action: () => setZoom(100) }
  ])
};

menuBar.append(menus.file.root, menus.edit.root, menus.view.root);

const toolbar = document.createElement("div");
toolbar.className = "toolbar";

const openButton = commandButton("Open", "Open document", () => void openDocumentViaDialog(), "open-button");
const saveButton = commandButton("Save", "Save document", () => void saveDocument(), "save-button");
const saveAsButton = commandButton("Save as", "Save document as", () => void saveDocumentAs(), "save-as-button");
const undoButton = commandButton("Undo", "Undo", () => execEditorCommand("undo"));
const redoButton = commandButton("Redo", "Redo", () => execEditorCommand("redo"));
const findButton = commandButton("Find", "Find text", () => showFindPanel(false));
const wrapButton = commandButton("Wrap", "Toggle word wrap", () => toggleWordWrap(), "word-wrap-toggle");
const zoomOutButton = commandButton("-", "Zoom out", () => setZoom(zoom - 10));
const zoomInButton = commandButton("+", "Zoom in", () => setZoom(zoom + 10));

const modeSelect = document.createElement("select");
modeSelect.className = "mode-select";
modeSelect.title = "Document type";
modeSelect.setAttribute("aria-label", "Document type");
modeSelect.disabled = true;
const plainOption = document.createElement("option");
plainOption.textContent = "Plain text";
modeSelect.append(plainOption);

const zoomValue = document.createElement("span");
zoomValue.className = "zoom-value";
zoomValue.dataset.testid = "zoom-value";

toolbar.append(
  openButton,
  saveButton,
  saveAsButton,
  separator(),
  undoButton,
  redoButton,
  separator(),
  modeSelect,
  findButton,
  wrapButton,
  separator(),
  zoomOutButton,
  zoomValue,
  zoomInButton
);

chrome.append(tabStrip, menuBar, toolbar);

const findPanel = document.createElement("section");
findPanel.className = "find-panel";
findPanel.hidden = true;
findPanel.dataset.testid = "find-panel";

const findInput = document.createElement("input");
findInput.type = "search";
findInput.placeholder = "Find";
findInput.setAttribute("aria-label", "Find text");
findInput.dataset.testid = "find-input";

const replaceInput = document.createElement("input");
replaceInput.type = "text";
replaceInput.placeholder = "Replace";
replaceInput.setAttribute("aria-label", "Replace with");
replaceInput.dataset.testid = "replace-input";

const matchStatus = document.createElement("span");
matchStatus.className = "match-status";
matchStatus.dataset.testid = "match-status";
matchStatus.textContent = "0 matches";

findPanel.append(
  findInput,
  replaceInput,
  matchStatus,
  commandButton("Previous", "Previous match", () => findNext(-1)),
  commandButton("Next", "Next match", () => findNext(1)),
  commandButton("Replace", "Replace current match", () => replaceCurrent()),
  commandButton("All", "Replace all matches", () => replaceAll()),
  commandButton("Close", "Close find", () => hideFindPanel())
);

const editorShell = document.createElement("main");
editorShell.className = "editor-shell";

const editor = document.createElement("textarea");
editor.className = "editor";
editor.dataset.testid = "notepad-editor";
editor.spellcheck = false;
editor.value = "";
editor.placeholder = `Loading ${fileName}`;
editor.disabled = true;
editor.setAttribute("aria-label", "Notepad editor");

editorShell.append(editor);

const statusBar = document.createElement("footer");
statusBar.className = "status-bar";

const positionStatus = statusItem("Ln 1, Col 1", "cursor-position");
const countStatus = statusItem("0 chars", "document-count");
const saveResult = statusItem("Connecting", "save-result");
const documentTypeStatus = statusItem("Plain text");
const wrapStatus = statusItem("Wrap on", "word-wrap-status");
const lineEndingStatus = statusItem("Windows (CRLF)");
const encodingStatus = statusItem("UTF-8");

statusBar.append(positionStatus, countStatus, saveResult, documentTypeStatus, wrapStatus, statusItem("100%", "zoom-status"), lineEndingStatus, encodingStatus);

app.append(chrome, findPanel, editorShell, statusBar);

void connectWinnowApp({
  appId: "com.winnow.notepad",
  manifestVersion: 1,
  requestedApiVersion: "1.0.0"
})
  .then(async (os) => {
    osClient = os;
    applyLaunchContext(os.init.launchContext);
    setStatus("Loading");
    await reloadDocument();
    editor.disabled = false;
    editor.focus();
  })
  .catch((error: Error) => {
    setStatus(error.message, "error");
  });

newTab.addEventListener("click", newDocument);
editor.addEventListener("input", () => {
  markDirty();
  updateStats();
});
editor.addEventListener("keyup", updateStats);
editor.addEventListener("click", updateStats);
editor.addEventListener("select", updateStats);
editor.addEventListener("scroll", closeMenus);
findInput.addEventListener("input", updateFindCount);
findInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    findNext(event.shiftKey ? -1 : 1);
  }
});
replaceInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    replaceCurrent();
  }
});
document.addEventListener("pointerdown", (event) => {
  if (!(event.target as HTMLElement).closest(".menu")) closeMenus();
});
document.addEventListener("keydown", handleShortcut);

applyEditorSettings();
updateStats();
void updateWindowTitle();

interface MenuItem {
  label: string;
  shortcut: string;
  action(): void;
}

function createMenu(id: "file" | "edit" | "view", items: MenuItem[]) {
  const root = document.createElement("div");
  root.className = "menu";

  const button = document.createElement("button");
  button.type = "button";
  button.className = "menu-button";
  button.textContent = titleCase(id);
  button.setAttribute("aria-haspopup", "menu");
  button.setAttribute("aria-expanded", "false");
  button.addEventListener("click", () => toggleMenu(id));

  const panel = document.createElement("div");
  panel.className = "menu-panel";
  panel.role = "menu";
  panel.hidden = true;

  for (const item of items) {
    const command = document.createElement("button");
    command.type = "button";
    command.className = "menu-item";
    command.role = "menuitem";
    command.addEventListener("click", () => {
      closeMenus();
      item.action();
    });
    const label = document.createElement("span");
    label.textContent = item.label;
    const shortcut = document.createElement("kbd");
    shortcut.textContent = item.shortcut;
    command.append(label, shortcut);
    panel.append(command);
  }

  root.append(button, panel);
  return { root, button, panel };
}

function commandButton(label: string, title: string, action: () => void, testId?: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "tool-button";
  button.textContent = label;
  button.title = title;
  if (testId) button.dataset.testid = testId;
  button.addEventListener("click", action);
  return button;
}

function separator(): HTMLSpanElement {
  const sep = document.createElement("span");
  sep.className = "separator";
  sep.setAttribute("aria-hidden", "true");
  return sep;
}

function statusItem(text: string, testId?: string): HTMLSpanElement {
  const item = document.createElement("span");
  item.className = "status-item";
  item.textContent = text;
  if (testId) item.dataset.testid = testId;
  return item;
}

function titleCase(value: string): string {
  return `${value.slice(0, 1).toUpperCase()}${value.slice(1)}`;
}

function renderTabs(): void {
  tabsContainer.replaceChildren();
  for (const doc of documents) {
    const isActive = doc.id === activeDocumentId;
    const tab = document.createElement("button");
    tab.type = "button";
    tab.className = `doc-tab ${isActive ? "is-active" : ""} ${(isActive ? dirty : doc.dirty) ? "is-dirty" : ""}`;
    tab.title = doc.name;
    tab.dataset.testid = `notepad-tab-${doc.id}`;
    tab.setAttribute("aria-pressed", String(isActive));
    tab.addEventListener("click", () => switchDocument(doc.id));

    const tabIcon = document.createElement("img");
    tabIcon.src = notepadIconUrl;
    tabIcon.alt = "";
    tabIcon.dataset.testid = "notepad-tab-icon";
    tabIcon.setAttribute("aria-hidden", "true");

    const tabTitle = document.createElement("span");
    tabTitle.textContent = doc.name;

    const dirtyDot = document.createElement("span");
    dirtyDot.className = "dirty-dot";
    dirtyDot.title = "Unsaved changes";
    dirtyDot.setAttribute("aria-hidden", "true");

    tab.append(tabIcon, tabTitle, dirtyDot);
    tabsContainer.append(tab);
  }
}

function activeDocument(): NotepadDocument {
  const doc = documents.find((candidate) => candidate.id === activeDocumentId);
  if (!doc) throw new Error(`Missing active document: ${activeDocumentId}`);
  return doc;
}

function saveActiveDocumentState(): void {
  const doc = activeDocument();
  doc.name = fileName;
  doc.uri = documentUri;
  doc.content = editor.value;
  doc.savedContent = savedContent;
  doc.versionId = versionId;
  doc.dirty = dirty;
}

function switchDocument(id: string): void {
  if (id === activeDocumentId) return;
  saveActiveDocumentState();
  const doc = documents.find((candidate) => candidate.id === id);
  if (!doc) return;
  activeDocumentId = doc.id;
  fileName = doc.name;
  documentUri = doc.uri;
  savedContent = doc.savedContent;
  versionId = doc.versionId;
  dirty = doc.dirty;
  editor.value = doc.content;
  editor.disabled = false;
  setStatus(dirty ? "Unsaved" : doc.savedContent ? "Loaded" : "New file");
  closeMenus();
  updateStats();
  void updateWindowTitle();
  editor.focus();
}

function toggleMenu(id: "file" | "edit" | "view"): void {
  activeMenu = activeMenu === id ? null : id;
  for (const [menuId, menu] of Object.entries(menus)) {
    const open = menuId === activeMenu;
    menu.panel.hidden = !open;
    menu.button.setAttribute("aria-expanded", String(open));
  }
}

function closeMenus(): void {
  activeMenu = null;
  for (const menu of Object.values(menus)) {
    menu.panel.hidden = true;
    menu.button.setAttribute("aria-expanded", "false");
  }
}

async function reloadDocument(options: { confirmDiscard?: boolean } = {}): Promise<void> {
  if (!osClient) return;
  if (dirty && options.confirmDiscard && !window.confirm("Discard unsaved changes and reload the saved file?")) return;
  const doc = activeDocument();
  const wasDisabled = editor.disabled;
  editor.disabled = true;
  setStatus("Loading");
  try {
    const content = await osClient.fs.readText(documentUri);
    const info = await osClient.fs.stat(documentUri);
    editor.value = content;
    savedContent = content;
    versionId = info?.versionId;
    dirty = false;
    fileName = info?.name ?? nameFromUri(documentUri);
    setStatus("Loaded");
  } catch (error) {
    if (isOsError(error, "not_found")) {
      editor.value = doc.notFoundContent;
      savedContent = doc.notFoundContent;
      versionId = undefined;
      dirty = false;
      setStatus("New file");
    } else {
      setStatus(error instanceof Error ? error.message : "Load failed", "error");
    }
  } finally {
    editor.disabled = wasDisabled;
    editor.placeholder = "";
    saveActiveDocumentState();
    updateStats();
    await updateWindowTitle();
  }
}

async function saveDocument(): Promise<void> {
  if (!osClient) {
    setStatus("Still connecting", "error");
    return;
  }
  try {
    setStatus("Saving");
    const info = await osClient.fs.writeText(documentUri, editor.value, versionId ? { baseVersionId: versionId } : undefined);
    versionId = info.versionId;
    fileName = info.name;
    savedContent = editor.value;
    dirty = false;
    saveActiveDocumentState();
    setStatus("Saved", "success");
    await updateWindowTitle();
  } catch (error) {
    if (isOsError(error, "conflict")) {
      setStatus("Conflict: reload before saving", "error");
    } else {
      setStatus(error instanceof Error ? error.message : "Save failed", "error");
    }
  }
}

async function openDocumentViaDialog(): Promise<void> {
  if (!osClient) return;
  const selected = await osClient.dialogs.openFile({ startUri: "Documents:/", extensions: ["txt", "md", "log"] });
  if (!selected) return;
  await openDocumentUri(selected.uri);
}

async function saveDocumentAs(): Promise<void> {
  if (!osClient) return;
  const selected = await osClient.dialogs.saveFile({ suggestedUri: documentUri, extensions: ["txt", "md", "log"] });
  if (!selected) return;
  documentUri = selected.uri;
  fileName = nameFromUri(selected.uri);
  versionId = selected.versionId || undefined;
  await saveDocument();
}

async function openDocumentUri(uri: string): Promise<void> {
  saveActiveDocumentState();
  documentUri = uri;
  fileName = nameFromUri(uri);
  versionId = undefined;
  const doc = activeDocument();
  doc.uri = documentUri;
  doc.name = fileName;
  doc.notFoundContent = "";
  await reloadDocument();
}

function newDocument(): void {
  closeMenus();
  saveActiveDocumentState();
  const tabNumber = nextDocumentNumber - 1;
  const doc: NotepadDocument = {
    id: `doc-${nextDocumentNumber}`,
    name: `Untitled ${tabNumber}`,
    uri: `Documents:/untitled-${tabNumber}.txt`,
    content: "",
    savedContent: "",
    versionId: undefined,
    dirty: false,
    notFoundContent: ""
  };
  nextDocumentNumber += 1;
  documents.push(doc);
  activeDocumentId = doc.id;
  fileName = doc.name;
  documentUri = doc.uri;
  savedContent = doc.savedContent;
  versionId = doc.versionId;
  dirty = doc.dirty;
  editor.value = doc.content;
  setStatus("New file");
  updateStats();
  void updateWindowTitle();
  editor.focus();
}

function markDirty(): void {
  const nextDirty = editor.value !== savedContent;
  const doc = activeDocument();
  doc.content = editor.value;
  doc.savedContent = savedContent;
  doc.dirty = nextDirty;
  if (dirty !== nextDirty) {
    dirty = nextDirty;
    void updateWindowTitle();
  }
  if (dirty) setStatus("Unsaved");
}

async function updateWindowTitle(): Promise<void> {
  const title = `${dirty ? "* " : ""}${fileName} - Notepad`;
  renderTabs();
  if (osClient) await osClient.window.setTitle(title);
}

function updateStats(): void {
  const cursor = editor.selectionStart ?? 0;
  const beforeCursor = editor.value.slice(0, cursor);
  const lines = beforeCursor.split("\n");
  const line = lines.length;
  const column = (lines.at(-1)?.length ?? 0) + 1;
  const chars = editor.value.length;
  const words = editor.value.trim() ? editor.value.trim().split(/\s+/).length : 0;
  positionStatus.textContent = `Ln ${line}, Col ${column}`;
  countStatus.textContent = `${chars} chars, ${words} words`;
  updateFindCount();
}

function setStatus(message: string, state: "neutral" | "success" | "error" = "neutral"): void {
  saveResult.textContent = message;
  saveResult.dataset.state = state;
}

function showFindPanel(showReplace: boolean): void {
  closeMenus();
  findPanel.hidden = false;
  replaceInput.hidden = !showReplace;
  findInput.focus();
  findInput.select();
  updateFindCount();
}

function hideFindPanel(): void {
  findPanel.hidden = true;
  editor.focus();
}

function findNext(direction: 1 | -1): void {
  const term = findInput.value;
  if (!term) {
    setStatus("Enter text to find");
    return;
  }
  const haystack = editor.value.toLocaleLowerCase();
  const needle = term.toLocaleLowerCase();
  const start = direction === 1 ? editor.selectionEnd : Math.max(0, editor.selectionStart - 1);
  let index = direction === 1 ? haystack.indexOf(needle, start) : haystack.lastIndexOf(needle, start);
  if (index === -1) {
    index = direction === 1 ? haystack.indexOf(needle, 0) : haystack.lastIndexOf(needle);
  }
  if (index === -1) {
    setStatus("No matches");
    return;
  }
  editor.focus();
  editor.setSelectionRange(index, index + term.length);
  updateStats();
  setStatus("Match found");
}

function updateFindCount(): void {
  const term = findInput.value;
  if (!term) {
    matchStatus.textContent = "0 matches";
    return;
  }
  const escaped = escapeRegExp(term);
  const matches = editor.value.match(new RegExp(escaped, "gi"))?.length ?? 0;
  matchStatus.textContent = `${matches} ${matches === 1 ? "match" : "matches"}`;
}

function replaceCurrent(): void {
  const term = findInput.value;
  if (!term) return;
  const selected = editor.value.slice(editor.selectionStart, editor.selectionEnd);
  if (selected.toLocaleLowerCase() !== term.toLocaleLowerCase()) {
    findNext(1);
    return;
  }
  editor.setRangeText(replaceInput.value, editor.selectionStart, editor.selectionEnd, "end");
  markDirty();
  updateStats();
  setStatus("Replaced");
}

function replaceAll(): void {
  const term = findInput.value;
  if (!term) return;
  const pattern = new RegExp(escapeRegExp(term), "gi");
  const next = editor.value.replace(pattern, replaceInput.value);
  if (next === editor.value) {
    setStatus("No matches");
    return;
  }
  editor.value = next;
  markDirty();
  updateStats();
  setStatus("Replaced all");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function toggleWordWrap(): void {
  wordWrap = !wordWrap;
  applyEditorSettings();
  setStatus(wordWrap ? "Word wrap on" : "Word wrap off");
}

function setZoom(nextZoom: number): void {
  zoom = Math.min(200, Math.max(60, nextZoom));
  applyEditorSettings();
  setStatus(`Zoom ${zoom}%`);
}

function applyEditorSettings(): void {
  editor.classList.toggle("wrap-off", !wordWrap);
  editor.style.fontSize = `${Math.round(15 * (zoom / 100))}px`;
  zoomValue.textContent = `${zoom}%`;
  statusBar.querySelector('[data-testid="zoom-status"]')!.textContent = `${zoom}%`;
  wrapStatus.textContent = wordWrap ? "Wrap on" : "Wrap off";
  wrapButton.classList.toggle("is-active", wordWrap);
}

function execEditorCommand(command: "undo" | "redo"): void {
  editor.focus();
  document.execCommand(command);
  markDirty();
  updateStats();
}

async function copySelection(): Promise<void> {
  const selection = selectedText();
  if (!selection) return;
  try {
    await navigator.clipboard.writeText(selection);
    setStatus("Copied");
  } catch {
    document.execCommand("copy");
    setStatus("Copied");
  }
}

async function cutSelection(): Promise<void> {
  await copySelection();
  if (editor.selectionStart !== editor.selectionEnd) {
    editor.setRangeText("", editor.selectionStart, editor.selectionEnd, "start");
    markDirty();
    updateStats();
    setStatus("Cut");
  }
}

async function pasteFromClipboard(): Promise<void> {
  try {
    const text = await navigator.clipboard.readText();
    editor.setRangeText(text, editor.selectionStart, editor.selectionEnd, "end");
    markDirty();
    updateStats();
    setStatus("Pasted");
  } catch {
    setStatus("Paste unavailable", "error");
  }
}

function selectedText(): string {
  return editor.value.slice(editor.selectionStart, editor.selectionEnd);
}

function handleShortcut(event: KeyboardEvent): void {
  if (event.key === "Escape" && !findPanel.hidden) {
    event.preventDefault();
    hideFindPanel();
    return;
  }
  if (!event.ctrlKey) {
    if (event.key === "F3" && !findPanel.hidden) {
      event.preventDefault();
      findNext(event.shiftKey ? -1 : 1);
    }
    return;
  }

  const key = event.key.toLowerCase();
  if (event.shiftKey && key === "s") {
    event.preventDefault();
    void saveDocumentAs();
  } else if (key === "s") {
    event.preventDefault();
    void saveDocument();
  } else if (key === "n") {
    event.preventDefault();
    newDocument();
  } else if (key === "o") {
    event.preventDefault();
    void openDocumentViaDialog();
  } else if (key === "f") {
    event.preventDefault();
    showFindPanel(false);
  } else if (key === "h") {
    event.preventDefault();
    showFindPanel(true);
  } else if (key === "r") {
    event.preventDefault();
    void reloadDocument({ confirmDiscard: true });
  } else if (key === "0") {
    event.preventDefault();
    setZoom(100);
  } else if (key === "=" || key === "+") {
    event.preventDefault();
    setZoom(zoom + 10);
  } else if (key === "-") {
    event.preventDefault();
    setZoom(zoom - 10);
  } else if (event.shiftKey && key === "w") {
    event.preventDefault();
    toggleWordWrap();
  }
}

function applyLaunchContext(context: WinnowClient["init"]["launchContext"]): void {
  if (context.reason !== "file-open") return;
  documentUri = context.uri;
  fileName = nameFromUri(context.uri);
  const doc = activeDocument();
  doc.uri = documentUri;
  doc.name = fileName;
  doc.notFoundContent = "";
}

function nameFromUri(uri: string): string {
  return uri.split("/").filter(Boolean).at(-1) ?? defaultFileName;
}

function isOsError(error: unknown, code: string): error is Error & { code: string } {
  return error instanceof Error && "code" in error && error.code === code;
}
