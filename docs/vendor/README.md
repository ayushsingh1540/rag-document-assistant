# Browser runtime assets

Folio serves these files from the same origin as the application. The worker uses one WebAssembly thread. Questions, filenames and document contents are never included in network requests.

| Files | Source and version | License |
| --- | --- | --- |
| `qa-int8.onnx`, `vocab.txt` | [ONNX Community conversion](https://huggingface.co/onnx-community/mobilebert-uncased-squad-v2-ONNX/tree/a8d7291835b8b6481505577f2aa98db0d3a4f601) of [csarron/mobilebert-uncased-squad-v2](https://huggingface.co/csarron/mobilebert-uncased-squad-v2). The ONNX file is upstream's `onnx/model_int8.onnx`. | The fine-tuned model card declares MIT. |
| `ort*.mjs`, `*.wasm` | [Microsoft ONNX Runtime Web 1.22.0](https://www.npmjs.com/package/onnxruntime-web/v/1.22.0) | [MIT](ort-LICENSE.txt) and [third-party notices](ort-notices.txt). |
| `pdf*.mjs` | [Mozilla PDF.js, pdfjs-dist 5.4.624](https://www.npmjs.com/package/pdfjs-dist/v/5.4.624) | [Apache 2.0](pdf-LICENSE.txt). |

Model SHA-256: `a59cc2b740b9ad10299e3280bc9e7ef325a3fa98b9e39f1d9a8ebfb9d2384083`.
