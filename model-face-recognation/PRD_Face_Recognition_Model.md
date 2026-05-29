# Product Requirements Document (PRD)
# Face Recognition Model — YOLOv8 + FaceNet

**Versi:** 1.0.0  
**Tanggal:** 2026-05-03  
**Status:** Draft  
**Scope:** Model Development Only (Jupyter Notebook)

---

## 1. Ringkasan Eksekutif

Proyek ini bertujuan membangun pipeline **face recognition** dua tahap:

1. **Face Detection** — YOLOv8 mendeteksi dan melokalisasi wajah dalam gambar/video.
2. **Face Recognition** — FaceNet mengekstrak embedding wajah dan mengklasifikasikannya ke salah satu dari **86 identitas (class)**.

Output akhir adalah dua artefak model yang siap dipakai:
- `face_detector.pt` — model YOLOv8 terlatih untuk deteksi wajah.
- `facenet_classifier.pkl` (+ embedding database) — classifier berbasis FaceNet embedding.

---

## 2. Latar Belakang & Tujuan

| Item | Detail |
|------|--------|
| **Problem** | Identifikasi wajah secara otomatis dari 86 identitas yang sudah terdefinisi |
| **Pendekatan** | Two-stage pipeline: detect → embed → classify |
| **Platform Pengembangan** | Jupyter Notebook (lokal / Colab) |
| **Dataset** | `dataset_yolo2/` (format YOLO) |
| **Target Metrik** | mAP@0.5 ≥ 0.85 (deteksi), Accuracy ≥ 90% (recognition) |

---

## 3. Struktur Dataset

```
dataset_yolo2/
├── train/
│   ├── images/          # Gambar latih (.jpg / .png)
│   └── labels/          # Anotasi YOLO (.txt) — format: class cx cy w h
├── val/
│   ├── images/          # Gambar validasi / testing
│   └── labels/          # Anotasi YOLO
└── data.yaml            # Konfigurasi dataset (path, nc=86, names=[...])
```

### 3.1 Format Label YOLO
Setiap file `.txt` berisi satu baris per objek:
```
<class_id> <x_center> <y_center> <width> <height>
```
Semua nilai dinormalisasi `[0, 1]` relatif terhadap ukuran gambar.

### 3.2 Verifikasi Dataset (Wajib Dilakukan di Awal)
- [ ] Jumlah class di `data.yaml` = 86
- [ ] Setiap gambar di `train/images/` memiliki label di `train/labels/`
- [ ] Tidak ada label kosong / gambar tanpa label
- [ ] Distribusi class seimbang (jika tidak, terapkan strategi oversampling)

---

## 4. Arsitektur Sistem

```
Input Image/Frame
       │
       ▼
┌─────────────────┐
│  YOLOv8 Detector│  ──► Bounding Box(es) + Confidence
└─────────────────┘
       │
       ▼ (crop face region + padding 10-20%)
┌─────────────────┐
│ Preprocessing   │  ──► Resize 160×160, Normalize
└─────────────────┘
       │
       ▼
┌─────────────────┐
│ FaceNet (InceptionResnetV1) │  ──► 512-dim Embedding
└─────────────────┘
       │
       ▼
┌─────────────────┐
│ Classifier      │  ──► Identity Label (1 of 86 classes)
│ (SVM / KNN)     │      + Confidence Score
└─────────────────┘
```

---

## 5. Spesifikasi Teknis

### 5.1 Stage 1 — Face Detection (YOLOv8)

| Parameter | Nilai |
|-----------|-------|
| Base Model | `yolov8n.pt` (nano) atau `yolov8s.pt` (small) |
| Input Size | 640×640 |
| Epochs | 50–100 (dengan early stopping patience=10) |
| Batch Size | 16 (sesuaikan dengan VRAM) |
| Optimizer | AdamW (default) |
| Learning Rate | 0.01 (dengan cosine scheduler) |
| Augmentasi | Mosaic, HSV, Flip, Scale (default YOLOv8) |
| Output | `face_detector.pt` |

**`data.yaml` minimal:**
```yaml
path: ./dataset_yolo2
train: train/images
val: val/images
nc: 86
names:
  - person_00
  - person_01
  # ... 86 nama class
```

### 5.2 Stage 2 — Face Recognition (FaceNet)

| Parameter | Nilai |
|-----------|-------|
| Backbone | `InceptionResnetV1` (pretrained=`vggface2`) |
| Embedding Dim | 512 |
| Input Size | 160×160 (RGB) |
| Mode | Feature extraction (frozen weights) |
| Classifier | SVM (RBF kernel) atau KNN (k=5) |
| Normalization | L2-normalize embedding sebelum klasifikasi |
| Output | `facenet_classifier.pkl` + `embeddings_db.npy` |

### 5.3 Threshold & Confidence

```python
DETECTION_CONF_THRESHOLD  = 0.5   # Min confidence YOLOv8
DETECTION_IOU_THRESHOLD   = 0.45  # NMS IoU threshold
RECOGNITION_THRESHOLD     = 0.6   # Min cosine similarity untuk "dikenal"
                                   # Di bawah threshold → "Unknown"
```

---

## 6. Alur Implementasi (Notebook)

### Notebook 1 — `01_dataset_validation.ipynb`
```
[1] Import library & setup path
[2] Load data.yaml → cek nc == 86
[3] Visualisasi distribusi class (bar chart)
[4] Random sample 9 gambar + bounding box overlay
[5] Cek missing label / corrupted image
[6] Report: jumlah gambar train & val per class
```

### Notebook 2 — `02_train_yolov8.ipynb`
```
[1] Install ultralytics: pip install ultralytics
[2] from ultralytics import YOLO
[3] model = YOLO('yolov8n.pt')
[4] results = model.train(
        data='dataset_yolo2/data.yaml',
        epochs=100,
        imgsz=640,
        batch=16,
        patience=10,
        project='runs/detect',
        name='face_detector_v1'
    )
[5] Evaluasi: model.val()
[6] Simpan best.pt → rename face_detector.pt
[7] Plot: mAP curve, confusion matrix, PR curve
```

### Notebook 3 — `03_build_facenet_embeddings.ipynb`
```
[1] Install: pip install facenet-pytorch
[2] Load face_detector.pt
[3] Loop seluruh gambar train:
    a. Deteksi wajah → crop + padding
    b. Resize ke 160×160
    c. Normalize: (pixel/255 - 0.5) / 0.5
    d. Forward pass FaceNet → 512-dim embedding
    e. L2-normalize embedding
[4] Simpan: {class_name: [list of embeddings]}
[5] Export: embeddings_db.npy + label_map.json
```

### Notebook 4 — `04_train_classifier.ipynb`
```
[1] Load embeddings_db.npy
[2] Split: 80% train / 20% val (dari embeddings)
[3] Train SVM:
    from sklearn.svm import SVC
    clf = SVC(kernel='rbf', probability=True, C=10)
    clf.fit(X_train, y_train)
[4] Evaluasi:
    - Accuracy, F1-score, Confusion Matrix (86 class)
[5] Simpan: joblib.dump(clf, 'facenet_classifier.pkl')
```

### Notebook 5 — `05_evaluation_pipeline.ipynb`
```
[1] Load face_detector.pt + facenet_classifier.pkl
[2] Run full pipeline pada val/images/
[3] Metric akhir:
    - Face Detection: mAP@0.5, Precision, Recall
    - Face Recognition: Top-1 Accuracy, Top-5 Accuracy
[4] Visualisasi: 20 contoh prediksi (benar & salah)
[5] Simpan report: evaluation_report.json
```

---

## 7. Dependencies

```txt
# requirements_model.txt
ultralytics>=8.0.0
facenet-pytorch>=2.5.3
torch>=2.0.0
torchvision>=0.15.0
scikit-learn>=1.3.0
opencv-python>=4.8.0
Pillow>=10.0.0
numpy>=1.24.0
matplotlib>=3.7.0
seaborn>=0.12.0
joblib>=1.3.0
tqdm>=4.65.0
pyyaml>=6.0
```

Instalasi:
```bash
pip install -r requirements_model.txt
```

---

## 8. Struktur Output / Artefak Model

```
model_output/
├── face_detector.pt          # YOLOv8 weights (best.pt)
├── facenet_classifier.pkl    # SVM/KNN classifier
├── embeddings_db.npy         # Embedding database (N, 512)
├── label_map.json            # {class_id: class_name}
├── model_config.json         # Semua threshold & parameter
└── evaluation_report.json    # Metrik evaluasi akhir
```

### `model_config.json` (template):
```json
{
  "detection": {
    "model_path": "model_output/face_detector.pt",
    "conf_threshold": 0.5,
    "iou_threshold": 0.45,
    "img_size": 640
  },
  "recognition": {
    "classifier_path": "model_output/facenet_classifier.pkl",
    "embeddings_db_path": "model_output/embeddings_db.npy",
    "label_map_path": "model_output/label_map.json",
    "embedding_dim": 512,
    "recognition_threshold": 0.6
  },
  "num_classes": 86,
  "face_padding": 0.15
}
```

---

## 9. Kriteria Keberhasilan (Definition of Done)

| # | Kriteria | Target |
|---|----------|--------|
| 1 | YOLOv8 mAP@0.5 pada val set | ≥ 0.85 |
| 2 | YOLOv8 Precision & Recall | ≥ 0.80 |
| 3 | FaceNet Top-1 Accuracy (86 class) | ≥ 90% |
| 4 | FaceNet Top-5 Accuracy | ≥ 97% |
| 5 | Inferensi per gambar (CPU) | ≤ 500ms |
| 6 | Semua artefak tersimpan di `model_output/` | ✅ |
| 7 | `model_config.json` lengkap & valid | ✅ |
| 8 | Notebook berjalan end-to-end tanpa error | ✅ |

---

## 10. Penanganan Edge Case

| Case | Penanganan |
|------|------------|
| Wajah tidak terdeteksi | Return `[]`, log sebagai "no_face_detected" |
| Multiple wajah dalam satu frame | Proses semua deteksi, return array hasil |
| Confidence di bawah threshold | Label sebagai `"Unknown"` |
| Gambar blur / low-res | Log warning, skip dari embedding DB |
| Class imbalance | Augmentasi tambahan untuk class dengan < N sampel |

---

## 11. Catatan Integrasi (Future — Backend & Frontend)

> ⚠️ **Bagian ini hanya referensi — TIDAK diimplementasikan sekarang.**

Ketika model selesai, pipeline akan diekspos melalui:

- **Backend (Express.js):** REST API endpoint `POST /api/recognize` yang menerima gambar dan mengembalikan JSON hasil identifikasi.
- **Frontend (Next.js):** UI upload gambar / webcam stream yang mengonsumsi API tersebut.
- Artefak yang dibutuhkan backend: `face_detector.pt`, `facenet_classifier.pkl`, `model_config.json`, `label_map.json`.

---

## 12. Risiko & Mitigasi

| Risiko | Kemungkinan | Mitigasi |
|--------|-------------|----------|
| Dataset tidak seimbang (class imbalance) | Sedang | Augmentasi + class weights di loss |
| Overfitting YOLOv8 | Sedang | Early stopping, dropout, augmentasi |
| FaceNet embedding kurang diskriminatif | Rendah | Fine-tune jika akurasi < 85% |
| VRAM tidak cukup | Sedang | Kurangi batch size, gunakan `yolov8n` |
| Label YOLO tidak konsisten | Rendah | Validasi di Notebook 1 |

---

*PRD ini adalah dokumen hidup — perbarui sesuai hasil eksperimen di setiap notebook.*
