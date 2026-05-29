"""
Pydantic schemas untuk request/response face-service.
"""
from pydantic import BaseModel
from typing import Optional


class RecognizeResponse(BaseModel):
    """
    Response dari endpoint POST /recognize.

    Fields:
        sukses       : True jika proses berjalan tanpa error teknis.
        dikenali     : True jika wajah ditemukan DAN similarity >= threshold.
        class_name   : Nama identitas dari label_map (misal "abrar").
                       None jika tidak dikenali.
        similarity   : Nilai cosine similarity tertinggi (0.0 – 1.0).
        det_confidence: Confidence MTCNN face detection (0.0 – 1.0).
        pesan        : Pesan deskriptif untuk logging / tampilan UI.
    """
    sukses: bool
    dikenali: bool
    class_name: Optional[str] = None
    similarity: float
    det_confidence: float
    pesan: str


class HealthResponse(BaseModel):
    """Response dari endpoint GET /health."""
    status: str
    model_loaded: bool
    num_classes: int
    device: str
    recog_thresh: float
