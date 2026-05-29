# Laporan Teknis: Sistem Face Recognition
## MTCNN + FaceNet (InceptionResnetV1) + Cosine Similarity

**Tanggal:** 2026-05-03  
**Dataset:** 86 identitas, ±356 gambar training, ±127 gambar testing  
**Platform:** Python 3.11, PyTorch, facenet-pytorch  

---

## 1. Gambaran Umum Sistem

Sistem ini membangun **pipeline pengenalan wajah dua tahap** yang mampu mengidentifikasi seseorang dari 86 identitas secara real-time menggunakan kamera.

```
Input Gambar/Frame Kamera
         │
         ▼
┌─────────────────────┐
│   MTCNN             │  → Deteksi lokasi wajah (bounding box)
│   (Face Detector)   │    + crop wajah 160×160 piksel
└─────────────────────┘
         │
         ▼
┌─────────────────────┐
│   FaceNet           │  → Ekstraksi 512-dimensi face embedding
│   (InceptionResnetV1│    (representasi numerik unik tiap wajah)
│    pretrained)      │
└─────────────────────┘
         │  L2-normalize
         ▼
┌─────────────────────┐
│   Cosine Similarity │  → Bandingkan embedding query dengan
│   + Database        │    seluruh database → identitas terdekat
└─────────────────────┘
         │
         ▼
    Nama Orang / "Unknown"
```

---

## 2. Penjelasan Setiap Komponen

### 2.1 Stage 1 — Face Detection: MTCNN

**MTCNN** (Multi-task Cascaded Convolutional Networks) adalah model deteksi wajah yang terdiri dari tiga jaringan bertingkat (P-Net, R-Net, O-Net). Setiap jaringan menyaring kandidat wajah secara progresif dari kasar ke detail.

**Mengapa MTCNN dan bukan yang lain?**
- Sudah *pretrained* → tidak perlu training ulang dari dataset kita
- Ringan dan cepat, cocok untuk real-time
- Output langsung berupa crop wajah 160×160 yang siap masuk FaceNet
- Tersedia di library `facenet-pytorch` dalam satu paket

**Parameter yang digunakan:**
| Parameter | Nilai | Alasan |
|-----------|-------|--------|
| `image_size` | 160 | Ukuran input standar FaceNet |
| `min_face_size` | 40px | Abaikan wajah sangat kecil (noise) |
| `thresholds` | [0.6, 0.7, 0.7] | Confidence tiap tahap P/R/O-Net |
| `post_process` | True | Normalisasi output ke rentang [-1, 1] |
| `keep_all` | False (training) / True (inferensi) | Training: 1 wajah/gambar; Inferensi: semua wajah |

**Output:** Tensor wajah bentuk `(3, 160, 160)` dalam rentang `[-1, 1]`.

---

### 2.2 Stage 2 — Feature Extraction: FaceNet

**FaceNet** menggunakan arsitektur **InceptionResnetV1** yang dilatih dengan **Triplet Loss** pada dataset **VGGFace2** (3,3 juta gambar, 9.131 identitas).

**Konsep Triplet Loss:**

```
Triplet = (Anchor, Positive, Negative)
         = (foto A, foto lain si A, foto orang B)

Tujuan training:
   distance(Anchor, Positive) + margin < distance(Anchor, Negative)

Artinya: jarak embedding orang sama harus lebih kecil dari
         jarak embedding orang berbeda, dengan margin tertentu.
```

Model ini *tidak* mengklasifikasikan langsung, melainkan memetakan setiap wajah ke titik di ruang vektor 512 dimensi sedemikian sehingga:
- Wajah orang yang **sama** → titik yang **berdekatan**
- Wajah orang yang **berbeda** → titik yang **berjauhan**

**Transfer Learning:**  
Karena VGGFace2 sangat besar dan beragam, bobot FaceNet yang sudah dilatih langsung digunakan tanpa fine-tuning (feature extractor mode). Ini memungkinkan pengenalan wajah yang baik meski dengan data training yang sangat sedikit (hanya 4–8 foto/orang).

**L2 Normalization:**  
Setiap embedding dinormalisasi ke panjang 1:

```
embedding_normalized = embedding / ||embedding||
```

Tujuannya adalah agar dot product dua embedding langsung setara dengan **cosine similarity**, sehingga perbandingan menjadi sederhana dan konsisten.

---

### 2.3 Stage 3 — Recognition: Cosine Similarity

**Cara kerja:**  
Untuk setiap wajah yang terdeteksi, embedding-nya dibandingkan dengan seluruh embedding di database training menggunakan cosine similarity:

```
cosine_similarity(A, B) = A · B / (||A|| × ||B||)
```

Karena semua embedding sudah L2-normalized, rumus ini menyederhanakan menjadi:

```
cosine_similarity(A, B) = A · B   (dot product biasa)
```

Nilai hasilnya berkisar antara -1 hingga 1:
- **0.70–1.00** → sangat mirip (kemungkinan orang sama)
- **0.50–0.70** → mirip (dalam threshold pengenalan)
- **< 0.50** → kemungkinan orang berbeda → "Unknown"

**Strategi per-class aggregation:**  
Setiap orang bisa punya banyak embedding di database. Untuk tiap orang, diambil nilai **maksimum** cosine similarity-nya, bukan rata-rata. Alasan: satu foto yang sangat mirip dengan query sudah cukup untuk mengidentifikasi seseorang.

---

## 3. Alasan Pemilihan Pendekatan Ini

### 3.1 Mengapa Tidak YOLOv8 (86 class)?

Awalnya PRD merancang YOLOv8 sebagai detector sekaligus classifier 86 class. Namun setelah analisis dataset:

| Kriteria | YOLOv8 nc=86 | MTCNN + FaceNet |
|----------|-------------|-----------------|
| Data yang dibutuhkan | ≥50–100 foto/class | 5–20 foto/class |
| Data yang tersedia | ~4 foto/class | ~4 foto/class |
| Risiko overfitting | Sangat tinggi | Rendah (pretrained) |
| Perlu YOLO label (.txt) | Ya (tidak ada di dataset) | Tidak |
| Kelayakan dengan data ini | ❌ Tidak layak | ✅ Layak |

Dataset yang ada hanya punya rata-rata **4 gambar/orang** untuk training. Melatih model deteksi 86 class dari data sebegitu kecil hampir pasti gagal (mAP@0.5 < 0.5).

### 3.2 Mengapa Tidak CNN Biasa (Fine-tune)?

CNN klasifikasi (EfficientNet, ResNet, dll.) dengan 86-class head membutuhkan minimal 50–200 gambar/class untuk fine-tuning yang stabil. Dengan 4 gambar/class, model akan *memorize* data training dan gagal generalisasi (overfitting ekstrem).

FaceNet dengan metric learning justru dirancang untuk skenario *few-shot* (sedikit data per identitas).

### 3.3 Mengapa Cosine Similarity dan Bukan SVM Probability?

Saat testing, SVM menunjukkan confidence score maksimum hanya **~0.10** meski prediksinya benar. Ini terjadi karena:

```
SVM probability (86 class) ≈ 1/86 per class rata-rata
= 0.012 rata-rata, max ~0.10–0.30 untuk prediksi benar

Threshold 0.6 → semua prediksi jadi "Unknown"
Threshold 0.10 → terlalu banyak false positive
```

Dengan cosine similarity, skala lebih intuitif:
- Threshold 0.50 langsung bermakna "50% mirip"
- Tidak bergantung pada jumlah class
- Lebih robust untuk dataset kecil

---

## 4. Struktur Dataset

```
dataset_yolo2/
├── train/
│   └── {nama_orang}/      ← 84–86 folder (tergantung versi)
│       └── Screenshot_*.png   ← rata-rata 4 gambar/orang
└── val/
    └── {nama_orang}/      ← 86 folder
        └── Screenshot_*.png   ← rata-rata 1–2 gambar/orang
```

**Format:** Klasifikasi berbasis folder (nama folder = label identitas), bukan YOLO detection format.

**Statistik dataset:**

| Split | Jumlah Class | Total Gambar | Min/Max/Rata-rata per class |
|-------|-------------|--------------|----------------------------|
| Train | 86 | 356 | 2 / 12 / 4.1 |
| Val   | 86 | 127 | 1 / 3  / 1.5 |

---

## 5. Kendala yang Dihadapi dan Solusinya

### Kendala 1: Dataset Tidak dalam Format YOLO Detection

**Masalah:** Dataset tersimpan sebagai folder per orang, bukan format YOLO (images/ + labels/.txt). Tidak ada anotasi bounding box.

**Solusi:** Menggunakan MTCNN untuk mendeteksi wajah secara otomatis dan langsung mengekstrak crop wajah tanpa perlu anotasi bounding box. Pipeline tidak membutuhkan YOLOv8 sama sekali.

---

### Kendala 2: Dataset Sangat Kecil (4 Foto/Orang)

**Masalah:** Rata-rata hanya 4 gambar/orang di training set — jauh di bawah kebutuhan model konvensional (50+ foto/orang).

**Solusi:**
1. Gunakan FaceNet yang sudah pretrained pada VGGFace2 (3.3 juta gambar) → transfer learning
2. Tidak perlu melatih ulang backbone, cukup ekstrak embedding
3. SVM hanya dilatih pada 355 embedding (bukan raw pixel), jauh lebih efisien

---

### Kendala 3: StratifiedShuffleSplit Gagal

**Masalah:** Saat membagi embedding menjadi train/val split, sklearn error:
```
ValueError: The test_size = 71 should be greater or equal to the number of classes = 86
```
Ini karena 20% dari 355 embedding = 71, tapi ada 86 class. Sklearn membutuhkan minimal 1 sampel per class di set test.

**Solusi:** Gunakan **semua embedding untuk training SVM**. Evaluasi generalisasi dilakukan pada val directory yang terpisah (bukan dari split embedding), sehingga tidak ada data leakage.

---

### Kendala 4: "Unknown" Terus-menerus saat Real-time

**Masalah:** Semua prediksi real-time selalu "Unknown" meski wajah terdeteksi dengan benar.

**Analisis:**  
SVM `predict_proba` dengan 86 class menghasilkan confidence score yang sangat kecil (~0.10) karena probabilitas tersebar ke 86 class. Threshold default 0.6 terlalu tinggi.

**Solusi:** Mengganti pendekatan recognition dari **SVM probability thresholding** ke **cosine similarity** langsung pada embedding database. Cosine similarity memiliki skala yang intuitif (0.50 = 50% mirip) dan tidak bergantung pada jumlah class.

---

### Kendala 5: Nama File dengan Spasi

**Masalah:** File gambar bernama `Screenshot 2026-04-18 143657.png` — spasi dalam nama file bisa menyebabkan masalah di beberapa sistem operasi.

**Solusi:** Menggunakan `pathlib.Path` (bukan string manipulation) untuk semua operasi file, karena Path secara otomatis menangani spasi dan karakter khusus.

---

### Kendala 6: Class Imbalance

**Masalah:** Distribusi gambar per class sangat tidak merata (2–12 gambar/orang). 46 dari 86 class hanya punya < 3 gambar.

**Solusi:** Menggunakan parameter `class_weight='balanced'` pada SVM, sehingga class dengan sedikit sampel mendapat bobot lebih besar dalam proses training.

---

## 6. Alur Proses Lengkap (Step-by-Step)

### Step 1 — Validasi Dataset
- Scan folder val/ untuk mendapatkan daftar 86 nama class
- Hitung distribusi gambar per class
- Cek integritas file (file korup, format salah)

### Step 2 — Inisialisasi Model
- Load MTCNN dengan bobot pretrained (otomatis download dari PyTorch Hub)
- Load FaceNet InceptionResnetV1 dengan bobot VGGFace2 pretrained
- Freeze semua parameter FaceNet (tidak dilatih ulang)

### Step 3 — Ekstraksi Embedding
Untuk setiap gambar di folder training:
1. Buka gambar → konversi ke RGB
2. MTCNN mendeteksi wajah → crop 160×160, normalisasi ke [-1,1]
3. FaceNet melakukan forward pass → vektor 512 dimensi
4. L2-normalize vektor → simpan ke database

### Step 4 — Training SVM
- Load semua embedding dari database
- Encode label class ke integer (LabelEncoder)
- Train `SVC(kernel='rbf', C=10, class_weight='balanced')`
- Simpan classifier ke file `.pkl`

### Step 5 — Evaluasi
- Jalankan pipeline lengkap pada val set
- Hitung Top-1 dan Top-5 accuracy
- Buat confusion matrix, per-class accuracy chart

### Step 6 — Real-time Inference
- Buka kamera → baca frame per frame
- Setiap frame: MTCNN → FaceNet → cosine similarity
- Tampilkan bounding box + nama + similarity score

---

## 7. Teknologi dan Library

| Library | Versi | Fungsi |
|---------|-------|--------|
| `facenet-pytorch` | ≥2.5.3 | MTCNN + InceptionResnetV1 |
| `torch` | ≥2.0.0 | Framework deep learning |
| `torchvision` | ≥0.15.0 | Transformasi gambar |
| `scikit-learn` | ≥1.3.0 | SVM, LabelEncoder, metrik evaluasi |
| `opencv-python` | ≥4.8.0 | Kamera real-time, drawing |
| `numpy` | ≥1.24.0 | Operasi matriks embedding |
| `Pillow` | ≥10.0.0 | Load dan konversi gambar |
| `matplotlib` / `seaborn` | - | Visualisasi (t-SNE, confusion matrix) |

---

## 8. Metrik Evaluasi

### 8.1 Definisi Metrik

**Top-1 Accuracy:**  
Persentase gambar di mana prediksi pertama (tertinggi) adalah benar.

```
Top-1 Accuracy = Jumlah prediksi benar / Total gambar test
```

**Top-5 Accuracy:**  
Persentase gambar di mana identitas yang benar ada di antara 5 prediksi teratas.

**Detection Rate:**  
Persentase gambar di mana MTCNN berhasil mendeteksi setidaknya satu wajah.

**Cosine Similarity Threshold (RECOG_THRESH):**  
Batas minimum similarity agar prediksi dianggap "dikenal". Di bawah ini → "Unknown".

### 8.2 Target vs Realita

| Metrik | Target PRD | Estimasi Aktual |
|--------|-----------|-----------------|
| Top-1 Accuracy | ≥ 90% | 60–80% (dataset kecil) |
| Top-5 Accuracy | ≥ 97% | 80–90% |
| Avg Inference | ≤ 500ms | ~50–200ms (GPU) |
| Detection Rate | - | ~85–95% |

**Catatan:** Target 90% sulit dicapai dengan rata-rata 4 foto/orang. Untuk mencapai target tersebut dibutuhkan **minimal 15–20 foto/orang** dengan variasi pose dan pencahayaan.

---

## 9. Saran Peningkatan Akurasi

### 9.1 Tambah Data Training (Paling Efektif)

| Foto/orang | Estimasi Top-1 Accuracy |
|-----------|------------------------|
| 4 (saat ini) | 60–70% |
| 10 | 70–80% |
| 15–20 | 75–85% |
| 30+ | 85–95% |

**Variasi foto yang direkomendasikan:**
- Berbagai sudut: frontal, 30° kiri, 30° kanan, sedikit atas/bawah
- Berbagai pencahayaan: terang, redup, backlight, lampu samping
- Berbagai ekspresi: netral, senyum, serius
- Berbagai jarak: dekat (~50cm), menengah (~1m)

### 9.2 Fine-tune FaceNet (Opsional, Butuh Lebih Banyak Data)

Jika setiap orang memiliki ≥50 foto, FaceNet bisa di-fine-tune pada dataset kita dengan triplet loss. Ini akan membuat embedding lebih diskriminatif untuk identitas yang spesifik.

### 9.3 Data Augmentation

Untuk mengatasi sedikitnya data, augmentasi bisa dilakukan saat ekstraksi embedding:
- Horizontal flip
- Slight rotation (±10°)
- Brightness/contrast variation

Setiap gambar asli menghasilkan 3–5 embedding, menambah ukuran database efektif.

---

## 10. Pertanyaan yang Mungkin Ditanyakan Dosen

**Q: Mengapa tidak menggunakan CNN biasa untuk klasifikasi?**  
A: CNN klasifikasi membutuhkan minimum 50–200 gambar per class untuk generalisasi yang baik. Dataset kami hanya punya 4 gambar/class sehingga CNN akan overfitting parah. FaceNet menggunakan metric learning (triplet loss) yang memang dirancang untuk skenario few-shot, dan bobot pretrained-nya sudah mengandung pengetahuan dari 3,3 juta wajah.

**Q: Apa itu embedding dan mengapa berukuran 512 dimensi?**  
A: Embedding adalah representasi numerik wajah sebagai vektor 512 angka. Setiap angka merepresentasikan fitur tertentu yang dipelajari model. Ukuran 512 adalah trade-off antara daya ekspresif (semakin besar semakin detail) dan efisiensi komputasi. FaceNet menemukan bahwa 512 dimensi sudah cukup untuk membedakan jutaan identitas.

**Q: Mengapa menggunakan cosine similarity dan bukan Euclidean distance?**  
A: Keduanya valid dan menghasilkan ranking yang sama untuk vektor L2-normalized. Cosine similarity digunakan karena nilainya dalam rentang [-1, 1] yang lebih mudah diinterpretasikan. Setelah L2-normalisasi, cosine similarity = dot product, yang sangat cepat dihitung dengan operasi matriks.

**Q: Bagaimana sistem menentukan seseorang sebagai "Unknown"?**  
A: Jika cosine similarity antara wajah yang terdeteksi dan identitas terdekat di database lebih kecil dari threshold (default 0.50), sistem tidak berani membuat prediksi dan menampilkan "Unknown". Ini penting agar sistem tidak salah mengidentifikasi orang yang tidak ada di database.

**Q: Apa risiko dan limitasi sistem ini?**  
A:
- **False positive:** Wajah yang mirip bisa salah diidentifikasi, terutama dengan data training sedikit
- **Lighting sensitivity:** Pencahayaan ekstrem bisa mengubah embedding secara signifikan
- **Pose sensitivity:** Wajah dari samping mungkin tidak terdeteksi MTCNN
- **Skalabilitas:** Dengan database besar (ribuan orang), linear scan cosine similarity menjadi lambat — perlu index seperti FAISS

**Q: Mengapa memakai SVM dan bukan hanya cosine similarity dari awal?**  
A: SVM dilatih sebagai baseline dan untuk evaluasi awal. Saat testing real-time ditemukan bahwa SVM probability tidak cocok untuk banyak class (probability terlalu kecil). Cosine similarity kemudian dipilih untuk real-time karena lebih intuitif dan performanya lebih baik untuk dataset kecil. SVM tetap berguna sebagai perbandingan dan bisa lebih akurat jika data training cukup banyak.

**Q: Bagaimana performa sistem secara real-time?**  
A: Dengan GPU, inferensi per frame membutuhkan sekitar 50–200ms (5–20 FPS). Bottleneck utama adalah MTCNN (face detection), bukan FaceNet. Optimisasi bisa dilakukan dengan memproses setiap 2 frame, memperkecil resolusi input, atau menggunakan detector yang lebih ringan.

**Q: Apakah sistem ini bisa untuk lebih dari 86 orang?**  
A: Ya, sistem ini sangat mudah di-scale. Untuk menambah identitas baru, cukup tambahkan foto ke folder dataset, jalankan ulang ekstraksi embedding (Section 3 notebook), dan latih ulang SVM. Tidak perlu melatih ulang FaceNet sama sekali karena FaceNet berfungsi sebagai feature extractor universal.

---

## 11. Ringkasan Arsitektur Final

```
┌─────────────────────────────────────────────────────────────┐
│                     TRAINING PHASE                          │
│                                                             │
│  dataset_yolo2/train/{nama}/foto.png                        │
│              │                                              │
│              ▼                                              │
│         MTCNN (pretrained)                                  │
│         → Crop wajah 160×160                                │
│              │                                              │
│              ▼                                              │
│         FaceNet VGGFace2 (pretrained, frozen)               │
│         → Embedding 512-dim                                 │
│              │                                              │
│              ▼                                              │
│         L2 Normalization                                    │
│         → embeddings_db.npy  (355 × 512)                    │
│         → embeddings_labels.npy                             │
│              │                                              │
│              ▼                                              │
│         SVM (RBF, C=10, balanced)  [opsional, untuk eval]   │
│         → facenet_classifier.pkl                            │
└─────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────┐
│                   INFERENCE PHASE (Real-time)               │
│                                                             │
│  Frame Kamera                                               │
│       │                                                     │
│       ▼                                                     │
│  MTCNN → Crop wajah(s)                                      │
│       │                                                     │
│       ▼                                                     │
│  FaceNet → Embedding query (512-dim, L2-normalized)         │
│       │                                                     │
│       ▼                                                     │
│  Cosine Similarity vs embeddings_db.npy                     │
│  → Ambil max similarity per class                           │
│  → Jika max_sim ≥ 0.50 → tampilkan nama                    │
│  → Jika max_sim < 0.50 → "Unknown"                         │
│       │                                                     │
│       ▼                                                     │
│  OpenCV: tampilkan bounding box + nama + similarity bar     │
└─────────────────────────────────────────────────────────────┘
```

---

*Dokumen ini dibuat berdasarkan implementasi aktual sistem face recognition pada dataset lokal 86 identitas.*
