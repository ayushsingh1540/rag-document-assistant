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
  get("submit").disabled = !modelMode && !selected.size;
}
function listDocument(doc, imported = false) {
  const row = document.createElement("label");
  row.className = "source-choice";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = true;
  const copy = document.createElement("span");
  copy.append(element("strong", doc.title), element("small", (imported ? "Imported" : "Sample") + " · " + doc.passages.length + " passages"));
  row.append(box, copy);
  get("library").append(row);
  box.addEventListener("change", () => {
    if (box.checked) selected.add(doc);
    else selected.delete(doc);
    updateScope();
    get("answer").hidden = true;
    get("initial").hidden = false;
  });
}

// Rank passages by shared terms, giving words that occur rarely in this collection more weight.
function retrieve(question) {
  const terms = [...new Set(tokens(question))];
  const records = [];
  for (const doc of selected) {
    doc.passages.forEach((text, index) => records.push({
      doc_id: doc.title, chunk_id: index, text, words: new Set(tokens(text))
    }));
  }
  const weights = new Map(terms.map(term => {
    const count = records.reduce((sum, record) => sum + Number(record.words.has(term)), 0);
    return [term, Math.log(1 + records.length / (1 + count))];
  }));
  for (const record of records) {
    record.score = terms.reduce((sum, term) => sum + (record.words.has(term) ? weights.get(term) : 0), 0);
  }
  return records.filter(r => r.score > 0).sort((a, b) => b.score - a.score).slice(0, 3);
}

function showResult(question, answer, passages, retrievalOnly = false) {
  get("initial").hidden = true;
  get("answer").hidden = false;
  get("result-label").textContent = modelMode && !retrievalOnly ? "Local AI answer" : "Passage search";
  get("answer-title").textContent = question;
  get("response").textContent = answer;
  const sources = get("sources");
  sources.replaceChildren();
  passages.forEach((source, index) => {
    const detail = document.createElement("details");
    detail.open = index === 0;
    detail.append(element("summary", source.doc_id + " · Passage " + (source.chunk_id + 1)));
    const quote = element("blockquote", source.text);
    quote.className = "excerpt";
    detail.append(quote);
    sources.append(detail);
  });
  get("answer").focus({preventScroll:true});
}

get("ask").addEventListener("submit", async event => {
  event.preventDefault();
  const question = get("question").value.trim();
  if (!question || get("submit").disabled) return;
  if (!modelMode) {
    const passages = retrieve(question);
    showResult(question, passages.length ? "" : "No matching passage. Try a term from the document or select another source.", passages);
    return;
  }
  get("submit").disabled = true;
  get("answer").hidden = true;
  get("progress").textContent = "Retrieving passages and asking the local model…";
  try {
    const res = await fetch("/ask", {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({question})});
    if (!res.ok) throw new Error("The local service could not answer. Check that Ollama is running with phi3 installed.");
    const data = await res.json();
    showResult(question, data.answer, data.sources, data.mode === "retrieval_only");
    get("progress").textContent = "";
  } catch (error) {
    get("progress").textContent = error.message || "Could not reach the local service.";
  } finally {
    updateScope();
  }
});

get("files").addEventListener("change", async event => {
  const input = event.target;
  const messages = [];
  for (const file of Array.from(input.files)) {
    if (!/\.(txt|md)$/i.test(file.name) || file.size > 1000000) {
      messages.push(file.name + " needs to be a TXT or Markdown file under 1 MB.");
      continue;
    }
    try {
      const content = (await file.text()).trim();
      if (!content) { messages.push(file.name + " is empty."); continue; }
      const passages = content.split(/\r?\n\s*\r?\n/).flatMap(block => block.match(/[\s\S]{1,900}(?:\s|$)|[\s\S]{1,900}/g) || []).map(block => block.trim()).filter(Boolean);
      const doc = {title:file.name, passages};
      library.push(doc);
      selected.add(doc);
      listDocument(doc, true);
      messages.push("Added " + file.name + ".");
    } catch { messages.push("Could not read " + file.name + "."); }
  }
  get("file-status").textContent = messages.join(" ");
  input.value = "";
  updateScope();
});

if (modelMode) {
  get("intro").textContent = "Ask your indexed documents a question and inspect the passages used by the local model.";
  get("mode").textContent = "Local AI · phi3";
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
