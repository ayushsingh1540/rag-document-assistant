import {getDocument, GlobalWorkerOptions} from "./vendor/pdf.min.mjs";

GlobalWorkerOptions.workerSrc = new URL("./vendor/pdf.worker.min.mjs", import.meta.url).href;

// Keep chunks within one physical page and overlap their edges to retain nearby context.
export function splitPage(text) {
  const words = [...text.matchAll(/\S+/g)];
  const passages = [];
  for (let first = 0; first < words.length; first += 95) {
    const end = Math.min(first + 120, words.length);
    const last = words[end - 1];
    passages.push(text.slice(words[first].index, last.index + last[0].length));
    if (end === words.length) break;
  }
  return passages;
}

export async function readPdf(file, onPage) {
  const task = getDocument({data:await file.arrayBuffer(), isEvalSupported:false, useSystemFonts:true});
  try {
    const pdf = await task.promise;
    const passages = [], pages = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      onPage(number, pdf.numPages);
      const page = await pdf.getPage(number);
      const content = await page.getTextContent();
      const text = content.items.filter(item => typeof item.str === "string")
        .map(item => item.str).join(" ").replace(/\s+/g, " ").trim();
      for (const passage of splitPage(text)) { passages.push(passage); pages.push(number); }
      page.cleanup();
    }
    if (!passages.length) throw new Error("This PDF has no selectable text. Try a text-based PDF or an OCR copy.");
    return {title:file.name, passages, pages, url:URL.createObjectURL(new Blob([file], {type:"application/pdf"}))};
  } catch (err) {
    if (err.name === "PasswordException") throw new Error("This PDF is password protected. Choose an unlocked copy.");
    throw err;
  } finally {
    await task.destroy();
  }
}
