import requests
import streamlit as st

API = "http://127.0.0.1:8000"
st.set_page_config(page_title="Folio · Document Assistant", page_icon="♠")

with st.sidebar:
    st.header("♠ Folio")
    st.caption("Local document assistant")
    st.link_button("Open the reading desk ↗", f"{API}/desk/")
    if st.button("Clear conversation"):
        st.session_state.messages = []

st.title("Ask the library.")
st.write("Ask your indexed documents a question, then open a passage to check the answer.")
messages = st.session_state.setdefault("messages", [])


def render(message):
    with st.chat_message(message["role"]):
        st.write(message["content"])
        for source in message.get("sources", []):
            with st.expander(f"{source['doc_id']} · Passage {source['chunk_id'] + 1}"):
                st.text(source["text"])


for message in messages:
    render(message)

question = st.chat_input("What would you like to find?")
if question and question.strip():
    user_message = {"role": "user", "content": question}
    messages.append(user_message)
    render(user_message)
    try:
        with st.spinner("Reading the indexed passages…"):
            response = requests.post(f"{API}/ask", json={"question": question}, timeout=(5, 180))
            response.raise_for_status()
            result = response.json()
        answer = {"role": "assistant", "content": result["answer"], "sources": result.get("sources", [])}
        messages.append(answer)
        render(answer)
    except (requests.RequestException, ValueError, KeyError):
        st.error("The local assistant could not answer. Check that FastAPI and Ollama are running, then ask again.")
