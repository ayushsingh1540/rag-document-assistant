from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import HTMLResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from src.core.memory import ChatMemory
from src.core.query_engine import QueryEngine
from src.core.vector_store import VectorStore


app = FastAPI(title="Folio Document Assistant")
assets = Path(__file__).resolve().parents[1] / "docs"
engine = QueryEngine(VectorStore(), ChatMemory())


class QueryRequest(BaseModel):
    question: str


@app.get("/", include_in_schema=False)
def home():
    return RedirectResponse("/desk/")


@app.get("/desk/", response_class=HTMLResponse, include_in_schema=False)
def reading_desk():
    page = (assets / "index.html").read_text(encoding="utf-8")
    return page.replace('data-engine="browser"', 'data-engine="model"', 1)


@app.post("/ask")
def ask_question(request: QueryRequest):
    question = request.question.strip()
    if not question:
        raise HTTPException(status_code=422, detail="Enter a question.")
    return engine.ask_with_sources("default_user", question)


app.mount("/desk", StaticFiles(directory=assets), name="desk-assets")
