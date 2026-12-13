"use strict";

const get = id => document.getElementById(id);
const modelMode = document.documentElement.dataset.engine === "model";
const library = [
  {title: "Release handbook", passages: [
    "Rollback the release if the payment smoke test fails twice. Restore the last verified build, then repeat the balance and transfer checks before reopening traffic.",
    "For release sign-off, the release owner records the build number and the outcome of each smoke test in the change log.",
    "Deploy the candidate build to staging first. Production deployment requires a signed release note and a verified database backup."]},
  {title: "Support playbook", passages: [
    "Escalate a critical incident to the on-call engineer immediately. The incident lead posts a status update every 30 minutes until service is restored.",
    "For duplicate tickets, link the newer report to the original incident and notify the customer which ticket will carry updates.",
    "During handover, give the incoming engineer the timeline, open questions, and the name of the incident lead."]},
  {title: "Data quality notes", passages: [
    "To validate a migration, compare row counts and account balances in the source and destination databases. Investigate every mismatch before accepting the batch.",
    "For missing records, check the batch manifest against the load log and rerun only the affected partition.",
    "When reconciling amounts, group by currency before summing balances. Keep rounding rules identical on both sides of the comparison."]}
];
const selected = new Set(library);
let reader;
let busy = false;
const examples = [
  ["Rollback criteria", "When should we rollback a release?"],
  ["Incident updates", "How often should the incident lead post a status update?"],
  ["Migration checks", "How do we validate a migration?"]
];
const stop = new Set("a an and are as at be by can do does for from how i in is it me my of on or our should that the their this to we what when where which who why with would".split(" "));
const tokens = text => (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) || []).filter(word => !stop.has(word));
function element(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function updateScope() {
  get("scope").textContent = modelMode ? "Local index · Ollama" : selected.size + " selected";
  get("submit").disabled = busy || (!modelMode && !selected.size);
}
function setBusy(value) {
  busy = value;
  for (const control of document.querySelectorAll("#library input, #files, #suggestions button, #sample-pdf, #question")) control.disabled = value;
  updateScope();
}
function clearResult() {
  get("answer").hidden = true;
  get("initial").hidden = false;
  get("progress").textContent = "";
}
function listDocument(doc, imported = false) {
  const row = document.createElement("label");
  row.className = "source-choice";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = selected.has(doc);
  const copy = document.createElement("span");
  copy.append(element("strong", doc.title), element("small", (imported ? "Imported" : "Sample") + " · " + doc.passages.length + " passages"));
  row.append(box, copy);
  get("library").append(row);
  box.addEventListener("change", () => {
    if (box.checked) selected.add(doc); else selected.delete(doc);
    clearResult();
    updateScope();
  });
}

function retrieve(question) {
  const terms = [...new Set(tokens(question))];
  const records = [];
  for (const doc of selected) {
    doc.passages.forEach((text, index) => records.push({
      doc_id:doc.title, chunk_id:index, text, page:doc.pages?.[index], url:doc.url,
      words:new Set(tokens(text))
    }));
  }
  const weights = new Map(terms.map(term => {
    const count = records.reduce((sum, record) => sum + Number(record.words.has(term)), 0);
    return [term, Math.log(1 + records.length / (1 + count))];
  }));
  for (const record of records) {
    record.score = terms.reduce((sum, term) => sum + (record.words.has(term) ? weights.get(term) : 0), 0);
  }
  return records.sort((a, b) => b.score - a.score).slice(0, 6);
}

function showResult(question, answer, passages, label, span) {
  get("initial").hidden = true;
  get("answer").hidden = false;
  get("result-label").textContent = label;
  get("answer-title").textContent = question;
  get("response").textContent = answer;
  const sources = get("sources");
  sources.replaceChildren();
  passages.forEach((source, index) => {
    const detail = document.createElement("details");
    detail.open = index === 0;
    const location = source.page ? "Page " + source.page : "Passage " + (source.chunk_id + 1);
    detail.append(element("summary", source.doc_id + " · " + location));
    const quote = element("blockquote", source.text);
    quote.className = "excerpt";
    if (span && index === 0) {
      quote.replaceChildren(source.text.slice(0, span.start), element("mark", source.text.slice(span.start, span.end)), source.text.slice(span.end));
    }
    detail.append(quote);
    if (source.url && source.page) {
      const link = element("a", "Open original PDF · page " + source.page + " ↗");
      link.href = source.url + "#page=" + source.page;
      link.target = "_blank";
      link.rel = "noopener";
      detail.append(link);
    }
    sources.append(detail);
  });
  get("answer").focus({preventScroll:true});
}

function askReader(question, records) {
  if (!reader) reader = new Worker("./qa-worker.mjs", {type:"module"});
  return new Promise((resolve, reject) => {
    const stop = message => {
      reader.terminate();
      reader = null;
      reject(new Error(message));
    };
    reader.onerror = () => stop("The browser AI reader could not load. Please retry in a current browser.");
    reader.onmessage = ({data}) => {
      if (data.status) get("progress").textContent = data.status;
      else if (data.error) stop(data.error);
      else resolve(data.result);
    };
    reader.postMessage({question, passages:records.map(record => record.text)});
  });
}

get("ask").addEventListener("submit", async event => {
  event.preventDefault();
  const question = get("question").value.trim();
  if (!question || get("submit").disabled) return;
  clearResult();
  setBusy(true);
  let candidates = [];
  try {
    if (modelMode) {
      get("progress").textContent = "Retrieving passages and asking the local model…";
      const res = await fetch("/ask", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({question})});
      if (!res.ok) throw new Error("The local service could not answer. Check that Ollama is running.");
      const data = await res.json();
      showResult(question, data.answer, data.sources, data.mode === "retrieval_only" ? "Passage search" : "Local AI answer");
    } else {
      candidates = retrieve(question);
      const span = await askReader(question, candidates);
      if (span) {
        const source = candidates[span.index];
        showResult(question, source.text.slice(span.start, span.end), [source], "AI answer · quoted from source", span);
      } else {
        showResult(question, "I couldn’t find a supported answer in the passages checked.", candidates.filter(r => r.score > 0).slice(0, 2), "No supported answer");
      }
    }
    get("progress").textContent = "";
  } catch (error) {
    get("progress").textContent = error.message;
    if (candidates.length) showResult(question, "", candidates.filter(r => r.score > 0).slice(0, 3), "Passages only · AI unavailable");
  } finally { setBusy(false); }
});

async function importFiles(files) {
  const messages = [], added = [];
  setBusy(true);
  try {
    for (const file of files) {
      try {
        if (/\.pdf$/i.test(file.name)) {
          if (file.size > 25 * 1024 * 1024) throw new Error("PDFs must be 25 MB or smaller.");
          const {readPdf} = await import("./read-pdf.mjs");
          added.push(await readPdf(file, (page, total) => { get("file-status").textContent = "Reading page " + page + " of " + total + "…"; }));
        } else {
          if (!/\.(txt|md)$/i.test(file.name) || file.size > 1000000) throw new Error("Choose a PDF, or a TXT/Markdown file under 1 MB.");
          const content = (await file.text()).trim();
          if (!content) throw new Error("This file is empty.");
          const passages = content.split(/\r?\n\s*\r?\n/).flatMap(block => block.match(/[\s\S]{1,900}(?:\s|$)|[\s\S]{1,900}/g) || []).map(block => block.trim()).filter(Boolean);
          added.push({title:file.name, passages});
        }
        messages.push("Added " + file.name + ".");
      } catch (error) { messages.push(file.name + " — " + error.message); }
    }
    if (added.length) {
      // A new import starts a focused search. Earlier documents remain available to reselect.
      selected.clear();
      for (const box of get("library").querySelectorAll("input")) box.checked = false;
      for (const doc of added) {
        library.push(doc);
        selected.add(doc);
        listDocument(doc, true);
      }
      clearResult();
      get("suggestions").hidden = true;
      get("question").value = "";
    }
    get("file-status").textContent = messages.join(" ");
    return added.length;
  } finally { setBusy(false); }
}
get("files").addEventListener("change", async event => {
  const input = event.target;
  await importFiles(Array.from(input.files));
  input.value = "";
  get("question").focus();
});

get("sample-pdf").addEventListener("click", async () => {
  setBusy(true);
  try {
    const response = await fetch("./release-brief.pdf");
    if (!response.ok) throw new Error("The sample PDF could not be loaded.");
    const sample = new File([await response.blob()], "Folio release brief.pdf", {type:"application/pdf"});
    if (await importFiles([sample])) {
      get("question").value = "Who signs the final release checklist?";
      get("ask").requestSubmit();
    }
  } catch (error) {
    setBusy(false);
    get("file-status").textContent = error.message;
  }
});

if (modelMode) {
  get("intro").textContent = "Ask your indexed documents a question and inspect the passages used by the local model.";
  get("mode").textContent = "Local AI · phi3";
  get("initial").querySelector("p").textContent = "Your answer and its indexed sources will appear here.";
  get("library-title").textContent = "Indexed documents";
  get("library-caption").textContent = "The local model searches your FAISS index. Source filenames appear alongside each answer.";
  get("import-area").hidden = true;
  get("submit").textContent = "Ask the model ↗";
} else {
  library.forEach(doc => listDocument(doc));
  for (const [label, question] of examples) {
    const button = element("button", label);
    button.type = "button";
    button.addEventListener("click", () => {
      get("question").value = question;
      if (selected.size) get("ask").requestSubmit();
      else get("progress").textContent = "Select a document to search.";
    });
    get("suggestions").append(button);
  }
}
updateScope();
