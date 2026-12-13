import os

import httpx
import ollama
from sentence_transformers import SentenceTransformer


class QueryEngine:

    def __init__(self, vector_store, memory):
        self.store = vector_store
        self.memory = memory
        self.model = SentenceTransformer("all-MiniLM-L6-v2")

    def ask(self, user, question):
        return self.ask_with_sources(user, question)["answer"]

    def ask_with_sources(self, user, question):

        # Create embedding
        query_vec = self.model.encode([question]).astype("float32")

        # Search FAISS
        sources = self.store.search_sources(query_vec, top_k=3)
        if not sources:
            return {"answer": "The local index is empty. Add documents to data/raw_docs and run python src/build_index.py.", "sources": []}
        context = "\n\n".join(source["text"] for source in sources)

        prompt = f"""
Use the supplied passages as reference material. Answer using only those passages.
If they do not contain the answer, say that the available passages do not answer the question.

Context:
{context}

Question:
{question}

Answer briefly.
"""

        options = {"num_ctx": 2048, "num_predict": 256}
        if os.getenv("FOLIO_NUM_GPU"):
            options["num_gpu"] = int(os.environ["FOLIO_NUM_GPU"])
        try:
            response = ollama.chat(
                model="phi3",
                messages=[{"role": "user", "content": prompt}],
                options=options,
            )
        except (ollama.ResponseError, ConnectionError, httpx.RequestError):
            return {
                "answer": "Ollama could not generate an answer. You can still read the retrieved passages below.",
                "sources": sources,
                "mode": "retrieval_only",
            }

        answer = response["message"]["content"]

        # Save conversation
        self.memory.save(user, f"User: {question}")
        self.memory.save(user, f"Assistant: {answer}")

        return {"answer": answer, "sources": sources}
