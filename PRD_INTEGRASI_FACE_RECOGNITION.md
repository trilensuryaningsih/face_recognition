# PRD — Integrasi Face Recognition ke Sistem Absensi HMSI-RTK

**Versi:** 1.0.0  
**Tanggal:** 2025  
**Status:** Ready to Implement  
**Author:** AI-generated berdasarkan audit kode aktual  

---

## Daftar Isi

1. [Ringkasan Eksekutif](#1-ringkasan-eksekutif)
2. [Audit Sistem yang Sudah Ada](#2-audit-sistem-yang-sudah-ada)
3. [Audit Model Face Recognition](#3-audit-model-face-recognition)
4. [Keputusan Arsitektur](#4-keputusan-arsitektur)
5. [Perubahan Struktur Folder](#5-perubahan-struktur-folder)
6. [Perubahan Database](#6-perubahan-database)
7. [Python Microservice (face-service)](#7-python-microservice-face-service)
8. [Perubahan Express Backend](#8-perubahan-express-backend)
9. [Perubahan Frontend (Next.js)](#9-perubahan-frontend-nextjs)
10. [Alur Lengkap End-to-End](#10-alur-lengkap-end-to-end)
11. [Kontrak API (JSON Shapes)](#11-kontrak-api-json-shapes)
12. [Konfigurasi & Environment Variables](#12-konfigurasi--environment-variables)
13. [Pertimbangan Keamanan](#13-pertimbangan-keamanan)
14. [Penanganan Akurasi & Edge Case](#14-penanganan-akurasi--edge-case)
15. [Urutan Implementasi](#15-urutan-implementasi)
16. [Kriteria Keberhasilan](#16-kriteria-keberhasilan)
17. [Risiko & Mitigasi](#17-risiko--mitigasi)

---

## 1. Ringkasan Eksekutif

### Problem
Sistem absensi HMSI-RTK saat ini memiliki dua mekanisme absensi: **QR Code scan** dan **foto selfie**. Foto selfie tidak diverifikasi secara otomatis — siapapun bisa upload foto apapun. Face recognition akan menambahkan lapisan verifikasi otomatis: sistem akan memastikan wajah di foto selfie benar-benar milik anggota yang sedang login.

### Solusi
Menambahkan **Python microservice terpisah** yang memuat model MTCNN + FaceNet + Cosine Similarity, lalu dipanggil oleh **Express backend** sebagai satu langkah verifikasi tambahan dalam alur absensi selfie yang sudah ada. **Tidak ada tabel absensi yang dihapus atau diubah strukturnya secara destruktif.**

### Scope
- ✅ Absensi **Rapat** dengan face recognition
- ✅ Absensi **Piket** dengan face recognition  
- ✅ Absensi **Kegiatan** dengan face recognition
- ✅ Enrollment wajah anggota oleh Admin
- ❌ Liveness detection (anti-spoofing foto) — tidak diimplementasikan di fase ini
- ❌ Fine-tune model — model yang sudah ada digunakan langsung

---

## 2. Audit Sistem yang Sudah Ada

### 2.1 Backend (`hmsi-rtk/backend/`)

**Stack:** Node.js 18, Express 4.18, Sequelize 6, MySQL2, Multer 2, JWT

**Endpoints yang relevan (dari `routes/index.js`):**

| Endpoint | Method | Controller | Keterangan |
|----------|--------|------------|------------|
| `/api/kehadiran/selfie` | POST | `kehadiranController.absenSelfie` | Selfie rapat (existing) |
| `/api/piket/absen-selfie` | POST | `piketController.absenSelfie` | Selfie piket (existing) |
| `/api/kehadiran-kegiatan/selfie` | POST | `kegiatanController.absenSelfie` | Selfie kegiatan (existing) |
| `/api/pengguna/:id` | PUT | `penggunaController.updatePengguna` | Update data pengguna |

**Models yang ada:**
- `Pengguna` — kolom relevan: `id`, `nama_lengkap`, `nama_panggilan`, `nim`, `peran`, `aktif`
- `Kehadiran` — kolom: `id`, `rapat_id`, `pengguna_id`, `waktu_scan`, `foto_selfie`
- `KehadiranPiket` — kolom: `id`, `jadwal_piket_id`, `tanggal`, `waktu_scan`
- `KehadiranKegiatan` — (referensi dari model index)

**Cara multer menyimpan file selfie:**
```
uploads/kehadiran/rapat/YYYY/MM/rapat-selfie-{timestamp}-{random}.jpg
uploads/kehadiran/piket/...  (dari piketController)
```

**Pola response sukses:**
```json
{ "sukses": true, "pesan": "...", "data": { ... } }
```

**Pola response error:**
```json
{ "sukses": false, "pesan": "..." }
```

### 2.2 Frontend (`hmsi-rtk/frontend/`)

**Stack:** Next.js 14.1, React 18, TypeScript, framer-motion

**File scan utama:** `src/app/anggota/scan/page.tsx`  
- Mendukung 3 mode: `'rapat' | 'kegiatan' | 'piket'`
- Sudah ada state management untuk selfie preview (`SelfiePreview`)
- Upload menggunakan `FormData` ke API

### 2.3 Masalah pada Evaluation Report

> ⚠️ **PENTING — WAJIB DIBACA SEBELUM IMPLEMENTASI**

File `model_output/evaluation_report.json` menunjukkan:
```json
{
  "top1_accuracy": 0.0,
  "top5_accuracy": 0.9947
}
```

Sedangkan `model_config.json` menunjukkan:
```json
{
  "top1_accuracy_embedding_val": 1.0,
  "top5_accuracy_embedding_val": 1.0
}
```

**Penjelasan:** `evaluation_report.json` menggunakan **SVM classifier** (`facenet_classifier.pkl`) yang mengalami bug label mismatch (top1=0% tidak mungkin terjadi secara natural). `model_config.json` menggunakan **cosine similarity langsung dari embeddings_db.npy** yang menghasilkan akurasi 100% pada val set.

**Keputusan:** Implementasi harus menggunakan **cosine similarity dari `embeddings_db.npy`**, BUKAN `facenet_classifier.pkl`. Ini sama persis dengan yang dilakukan `realtime_recognition.py`.

---

## 3. Audit Model Face Recognition

### 3.1 Artefak Model

Semua file berada di `model-face-recognation/model_output/`:

| File | Deskripsi | Digunakan? |
|------|-----------|------------|
| `embeddings_db.npy` | Matrix (N×512) embedding wajah, L2-normalized | ✅ **WAJIB** |
| `embeddings_labels.npy` | Array (N,) indeks class untuk setiap embedding | ✅ **WAJIB** |
| `label_map.json` | Mapping idx_to_class, class_to_idx, class_names | ✅ **WAJIB** |
| `model_config.json` | Konfigurasi: threshold, face_min_size, dll | ✅ **WAJIB** |
| `facenet_classifier.pkl` | SVM classifier — JANGAN digunakan di produksi | ❌ Skip |
| `label_encoder.pkl` | Label encoder untuk SVM | ❌ Skip |

### 3.2 Parameter Model (dari `model_config.json` + `realtime_recognition.py`)

```python
RECOG_THRESH     = 0.50   # Cosine similarity minimum (GUNAKAN INI, bukan 0.6 di model_config)
FACE_MIN_SIZE    = 40     # Piksel minimum ukuran wajah
MTCNN_THRESHOLDS = [0.6, 0.7, 0.7]  # P-Net, R-Net, O-Net
DET_CONF_MIN     = 0.80   # Minimum detection confidence MTCNN
NUM_CLASSES      = 87     # Jumlah identitas (bukan 86!)
EMBEDDING_DIM    = 512
```

### 3.3 Class Names vs Pengguna.id

`label_map.json` menyimpan nama panggilan (lowercase) seperti `"abrar"`, `"adin"`, `"adinda najwa"`, dll. Ini **TIDAK sama** dengan `Pengguna.id` (integer) di database.

**Masalah:** Class index 0 = `"abrar"`, tapi siapa `Pengguna.id` untuk abrar?

**Solusi:** Buat tabel enrollment baru `wajah_enrollment` yang memetakan `class_name` (dari label_map) ke `pengguna_id`. Admin yang menghubungkan mapping ini melalui UI.

### 3.4 Cara Kerja Cosine Recognition

```python
# Semua embedding sudah L2-normalized → cosine sim = dot product
sims = DB_EMBEDDINGS @ query_emb   # shape: (N,)

# Agregasi per class: ambil MAX similarity
class_max_sim = {}
for sim, lbl in zip(sims, DB_LABELS):
    cls_idx = int(lbl)
    if cls_idx not in class_max_sim or sim > class_max_sim[cls_idx]:
        class_max_sim[cls_idx] = float(sim)

# Ambil kelas terbaik
best_idx, best_sim = max(class_max_sim.items(), key=lambda x: x[1])
name = IDX_TO_CLASS[best_idx] if best_sim >= RECOG_THRESH else "Unknown"
```

---

## 4. Keputusan Arsitektur

### 4.1 Mengapa Python Microservice?

Express.js tidak bisa menjalankan model PyTorch secara native. Opsi yang ada:

| Opsi | Pro | Kontra | Dipilih? |
|------|-----|--------|----------|
| Python microservice (FastAPI) | Model berjalan native, performa optimal, isolasi | 1 proses ekstra | ✅ **YA** |
| ONNX + onnxruntime di Node.js | 1 proses, tidak perlu Python | Konversi model kompleks, MTCNN susah di-ONNX | ❌ |
| Spawn child process Python dari Express | Sederhana | Overhead per-request sangat tinggi | ❌ |

### 4.2 Topologi Akhir

```
┌─────────────────┐     HTTP REST      ┌──────────────────────┐
│  Next.js 14     │ ──────────────────► │  Express.js :5000    │
│  :3000          │ ◄────────────────── │                      │
└─────────────────┘                    │  (JWT auth tetap di   │
                                       │   Express)            │
                                       │        │              │
                                       │        │ HTTP internal │
                                       │        ▼              │
                                       │  ┌─────────────────┐  │
                                       │  │ FastAPI :8000   │  │
                                       │  │ (face-service)  │  │
                                       │  │                 │  │
                                       │  │ MTCNN+FaceNet   │  │
                                       │  │ Cosine Sim      │  │
                                       │  └─────────────────┘  │
                                       └──────────────────────┘
                                                 │
                                           MySQL Database
```

**Penting:** Frontend TIDAK pernah memanggil face-service langsung. Semua melalui Express.

### 4.3 Lokasi face-service

Buat folder baru: `hmsi-rtk/face-service/` (satu level dengan `backend/` dan `frontend/`)

---

## 5. Perubahan Struktur Folder

### 5.1 Folder Baru: `face-service/`

```
hmsi-rtk/
├── backend/
├── frontend/
├── model-face-recognation/
└── face-service/              ← BARU
    ├── main.py                ← Entry point FastAPI
    ├── recognizer.py          ← Logic MTCNN + FaceNet + Cosine
    ├── schemas.py             ← Pydantic schemas
    ├── config.py              ← Konfigurasi & env vars
    ├── requirements.txt       ← Dependencies Python
    ├── .env.example           ← Template env
    └── model_output/          ← Symlink atau copy dari model-face-recognation/model_output/
        ├── embeddings_db.npy
        ├── embeddings_labels.npy
        ├── label_map.json
        └── model_config.json
```

### 5.2 Perubahan di `backend/`

```
backend/
├── controllers/
│   ├── kehadiranController.js      ← MODIFIKASI (tambah face verify)
│   ├── piketController.js          ← MODIFIKASI (tambah face verify)
│   ├── kegiatanController.js       ← MODIFIKASI (tambah face verify)
│   ├── penggunaController.js       ← MODIFIKASI (tambah endpoint enrollment)
│   └── faceEnrollmentController.js ← BARU
├── models/
│   ├── WajahEnrollment.js          ← BARU (tabel baru)
│   └── index.js                    ← MODIFIKASI (tambah model baru)
├── routes/
│   └── index.js                    ← MODIFIKASI (tambah routes enrollment)
├── services/
│   └── faceService.js              ← BARU (HTTP client ke face-service)
└── ...
```

### 5.3 Perubahan di `frontend/src/`

```
frontend/src/
├── app/
│   ├── anggota/
│   │   └── scan/
│   │       └── page.tsx             ← MODIFIKASI (mode face recognition)
│   └── admin/
│       └── pengguna/                ← (folder sudah ada atau buat baru)
│           └── enrollment/
│               └── page.tsx         ← BARU (UI enrollment)
└── components/
    └── FaceCapture/
        ├── FaceCapture.tsx          ← BARU (webcam component)
        └── FaceCapture.module.css   ← BARU
```

---

## 6. Perubahan Database

### 6.1 Tabel Baru: `wajah_enrollment`

**Tujuan:** Memetakan `class_name` dari model (contoh: `"abrar"`) ke `pengguna_id` di database.

```sql
CREATE TABLE wajah_enrollment (
    id              INT AUTO_INCREMENT PRIMARY KEY,
    pengguna_id     INT NOT NULL UNIQUE,
    class_name      VARCHAR(100) NOT NULL UNIQUE,
    terdaftar_pada  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    didaftarkan_oleh INT NOT NULL,
    catatan         VARCHAR(255) NULL,
    aktif           BOOLEAN NOT NULL DEFAULT TRUE,
    FOREIGN KEY (pengguna_id) REFERENCES pengguna(id) ON DELETE CASCADE,
    FOREIGN KEY (didaftarkan_oleh) REFERENCES pengguna(id),
    INDEX idx_class_name (class_name),
    INDEX idx_aktif (aktif)
);
```

**Sequelize Model** (`backend/models/WajahEnrollment.js`):

```javascript
// backend/models/WajahEnrollment.js
const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const WajahEnrollment = sequelize.define('WajahEnrollment', {
    id: { type: DataTypes.INTEGER, primaryKey: true, autoIncrement: true },
    pengguna_id: { type: DataTypes.INTEGER, allowNull: false, unique: true },
    class_name:  { type: DataTypes.STRING(100), allowNull: false, unique: true },
    terdaftar_pada: { type: DataTypes.DATE, allowNull: false, defaultValue: DataTypes.NOW },
    didaftarkan_oleh: { type: DataTypes.INTEGER, allowNull: false },
    catatan:    { type: DataTypes.STRING(255), allowNull: true },
    aktif:      { type: DataTypes.BOOLEAN, defaultValue: true }
}, {
    tableName: 'wajah_enrollment',
    timestamps: false
});

module.exports = WajahEnrollment;
```

### 6.2 Modifikasi Tabel `kehadiran` (ALTER — NON DESTRUKTIF)

Tambahkan 2 kolom baru, **keduanya nullable** agar data lama tidak rusak:

```sql
ALTER TABLE kehadiran
    ADD COLUMN metode_absensi ENUM('qr', 'selfie', 'face_recognition') NULL AFTER foto_selfie,
    ADD COLUMN face_similarity FLOAT NULL AFTER metode_absensi;
```

> Nilai `NULL` berarti absensi dilakukan dengan metode lama (sebelum fitur ini ditambahkan).

### 6.3 Modifikasi Tabel `kehadiran_piket` (ALTER — NON DESTRUKTIF)

```sql
ALTER TABLE kehadiran_piket
    ADD COLUMN foto_selfie      VARCHAR(500) NULL,
    ADD COLUMN metode_absensi   ENUM('qr', 'selfie', 'face_recognition') NULL,
    ADD COLUMN face_similarity  FLOAT NULL;
```

### 6.4 Modifikasi Tabel `kehadiran_kegiatan` (ALTER — NON DESTRUKTIF)

Cek struktur existing `kehadiran_kegiatan` terlebih dahulu sebelum ALTER. Tambahkan kolom yang sama:

```sql
ALTER TABLE kehadiran_kegiatan
    ADD COLUMN metode_absensi   ENUM('qr', 'selfie', 'face_recognition') NULL,
    ADD COLUMN face_similarity  FLOAT NULL;
```

### 6.5 Update Sequelize Models (cara non-destruktif)

Pada `Kehadiran.js`, tambahkan field baru dengan `allowNull: true`:

```javascript
// Tambahkan ke definisi Kehadiran
metode_absensi: {
    type: DataTypes.ENUM('qr', 'selfie', 'face_recognition'),
    allowNull: true,
    defaultValue: null
},
face_similarity: {
    type: DataTypes.FLOAT,
    allowNull: true,
    defaultValue: null
}
```

---

## 7. Python Microservice (face-service)

### 7.1 Dependencies (`face-service/requirements.txt`)

```
fastapi>=0.111.0
uvicorn[standard]>=0.29.0
facenet-pytorch>=2.5.3
torch>=2.0.0
torchvision>=0.15.0
numpy>=1.24.0
Pillow>=10.0.0
python-multipart>=0.0.9
```

> **Jangan tambahkan** `scikit-learn`, `opencv-python`, `matplotlib` — tidak diperlukan di service ini.

### 7.2 `face-service/config.py`

```python
import os
from pathlib import Path

MODEL_DIR          = Path(os.getenv("MODEL_DIR", "model_output"))
RECOG_THRESH       = float(os.getenv("RECOG_THRESH", "0.50"))
FACE_MIN_SIZE      = int(os.getenv("FACE_MIN_SIZE", "40"))
DET_CONF_MIN       = float(os.getenv("DET_CONF_MIN", "0.80"))
MTCNN_THRESHOLDS   = [0.6, 0.7, 0.7]
SERVICE_PORT       = int(os.getenv("FACE_SERVICE_PORT", "8000"))
API_SECRET         = os.getenv("FACE_SERVICE_SECRET", "change-me-in-production")
```

### 7.3 `face-service/schemas.py`

```python
from pydantic import BaseModel
from typing import Optional

class RecognizeResponse(BaseModel):
    sukses: bool
    dikenali: bool
    class_name: Optional[str]   # nama dari label_map, None jika Unknown
    similarity: float
    det_confidence: float
    pesan: str

class HealthResponse(BaseModel):
    status: str
    model_loaded: bool
    num_classes: int
    device: str
```

### 7.4 `face-service/recognizer.py`

```python
"""
Core recognition logic — MTCNN + FaceNet + Cosine Similarity
Dimuat SEKALI saat startup, digunakan oleh semua request.
"""
import json
import numpy as np
import torch
from facenet_pytorch import MTCNN, InceptionResnetV1
from PIL import Image
from config import (
    MODEL_DIR, RECOG_THRESH, FACE_MIN_SIZE,
    MTCNN_THRESHOLDS, DET_CONF_MIN
)

class FaceRecognizer:
    def __init__(self):
        self.device = 'cuda' if torch.cuda.is_available() else 'cpu'
        self._load_database()
        self._load_models()

    def _load_database(self):
        self.db_embeddings = np.load(MODEL_DIR / 'embeddings_db.npy')     # (N, 512)
        self.db_labels     = np.load(MODEL_DIR / 'embeddings_labels.npy') # (N,)
        with open(MODEL_DIR / 'label_map.json', encoding='utf-8') as f:
            lm = json.load(f)
        self.idx_to_class = {int(k): v for k, v in lm['idx_to_class'].items()}
        self.num_classes  = lm['num_classes']

    def _load_models(self):
        self.mtcnn = MTCNN(
            image_size=160,
            keep_all=True,
            min_face_size=FACE_MIN_SIZE,
            thresholds=MTCNN_THRESHOLDS,
            post_process=True,
            device=self.device,
        )
        self.facenet = InceptionResnetV1(pretrained='vggface2').eval().to(self.device)
        for p in self.facenet.parameters():
            p.requires_grad = False

    def recognize(self, img_pil: Image.Image) -> dict:
        """
        Menerima PIL Image, return dict hasil recognition.
        """
        boxes, probs, _ = self.mtcnn.detect(img_pil, landmarks=True)
        if boxes is None or len(boxes) == 0:
            return {
                "sukses": True,
                "dikenali": False,
                "class_name": None,
                "similarity": 0.0,
                "det_confidence": 0.0,
                "pesan": "Tidak ada wajah terdeteksi dalam gambar"
            }

        # Ambil wajah dengan confidence tertinggi
        best_idx   = int(np.argmax(probs))
        det_conf   = float(probs[best_idx])

        if det_conf < DET_CONF_MIN:
            return {
                "sukses": True,
                "dikenali": False,
                "class_name": None,
                "similarity": 0.0,
                "det_confidence": det_conf,
                "pesan": f"Kualitas deteksi wajah rendah (conf={det_conf:.2f})"
            }

        # Ekstrak face tensor
        faces = self.mtcnn(img_pil)
        if faces is None:
            return {
                "sukses": True,
                "dikenali": False,
                "class_name": None,
                "similarity": 0.0,
                "det_confidence": det_conf,
                "pesan": "Gagal mengekstrak fitur wajah"
            }
        if faces.ndim == 3:
            faces = faces.unsqueeze(0)

        face_t = faces[best_idx].unsqueeze(0).to(self.device)

        with torch.no_grad():
            emb = self.facenet(face_t).cpu().numpy()[0]

        emb = emb / (np.linalg.norm(emb) + 1e-8)  # L2 normalize

        # Cosine similarity vs database
        sims = self.db_embeddings @ emb  # (N,)

        class_max_sim = {}
        for sim, lbl in zip(sims, self.db_labels):
            cls_idx = int(lbl)
            if cls_idx not in class_max_sim or sim > class_max_sim[cls_idx]:
                class_max_sim[cls_idx] = float(sim)

        best_cls_idx, best_sim = max(class_max_sim.items(), key=lambda x: x[1])

        if best_sim >= RECOG_THRESH:
            class_name = self.idx_to_class[best_cls_idx]
            return {
                "sukses": True,
                "dikenali": True,
                "class_name": class_name,
                "similarity": round(best_sim, 4),
                "det_confidence": round(det_conf, 4),
                "pesan": f"Wajah dikenali sebagai '{class_name}'"
            }
        else:
            return {
                "sukses": True,
                "dikenali": False,
                "class_name": None,
                "similarity": round(best_sim, 4),
                "det_confidence": round(det_conf, 4),
                "pesan": f"Wajah tidak dikenali (similarity={best_sim:.3f} < threshold={RECOG_THRESH})"
            }

# Singleton — dimuat sekali saat module di-import
recognizer = FaceRecognizer()
```

### 7.5 `face-service/main.py`

```python
"""
FastAPI entry point untuk face-service.
Hanya dipanggil oleh Express backend (internal network).
"""
import io
from fastapi import FastAPI, File, UploadFile, HTTPException, Header
from PIL import Image

from config import API_SECRET, SERVICE_PORT
from recognizer import recognizer
from schemas import RecognizeResponse, HealthResponse

app = FastAPI(title="HMSI Face Service", version="1.0.0")

def _verify_secret(x_internal_secret: str = Header(None)):
    """Verifikasi bahwa request berasal dari Express backend."""
    if x_internal_secret != API_SECRET:
        raise HTTPException(status_code=403, detail="Forbidden")

@app.get("/health", response_model=HealthResponse)
def health():
    return HealthResponse(
        status="ok",
        model_loaded=True,
        num_classes=recognizer.num_classes,
        device=recognizer.device
    )

@app.post("/recognize", response_model=RecognizeResponse)
async def recognize(
    file: UploadFile = File(...),
    x_internal_secret: str = Header(None)
):
    _verify_secret(x_internal_secret)

    content = await file.read()
    if len(content) > 10 * 1024 * 1024:  # 10MB max
        raise HTTPException(status_code=413, detail="File terlalu besar")

    try:
        img = Image.open(io.BytesIO(content)).convert('RGB')
    except Exception:
        raise HTTPException(status_code=400, detail="File bukan gambar valid")

    result = recognizer.recognize(img)
    return RecognizeResponse(**result)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=SERVICE_PORT, reload=False)
```

### 7.6 Cara Menjalankan face-service

```bash
cd face-service
pip install -r requirements.txt
python main.py
# → Service berjalan di http://localhost:8000
# → Dokumentasi API di http://localhost:8000/docs
```

---

## 8. Perubahan Express Backend

### 8.1 `backend/services/faceService.js` (BARU)

```javascript
/**
 * HTTP client untuk berkomunikasi dengan Python face-service.
 * Menggunakan fetch bawaan Node.js 18+.
 */
const FACE_SERVICE_URL = process.env.FACE_SERVICE_URL || 'http://localhost:8000';
const FACE_SERVICE_SECRET = process.env.FACE_SERVICE_SECRET || 'change-me-in-production';

/**
 * @param {Buffer} imageBuffer - Buffer gambar (jpg/png)
 * @param {string} filename - Nama file asli
 * @returns {Promise<{sukses, dikenali, class_name, similarity, det_confidence, pesan}>}
 */
async function recognizeFace(imageBuffer, filename = 'selfie.jpg') {
    const formData = new FormData();
    const blob = new Blob([imageBuffer], { type: 'image/jpeg' });
    formData.append('file', blob, filename);

    const response = await fetch(`${FACE_SERVICE_URL}/recognize`, {
        method: 'POST',
        headers: {
            'x-internal-secret': FACE_SERVICE_SECRET
        },
        body: formData,
        signal: AbortSignal.timeout(15000) // 15 detik timeout
    });

    if (!response.ok) {
        const text = await response.text();
        throw new Error(`Face service error ${response.status}: ${text}`);
    }

    return response.json();
}

/**
 * Cek apakah face-service sedang berjalan.
 */
async function checkFaceServiceHealth() {
    try {
        const response = await fetch(`${FACE_SERVICE_URL}/health`, {
            headers: { 'x-internal-secret': FACE_SERVICE_SECRET },
            signal: AbortSignal.timeout(3000)
        });
        return response.ok;
    } catch {
        return false;
    }
}

module.exports = { recognizeFace, checkFaceServiceHealth };
```

### 8.2 `backend/controllers/faceEnrollmentController.js` (BARU)

```javascript
/**
 * Controller untuk manajemen enrollment wajah.
 * Hanya bisa diakses Admin.
 *
 * Enrollment = menghubungkan class_name dari model (contoh: "abrar")
 * dengan pengguna_id di database.
 *
 * TIDAK ada upload foto baru ke model — model sudah dilatih.
 * Admin cukup "mendaftarkan" pemetaan nama → pengguna.
 */
const { WajahEnrollment, Pengguna } = require('../models');

// GET /api/face-enrollment — list semua enrollment
exports.listEnrollment = async (req, res) => { ... };

// POST /api/face-enrollment — daftarkan pemetaan baru
// Body: { pengguna_id: number, class_name: string, catatan?: string }
exports.buatEnrollment = async (req, res) => { ... };

// DELETE /api/face-enrollment/:id — hapus enrollment
exports.hapusEnrollment = async (req, res) => { ... };

// GET /api/face-enrollment/class-names — list semua class_name dari model
// (membaca label_map.json, tidak butuh model dimuat)
exports.listClassNames = async (req, res) => { ... };
```

### 8.3 Modifikasi `kehadiranController.js` — `absenSelfie`

**Alur baru untuk `POST /api/kehadiran/selfie`:**

```
1. [EXISTING] Validasi JWT & rapat_id
2. [EXISTING] Cek file selfie ada
3. [EXISTING] Cek rapat valid & dipublikasikan & belum kadaluarsa
4. [EXISTING] Cek sudah hadir
5. [NEW] Baca file selfie dari disk (req.file.path)
6. [NEW] Kirim ke face-service.recognizeFace(buffer)
7. [NEW] Ambil WajahEnrollment untuk pengguna login
8. [NEW] Verifikasi: class_name dari face-service === enrollment.class_name pengguna
9. [NEW] Jika tidak cocok → return 403 dengan pesan jelas
10. [EXISTING] Kehadiran.create() — tambah field metode_absensi & face_similarity
```

**Logika verifikasi (langkah 7-9):**

```javascript
// Di dalam absenSelfie, setelah file disimpan:
const imageBuffer = fs.readFileSync(req.file.path);
let faceResult = null;
let faceVerified = false;
let faceSimilarity = null;

try {
    faceResult = await recognizeFace(imageBuffer, req.file.filename);

    if (faceResult.dikenali) {
        // Cek apakah class_name dari model cocok dengan enrollment pengguna login
        const enrollment = await WajahEnrollment.findOne({
            where: { pengguna_id: req.pengguna.id, aktif: true }
        });

        if (!enrollment) {
            // Pengguna belum didaftarkan di sistem face recognition
            // FALLBACK: tetap izinkan absensi tanpa verifikasi wajah
            faceVerified = true;  // atau false, tergantung kebijakan
        } else if (enrollment.class_name === faceResult.class_name) {
            faceVerified = true;
            faceSimilarity = faceResult.similarity;
        } else {
            // Wajah dikenali tapi bukan milik pengguna yang login!
            return res.status(403).json({
                sukses: false,
                pesan: `Verifikasi wajah gagal. Wajah yang terdeteksi bukan milik akun ini.`,
                detail: process.env.NODE_ENV === 'development' ? {
                    expected: enrollment.class_name,
                    detected: faceResult.class_name,
                    similarity: faceResult.similarity
                } : undefined
            });
        }
    } else {
        // Wajah tidak dikenali
        const enrollment = await WajahEnrollment.findOne({
            where: { pengguna_id: req.pengguna.id, aktif: true }
        });
        if (enrollment) {
            // Pengguna terdaftar tapi wajah tidak cocok
            return res.status(403).json({
                sukses: false,
                pesan: `Verifikasi wajah gagal: ${faceResult.pesan}. Pastikan wajah terlihat jelas.`
            });
        }
        // Pengguna belum terdaftar → fallback ke selfie biasa
        faceVerified = true;
    }
} catch (faceError) {
    // face-service down atau timeout → FALLBACK: izinkan dengan selfie biasa
    console.warn('Face service tidak tersedia, fallback ke selfie biasa:', faceError.message);
    faceVerified = true;
}

// Buat kehadiran dengan tambahan metadata
const kehadiran = await Kehadiran.create({
    rapat_id: rapat.id,
    pengguna_id: req.pengguna.id,
    waktu_scan: new Date(),
    foto_selfie: relativePath,
    metode_absensi: faceResult ? 'face_recognition' : 'selfie',
    face_similarity: faceSimilarity
});
```

> **Pola yang sama** diterapkan di `piketController.absenSelfie` dan `kegiatanController.absenSelfie`.

### 8.4 Environment Variables Baru (`backend/.env`)

```env
# Existing
PORT=5000
DB_HOST=localhost
DB_USER=root
DB_PASS=...
DB_NAME=hmsi_rtk
JWT_SECRET=...
FRONTEND_URL=http://localhost:3000

# NEW — Face Recognition
FACE_SERVICE_URL=http://localhost:8000
FACE_SERVICE_SECRET=ganti-dengan-secret-panjang-acak
FACE_RECOGNITION_REQUIRED=false   # true = wajib, false = fallback ke selfie biasa
```

### 8.5 Routes Baru di `backend/routes/index.js`

```javascript
const faceEnrollmentController = require('../controllers/faceEnrollmentController');

// ==================== FACE ENROLLMENT (Admin Only) ====================
router.get('/face-enrollment', verifikasiToken, hanyaAdmin, faceEnrollmentController.listEnrollment);
router.get('/face-enrollment/class-names', verifikasiToken, hanyaAdmin, faceEnrollmentController.listClassNames);
router.post('/face-enrollment', verifikasiToken, hanyaAdmin, faceEnrollmentController.buatEnrollment);
router.delete('/face-enrollment/:id', verifikasiToken, hanyaAdmin, faceEnrollmentController.hapusEnrollment);

// Health check face-service (Admin Only)
router.get('/face-service/health', verifikasiToken, hanyaAdmin, async (req, res) => {
    const { checkFaceServiceHealth } = require('../services/faceService');
    const isUp = await checkFaceServiceHealth();
    res.json({ sukses: true, face_service_up: isUp });
});
```

---

## 9. Perubahan Frontend (Next.js)

### 9.1 `frontend/src/components/FaceCapture/FaceCapture.tsx` (BARU)

Komponen React yang mengakses webcam, menangkap frame, dan mengirimnya sebagai `File` ke parent component.

**Props:**
```typescript
interface FaceCaptureProps {
    onCapture: (file: File, preview: string) => void;
    onError?: (msg: string) => void;
    disabled?: boolean;
    label?: string;
}
```

**Behavior:**
- Akses `navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } })`
- Tampilkan video stream di `<video>` element
- Tombol "Ambil Foto" → capture frame ke `<canvas>` → `canvas.toBlob()` → `File`
- Tampilkan preview gambar sebelum submit
- Handle error kamera dengan pesan yang jelas (misal: kamera tidak tersedia di browser in-app)

**State:**
```typescript
const [stream, setStream] = useState<MediaStream | null>(null);
const [preview, setPreview] = useState<string | null>(null);
const [isCameraActive, setIsCameraActive] = useState(false);
const videoRef = useRef<HTMLVideoElement>(null);
const canvasRef = useRef<HTMLCanvasElement>(null);
```

### 9.2 Modifikasi `frontend/src/app/anggota/scan/page.tsx`

Scan page sudah mendukung 3 mode (`rapat | kegiatan | piket`). Untuk selfie, sudah ada `SelfiePreview` state dan handler upload.

**Perubahan yang diperlukan:**
1. Ganti input `<input type="file">` dengan komponen `<FaceCapture>` untuk mode selfie
2. Tidak ada perubahan pada alur pengiriman API — tetap kirim `FormData` dengan `selfie` field ke endpoint yang sama
3. Tampilkan pesan error yang informatif jika face verification gagal (HTTP 403)

**Handling error 403 dari face recognition:**
```typescript
if (response.status === 403) {
    const data = await response.json();
    setError(`❌ ${data.pesan || 'Verifikasi wajah gagal'}`);
    // Jangan clear selfie — biarkan user coba ulang
    return;
}
```

### 9.3 `frontend/src/app/admin/face-enrollment/page.tsx` (BARU)

Halaman admin untuk mendaftarkan pemetaan nama anggota ke class model.

**Flow:**
1. Load daftar semua `class_names` dari `GET /api/face-enrollment/class-names`
2. Load daftar semua anggota dari `GET /api/pengguna`
3. Load enrollment yang sudah ada dari `GET /api/face-enrollment`
4. Tampilkan tabel: Nama Anggota | Class Name | Status (Terdaftar/Belum) | Aksi
5. Admin pilih anggota + pilih class_name → klik Daftarkan → `POST /api/face-enrollment`
6. Admin bisa hapus enrollment → `DELETE /api/face-enrollment/:id`

**UI tambahan:** Status face-service (UP/DOWN) dari `GET /api/face-service/health`

---

## 10. Alur Lengkap End-to-End

### 10.1 Alur Enrollment (Admin — Satu Kali Setup)

```
Admin membuka halaman /admin/face-enrollment
    │
    ▼
Frontend: GET /api/face-enrollment/class-names
    │       → Express membaca label_map.json dari disk
    │       → Return: ["abrar", "adin", "adinda najwa", ..., 87 nama]
    ▼
Frontend: GET /api/pengguna
    │       → Return: list semua anggota dengan id & nama_lengkap
    ▼
Admin mencocokkan: "abrar (class_name)" ←→ "Abrar Fatih (pengguna_id: 42)"
    │
    ▼
Frontend: POST /api/face-enrollment
    Body: { pengguna_id: 42, class_name: "abrar" }
    │
    ▼
Express: INSERT INTO wajah_enrollment (pengguna_id=42, class_name="abrar", ...)
    │
    ▼
Response: { sukses: true, pesan: "Enrollment berhasil" }
```

### 10.2 Alur Absensi dengan Face Recognition (Anggota)

```
Anggota membuka /anggota/scan, pilih mode "rapat"
    │
    ▼
FaceCapture component: akses webcam
    │
    ▼
Anggota ambil foto selfie → file captured di browser
    │
    ▼
Frontend: POST /api/kehadiran/selfie
    Body: FormData { rapat_id: "123", selfie: <File> }
    Headers: Authorization: Bearer <JWT>
    │
    ▼
Express: verifikasiToken middleware
    │
    ▼
Express: multer menyimpan file ke disk
    Path: uploads/kehadiran/rapat/2025/01/rapat-selfie-xxx.jpg
    │
    ▼
Express: Baca file dari disk → Buffer
    │
    ▼
Express → face-service: POST http://localhost:8000/recognize
    Headers: x-internal-secret: <FACE_SERVICE_SECRET>
    Body: FormData { file: <buffer> }
    │
    ├─ face-service: MTCNN detect wajah
    ├─ face-service: FaceNet extract embedding
    ├─ face-service: Cosine similarity vs embeddings_db
    │
    └─ Response: {
           sukses: true,
           dikenali: true,
           class_name: "abrar",
           similarity: 0.72,
           det_confidence: 0.95,
           pesan: "Wajah dikenali sebagai 'abrar'"
       }
    │
    ▼
Express: SELECT * FROM wajah_enrollment WHERE pengguna_id = req.pengguna.id
    → { class_name: "abrar" }
    │
    ▼
Express: Bandingkan "abrar" (dari model) === "abrar" (dari enrollment)
    │
    ├── COCOK → lanjut catat kehadiran
    │
    └── TIDAK COCOK → return 403
    │
    ▼ (jika cocok)
Express: INSERT INTO kehadiran
    (rapat_id, pengguna_id, waktu_scan, foto_selfie, metode_absensi='face_recognition', face_similarity=0.72)
    │
    ▼
Response: {
    sukses: true,
    pesan: "Kehadiran berhasil dicatat",
    data: { rapat: "...", waktu_scan: "...", selfie_url: "...", face_similarity: 0.72 }
}
```

### 10.3 Alur Fallback (face-service Down atau Pengguna Belum Terdaftar)

```
Jika FACE_RECOGNITION_REQUIRED=false (default):
    ├── face-service tidak bisa dihubungi → FALLBACK → catat kehadiran tanpa face check
    ├── pengguna belum ada di wajah_enrollment → FALLBACK → catat kehadiran normal
    └── Log warning di console Express

Jika FACE_RECOGNITION_REQUIRED=true:
    ├── face-service down → return 503 Service Unavailable
    └── pengguna belum terdaftar → return 400 Belum didaftarkan di sistem wajah
```

---

## 11. Kontrak API (JSON Shapes)

### 11.1 `POST /api/kehadiran/selfie` (EXISTING — diperluas)

**Request:** (tidak berubah)
```
Content-Type: multipart/form-data
Authorization: Bearer <token>

rapat_id: "123"
selfie: <binary>
```

**Response 201 (sukses):**
```json
{
    "sukses": true,
    "pesan": "Kehadiran berhasil dicatat",
    "data": {
        "rapat": "Rapat Divisi IT",
        "jenis_rapat": "Rapat Divisi",
        "tanggal": "2025-01-15",
        "lokasi": "Sekretariat HMSI",
        "waktu_scan": "2025-01-15T10:30:00.000Z",
        "selfie_url": "http://localhost:5000/uploads/kehadiran/rapat/...",
        "face_similarity": 0.72,
        "metode_absensi": "face_recognition"
    }
}
```

**Response 403 (wajah tidak cocok):**
```json
{
    "sukses": false,
    "pesan": "Verifikasi wajah gagal. Wajah yang terdeteksi bukan milik akun ini.",
    "detail": {
        "expected": "abrar",
        "detected": "adin",
        "similarity": 0.61
    }
}
```

**Response 403 (wajah tidak dikenali):**
```json
{
    "sukses": false,
    "pesan": "Verifikasi wajah gagal: Wajah tidak dikenali (similarity=0.38 < threshold=0.50). Pastikan wajah terlihat jelas."
}
```

### 11.2 `GET /api/face-enrollment/class-names`

**Response 200:**
```json
{
    "sukses": true,
    "data": [
        "abrar", "adin", "adinda najwa", "afiq", "agha",
        "aldi", "alek", "alfa", "ami", "andre", "..."
    ],
    "total": 87
}
```

### 11.3 `POST /api/face-enrollment`

**Request:**
```json
{
    "pengguna_id": 42,
    "class_name": "abrar",
    "catatan": "Optional catatan admin"
}
```

**Response 201:**
```json
{
    "sukses": true,
    "pesan": "Enrollment wajah berhasil didaftarkan",
    "data": {
        "id": 1,
        "pengguna_id": 42,
        "nama_pengguna": "Abrar Fatih",
        "class_name": "abrar",
        "terdaftar_pada": "2025-01-15T08:00:00.000Z"
    }
}
```

**Response 400 (class_name sudah dipakai):**
```json
{
    "sukses": false,
    "pesan": "class_name 'abrar' sudah digunakan oleh anggota lain"
}
```

### 11.4 `GET /api/face-enrollment`

**Response 200:**
```json
{
    "sukses": true,
    "data": [
        {
            "id": 1,
            "pengguna_id": 42,
            "nama_lengkap": "Abrar Fatih",
            "class_name": "abrar",
            "aktif": true,
            "terdaftar_pada": "2025-01-15T08:00:00.000Z"
        }
    ],
    "total_terdaftar": 45,
    "total_anggota": 87
}
```

### 11.5 `GET /api/face-service/health`

**Response 200:**
```json
{
    "sukses": true,
    "face_service_up": true
}
```

---

## 12. Konfigurasi & Environment Variables

### 12.1 `face-service/.env.example`

```env
MODEL_DIR=model_output
RECOG_THRESH=0.50
FACE_MIN_SIZE=40
DET_CONF_MIN=0.80
FACE_SERVICE_PORT=8000
FACE_SERVICE_SECRET=ganti-dengan-secret-panjang-acak
```

### 12.2 `backend/.env` (tambahan)

```env
FACE_SERVICE_URL=http://localhost:8000
FACE_SERVICE_SECRET=ganti-dengan-secret-panjang-acak
FACE_RECOGNITION_REQUIRED=false
```

### 12.3 Cara Mengatur `MODEL_DIR` di face-service

Dua opsi:

**Opsi A (Recommended):** Salin artefak yang diperlukan saja ke `face-service/model_output/`:
```bash
mkdir face-service/model_output
cp model-face-recognation/model_output/embeddings_db.npy face-service/model_output/
cp model-face-recognation/model_output/embeddings_labels.npy face-service/model_output/
cp model-face-recognation/model_output/label_map.json face-service/model_output/
cp model-face-recognation/model_output/model_config.json face-service/model_output/
```

**Opsi B:** Set `MODEL_DIR` ke path absolut di `.env`:
```env
MODEL_DIR=C:/Users/MBN0C/Downloads/hmsi-rtk/model-face-recognation/model_output
```

---

## 13. Pertimbangan Keamanan

### 13.1 Face Service Internal Only

- face-service di port 8000 **TIDAK boleh** diekspos ke publik
- Gunakan `x-internal-secret` header untuk autentikasi antar service
- Di production: gunakan network policy atau firewall agar port 8000 hanya bisa diakses dari localhost

### 13.2 Secret Management

- `FACE_SERVICE_SECRET` harus string panjang acak (minimal 32 karakter)
- Simpan di `.env` — jangan di-commit ke Git
- Pastikan `.env` ada di `.gitignore` (sudah ada di backend)

### 13.3 Fallback Mode

- Dengan `FACE_RECOGNITION_REQUIRED=false`, sistem tetap berfungsi jika face-service down
- Ini penting untuk robustness: jika Python service crash, absensi anggota tidak terganggu
- Log semua fallback agar admin bisa tahu kapan face-service tidak berfungsi

### 13.4 Data Foto

- Foto selfie anggota disimpan di disk (existing behavior)
- `face_similarity` tersimpan di database sebagai audit trail
- Face embedding TIDAK disimpan per-request — hanya digunakan sementara di memori

### 13.5 Spoofing (Foto Serangan)

- Sistem ini **TIDAK** memiliki liveness detection
- Seseorang bisa menggunakan foto orang lain untuk absensi
- Mitigasi: tetap simpan foto selfie → Admin bisa audit secara manual
- Mitigasi: notasi di UI bahwa selfie diambil real-time dari kamera

---

## 14. Penanganan Akurasi & Edge Case

### 14.1 Threshold yang Direkomendasikan

Berdasarkan `realtime_recognition.py` dan laporan model:

| Threshold | Behavior |
|-----------|----------|
| `< 0.45` | Terlalu ketat — banyak false negative (orang asli dianggap Unknown) |
| `0.50` | **Rekomendasi default** — balance precision/recall |
| `0.55–0.60` | Lebih permisif — OK untuk dataset kecil |
| `> 0.70` | Terlalu longgar — risiko false positive |

**Sesuaikan `RECOG_THRESH` di `face-service/.env` tanpa restart seluruh sistem.**

### 14.2 Kasus "Similarity Rendah karena Kondisi"

Kondisi yang bisa menurunkan similarity:
- Pencahayaan sangat redup/terang
- Wajah tertutup masker parsial
- Sudut wajah > 45 derajat
- Resolusi kamera rendah

**Solusi untuk user:** Tampilkan panduan di UI FaceCapture ("Pastikan wajah menghadap kamera, pencahayaan cukup").

### 14.3 Multiple Wajah di Frame

face-service mengambil wajah dengan **detection confidence tertinggi**, bukan semua wajah. Ini aman karena:
- Pada foto selfie, biasanya hanya 1 wajah
- Jika ada 2 wajah, wajah yang paling dekat kamera (confidence tertinggi) diambil

### 14.4 Pengguna Belum Terdaftar di Enrollment

```
FACE_RECOGNITION_REQUIRED=false (default):
    → Absensi tetap dicatat, metode_absensi='selfie', face_similarity=NULL

FACE_RECOGNITION_REQUIRED=true:
    → Return 400: "Wajah Anda belum didaftarkan. Hubungi Admin."
```

### 14.5 Face Service Lambat

- Timeout Express ke face-service: **15 detik**
- Avg inference dari evaluation: ~155ms
- Jika CPU (bukan GPU): estimasi ~300-600ms
- Jika ada queue (banyak user absen bersamaan): pertimbangkan async processing

### 14.6 Evaluasi Top-1 vs Cosine Similarity

Seperti dicatat di Section 2.3, `facenet_classifier.pkl` (SVM) memiliki top1=0% karena bug evaluasi. **Jangan gunakan SVM**. Cosine similarity dari `embeddings_db.npy` yang terbukti bekerja di `realtime_recognition.py` adalah yang digunakan di implementasi ini.

---

## 15. Urutan Implementasi

### Phase 1 — Setup face-service (Estimasi: 2-3 jam)

1. Buat folder `face-service/`
2. Salin artefak model ke `face-service/model_output/`
3. Buat `requirements.txt`, `config.py`, `schemas.py`, `recognizer.py`, `main.py`
4. Test: `python main.py` → akses `http://localhost:8000/docs`
5. Test endpoint `/recognize` dengan Postman menggunakan foto sample

### Phase 2 — Database Migration (Estimasi: 30 menit)

1. Jalankan SQL ALTER TABLE untuk kehadiran, kehadiran_piket, kehadiran_kegiatan
2. Buat tabel `wajah_enrollment`
3. Update Sequelize models di backend
4. Update `models/index.js` untuk tambah `WajahEnrollment` dan asosiasi

### Phase 3 — Express Backend (Estimasi: 3-4 jam)

1. Buat `services/faceService.js`
2. Buat `controllers/faceEnrollmentController.js`
3. Modifikasi `kehadiranController.absenSelfie`
4. Modifikasi `piketController.absenSelfie`
5. Modifikasi `kegiatanController.absenSelfie`
6. Tambah routes di `routes/index.js`
7. Test semua endpoint dengan Postman

### Phase 4 — Frontend (Estimasi: 3-4 jam)

1. Buat komponen `FaceCapture/FaceCapture.tsx`
2. Modifikasi `scan/page.tsx` untuk menggunakan `FaceCapture`
3. Buat halaman admin `face-enrollment/page.tsx`
4. Test alur lengkap di browser

### Phase 5 — Enrollment Data (Estimasi: 1-2 jam)

1. Admin buka halaman `/admin/face-enrollment`
2. Cocokkan semua 87 class_name dengan pengguna_id yang sesuai
3. Verifikasi dengan 1-2 user test

### Phase 6 — Testing & Tuning (Estimasi: 2-3 jam)

1. Test absensi dengan foto terang dan gelap
2. Adjust `RECOG_THRESH` jika perlu
3. Test fallback (matikan face-service, coba absensi)
4. Test skenario error (foto orang lain)

---

## 16. Kriteria Keberhasilan

| # | Kriteria | Cara Verifikasi |
|---|----------|-----------------|
| 1 | face-service berjalan dan `/health` return 200 | `curl http://localhost:8000/health` |
| 2 | Recognize benar untuk foto wajah terdaftar | POST ke `/recognize` dengan foto asli |
| 3 | Recognize return "tidak dikenali" untuk foto random | POST dengan foto bukan anggota |
| 4 | Absensi berhasil ketika wajah cocok | Full flow dari browser |
| 5 | Absensi ditolak (403) ketika wajah tidak cocok | Login sebagai A, submit foto B |
| 6 | Fallback berfungsi saat face-service down | Stop face-service, coba absensi |
| 7 | Data lama tidak rusak | Cek kehadiran lama masih bisa diakses |
| 8 | Enrollment Admin berfungsi | Admin bisa tambah/hapus enrollment |
| 9 | UI FaceCapture menampilkan webcam | Buka di Chrome, izinkan kamera |
| 10 | Error message jelas ketika gagal | Coba skenario berbeda dari browser |

---

## 17. Risiko & Mitigasi

| Risiko | Probabilitas | Dampak | Mitigasi |
|--------|-------------|--------|----------|
| face-service crash → semua absensi selfie gagal | Sedang | Tinggi | Implementasi fallback mode (FACE_RECOGNITION_REQUIRED=false) |
| Akurasi rendah → anggota tidak dikenali | Sedang | Sedang | Turunkan threshold ke 0.45, tambahkan panduan foto di UI |
| class_name di model tidak cocok dengan nama asli | Tinggi | Sedang | UI enrollment memudahkan admin memetakan manual |
| Kamera tidak tersedia di browser in-app (LINE, IG) | Tinggi | Sedang | Deteksi in-app browser (sudah ada di scan/page.tsx), tampilkan pesan buka di browser biasa |
| Memory leak pada face-service (model di memori) | Rendah | Rendah | Model dimuat sekali saat startup, gunakan singleton pattern |
| Latency tinggi saat banyak user absen bersamaan | Rendah | Sedang | face-service single-threaded untuk inference; pertimbangkan `--workers 2` di uvicorn jika dibutuhkan |
| Model tidak mengenali anggota baru (belum di dataset) | Pasti | Rendah | Sistem enrollment hanya untuk yang sudah di model; anggota baru perlu model retrain |

---

## Lampiran A — Daftar File yang Dibuat/Dimodifikasi

### File BARU (tidak memodifikasi yang sudah ada):
```
face-service/main.py
face-service/recognizer.py
face-service/schemas.py
face-service/config.py
face-service/requirements.txt
face-service/.env.example
face-service/model_output/  ← copy dari model-face-recognation/model_output/

backend/services/faceService.js
backend/controllers/faceEnrollmentController.js
backend/models/WajahEnrollment.js

frontend/src/components/FaceCapture/FaceCapture.tsx
frontend/src/components/FaceCapture/FaceCapture.module.css
frontend/src/app/admin/face-enrollment/page.tsx
```

### File DIMODIFIKASI (hanya penambahan, tidak menghapus kode existing):
```
backend/models/index.js           ← tambah WajahEnrollment + asosiasi
backend/models/Kehadiran.js       ← tambah 2 field nullable
backend/models/KehadiranPiket.js  ← tambah 3 field nullable
backend/routes/index.js           ← tambah 5 routes baru
backend/controllers/kehadiranController.js   ← modifikasi absenSelfie
backend/controllers/piketController.js       ← modifikasi absenSelfie
backend/controllers/kegiatanController.js    ← modifikasi absenSelfie
backend/.env                      ← tambah 3 env vars

frontend/src/app/anggota/scan/page.tsx  ← ganti file input → FaceCapture
```

### Database (migration script harus dibuat):
```
ALTER TABLE kehadiran             ← tambah 2 kolom nullable
ALTER TABLE kehadiran_piket       ← tambah 3 kolom nullable
ALTER TABLE kehadiran_kegiatan    ← tambah 2 kolom nullable
CREATE TABLE wajah_enrollment     ← tabel baru
```

---

## Lampiran B — Asosiasi Sequelize Baru

Tambahkan ke `backend/models/index.js`:

```javascript
const WajahEnrollment = require('./WajahEnrollment');

// Pengguna -> WajahEnrollment (1:1)
Pengguna.hasOne(WajahEnrollment, { foreignKey: 'pengguna_id', as: 'wajah_enrollment' });
WajahEnrollment.belongsTo(Pengguna, { foreignKey: 'pengguna_id', as: 'pengguna' });

// Pengguna -> WajahEnrollment (sebagai admin yang mendaftarkan)
Pengguna.hasMany(WajahEnrollment, { foreignKey: 'didaftarkan_oleh', as: 'enrollment_dibuat' });
WajahEnrollment.belongsTo(Pengguna, { foreignKey: 'didaftarkan_oleh', as: 'didaftarkan_oleh_pengguna' });

// Tambahkan ke exports
module.exports = {
    // ... existing exports
    WajahEnrollment
};
```

---

*Dokumen ini dibuat berdasarkan audit kode aktual pada semua file di `hmsi-rtk/`. Implementasikan sesuai urutan di Section 15 untuk meminimalkan risiko.*
