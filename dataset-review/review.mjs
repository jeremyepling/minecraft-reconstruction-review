const reasons = {
  unrealistic: "Unrealistic build",
  wrong_type: "Wrong build type",
  palette_too_uniform: "Palette needs more variety",
  palette_random: "Palette feels random",
  too_much_decoration: "Too much decoration",
  too_little_decoration: "Too little decoration",
  framing_lighting: "Bad framing / lighting",
};
const verdicts = { accept: "Accept", reject: "Reject", unsure: "Unsure", skipped: "Skipped" };
const shortcuts = { "1": "accept", "2": "reject", "3": "unsure" };
const manifestUrl = new URL("./manifest.json", import.meta.url);

const elementIds = [
  "dataset-title", "storage-message", "download", "copy", "summary-fallback", "summary-text",
  "close-summary", "load-status", "review", "progress", "progress-label", "progress-breakdown",
  "tier-filter", "kind-filter", "unreviewed", "empty", "reset-filters", "active", "image-slot",
  "image-state", "image-message", "retry-image", "image-title", "image-meta", "position",
  "previous", "next", "palette", "skip", "decision-status", "reasons", "notes", "announcement", "toast",
];
const ui = Object.fromEntries(elementIds.map((id) => [id, document.getElementById(id)]));
const verdictButtons = [...document.querySelectorAll("button[data-verdict]")];
const reasonChecks = new Map();
const feedback = new Map();
const dirty = new Set();
let dataset;
let datasetsKey;
let current;
let queue = [];
let queueIndex = -1;
let imageReady = false;
let toastTimer;

function validateManifest(data) {
  if (typeof data?.dataset_id !== "string" || !data.dataset_id || typeof data.title !== "string" ||
      !Array.isArray(data.images) || !data.images.length) {
    throw new Error("Invalid dataset");
  }
  const seen = new Set();
  for (const entry of data.images) {
    if (!entry?.id || typeof entry.id !== "string" || seen.has(entry.id) ||
        typeof entry.scene_id !== "string" || typeof entry.title !== "string" ||
        ![0, 1, 2].includes(entry.tier) || typeof entry.tier_label !== "string" ||
        !["exterior", "interior"].includes(entry.kind) ||
        typeof entry.image !== "string" || !/^images\/[a-z\d._-]+\.(?:webp|png|jpe?g|avif)$/i.test(entry.image) ||
        !/^[a-f\d]{64}$/i.test(entry.sha256) ||
        !Array.isArray(entry.palette) || !entry.palette.every((name) => typeof name === "string")) {
      throw new Error("Invalid dataset image");
    }
    seen.add(entry.id);
  }
  return data;
}

function reviewKey(image) {
  return `${datasetsKey}:image:${encodeURIComponent(image.id)}`;
}

function readReview(image) {
  const saved = JSON.parse(localStorage.getItem(reviewKey(image)));
  if (!saved || saved.image_sha256 !== image.sha256) return undefined;
  return {
    image_sha256: image.sha256,
    decision: Object.hasOwn(verdicts, saved.decision) ? saved.decision : null,
    reasons: Array.isArray(saved.reasons) ? saved.reasons.filter((reason) => Object.hasOwn(reasons, reason)) : [],
    notes: typeof saved.notes === "string" ? saved.notes : "",
    started_at: typeof saved.started_at === "string" ? saved.started_at : null,
    updated_at: typeof saved.updated_at === "string" ? saved.updated_at : null,
    decided_at: typeof saved.decided_at === "string" ? saved.decided_at : null,
  };
}

function storageWarning(message) {
  ui["storage-message"].textContent = message;
  ui["storage-message"].setAttribute("data-warning", "");
}

function readStorage() {
  for (const image of dataset.images) {
    try {
      const saved = readReview(image);
      if (saved) feedback.set(image.id, saved);
    } catch {
      storageWarning("Some saved feedback could not be read. Download your feedback before closing this page.");
    }
  }
  try {
    return localStorage.getItem(`${datasetsKey}:position`);
  } catch {
    return null;
  }
}

function rememberPosition(image) {
  try {
    localStorage.setItem(`${datasetsKey}:position`, image.id);
  } catch {
    // Position is optional; feedback saves report their own errors.
  }
}

function addReasons() {
  for (const [value, description] of Object.entries(reasons)) {
    const label = document.createElement("label");
    label.className = "reason-option";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.value = value;
    checkbox.addEventListener("change", () => {
      const prior = feedback.get(current.id)?.reasons ?? [];
      const selected = new Set(prior);
      if (checkbox.checked) selected.add(value);
      else selected.delete(value);
      updateFeedback({ reasons: Object.keys(reasons).filter((reason) => selected.has(reason)) });
    });
    const text = document.createElement("span");
    text.textContent = description;
    label.append(checkbox, text);
    ui.reasons.append(label);
    reasonChecks.set(value, checkbox);
  }
}

function updateFeedback(change) {
  const now = new Date().toISOString();
  const previous = feedback.get(current.id);
  const updated = {
    image_sha256: current.sha256,
    decision: null,
    reasons: [],
    notes: "",
    started_at: now,
    decided_at: null,
    ...previous,
    ...change,
    updated_at: now,
  };
  if ("decision" in change && change.decision !== previous?.decision) updated.decided_at = now;
  feedback.set(current.id, updated);
  try {
    localStorage.setItem(reviewKey(current), JSON.stringify(updated));
    dirty.delete(current.id);
  } catch {
    dirty.add(current.id);
    storageWarning("Browser storage is unavailable. Keep this tab open and download your feedback before leaving.");
  }
  updateExportActions();
}

function hasJudgment(review) {
  return Boolean(review?.decision && review.decision !== "skipped");
}

function matchesFilters(image) {
  return (!ui["tier-filter"].value || String(image.tier) === ui["tier-filter"].value) &&
    (!ui["kind-filter"].value || image.kind === ui["kind-filter"].value);
}

function buildQueue(keepCurrent = false) {
  return dataset.images.filter((image) => matchesFilters(image) && (!ui.unreviewed.checked ||
    !hasJudgment(feedback.get(image.id)) || (keepCurrent && current?.id === image.id)));
}

function setFilters() {
  queue = buildQueue();
  const selected = queue.find((image) => image.id === current?.id);
  if (!queue.length) {
    current = undefined;
    queueIndex = -1;
    ui.active.hidden = true;
    ui.empty.hidden = false;
    ui.announcement.textContent = "No images match these filters.";
    return;
  }
  showImage(selected ?? queue[0]);
}

function updateNavigation() {
  queueIndex = queue.findIndex((image) => image.id === current.id);
  ui.position.textContent = `${queueIndex + 1} / ${queue.length}`;
  ui.previous.disabled = queueIndex <= 0;
  ui.next.disabled = queueIndex >= queue.length - 1;
}

function move(offset) {
  const target = queue[queueIndex + offset];
  if (!target) return;
  queue = buildQueue();
  showImage(target);
}

function updateProgress() {
  const counts = { accept: 0, reject: 0, unsure: 0, skipped: 0 };
  for (const review of feedback.values()) {
    if (review.decision) counts[review.decision] += 1;
  }
  const total = dataset.images.length;
  const judged = counts.accept + counts.reject + counts.unsure;
  ui["progress-label"].textContent = `${judged} of ${total} reviewed`;
  ui.progress.max = total;
  ui.progress.value = judged;
  ui["progress-breakdown"].textContent = `${counts.accept} accepted · ${counts.reject} rejected · ${counts.unsure} unsure` +
    (counts.skipped ? ` · ${counts.skipped} skipped` : "");
  return counts;
}

function updateFeedbackControls() {
  const review = feedback.get(current.id);
  for (const button of verdictButtons) {
    button.disabled = !imageReady;
    button.setAttribute("aria-pressed", String(review?.decision === button.dataset.verdict));
  }
  ui["decision-status"].textContent = review?.decision ? verdicts[review.decision] : "Unreviewed";
  for (const [value, checkbox] of reasonChecks) {
    checkbox.checked = review?.reasons.includes(value) ?? false;
  }
  ui.notes.value = review?.notes ?? "";
}

function showImage(image) {
  const changed = current?.id !== image.id;
  current = image;
  ui.active.hidden = false;
  ui.empty.hidden = true;
  updateNavigation();
  if (!changed) return;
  const kind = image.kind === "interior" ? "Interior" : "Exterior";
  ui["image-title"].textContent = image.title;
  ui["image-meta"].textContent = `${image.tier_label} · ${kind}`;
  ui.palette.textContent = image.palette.length ? `Palette · ${image.palette.join(", ")}` : "";
  ui.palette.hidden = !image.palette.length;
  ui.announcement.textContent = `${image.title}. ${image.tier_label}. ${kind}. Image ${queueIndex + 1} of ${queue.length}.`;
  loadImage(image);
  rememberPosition(image);
}

function loadImage(image) {
  imageReady = false;
  updateFeedbackControls();
  ui["image-state"].hidden = false;
  ui["image-message"].textContent = "Loading image…";
  ui["retry-image"].hidden = true;
  const picture = document.createElement("img");
  picture.alt = `${image.title} · ${image.tier_label} · Minecraft screenshot`;
  picture.decoding = "async";
  picture.addEventListener("load", () => {
    if (ui["image-slot"].firstElementChild !== picture || current?.id !== image.id) return;
    imageReady = true;
    ui["image-state"].hidden = true;
    for (const button of verdictButtons) button.disabled = false;
  }, { once: true });
  picture.addEventListener("error", () => {
    if (ui["image-slot"].firstElementChild !== picture || current?.id !== image.id) return;
    ui["image-message"].textContent = "Couldn’t load this image. Retry it or move to another image.";
    ui["retry-image"].hidden = false;
  }, { once: true });
  ui["image-slot"].replaceChildren(picture);
  picture.src = new URL(image.image, manifestUrl);
}

function choose(verdict) {
  if (!current || !imageReady) return;
  if (feedback.get(current.id)?.decision !== verdict) {
    updateFeedback({ decision: verdict });
    updateFeedbackControls();
    updateProgress();
    queue = buildQueue(true);
    updateNavigation();
  }
  if (verdict === "accept") move(1);
}

function skip() {
  if (!current) return;
  if (!feedback.get(current.id)?.decision) {
    updateFeedback({ decision: "skipped" });
    updateFeedbackControls();
    updateProgress();
  }
  move(1);
}

function updateExportActions() {
  ui.download.disabled = !feedback.size;
  ui.copy.disabled = !feedback.size;
}

function exportFeedback() {
  return {
    schema: "minecraft-dataset-feedback-v1",
    dataset_id: dataset.dataset_id,
    dataset_title: dataset.title,
    exported_at: new Date().toISOString(),
    total_images: dataset.images.length,
    reason_labels: reasons,
    counts: updateProgress(),
    reviews: dataset.images.filter((image) => feedback.has(image.id)).map((image) => ({
      image_id: image.id,
      scene_id: image.scene_id,
      title: image.title,
      kind: image.kind,
      family: image.family ?? null,
      tier: image.tier,
      tier_label: image.tier_label,
      ...feedback.get(image.id),
    })),
  };
}

function showToast(message) {
  clearTimeout(toastTimer);
  ui.toast.hidden = false;
  ui.toast.textContent = message;
  toastTimer = setTimeout(() => { ui.toast.hidden = true; }, 2800);
}

function download() {
  const blob = new Blob([`${JSON.stringify(exportFeedback(), null, 2)}\n`], { type: "application/json" });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = `${dataset.dataset_id.replace(/[^\w.-]/g, "-")}-feedback.json`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast("Feedback JSON prepared for download.");
}

async function copy() {
  const result = exportFeedback();
  const { accept, reject, unsure, skipped } = result.counts;
  const summary = [
    `${result.dataset_title} (${result.dataset_id})`,
    `${accept + reject + unsure} of ${result.total_images} reviewed · ${accept} accepted · ${reject} rejected · ${unsure} unsure · ${skipped} skipped`,
    "",
    ...result.reviews.map((review) => {
      const info = `- ${review.title} · ${review.tier_label} · ${review.image_id} — ${verdicts[review.decision] ?? "Unreviewed"}`;
      const tags = review.reasons.map((reason) => reasons[reason]).join(", ");
      return [info, tags, review.notes].filter(Boolean).join("\n  ");
    }),
  ].join("\n");
  try {
    await navigator.clipboard.writeText(summary);
    showToast("Feedback summary copied.");
  } catch {
    ui["summary-fallback"].hidden = false;
    ui["summary-text"].value = summary;
    ui["summary-text"].focus();
    ui["summary-text"].select();
  }
}

function bindControls() {
  addReasons();
  for (const id of ["tier-filter", "kind-filter", "unreviewed"]) ui[id].addEventListener("change", setFilters);
  ui["reset-filters"].addEventListener("click", () => {
    ui["tier-filter"].value = "";
    ui["kind-filter"].value = "";
    ui.unreviewed.checked = false;
    setFilters();
    ui["tier-filter"].focus();
  });
  ui["retry-image"].addEventListener("click", () => loadImage(current));
  ui.previous.addEventListener("click", () => move(-1));
  ui.next.addEventListener("click", () => move(1));
  ui.skip.addEventListener("click", skip);
  for (const button of verdictButtons) button.addEventListener("click", () => choose(button.dataset.verdict));
  ui.notes.addEventListener("input", () => updateFeedback({ notes: ui.notes.value }));
  ui.download.addEventListener("click", download);
  ui.copy.addEventListener("click", copy);
  ui["close-summary"].addEventListener("click", () => {
    ui["summary-fallback"].hidden = true;
    ui.copy.focus();
  });
  document.addEventListener("keydown", (event) => {
    if (!current || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.isComposing ||
        event.target.closest?.("textarea, input, select, [contenteditable]")) return;
    if (Object.hasOwn(shortcuts, event.key)) {
      event.preventDefault();
      if (!event.repeat) choose(shortcuts[event.key]);
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      move(event.key === "ArrowLeft" ? -1 : 1);
    }
  });
  window.addEventListener("beforeunload", (event) => {
    if (dirty.size) event.preventDefault();
  });
}

async function start() {
  try {
    const response = await fetch(manifestUrl, { cache: "no-cache" });
    if (!response.ok) throw new Error("Dataset request failed");
    dataset = validateManifest(await response.json());
    datasetsKey = `minecraft-dataset-review:v1:${encodeURIComponent(dataset.dataset_id)}`;
    ui["dataset-title"].textContent = dataset.title;
    document.title = dataset.title;
    const lastImage = readStorage();
    bindControls();
    updateProgress();
    updateExportActions();
    queue = buildQueue();
    showImage(queue.find((image) => image.id === lastImage) ?? queue[0]);
    ui.review.hidden = false;
    ui["load-status"].hidden = true;
  } catch {
    ui["load-status"].textContent = "Couldn’t open the dataset. Reload the page to try again.";
  }
}

start();
