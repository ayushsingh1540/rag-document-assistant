import * as ort from "./vendor/ort.wasm.min.mjs";

const vendor = new URL("./vendor/", import.meta.url);
ort.env.wasm.wasmPaths = vendor.href;
ort.env.wasm.numThreads = 1;
let resources;

async function loadReader() {
  const [vocabResponse, modelResponse] = await Promise.all([
    fetch(new URL("vocab.txt", vendor)), fetch(new URL("qa-int8.onnx", vendor))
  ]);
  if (!vocabResponse.ok || !modelResponse.ok) throw new Error("The AI files could not be downloaded.");
  const vocab = new Map((await vocabResponse.text()).trimEnd().split(/\r?\n/).map((word, id) => [word, id]));
  const session = await ort.InferenceSession.create(await modelResponse.arrayBuffer(), {executionProviders:["wasm"]});
  return {vocab, session};
}

// BERT basic tokenization and greedy WordPiece. Keep UTF-16 source ranges through case and accent folding.
function tokenize(text, vocab) {
  const tokens = [];
  for (const match of text.matchAll(/\p{Script=Han}|(?:(?!\p{Script=Han})[\p{L}\p{N}\p{M}])+|[^\s\p{C}]/gu)) {
    let normalized = "";
    const offsets = [];
    let cursor = match.index;
    for (const char of match[0]) {
      const folded = char.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
      normalized += folded;
      for (let i = 0; i < folded.length; i++) offsets.push(cursor);
      cursor += char.length;
    }
    offsets.push(cursor);
    const parts = [];
    let start = 0;
    while (start < normalized.length && normalized.length <= 100) {
      let end = normalized.length;
      let id;
      while (end > start) {
        id = vocab.get((start ? "##" : "") + normalized.slice(start, end));
        if (id !== undefined) break;
        end--;
      }
      if (end === start) break;
      parts.push({id, start:offsets[start], end:offsets[end]});
      start = end;
    }
    if (start === normalized.length) tokens.push(...parts);
    else tokens.push({id:vocab.get("[UNK]"), start:match.index, end:cursor});
  }
  return tokens;
}

function intTensor(values) {
  return new ort.Tensor("int64", BigInt64Array.from(values, BigInt), [1, values.length]);
}

async function readWindow(session, vocab, questionIds, context) {
  const prefix = [vocab.get("[CLS]"), ...questionIds, vocab.get("[SEP]")];
  const ids = [...prefix, ...context.map(t => t.id), vocab.get("[SEP]")];
  const input = {input_ids:intTensor(ids), attention_mask:intTensor(ids.map(() => 1))};
  if (session.inputNames.includes("token_type_ids")) {
    input.token_type_ids = intTensor(ids.map((_, i) => Number(i >= prefix.length)));
  }
  const outputs = await session.run(input);
  try {
    const starts = outputs.start_logits.data, ends = outputs.end_logits.data;
    // SQuAD 2.0 trains the CLS position as the alternative when the passage cannot answer.
    const noAnswer = starts[0] + ends[0];
    let best = null;
    for (let i = 0; i < context.length; i++) {
      for (let j = i; j < Math.min(i + 40, context.length); j++) {
        const score = starts[prefix.length + i] + ends[prefix.length + j] - noAnswer;
        if (score > 0 && (!best || score > best.score)) {
          best = {score, start:context[i].start, end:context[j].end};
        }
      }
    }
    return best;
  } finally {
    for (const tensor of [...Object.values(outputs), ...Object.values(input)]) tensor.dispose();
  }
}

self.onmessage = async ({data}) => {
  try {
    if (!resources) {
      self.postMessage({status:"Loading the English AI reader (about 38 MB on first use)…"});
      resources = loadReader();
    }
    const {session,vocab} = await resources;
    const question = tokenize(data.question, vocab).slice(0, 72).map(t => t.id);
    let winner = null;
    for (const [index, passage] of data.passages.entries()) {
      self.postMessage({status:"Reading passage " + (index + 1) + " of " + data.passages.length + "…"});
      const context = tokenize(passage, vocab);
      // Keep overlap so an answer near a token boundary can be read in a single window.
      for (let start = 0; start < context.length; start += 184) {
        const span = await readWindow(session, vocab, question, context.slice(start, start + 224));
        if (span && (!winner || span.score > winner.score)) winner = {...span, index};
        if (start + 224 >= context.length) break;
      }
    }
    self.postMessage({result:winner});
  } catch {
    resources = undefined;
    self.postMessage({error:"The AI reader could not start or finish. Check your connection and retry in a current browser. Matching passages are shown below."});
  }
};
