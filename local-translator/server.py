import asyncio, concurrent.futures, gc, hashlib, ipaddress, json, logging, math, os, re, struct, subprocess, sys, threading, time, uuid
from collections import OrderedDict
from collections.abc import Mapping
from logging.handlers import RotatingFileHandler
from pathlib import Path
from typing import Optional
from urllib.parse import urlsplit
from piper.config import SynthesisConfig
from piper.voice import PiperVoice
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel

ROOT = Path(__file__).resolve().parent
FLAG_STRICT_SECURITY = os.getenv("FLAG_STRICT_SECURITY", "1") == "1"
FLAG_DISK_CACHE = os.getenv("FLAG_DISK_CACHE", "1") == "1"
PINNED_EXTENSION_ID = os.getenv("PINNED_EXTENSION_ID", "oafghefknkgpfkafjdcojhdkdlclfino")
AUTH_TOKEN = os.getenv("NOVELVOICE_AUTH_TOKEN", "novelvoice-local-secret-2026")
NOVELVOICE_BIND_HOST = os.getenv("NOVELVOICE_BIND_HOST", "127.0.0.1").strip()
try:
    _bind_ip = ipaddress.IPv4Address(NOVELVOICE_BIND_HOST)
except ipaddress.AddressValueError as error:
    raise ValueError("NOVELVOICE_BIND_HOST must be an IPv4 address.") from error
_private_networks = tuple(map(ipaddress.IPv4Network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16")))
if not _bind_ip.is_loopback and not any(_bind_ip in network for network in _private_networks):
    raise ValueError("NOVELVOICE_BIND_HOST must be loopback or an RFC 1918 private IPv4 address.")
MODEL_ID = os.getenv("MODEL_ID", "ngocdang83/HachimiMT-60-QT")
BATCH_SIZE = int(os.getenv("BATCH_SIZE", "32"))
MAX_LINE_LENGTH, MAX_INPUT_TOKENS, MAX_NEW_TOKENS = 400, 512, 512
TRANS_CACHE_MAX, TRANS_CACHE_LEN = 5000, 150
RAM_CACHE_BYTES, DISK_CACHE_BYTES = 8 << 20, 256 << 20
MAX_TTS_SLOTS, MAX_PREFETCH_SLOTS, MAX_PREFETCH_QUEUE = 2, 1, 12  # prefetch never takes the last slot
IDLE_UNLOAD_TRANS_SEC = int(os.getenv("IDLE_UNLOAD_TRANS_SEC", "300"))
IDLE_UNLOAD_PIPER_SEC = int(os.getenv("IDLE_UNLOAD_PIPER_SEC", "600"))
VOICE_ID = "vi-VN-Piper-NgocHuyen"

app = FastAPI(title="NovelVoice Local Translator")
(ROOT / "logs").mkdir(exist_ok=True)
_perf = logging.getLogger("novelvoice.perf")
_perf.setLevel(logging.INFO)
_perf.propagate = False
if not _perf.handlers:
    _perf.addHandler(RotatingFileHandler(ROOT / "logs" / "perf.jsonl", maxBytes=5 << 20, backupCount=3, encoding="utf-8"))

def _log_perf(**f):
    try:
        for k in ("fpt_api_key", "api_key", "key", "token", "auth"): f.pop(k, None)
        f["ts"] = round(time.time(), 3)
        _perf.info(json.dumps(f, ensure_ascii=False))
    except Exception: pass

# ---------- Security middleware ----------
GUARDED = {"/v1/audio/speech", "/v1/audio/prefetch", "/v1/audio/epoch", "/v1/audio/warmup-piper", "/v1/audio/cache", "/chat/completions", "/v1/chat/completions"}
SAFE_GET = {"/health", "/models", "/v1/models", "/voices", "/v1/audio/voices"}
EXT_ORIGIN = f"chrome-extension://{PINNED_EXTENSION_ID}"
CORS_HEADERS = {"Access-Control-Allow-Headers": "X-NovelVoice-Token, Content-Type, Authorization", "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS"}

_lan_ip_cache = {"ts": 0.0, "ip": ""}

def _current_lan_ip() -> str:
    cfg = os.getenv("NOVELVOICE_LAN_HOST", "").strip().lower()
    if cfg and cfg != "auto":
        return cfg
    if cfg != "auto":
        return ""
    now = time.monotonic()
    if now - _lan_ip_cache["ts"] < 30.0:
        return _lan_ip_cache["ip"]
    ip = ""
    for iface in ("en0", "en1"):
        try:
            ip = subprocess.check_output(["/usr/sbin/ipconfig", "getifaddr", iface], text=True, stderr=subprocess.DEVNULL).strip().lower()
            if ip:
                break
        except Exception:
            pass
    _lan_ip_cache.update({"ts": now, "ip": ip})
    return ip

def _trusted_origin(o: Optional[str]) -> bool:
    o = (o or "").strip().rstrip("/")
    if o == EXT_ORIGIN:
        return True
    try:
        parsed = urlsplit(o)
        return parsed.scheme == "http" and parsed.hostname in ("127.0.0.1", "localhost")
    except ValueError:
        return False

def _safari_extension_origin(o: Optional[str]) -> bool:
    try:
        parsed = urlsplit((o or "").strip())
        return parsed.scheme == "safari-web-extension" and bool(parsed.netloc) and not parsed.path and not parsed.query and not parsed.fragment
    except ValueError:
        return False

def _cors_allowed_origin(o: Optional[str]) -> bool:
    value = (o or "").strip().rstrip("/")
    if value == EXT_ORIGIN or _safari_extension_origin(value):
        return True
    try:
        parsed = urlsplit(value)
        return parsed.scheme == "http" and parsed.hostname in ("127.0.0.1", "localhost")
    except ValueError:
        return False

@app.middleware("http")
async def security_middleware(request: Request, call_next):
    if not FLAG_STRICT_SECURITY:
        res = await call_next(request)
        res.headers.update({"Access-Control-Allow-Origin": "*", **{k: "*" for k in CORS_HEADERS}})
        return res
    path, method, h = request.url.path, request.method.upper(), request.headers
    deny = lambda code, msg: JSONResponse(status_code=code, content={"detail": msg})
    if method == "GET" and path in GUARDED: return deny(405, f"GET not allowed on {path}")
    request_host = (h.get("host") or "").split(":")[0].strip().lower()
    allowed_hosts = {NOVELVOICE_BIND_HOST.lower()}
    if _bind_ip.is_loopback:
        allowed_hosts.update(("127.0.0.1", "localhost"))
    lan_host = _current_lan_ip()
    if lan_host:
        allowed_hosts.add(lan_host)
    if request_host not in allowed_hosts: return deny(403, "Forbidden Host")
    origin = h.get("origin")
    token_ok = (h.get("x-novelvoice-token") or h.get("authorization", "").replace("Bearer ", "")) == AUTH_TOKEN
    safari_origin = _safari_extension_origin(origin)
    fetch_site = (h.get("sec-fetch-site") or "").lower()
    safari_request_allowed = safari_origin and (method == "OPTIONS" or token_ok or (method == "GET" and path in SAFE_GET))
    if fetch_site == "cross-site" and not safari_request_allowed: return deny(403, "Cross-site requests forbidden")
    bad_origin = bool(origin) and not _cors_allowed_origin(origin)
    if method == "OPTIONS":
        return deny(403, "Forbidden Preflight Origin") if bad_origin else Response(status_code=204, headers={**CORS_HEADERS, "Access-Control-Allow-Origin": origin or EXT_ORIGIN, "Access-Control-Max-Age": "86400"})
    if path in GUARDED and not (_trusted_origin(origin) or token_ok): return deny(403, "Forbidden: Untrusted Origin or missing valid token")
    if path in SAFE_GET and bad_origin and not token_ok: return deny(403, "Forbidden Origin on safe endpoint")
    res = await call_next(request)
    res.headers.update({**CORS_HEADERS, "Access-Control-Allow-Origin": origin if _cors_allowed_origin(origin) else EXT_ORIGIN})
    return res

# ---------- Piper Ngọc Huyền (lazy-loaded, in-RAM WAV) ----------
PIPER_MODEL = ROOT / "models" / "piper" / "ngochuyennew.onnx"
PIPER_CONFIG = ROOT / "models" / "piper" / "ngochuyennew.onnx.json"
_piper_voice: Optional[PiperVoice] = None
_piper_last_used = 0.0
_piper_lock, _piper_synth_lock = threading.Lock(), threading.Lock()
_piper_pool = concurrent.futures.ThreadPoolExecutor(max_workers=1, thread_name_prefix="piper-tts")

def _load_piper() -> Optional[PiperVoice]:
    global _piper_voice, _piper_last_used
    _piper_last_used = time.monotonic()
    if _piper_voice is not None: return _piper_voice
    with _piper_lock:
        if _piper_voice is None and PIPER_MODEL.exists() and PIPER_CONFIG.exists():
            _piper_voice = PiperVoice.load(PIPER_MODEL, PIPER_CONFIG)
            print(f"[PIPER] Loaded {VOICE_ID} (ngochuyennew.onnx)", file=sys.stderr, flush=True)
        return _piper_voice

def _synthesize_piper(text: str, speed: float) -> bytes:
    pv = _load_piper()
    if pv is None: raise RuntimeError("Piper Ngọc Huyền model (ngochuyennew.onnx) is not available.")
    cfg = SynthesisConfig(length_scale=1.0 / speed) if abs(speed - 1.0) > 0.01 else None
    with _piper_synth_lock:
        pcm = b"".join(c.audio_int16_bytes for c in pv.synthesize(text, syn_config=cfg))
    rate = pv.config.sample_rate
    return struct.pack("<4sI4s4sIHHIIHH4sI", b"RIFF", 36 + len(pcm), b"WAVE", b"fmt ", 16, 1, 1, rate, rate * 2, 2, 16, b"data", len(pcm)) + pcm

# ---------- TTS cache: byte-bounded RAM LRU + atomic disk cache ----------
DISK_DIR = ROOT / "cache" / "edge_tts"
if FLAG_DISK_CACHE: DISK_DIR.mkdir(parents=True, exist_ok=True)
tts_cache: "OrderedDict[tuple, bytes]" = OrderedDict()
_cache_bytes = 0
_cache_lock, _disk_lock = threading.Lock(), threading.Lock()

def _cache_get(key) -> Optional[bytes]:
    with _cache_lock:
        if key in tts_cache:
            tts_cache.move_to_end(key)
            return tts_cache[key]
    return None

def _cache_put(key, data: bytes):
    global _cache_bytes
    with _cache_lock:
        _cache_bytes += len(data) - len(tts_cache.get(key, b""))
        tts_cache[key] = data
        tts_cache.move_to_end(key)
        while _cache_bytes > RAM_CACHE_BYTES and tts_cache:
            _cache_bytes -= len(tts_cache.popitem(last=False)[1])

# ---------- Translation ----------
_tok, _model, _bos = None, None, None
_trans_last_used = 0.0
_load_lock, _infer_lock = threading.Lock(), threading.Lock()
trans_cache: "OrderedDict[str, str]" = OrderedDict()

_torch = None

def _load_model():
    global _tok, _model, _bos, _trans_last_used, _torch
    _trans_last_used = time.monotonic()
    with _load_lock:
        if _model is not None: return
        import torch
        from transformers import AutoModelForSeq2SeqLM, AutoTokenizer, GenerationConfig
        if _torch is None:
            torch.set_num_threads(max(1, min(4, int(os.getenv("TORCH_NUM_THREADS", "4")))))
            try: torch.set_num_interop_threads(1)
            except RuntimeError: pass
            _torch = torch
        tok = AutoTokenizer.from_pretrained(MODEL_ID)
        langs = getattr(tok, "lang_code_to_id", {})
        if isinstance(langs, Mapping):
            for c in ("zh", "zh_CN", "zho_Hans"):
                if c in langs and hasattr(tok, "src_lang"):
                    tok.src_lang = c; break
            _bos = next((int(langs[c]) for c in ("vi", "vi_VN", "vie_Latn") if c in langs), None)
        if _bos is None:
            try: _bos = GenerationConfig.from_pretrained(MODEL_ID).forced_bos_token_id
            except (OSError, ValueError): _bos = None
        _model = AutoModelForSeq2SeqLM.from_pretrained(MODEL_ID).to("cpu").eval()
        _tok = tok

def _split_long_line(line: str) -> list[str]:
    if len(line) <= MAX_LINE_LENGTH: return [line]
    chunks, cur = [], ""
    for s in re.split(r"(?<=[。！？])", line):
        if len(s) > MAX_LINE_LENGTH:
            if cur: chunks.append(cur); cur = ""
            chunks.extend(s[i:i + MAX_LINE_LENGTH] for i in range(0, len(s), MAX_LINE_LENGTH))
        elif cur and len(cur) + len(s) > MAX_LINE_LENGTH:
            chunks.append(cur); cur = s
        else: cur += s
    return chunks + ([cur] if cur else [])

def _translate_segments(segs: list[str]) -> list[str]:
    if not segs: return []
    _load_model()
    out: list = [None] * len(segs)
    todo: list[int] = []
    with _cache_lock:
        for i, s in enumerate(segs):
            if len(s) <= TRANS_CACHE_LEN and s in trans_cache:
                trans_cache.move_to_end(s); out[i] = trans_cache[s]
            else: todo.append(i)
    if todo:
        results: list[str] = []
        with _infer_lock, _torch.inference_mode():
            for o in range(0, len(todo), BATCH_SIZE):
                enc = _tok([segs[i] for i in todo[o:o + BATCH_SIZE]], return_tensors="pt", padding=True, truncation=True, max_length=MAX_INPUT_TOKENS)
                opts = {"max_new_tokens": MAX_NEW_TOKENS, "num_beams": 1, "use_cache": True}
                if _bos is not None: opts["forced_bos_token_id"] = _bos
                results += _tok.batch_decode(_model.generate(**enc, **opts), skip_special_tokens=True)
        with _cache_lock:
            for i, t in zip(todo, results):
                out[i] = t
                if len(segs[i]) <= TRANS_CACHE_LEN:
                    trans_cache[segs[i]] = t
                    while len(trans_cache) > TRANS_CACHE_MAX: trans_cache.popitem(last=False)
    return out

async def _idle_reaper():
    global _tok, _model, _bos, _piper_voice
    while True:
        await asyncio.sleep(60)
        now = time.monotonic()
        if _model is not None and IDLE_UNLOAD_TRANS_SEC > 0 and now - _trans_last_used > IDLE_UNLOAD_TRANS_SEC:
            with _load_lock, _infer_lock:
                if _model is not None and now - _trans_last_used > IDLE_UNLOAD_TRANS_SEC:
                    _model = _tok = _bos = None
                    gc.collect()
                    print("[IDLE] Unloaded translation model to free RAM", file=sys.stderr, flush=True)
        if _piper_voice is not None and IDLE_UNLOAD_PIPER_SEC > 0 and now - _piper_last_used > IDLE_UNLOAD_PIPER_SEC:
            with _piper_lock, _piper_synth_lock:
                if _piper_voice is not None and now - _piper_last_used > IDLE_UNLOAD_PIPER_SEC:
                    _piper_voice = None
                    gc.collect()
                    print("[IDLE] Unloaded Piper voice to free RAM", file=sys.stderr, flush=True)

@app.on_event("startup")
async def startup_idle_reaper():
    asyncio.create_task(_idle_reaper())

# ---------- Scheduler: live > prefetch, single-flight, session epochs ----------
_slots = {"total": 0, "prefetch": 0}
_cond: Optional[asyncio.Condition] = None
_inflight: dict[tuple, asyncio.Future] = {}
_epochs: dict[str, int] = {}
_prefetch_queued = 0

async def _synthesize(key, text: str, speed: float, prefetch=False, session_id=None, epoch=None) -> bytes:
    global _cond
    if (hit := _cache_get(key)) is not None: return hit
    with _cache_lock:
        fut = _inflight.get(key)
        owner = fut is None
        if owner:
            fut = _inflight[key] = asyncio.get_running_loop().create_future()
            fut.add_done_callback(lambda f: f.exception() if not f.cancelled() else None)
    if not owner: return await asyncio.shield(fut)
    _cond = _cond or asyncio.Condition()
    acquired = False
    try:
        async with _cond:
            while True:
                if prefetch and session_id and epoch is not None and epoch < _epochs.get(session_id, 0):
                    raise asyncio.CancelledError("Stale epoch")
                if _slots["total"] < MAX_TTS_SLOTS and (not prefetch or _slots["prefetch"] < MAX_PREFETCH_SLOTS):
                    _slots["total"] += 1; _slots["prefetch"] += prefetch; acquired = True; break
                await _cond.wait()
        t0 = time.perf_counter()
        try: data = await asyncio.get_running_loop().run_in_executor(_piper_pool, _synthesize_piper, text, speed)
        except Exception as e: raise HTTPException(500, f"Piper TTS error: {e}")
        print(f"[PIPER] {VOICE_ID}: {len(text)} chars in {int((time.perf_counter() - t0) * 1000)}ms", file=sys.stderr, flush=True)
        _cache_put(key, data)
        fut.set_result(data)
        return data
    except BaseException as e:
        if not fut.done(): fut.set_exception(e) if not isinstance(e, asyncio.CancelledError) else fut.cancel()
        raise
    finally:
        with _cache_lock:
            if _inflight.get(key) is fut: del _inflight[key]
        if acquired:
            async with _cond:
                _slots["total"] = max(0, _slots["total"] - 1)
                _slots["prefetch"] = max(0, _slots["prefetch"] - prefetch)
                _cond.notify_all()

# ---------- API ----------
class SpeechRequest(BaseModel):
    input: str; voice: str = VOICE_ID; speed: float = 1.0; model: str = "tts-1"
    response_format: str = "wav"; text_version: str = "v1"

class PrefetchRequest(BaseModel):
    inputs: list[str]; voice: str = VOICE_ID; speed: float = 1.0; text_version: str = "v1"
    session_id: Optional[str] = None; epoch: Optional[int] = None

class EpochRequest(BaseModel):
    session_id: str; epoch: int

_INVISIBLE = re.compile(r"[\u200b-\u200f\u2028-\u202f\ufeff\u2060-\u206f\ufff0-\uffff]|[\U00010000-\U0010ffff]|[\ud800-\udbff][\udc00-\udfff]")
def _clean(raw: str) -> str:
    t = " ".join(_INVISIBLE.sub("", "".join(c for c in (raw or "") if c in "\t\n\r" or not (ord(c) < 32 or 127 <= ord(c) <= 159))).split())
    return t if any(c.isalnum() for c in t) else ""

def _params(speed: float):
    s = min(2.0, max(0.5, speed)) if math.isfinite(speed) else 1.0
    return s, f"{int(round((s - 1.0) * 100)):+d}%"

@app.get("/health")
def health():
    return {"status": "ok", "model": MODEL_ID, "engine": "pytorch", "piper_ready": _piper_voice is not None or PIPER_MODEL.exists(),
            "pinned_extension_id": PINNED_EXTENSION_ID, "ram_cache_bytes": _cache_bytes,
            "flags": {"strict_security": FLAG_STRICT_SECURITY, "priority_scheduler": True, "disk_cache": FLAG_DISK_CACHE}}

@app.get("/models")
@app.get("/v1/models")
def list_models():
    return {"object": "list", "data": [{"id": MODEL_ID, "object": "model", "created": 1700000000, "owned_by": "local"}]}

@app.get("/voices")
@app.get("/v1/audio/voices")
def list_voices():
    return {"voices": [{"id": VOICE_ID, "name": "Piper Ngọc Huyền (Offline mượt — Nữ đọc truyện)", "lang": "vi-VN", "gender": "Female"}]}

@app.post("/v1/audio/warmup-piper")
async def warmup_piper():
    t0 = time.perf_counter()
    await asyncio.get_running_loop().run_in_executor(_piper_pool, _synthesize_piper, "Khởi động", 1.0)
    return {"status": "ok", "warmup_ms": int((time.perf_counter() - t0) * 1000), "rate": 22050}

@app.post("/v1/audio/speech")
async def audio_speech(p: SpeechRequest):
    t0, text = time.perf_counter(), _clean(p.input)
    if not text: return Response(status_code=204)
    speed, rate = _params(p.speed)
    key = (VOICE_ID, rate, p.text_version or "v1", text)
    info = dict(stage="tts", voice=VOICE_ID, text_hash=hashlib.sha256(text.encode()).hexdigest()[:12], char_len=len(text))
    ms = lambda: round((time.perf_counter() - t0) * 1000, 2)
    if (hit := _cache_get(key)) is not None:
        _log_perf(**info, tts_ms=ms(), bytes=len(hit), cache_hit=True, status=200)
        return Response(content=hit, media_type="audio/wav")
    try: data = await _synthesize(key, text, speed)
    except HTTPException as e:
        _log_perf(**info, tts_ms=ms(), bytes=0, cache_hit=False, status=e.status_code, error_type=str(e.detail)[:120]); raise
    _log_perf(**info, tts_ms=ms(), bytes=len(data), cache_hit=False, status=200)
    return Response(content=data, media_type="audio/wav")

@app.post("/v1/audio/epoch")
def update_epoch(p: EpochRequest):
    if not p.session_id: raise HTTPException(400, "session_id is required")
    _epochs[p.session_id] = max(_epochs.get(p.session_id, 0), p.epoch)
    return {"session_id": p.session_id, "epoch": _epochs[p.session_id]}

@app.post("/v1/audio/prefetch")
async def audio_prefetch(p: PrefetchRequest):
    global _prefetch_queued
    if _prefetch_queued >= MAX_PREFETCH_QUEUE: raise HTTPException(429, "Prefetch queue limit exceeded (MAX=50)")
    speed, rate = _params(p.speed)
    ver, queue, cached, seen = p.text_version or "v1", [], 0, set()
    for raw in p.inputs[:MAX_PREFETCH_QUEUE]:
        text = _clean(raw)
        if not text or text in seen: continue
        seen.add(text)
        if _cache_get((VOICE_ID, rate, ver, text)) is not None: cached += 1
        else: queue.append(text)
    if queue:
        if _prefetch_queued + len(queue) > MAX_PREFETCH_QUEUE: raise HTTPException(429, "Prefetch queue limit exceeded")
        _prefetch_queued += len(queue)
        async def worker():
            global _prefetch_queued
            try:
                for text in queue:
                    try: await _synthesize((VOICE_ID, rate, ver, text), text, speed, True, p.session_id, p.epoch)
                    except asyncio.CancelledError: break
                    except Exception: pass
                    await asyncio.sleep(0.01)
            finally: _prefetch_queued = max(0, _prefetch_queued - len(queue))
        asyncio.create_task(worker())
    return {"queued": len(queue), "cached": cached}

@app.delete("/v1/audio/cache")
def clear_audio_cache():
    global _cache_bytes
    with _cache_lock: ram, _cache_bytes = _cache_bytes, 0; tts_cache.clear()
    disk = 0
    if FLAG_DISK_CACHE and DISK_DIR.exists():
        with _disk_lock:
            for f in DISK_DIR.glob("*.mp3"):
                try: disk += f.stat().st_size; f.unlink()
                except OSError: pass
    return {"status": "ok", "cleared_ram_bytes": ram, "cleared_disk_bytes": disk}

_HAS_CJK = re.compile(r"[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]")
_CJK_RUN = re.compile(r"[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff]+")
_HAS_VI_DIACRITIC = re.compile(r"[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]", re.IGNORECASE)

@app.post("/chat/completions")
@app.post("/v1/chat/completions")
def chat_completions(payload: dict):
    msgs = payload.get("messages")
    if not isinstance(msgs, list): raise HTTPException(400, "messages must be an array.")
    users = [m for m in msgs if isinstance(m, dict) and m.get("role") == "user"]
    if not users: raise HTTPException(400, "A user message is required.")
    c = users[-1].get("content")
    if isinstance(c, list): c = "\n".join(x["text"] for x in c if isinstance(x, dict) and isinstance(x.get("text"), str))
    elif not isinstance(c, str): raise HTTPException(400, "User message content must be text.")
    lines = c.split("\n")
    mixed = [bool(l.strip() and _HAS_CJK.search(l) and _HAS_VI_DIACRITIC.search(l)) for l in lines]
    groups = [_CJK_RUN.findall(l) if is_mix else (_split_long_line(l) if (l.strip() and _HAS_CJK.search(l)) else []) for l, is_mix in zip(lines, mixed)]
    segs = [s for g in groups for s in g]
    t0 = time.perf_counter()
    trans = _translate_segments(segs)
    print(f"[TRANSLATE] {len(segs)} segments in {int((time.perf_counter() - t0) * 1000)}ms", file=sys.stderr, flush=True)
    if len(trans) != len(segs): raise HTTPException(500, "Model returned unexpected number of translations.")
    out, cur = [], 0
    for line, g, is_mix in zip(lines, groups, mixed):
        if is_mix:
            it = iter(trans[cur:cur + len(g)])
            out.append(_CJK_RUN.sub(lambda _: next(it, ""), line))
        else:
            out.append("".join(trans[cur:cur + len(g)]) if g else line)
        cur += len(g)
    cid, created = f"chatcmpl-{uuid.uuid4().hex}", int(time.time())
    base = {"id": cid, "created": created, "model": MODEL_ID}
    if payload.get("stream"):
        async def events():
            for line in out:
                yield "data: " + json.dumps({**base, "object": "chat.completion.chunk", "choices": [{"index": 0, "delta": {"content": line + "\n"}, "finish_reason": None}]}, ensure_ascii=False) + "\n\n"
            yield "data: " + json.dumps({**base, "object": "chat.completion.chunk", "choices": [{"index": 0, "delta": {}, "finish_reason": "stop"}]}) + "\n\ndata: [DONE]\n\n"
        return StreamingResponse(events(), media_type="text/event-stream")
    return {**base, "object": "chat.completion", "choices": [{"index": 0, "message": {"role": "assistant", "content": "\n".join(out)}, "finish_reason": "stop"}]}
