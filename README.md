# ♠ Folio · AI Document Assistant

**Ask a document collection a question. Follow the answer back to the passage.**

[Open the live reading desk ↗](https://ayushsingh1540.github.io/rag-document-assistant/) · [Ayush Singh’s portfolio ↗](https://ayushsingh1540.github.io/)

[![Folio reading desk showing a question and the passage from the release handbook that answers it](docs/reading-desk.png)](https://ayushsingh1540.github.io/rag-document-assistant/)

### Try it in a minute

Open the reading desk and choose **Rollback criteria**. The matching passage opens with its document title and passage number. Deselect *Release handbook* and repeat the search to see how changing the collection affects the results. You can also add a TXT or Markdown file and search it in the same tab.

| Edition | How it answers | Documents |
| --- | --- | --- |
| **Public reading desk** | Ranks passages by shared words, weighting uncommon terms more heavily. Shows the original text. | Three sample handbooks and text files you select. Imports stay in browser memory and clear on reload. |
| **Local AI** | Sentence Transformers embeds the question, FAISS finds passages, and Ollama generates an answer from that context. The API returns the answer and the retrieved passages. | Text-based PDFs, DOCX and UTF-8 TXT files indexed on your machine. |

### Running the local AI

Use Python 3.11 or 3.12 and a running Ollama installation. From a terminal:

```bash
git clone https://github.com/ayushsingh1540/rag-document-assistant.git
cd rag-document-assistant
python -m venv .venv
```

Activate the environment with `source .venv/bin/activate` on macOS/Linux or `.venv\Scripts\Activate.ps1` in Windows PowerShell. Then install the packages and fetch the model:

```bash
python -m pip install -r requirements.txt
ollama pull phi3
```

Create `data/raw_docs/` and place your documents inside. Run these commands **from the repository root**:

```bash
python src/build_index.py
python -m uvicorn src.api:app
```

Open **http://127.0.0.1:8000/desk/**. On first use, Sentence Transformers downloads `all-MiniLM-L6-v2`. Indexing appends chunks to `vector_db/`. To rebuild from scratch, stop the API and move the old index directory aside before indexing again.

The existing Streamlit chat is also available with `python -m streamlit run ui/ui.py` while the API is running.

If the local model runs out of GPU memory, set the environment variable `FOLIO_NUM_GPU=0` before starting FastAPI to use CPU inference. If Ollama is unavailable, Folio still shows the retrieved passages.

### Inside an answer

`POST /ask` accepts `{"question":"When should we roll back?"}`. The response includes the generated `answer` and a `sources` array with each filename (`doc_id`), zero-based `chunk_id`, and original passage text. The interface displays passage numbers starting at one. These are retrieved passages supplied to the model. A reader can open them and check individual claims.

Built by [Ayush Singh](https://github.com/ayushsingh1540).
