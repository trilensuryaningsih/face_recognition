"""
Konfigurasi face-service.
Semua nilai dibaca dari environment variables (atau .env).
Tidak ada nilai hardcoded di sini selain default fallback.
"""
import os
from pathlib import Path
from dotenv import load_dotenv

# Muat .env jika ada (opsional — di production gunakan env vars langsung)
load_dotenv()

# ── Path model ────────────────────────────────────────────────────────────────
MODEL_DIR = Path(os.getenv("MODEL_DIR", "model_output"))

# ── Parameter recognition ─────────────────────────────────────────────────────
# Cosine similarity minimum agar wajah dianggap dikenali (0.0 – 1.0)
RECOG_THRESH: float = float(os.getenv("RECOG_THRESH", "0.50"))

# Ukuran wajah minimum dalam piksel
FACE_MIN_SIZE: int = int(os.getenv("FACE_MIN_SIZE", "40"))

# Confidence minimum MTCNN face detection
DET_CONF_MIN: float = float(os.getenv("DET_CONF_MIN", "0.80"))

# Threshold tiga tahap MTCNN (P-Net, R-Net, O-Net) — tidak perlu diubah
MTCNN_THRESHOLDS: list[float] = [0.6, 0.7, 0.7]

# ── Service ───────────────────────────────────────────────────────────────────
SERVICE_PORT: int = int(os.getenv("FACE_SERVICE_PORT", "8000"))

# Secret header untuk autentikasi internal Express ↔ face-service
API_SECRET: str = os.getenv("FACE_SERVICE_SECRET", "change-me-in-production")
