import os
from typing import Literal
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import httpx
from article_store import init_articles, save_article, list_articles, get_article, change_article, save_pdf, get_pdf
from fastapi import Request
from io import BytesIO

from ai_service import explain_text, paraphrase_text, register_article, prepare_article

from database import (
    init_db,
    create_note,
    get_notes,
    delete_note
)


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    init_articles()
    yield


app = FastAPI(
    title="Deep Reader API",
    lifespan=lifespan
)


app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173"
    ],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"]
)


# ==============================
# Request Models
# ==============================

class ContextRequest(BaseModel):

    mode: Literal["fast", "deep"] = "fast"
    language: Literal["en", "zh-CN", "zh-TW", "ja"] = "en"
    selectedText: str = Field(min_length=1)
    articleTitle: str = ""
    sentence: str = ""
    paragraph: str = ""
    previousParagraph: str = ""
    nextParagraph: str = ""
    paragraphIndex: int = -1
    endParagraphIndex: int | None = None
    startOffset: int | None = None
    endOffset: int | None = None
    articleId: str | None = None


class NoteEvidence(BaseModel):
    quote: str
    interpretation: str
    source: str

class NoteAnalysis(BaseModel):
    meaning: str
    role: str
    connections: str
    uncertainty: str = ""
    evidence: list[NoteEvidence] = Field(default_factory=list, max_length=3)
    omittedEvidence: int = 0

class NoteRequest(BaseModel):
    kind: Literal["explain", "paraphrase", "xray"] = "explain"
    language: Literal["en", "zh-CN", "zh-TW", "ja"] = "en"
    analysis: NoteAnalysis | None = None


    selectedText: str = Field(min_length=1)
    articleTitle: str = ""
    sentence: str = ""
    paragraph: str = ""
    explanation: str = Field(min_length=1)


# ==============================
# System Endpoints
# ==============================

@app.get("/")
def root():

    return {
        "message": "Deep Reader API is running"
    }


@app.get("/health")
def health():

    return {
        "status": "ok"
    }


# ==============================
# AI Endpoints
# ==============================

class ArticleRequest(BaseModel):
    title: str = Field(max_length=1000)
    text: str = Field(min_length=1, max_length=1000000)

@app.post("/articles/cache")
async def cache_article(request: ArticleRequest):
    key, mode = register_article(request.title, request.text)
    return {"articleId": key, "mode": mode}

@app.post("/articles/prepare")
async def prepare(request: ArticleRequest):
    key, mode = register_article(request.title, request.text)
    try:
        return {"articleId": key, **await prepare_article(key)}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=provider_service.safe_error(exc) if isinstance(exc,httpx.HTTPError) else "AI preparation failed.")

@app.post("/explain")
async def explain(request: ContextRequest):

    try:

        explanation = await explain_text(
            request.model_dump()
        )

        return {
            "selectedText": request.selectedText,
            "explanation": explanation
        }

    except KeyError:
        raise HTTPException(status_code=404, detail="Article cache expired.")

    except httpx.TimeoutException:

        raise HTTPException(
            status_code=504,
            detail="AI response timed out."
        )

    except httpx.HTTPError:

        raise HTTPException(
            status_code=503,
            detail="Unable to connect to AI provider."
        )

    except Exception as e:

        raise HTTPException(
            status_code=500,
            detail=str(e)
        )


@app.post("/paraphrase")
async def paraphrase(request: ContextRequest):

    try:

        result = await paraphrase_text(
            request.model_dump()
        )

        return {
            "selectedText": request.selectedText,
            "paraphrase": result
        }

    except KeyError:
        raise HTTPException(status_code=404, detail="Article cache expired.")

    except httpx.TimeoutException:

        raise HTTPException(
            status_code=504,
            detail="AI response timed out."
        )

    except httpx.HTTPError:

        raise HTTPException(
            status_code=503,
            detail="Unable to connect to AI provider."
        )

    except Exception as e:

        raise HTTPException(
            status_code=500,
            detail=str(e)
        )


# ==============================
# Note Management Endpoints
# ==============================

@app.post("/notes", status_code=201)
def save_note(request: NoteRequest):

    if request.kind == "xray" and request.analysis is None:
        raise HTTPException(status_code=422, detail="X-ray analysis required.")
    note = create_note(
        request.model_dump()
    )

    return {
        "message": "Note saved successfully",
        "note": note
    }


@app.get("/notes")
def list_notes(search: str = ""):

    notes = get_notes(search)

    return {
        "count": len(notes),
        "notes": notes
    }


@app.delete("/notes/{note_id}")
def remove_note(note_id: int):

    deleted = delete_note(note_id)

    if not deleted:

        raise HTTPException(
            status_code=404,
            detail="Note not found."
        )

    return {
        "message": "Note deleted successfully",
        "id": note_id
    }

class RenameArticle(BaseModel):
    label: str = Field(min_length=1,max_length=1000)

@app.post('/library')
def library_save(request: ArticleRequest):
    return save_article(request.title, request.text)

@app.get('/library')
def library_list():
    return list_articles()

@app.get('/library/{key}')
def library_get(key: str):
    result = get_article(key)
    if not result: raise HTTPException(404, 'Article not found')
    return result

@app.patch('/library/{key}')
def library_rename(key: str, request: RenameArticle):
    if not request.label.strip(): raise HTTPException(400, 'Empty name')
    if not change_article(key, request.label.strip()): raise HTTPException(404, 'Article not found')
    return {'ok': True}

@app.delete('/library/{key}')
def library_delete(key: str):
    if not change_article(key): raise HTTPException(404, 'Article not found')
    return {'ok': True}

@app.post('/extract-pdf')
async def extract_pdf(request: Request):
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data)>20*1024*1024: raise HTTPException(413, 'PDF exceeds 20 MB')
    try:
        from pypdf import PdfReader
        from starlette.concurrency import run_in_threadpool
        def extract():
            reader=PdfReader(BytesIO(data))
            if reader.is_encrypted: raise ValueError('Encrypted PDF')
            if len(reader.pages)>300: raise ValueError('PDF exceeds 300 pages')
            return '\n\n'.join(page.extract_text() or '' for page in reader.pages).strip()
        text=await run_in_threadpool(extract)
        if not text: raise ValueError('No extractable text; scanned PDFs are not supported')
        if len(text)>1000000: raise ValueError('Extracted text exceeds limit')
        return {'text':text}
    except ImportError: raise HTTPException(503,'Install pypdf in backend environment')
    except Exception as e: raise HTTPException(400,str(e))


@app.post('/library/pdf')
async def library_save_pdf(request: Request, title: str = 'Untitled PDF'):
    from starlette.concurrency import run_in_threadpool
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data)>20*1024*1024: raise HTTPException(413, 'PDF exceeds 20 MB')
    try:
        from pypdf import PdfReader
        def validate():
            reader=PdfReader(BytesIO(data))
            if reader.is_encrypted: raise ValueError('Encrypted PDF is not supported')
            if not 0<len(reader.pages)<=300: raise ValueError('PDF must have 1–300 pages')
        await run_in_threadpool(validate)
    except ImportError: raise HTTPException(503, 'Install pypdf in backend environment')
    except Exception as e: raise HTTPException(400, str(e))
    return await run_in_threadpool(save_pdf, title.strip()[:1000] or 'Untitled PDF', bytes(data))

@app.get('/library/{key}/pdf')
def library_pdf(key: str):
    from fastapi.responses import Response
    data=get_pdf(key)
    if data is None: raise HTTPException(404, 'PDF not found')
    return Response(data, media_type='application/pdf', headers={'Content-Disposition':'inline', 'X-Content-Type-Options':'nosniff'})


@app.get("/usage")
async def usage():
    from usage import snapshot
    return snapshot()


@app.post('/ai/stream/{action}')
async def ai_stream(action: Literal['explain','paraphrase'], request: ContextRequest):
    from fastapi.responses import StreamingResponse
    from ai_service import stream_answer, ARTICLES
    if request.mode != 'deep': raise HTTPException(400, 'Streaming requires Deep Thinking.')
    if request.articleId and request.articleId not in ARTICLES: raise HTTPException(404, 'Article cache expired.')
    return StreamingResponse(stream_answer(action,request.model_dump()), media_type='application/x-ndjson', headers={'Cache-Control':'no-cache','X-Accel-Buffering':'no'})


@app.post('/semantic-xray')
async def semantic_xray(request: ContextRequest):
    from semantic_xray import analyze
    try:
        return {'analysis': await analyze(request.model_dump())}
    except KeyError:
        raise HTTPException(404, 'Article cache expired.')
    except httpx.TimeoutException:
        raise HTTPException(504, 'AI response timed out.')
    except httpx.HTTPError:
        raise HTTPException(503, 'Unable to connect to AI provider.')
    except ValueError as exc:
        raise HTTPException(422, str(exc))

# Provider settings are a local backend capability, not a public multi-user API.
import ai_providers as provider_service
from starlette.middleware.trustedhost import TrustedHostMiddleware
app.add_middleware(TrustedHostMiddleware, allowed_hosts=['127.0.0.1','localhost','[::1]','testserver'])

class ProviderRequest(BaseModel):
    provider: str
    model: str
    base_url: str = ''
    api_key: str | None = None
    remember_key: bool = False
    json_mode: bool = True

class ProviderSnapshotMiddleware:
    def __init__(self, app): self.app=app
    async def __call__(self, scope, receive, send):
        if scope['type']!='http': return await self.app(scope,receive,send)
        from starlette.responses import JSONResponse
        headers=dict(scope.get('headers',[]))
        origin=headers.get(b'origin',b'').decode('latin1')
        allowed_origins = (os.environ['DEEPREADER_DESKTOP_ORIGIN'],) if os.environ.get('DEEPREADER_DESKTOP_ORIGIN') else ('http://localhost:5173','http://127.0.0.1:5173')
        if origin and origin not in allowed_origins:
            return await JSONResponse({'detail':'Untrusted origin.'},status_code=403)(scope,receive,send)
        if scope.get('path','').startswith('/ai/settings') and scope['method'] in ('POST','PUT') and not headers.get(b'content-type',b'').startswith(b'application/json'):
            return await JSONResponse({'detail':'JSON request required.'},status_code=415)(scope,receive,send)
        token=provider_service.REQUEST_PROVIDER.set(provider_service.ACTIVE)
        try: await self.app(scope,receive,send)
        finally: provider_service.REQUEST_PROVIDER.reset(token)

app.add_middleware(ProviderSnapshotMiddleware)

@app.get('/ai/settings')
async def provider_settings():
    return {**provider_service.ACTIVE.public(),'credential_storage_available':bool(provider_service.keyring_backend()),'presets':provider_service.PRESETS,'configured':provider_service.CONFIG.is_file()}

@app.post('/ai/settings/test')
async def provider_test(request: ProviderRequest):
    try:
        p=provider_service.make_provider(request.model_dump(),provider_service.ACTIVE)
        return await provider_service.test(p)
    except ValueError as exc: raise HTTPException(422,str(exc)) from None

@app.put('/ai/settings')
async def provider_save(request: ProviderRequest):
    try:
        p=provider_service.make_provider(request.model_dump(),provider_service.ACTIVE)
        return {**provider_service.save(p),'configured':True}
    except ValueError as exc: raise HTTPException(422,str(exc)) from None

@app.post('/ai/settings/models')
async def provider_models(request: ProviderRequest):
    try:
        data=request.model_dump(); data['model']=data['model'] or 'model-list'
        p=provider_service.make_provider(data,provider_service.ACTIVE)
        return await provider_service.list_models(p)
    except ValueError as exc: raise HTTPException(422,str(exc)) from None


@app.post('/ai/settings/verify')
async def provider_verify(request: ProviderRequest):
    try:
        data=request.model_dump(); data['model']=data['model'] or 'model-list'
        p=provider_service.make_provider(data,provider_service.ACTIVE)
        return await provider_service.verify_credentials(p)
    except ValueError as exc: raise HTTPException(422,str(exc)) from None
