"""
Core recognition engine — MTCNN + FaceNet + Cosine Similarity.

Pipeline:
    PIL Image
        → MTCNN (face detection + crop 160×160)
        → FaceNet InceptionResnetV1 (512-dim embedding)
        → L2 normalize
        → Cosine similarity vs embeddings_db.npy
        → nama / "Unknown"

Tidak ada SVM, tidak ada sklearn.
Model dimuat satu kali saat startup (singleton).
"""
import json
import logging
from pathlib import Path

import numpy as np
import torch
from facenet_pytorch import MTCNN, InceptionResnetV1
from PIL import Image

from config import (
    MODEL_DIR,
    RECOG_THRESH,
    FACE_MIN_SIZE,
    MTCNN_THRESHOLDS,
    DET_CONF_MIN,
)

logger = logging.getLogger(__name__)


class FaceRecognizer:
    """
    Singleton yang memuat semua model dan database embedding ke memori.
    Dipanggil melalui modul-level instance `recognizer` di bawah.
    """

    def __init__(self) -> None:
        self.device = "cuda" if torch.cuda.is_available() else "cpu"
        logger.info("Device: %s", self.device)

        self._load_database()
        self._load_models()

        logger.info(
            "FaceRecognizer siap — %d embedding, %d kelas, threshold=%.2f",
            len(self.db_labels),
            self.num_classes,
            RECOG_THRESH,
        )

    # ── Internal loaders ─────────────────────────────────────────────────────

    def _load_database(self) -> None:
        """Muat embeddings_db.npy, embeddings_labels.npy, dan label_map.json."""
        db_path     = MODEL_DIR / "embeddings_db.npy"
        labels_path = MODEL_DIR / "embeddings_labels.npy"
        map_path    = MODEL_DIR / "label_map.json"

        for p in (db_path, labels_path, map_path):
            if not p.exists():
                raise FileNotFoundError(
                    f"File model tidak ditemukan: {p}. "
                    "Pastikan MODEL_DIR sudah benar di .env"
                )

        # (N, 512) — sudah L2-normalized saat training
        self.db_embeddings: np.ndarray = np.load(db_path).astype(np.float32)
        # (N,) — indeks kelas untuk setiap baris di db_embeddings
        self.db_labels: np.ndarray = np.load(labels_path)

        with open(map_path, encoding="utf-8") as f:
            lm = json.load(f)

        self.idx_to_class: dict[int, str] = {
            int(k): v for k, v in lm["idx_to_class"].items()
        }
        self.num_classes: int = int(lm["num_classes"])

        logger.info(
            "Database dimuat: %d embedding, %d kelas",
            len(self.db_labels),
            self.num_classes,
        )

    def _load_models(self) -> None:
        """Inisialisasi MTCNN dan FaceNet, frozen weights."""
        self.mtcnn = MTCNN(
            image_size=160,
            keep_all=True,
            min_face_size=FACE_MIN_SIZE,
            thresholds=MTCNN_THRESHOLDS,
            post_process=True,   # output dalam rentang [-1, 1]
            device=self.device,
        )

        self.facenet = (
            InceptionResnetV1(pretrained="vggface2").eval().to(self.device)
        )
        # Bekukan semua parameter — hanya dipakai sebagai feature extractor
        for param in self.facenet.parameters():
            param.requires_grad = False

        logger.info("MTCNN dan FaceNet dimuat (device=%s)", self.device)

    # ── Public API ────────────────────────────────────────────────────────────

    def recognize(self, img_pil: Image.Image) -> dict:
        """
        Kenali wajah pada gambar PIL.

        Returns:
            dict dengan keys:
                sukses          (bool)
                dikenali        (bool)
                class_name      (str | None)
                similarity      (float)
                det_confidence  (float)
                pesan           (str)
        """
        # ── Tahap 1: Deteksi wajah ──────────────────────────────────────────
        try:
            boxes, probs, _ = self.mtcnn.detect(img_pil, landmarks=True)
        except Exception as exc:
            logger.warning("MTCNN detect error: %s", exc)
            return self._result(False, None, 0.0, 0.0, f"Error deteksi wajah: {exc}")

        if boxes is None or len(boxes) == 0:
            return self._result(
                False, None, 0.0, 0.0,
                "Tidak ada wajah terdeteksi dalam gambar"
            )

        # Ambil wajah dengan detection confidence tertinggi
        best_idx  = int(np.argmax(probs))
        det_conf  = float(probs[best_idx])

        if det_conf < DET_CONF_MIN:
            return self._result(
                False, None, 0.0, det_conf,
                f"Kualitas deteksi wajah rendah (conf={det_conf:.2f} < min={DET_CONF_MIN:.2f}). "
                "Coba pastikan pencahayaan cukup dan wajah menghadap kamera."
            )

        # ── Tahap 2: Ekstraksi embedding ────────────────────────────────────
        try:
            faces = self.mtcnn(img_pil)   # tensor (N, 3, 160, 160) atau None
        except Exception as exc:
            logger.warning("MTCNN crop error: %s", exc)
            return self._result(False, None, 0.0, det_conf, f"Error crop wajah: {exc}")

        if faces is None:
            return self._result(
                False, None, 0.0, det_conf,
                "Gagal mengekstrak tensor wajah dari gambar"
            )

        # Pastikan dimensi benar meskipun hanya ada 1 wajah
        if faces.ndim == 3:
            faces = faces.unsqueeze(0)

        # Gunakan wajah dengan det confidence tertinggi
        face_idx = min(best_idx, faces.shape[0] - 1)
        face_t   = faces[face_idx].unsqueeze(0).to(self.device)   # (1, 3, 160, 160)

        with torch.no_grad():
            emb = self.facenet(face_t).cpu().numpy()[0]   # (512,)

        # L2 normalisasi — agar dot product == cosine similarity
        norm = np.linalg.norm(emb)
        if norm < 1e-8:
            return self._result(
                False, None, 0.0, det_conf,
                "Embedding wajah tidak valid (norm mendekati 0)"
            )
        emb = emb / norm

        # ── Tahap 3: Cosine similarity vs database ───────────────────────────
        # db_embeddings sudah L2-normalized → cosine sim = dot product
        sims: np.ndarray = self.db_embeddings @ emb   # shape: (N,)

        # Agregasi per kelas: ambil MAX similarity
        class_max_sim: dict[int, float] = {}
        for sim_val, lbl in zip(sims, self.db_labels):
            cls_idx = int(lbl)
            if cls_idx not in class_max_sim or sim_val > class_max_sim[cls_idx]:
                class_max_sim[cls_idx] = float(sim_val)

        best_cls_idx, best_sim = max(class_max_sim.items(), key=lambda x: x[1])

        # ── Tahap 4: Keputusan ───────────────────────────────────────────────
        if best_sim >= RECOG_THRESH:
            class_name = self.idx_to_class[best_cls_idx]
            return self._result(
                True, class_name, best_sim, det_conf,
                f"Wajah dikenali sebagai '{class_name}' (similarity={best_sim:.4f})"
            )
        else:
            return self._result(
                False, None, best_sim, det_conf,
                f"Wajah tidak dikenali "
                f"(similarity={best_sim:.4f} < threshold={RECOG_THRESH:.2f}). "
                "Pastikan wajah menghadap kamera dan pencahayaan cukup."
            )

    # ── Helper ────────────────────────────────────────────────────────────────

    @staticmethod
    def _result(
        dikenali: bool,
        class_name,
        similarity: float,
        det_confidence: float,
        pesan: str,
    ) -> dict:
        return {
            "sukses": True,
            "dikenali": dikenali,
            "class_name": class_name,
            "similarity": round(float(similarity), 4),
            "det_confidence": round(float(det_confidence), 4),
            "pesan": pesan,
        }


# ── Singleton ─────────────────────────────────────────────────────────────────
# Dimuat sekali saat modul di-import oleh FastAPI startup.
# Semua request menggunakan instance yang sama (model sudah di memori).
recognizer = FaceRecognizer()
