const API_BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const MODEL = "gemini-2.5-flash";
const STORAGE_KEY = "marginalia.savedNotes";
const SESSION_KEY = "marginalia.geminiApiKey";

const form = document.querySelector("#notes-form");
const sourceInput = document.querySelector("#source-text");
const formError = document.querySelector("#form-error");
const generateButton = document.querySelector("#generate-button");
const resultCard = document.querySelector("#result-card");
const resultContent = document.querySelector("#result-content");
const resultTitle = document.querySelector("#result-title");
const keyDialog = document.querySelector("#key-dialog");
const apiKeyInput = document.querySelector("#api-key-input");
const keyError = document.querySelector("#key-error");
const toast = document.querySelector("#toast");
const notesList = document.querySelector("#notes-list");
const noteCount = document.querySelector("#note-count");
let currentNotes = "";
let toastTimer;

const formatInstructions = {
  study: "Create clear, well-organized study notes. Use a descriptive title, concise section headings, key concepts, important details, and a short recap. Preserve important nuance and do not invent facts.",
  outline: "Create a hierarchical outline using numbered sections and nested bullets. Show how ideas relate to one another, preserve key details, and do not invent facts.",
  flashcards: "Create useful study flashcards in question-and-answer format. Cover the central concepts and supporting details. Format each card as '**Q:** question' followed by '**A:** answer, with a blank line between cards. Do not invent facts.",
  summary: "Write a concise summary with a clear title, the main ideas, and the most important supporting points. Do not invent facts."
};

const detailInstructions = {
  concise: "Keep it brief and focus only on the most essential information.",
  balanced: "Include enough detail to explain the main ideas without repeating yourself.",
  thorough: "Explain the ideas in depth, define important terms, and include relevant examples found in the source."
};

function getSavedNotes() {
  try {
    const notes = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(notes) ? notes.filter((note) =>
      note && typeof note.id === "string" && typeof note.title === "string" &&
      typeof note.content === "string" && typeof note.createdAt === "string"
    ) : [];
  } catch (error) {
    console.error("Could not read saved notes:", error);
    return [];
  }
}

function renderSavedNotes() {
  const notes = getSavedNotes();
  noteCount.textContent = String(notes.length);
  notesList.replaceChildren();

  if (notes.length === 0) {
    const empty = document.createElement("p");
    empty.className = "empty-library";
    empty.textContent = "Your saved notes will appear here.";
    notesList.append(empty);
    return;
  }

  for (const note of notes) {
    const button = document.createElement("button");
    button.className = "saved-note";
    button.type = "button";
    button.title = note.title;
    const icon = document.createElement("span");
    icon.className = "saved-note-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "▤";
    const title = document.createElement("span");
    title.className = "saved-note-title";
    title.textContent = note.title;
    const date = document.createElement("span");
    date.className = "saved-note-date";
    date.textContent = new Date(note.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" });
    button.append(icon, title, date);
    button.addEventListener("click", () => displayNotes(note.title, note.content));
    notesList.append(button);
  }
}

function displayNotes(title, content) {
  currentNotes = content;
  resultTitle.textContent = title;
  resultContent.textContent = content;
  resultCard.hidden = false;
  resultCard.scrollIntoView({ behavior: "smooth", block: "nearest" });
}

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("visible"), 2400);
}

function setFormError(message) {
  formError.textContent = message;
  formError.hidden = !message;
}

function setKeyError(message) {
  keyError.textContent = message;
  keyError.hidden = !message;
}

function getTitle(source, subject) {
  if (subject.trim()) return subject.trim();
  const firstLine = source.trim().split(/\r?\n/).find((line) => line.trim());
  if (!firstLine) return "Untitled notes";
  const cleaned = firstLine.replace(/^#+\s*/, "").replace(/^[*-]\s*/, "").trim();
  return cleaned.length > 44 ? `${cleaned.slice(0, 41).trimEnd()}…` : cleaned;
}

function buildPrompt(source, subject, format, detail) {
  const subjectContext = subject.trim() ? `\nSubject: ${subject.trim()}` : "";
  return `You are a careful study assistant. Turn the source material below into useful notes.
${subjectContext}

${formatInstructions[format]}
${detailInstructions[detail]}
Use Markdown for structure. Base every factual claim on the provided source. If something is unclear or missing, say so rather than guessing.

<source_material>
${source}
</source_material>`;
}

async function generateNotes(apiKey, prompt) {
  const response = await fetch(`${API_BASE}/${MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.35, maxOutputTokens: 8192 }
    })
  });

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("Google Gemini returned an unreadable response. Please try again.");
  }

  if (!response.ok) {
    const apiMessage = data?.error?.message;
    if (response.status === 400 || response.status === 403) {
      throw new Error(apiMessage || "The API key was rejected. Check that it is valid and enabled for the Gemini API.");
    }
    if (response.status === 429) {
      throw new Error(apiMessage || "The Gemini API rate limit was reached. Wait a moment and try again.");
    }
    throw new Error(apiMessage || `Gemini request failed (${response.status}). Please try again.`);
  }

  const text = data?.candidates?.[0]?.content?.parts
    ?.map((part) => part.text || "")
    .join("")
    .trim();
  if (!text) {
    const reason = data?.promptFeedback?.blockReason;
    throw new Error(reason
      ? `Google Gemini could not process this request (${reason}). Try different source material.`
      : "Google Gemini returned no notes. Try again with a shorter or different source.");
  }
  return text;
}

function openKeyDialog() {
  apiKeyInput.value = sessionStorage.getItem(SESSION_KEY) || "";
  setKeyError("");
  keyDialog.showModal();
  apiKeyInput.focus();
}

document.querySelector("#word-count").textContent = "0 words";
sourceInput.addEventListener("input", () => {
  const count = sourceInput.value.trim().match(/\S+/g)?.length || 0;
  document.querySelector("#word-count").textContent = `${count.toLocaleString()} ${count === 1 ? "word" : "words"}`;
  setFormError("");
});

document.querySelector("#clear-source-button").addEventListener("click", () => {
  sourceInput.value = "";
  sourceInput.dispatchEvent(new Event("input"));
  sourceInput.focus();
});

document.querySelector("#new-note-button").addEventListener("click", () => {
  sourceInput.value = "";
  sourceInput.dispatchEvent(new Event("input"));
  document.querySelector("#topic-input").value = "";
  setFormError("");
  sourceInput.focus();
  window.scrollTo({ top: 0, behavior: "smooth" });
});

document.querySelector("#open-key-button").addEventListener("click", openKeyDialog);
document.querySelector("#save-key-button").addEventListener("click", () => {
  const key = apiKeyInput.value.trim();
  if (!key) {
    setKeyError("Paste your Google AI Studio API key to continue.");
    apiKeyInput.focus();
    return;
  }
  sessionStorage.setItem(SESSION_KEY, key);
  setKeyError("");
  keyDialog.close();
  showToast("Gemini key saved for this session.");
});

document.querySelector("#toggle-key-visibility").addEventListener("click", (event) => {
  const button = event.currentTarget;
  const revealing = apiKeyInput.type === "password";
  apiKeyInput.type = revealing ? "text" : "password";
  button.textContent = revealing ? "Hide" : "Show";
  button.setAttribute("aria-label", `${revealing ? "Hide" : "Show"} API key`);
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  setFormError("");
  const source = sourceInput.value.trim();
  if (!source) {
    setFormError("Add some source material before generating notes.");
    sourceInput.focus();
    return;
  }

  const apiKey = sessionStorage.getItem(SESSION_KEY);
  if (!apiKey) {
    openKeyDialog();
    setKeyError("Add your API key to generate notes.");
    return;
  }

  generateButton.disabled = true;
  generateButton.querySelector(".button-label").textContent = "Making your notes…";
  resultCard.hidden = true;
  try {
    const format = document.querySelector("#format-select").value;
    const detail = document.querySelector("#detail-select").value;
    const subject = document.querySelector("#topic-input").value;
    const notes = await generateNotes(apiKey, buildPrompt(source, subject, format, detail));
    displayNotes(getTitle(source, subject), notes);
  } catch (error) {
    setFormError(error instanceof Error ? error.message : "Something went wrong while generating notes.");
    if (/API key|invalid|unauthorized/i.test(error instanceof Error ? error.message : "")) openKeyDialog();
  } finally {
    generateButton.disabled = false;
    generateButton.querySelector(".button-label").textContent = "Generate notes";
  }
});

document.querySelector("#copy-button").addEventListener("click", async () => {
  if (!currentNotes) return;
  try {
    await navigator.clipboard.writeText(currentNotes);
    showToast("Notes copied to clipboard.");
  } catch (error) {
    console.error("Clipboard write failed:", error);
    showToast("Could not copy notes. Check browser clipboard permissions.");
  }
});

document.querySelector("#download-button").addEventListener("click", () => {
  if (!currentNotes) return;
  const blob = new Blob([`${resultTitle.textContent}\n\n${currentNotes}\n`], { type: "text/markdown;charset=utf-8" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${resultTitle.textContent.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "notes"}.md`;
  link.click();
  URL.revokeObjectURL(link.href);
});

document.querySelector("#save-button").addEventListener("click", () => {
  if (!currentNotes) return;
  const notes = getSavedNotes();
  const note = {
    id: crypto.randomUUID(),
    title: resultTitle.textContent,
    content: currentNotes,
    createdAt: new Date().toISOString()
  };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify([note, ...notes].slice(0, 50)));
    renderSavedNotes();
    showToast("Notes saved in this browser.");
  } catch (error) {
    console.error("Could not save notes:", error);
    showToast("Could not save notes. Browser storage may be full or disabled.");
  }
});

document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
    if (keyDialog.open) {
      document.querySelector("#save-key-button").click();
    } else {
      form.requestSubmit();
    }
  }
});

renderSavedNotes();
