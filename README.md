# HMSI Absensi + Face Recognition

Aplikasi absensi HMSI dengan verifikasi wajah (FaceNet + MTCNN). Sistem terdiri dari tiga layanan: backend Express, frontend Next.js, dan face-service (FastAPI).

## Kelompok 07
1. Nayla Nurul Afifah (2311522002)
2. Trilen Surya Ningsih (2311522004)
3. Muhammad Ardra Pramana As (2311523016)
4. Dimas Radithya Nurizkitha (2311523026)

Ini merupakan tugas besar mata kuliah Aplikasi Pembelajaran Mesin.

## Ringkasan Layanan
| Layanan | Folder | Peran | Port Default |
| --- | --- | --- | --- |
| Backend | `backend/` | REST API, auth, absensi, integrasi face-service | 5000 |
| Frontend | `frontend/` | UI web absensi | 3000 |
| Face Service | `face-service/` | Deteksi dan pengenalan wajah | 8000 |

## Prasyarat
- Node.js 18.x (sesuai `engines` di `backend/package.json` dan `frontend/package.json`).
- Python 3.9+ (disarankan 3.10+) untuk `face-service`.
- MySQL 8+.

## Quick Start
1. Siapkan database MySQL dan jalankan migrasi.
2. Jalankan `face-service`, lalu `backend`, dan terakhir `frontend`.
3. Buka `http://localhost:3000`.

## Konfigurasi Environment
### 1) Backend (`backend/.env`)
Buat file `backend/.env` (jika belum ada):

```env
# Server
PORT=5000
FRONTEND_URL=http://localhost:3000

# Database
DB_HOST=localhost
DB_PORT=3306
DB_NAME=hmsi_absensi
DB_USER=root
DB_PASSWORD=your_password

# Auth
JWT_SECRET=your_jwt_secret
JWT_EXPIRES_IN=7d

# Face recognition
FACE_SERVICE_URL=http://localhost:8000
FACE_SERVICE_SECRET=change-me-in-production
# Jika true dan face-service down, absensi selfie ditolak
FACE_RECOGNITION_REQUIRED=false
# Opsional, jika lokasi label_map.json berbeda
# LABEL_MAP_PATH=../face-service/model_output/label_map.json
```

### 2) Frontend (`frontend/.env`)
Sudah tersedia `frontend/.env`. Pastikan nilainya mengarah ke backend:

```env
NEXT_PUBLIC_API_URL=http://localhost:5000/api
```

### 3) Face Service (`face-service/.env`)
Sudah tersedia `face-service/.env`. Contoh nilai:

```env
MODEL_DIR=model_output
RECOG_THRESH=0.50
FACE_MIN_SIZE=40
DET_CONF_MIN=0.80
FACE_SERVICE_PORT=8000
FACE_SERVICE_SECRET=change-me-in-production
```

**Catatan penting:** Pastikan `FACE_SERVICE_SECRET` di backend dan face-service sama.

## Setup Database
1. Buat database MySQL, misalnya `hmsi_absensi`.
2. Jalankan migrasi tambahan fitur face recognition (aman dijalankan jika database sudah ada):

```bash
mysql -u <user> -p <nama_database> < backend/migrations/001_face_recognition.sql
```

3. (Opsional) Jalankan seeder untuk data awal **(akan menghapus semua tabel dan data)**:

```bash
cd backend
npm run seed
```

Seeder akan membuat admin awal:
- Username: `adminhmsi<kode_tahun>`
- Password: `HidupRTK2526`

## Menjalankan Aplikasi (Development)
### 1) Face Service (FastAPI)
```bash
cd face-service
python -m venv .venv
# Windows
.\.venv\Scripts\activate
# macOS/Linux
# source .venv/bin/activate

pip install -r requirements.txt
python main.py
```
Service berjalan di `http://localhost:8000`.

### 2) Backend (Express)
```bash
cd backend
npm install
npm run dev
```
API berjalan di `http://localhost:5000` dan health check di `http://localhost:5000/health`.

### 3) Frontend (Next.js)
```bash
cd frontend
npm install
npm run dev
```
Frontend berjalan di `http://localhost:3000`.

## Alur Singkat Penggunaan
1. Jalankan MySQL, lalu start `face-service` lalu `backend` lalu `frontend`.
2. Login sebagai admin, buat data anggota/divisi/rapat/kegiatan.
3. Daftarkan pemetaan wajah melalui menu Face Enrollment (backend akan membaca `label_map.json`).
4. Absensi dengan selfie akan menggunakan face recognition jika service tersedia.

## Validasi Cepat
- Backend health: `http://localhost:5000/health`
- Face-service health: `http://localhost:8000/health`

## Troubleshooting
- **`label_map.json` tidak ditemukan**: pastikan file ada di `face-service/model_output/` atau set `LABEL_MAP_PATH` di `backend/.env`.
- **Face service 403**: pastikan `FACE_SERVICE_SECRET` sama di backend dan face-service.
- **Database tidak terkoneksi**: cek kredensial `DB_*` di `backend/.env`.
- **Masih dianggap selfie biasa**: pastikan `FACE_SERVICE_URL` benar dan `face-service` aktif.

## Catatan Tambahan
- File artefak model berada di `face-service/model_output/` (embeddings dan label map). Pastikan folder ini tidak kosong.
- Untuk produksi, gunakan secret yang kuat dan atur CORS pada `FRONTEND_URL`.
