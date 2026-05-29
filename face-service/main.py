"""
Face Service — FastAPI entry point.

Endpoint:
    GET  /health      → cek status service & model
    POST /recognize   → kenali wajah dari gambar upload

Hanya boleh dipanggil oleh Express backend (internal).
Autentikasi menggunakan header X-Internal-Secret.

Jalankan:
    python main.py
    atau
    uvicorn main:app --host 0.0.0.0 --port 8000
"""
import io
import logging

import uvicorn
from fastapi import Depends, FastAPI, File, Header, HTTPException, UploadFile
from PIL import Image

from config import API_SECRET, SERVICE_PORT, RECOG_THRESH
from recognizer import recognizer
from schemas import HealthResponse, RecognizeResponse

# ── Logging ───────────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("face-service")

# ── App ───────────────────────────────────────────────────────────────────────
app = FastAPI(
    title="HMSI Face Service",
    description=(
        "Internal microservice untuk face recognition berbasis "
        "MTCNN + FaceNet + Cosine Similarity. "
        "Dipanggil oleh Express backend, bukan frontend langsung."
    ),
    version="1.0.0",
    docs_url="/docs",
    redoc_url=None,
)


# ── Dependency: verifikasi secret internal ────────────────────────────────────

async def verify_internal_secret(
    x_internal_secret: str = Header(
        default=None,
        description="Secret header untuk autentikasi internal Express ↔ face-service",
    )
) -> None:
    """
    Pastikan request berasal dari Express backend.
    Jika secret salah atau tidak ada → 403 Forbidden.
    """
    if x_internal_secret != API_SECRET:
        logger.warning("Akses ditolak — secret tidak valid")
        raise HTTPException(status_code=403, detail="Forbidden: invalid internal secret")


# ── Endpoints ─────────────────────────────────────────────────────────────────

@app.get(
    "/health",
    response_model=HealthResponse,
    summary="Health check",
    description="Cek apakah service dan model berjalan dengan benar.",
    tags=["Monitoring"],
)
def health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        model_loaded=True,
        num_classes=recognizer.num_classes,
        device=recognizer.device,
        recog_thresh=RECOG_THRESH,
    )


@app.post(
    "/recognize",
    response_model=RecognizeResponse,
    summary="Kenali wajah dari gambar",
    description=(
        "Terima upload gambar, deteksi wajah dengan MTCNN, "
        "ekstrak embedding FaceNet, lalu bandingkan cosine similarity "
        "dengan database. Return class_name jika similarity >= threshold."
    ),
    tags=["Recognition"],
)
async def recognize(
    file: UploadFile = File(..., description="Gambar selfie (jpg/png/webp, max 10MB)"),
    _: None = Depends(verify_internal_secret),
) -> RecognizeResponse:
    # ── Validasi ukuran file ──────────────────────────────────────────────────
    content = await file.read()
    if len(content) > 10 * 1024 * 1024:  # 10 MB
        raise HTTPException(status_code=413, detail="File terlalu besar (max 10MB)")

    # ── Validasi format gambar ────────────────────────────────────────────────
    try:
        img = Image.open(io.BytesIO(content)).convert("RGB")
    except Exception:
        raise HTTPException(
            status_code=400,
            detail="File bukan gambar valid. Format yang didukung: jpg, png, webp",
        )

    # ── Inferensi ─────────────────────────────────────────────────────────────
    logger.info(
        "Recognize request — file=%s size=%dx%d",
        file.filename,
        img.width,
        img.height,
    )

    result = recognizer.recognize(img)

    logger.info(
        "Hasil: dikenali=%s class=%s similarity=%.4f det_conf=%.4f",
        result["dikenali"],
        result["class_name"],
        result["similarity"],
        result["det_confidence"],
    )

    return RecognizeResponse(**result)


# ── Entry point ───────────────────────────────────────────────────────────────

if __name__ == "__main__":
    logger.info("Memulai face-service di port %d ...", SERVICE_PORT)
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=SERVICE_PORT,
        reload=False,          # jangan reload di production
        log_level="info",
    )
