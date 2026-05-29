-- ============================================================
-- Migration: Face Recognition Integration
-- File     : 001_face_recognition.sql
-- Deskripsi: Tambah kolom face recognition ke tabel kehadiran
--            dan buat tabel wajah_enrollment baru.
--
-- AMAN dijalankan pada database yang sudah berisi data.
-- Semua kolom baru bersifat NULL / memiliki DEFAULT — data lama tidak terpengaruh.
--
-- Cara menjalankan:
--   mysql -u <user> -p <nama_database> < migrations/001_face_recognition.sql
-- ============================================================

-- ── 1. Tabel: kehadiran ──────────────────────────────────────────────────────
-- Tambah metode_absensi dan face_similarity (keduanya nullable)

ALTER TABLE kehadiran
    ADD COLUMN metode_absensi ENUM('qr', 'selfie', 'face_recognition') NULL
        COMMENT 'Metode absensi. NULL = data sebelum fitur ini ditambahkan.',
    ADD COLUMN face_similarity FLOAT NULL
        COMMENT 'Cosine similarity hasil face recognition (0.0 - 1.0). NULL jika bukan face_recognition.';


-- ── 2. Tabel: kehadiran_piket ────────────────────────────────────────────────
-- Tambah foto_selfie, metode_absensi, dan face_similarity (semua nullable)

ALTER TABLE kehadiran_piket
    ADD COLUMN foto_selfie VARCHAR(500) NULL
        COMMENT 'Path relatif foto selfie dari folder uploads/. NULL jika absensi via QR.',
    ADD COLUMN metode_absensi ENUM('qr', 'selfie', 'face_recognition') NULL
        COMMENT 'Metode absensi. NULL = data sebelum fitur ini ditambahkan.',
    ADD COLUMN face_similarity FLOAT NULL
        COMMENT 'Cosine similarity hasil face recognition. NULL jika bukan face_recognition.';


-- ── 3. Tabel: kehadiran_kegiatan ─────────────────────────────────────────────
-- Tambah metode_absensi dan face_similarity (keduanya nullable)
-- Catatan: kolom foto_selfie sudah ada di tabel ini

ALTER TABLE kehadiran_kegiatan
    ADD COLUMN metode_absensi ENUM('qr', 'selfie', 'face_recognition') NULL
        COMMENT 'Metode absensi. NULL = data sebelum fitur ini ditambahkan.',
    ADD COLUMN face_similarity FLOAT NULL
        COMMENT 'Cosine similarity hasil face recognition. NULL jika bukan face_recognition.';


-- ── 4. Tabel baru: wajah_enrollment ─────────────────────────────────────────
-- Pemetaan class_name model (contoh: "abrar") ke pengguna_id di database.
-- Admin yang menghubungkan mapping ini melalui UI /admin/face-enrollment.

CREATE TABLE IF NOT EXISTS wajah_enrollment (
    id                INT          NOT NULL AUTO_INCREMENT,
    pengguna_id       INT          NOT NULL  COMMENT 'FK ke pengguna.id — satu pengguna hanya boleh satu enrollment',
    class_name        VARCHAR(100) NOT NULL  COMMENT 'Nama kelas dari label_map.json (lowercase, contoh: "abrar")',
    terdaftar_pada    DATETIME     NOT NULL  DEFAULT CURRENT_TIMESTAMP,
    didaftarkan_oleh  INT          NOT NULL  COMMENT 'FK ke pengguna.id — admin yang mendaftarkan',
    catatan           VARCHAR(255) NULL      COMMENT 'Catatan opsional dari admin',
    aktif             TINYINT(1)   NOT NULL  DEFAULT 1,

    PRIMARY KEY (id),

    -- Satu pengguna hanya boleh punya satu enrollment
    UNIQUE KEY unique_pengguna_enrollment (pengguna_id),
    -- Satu class_name hanya boleh dipetakan ke satu pengguna
    UNIQUE KEY unique_class_name_enrollment (class_name),

    INDEX idx_wajah_enrollment_aktif (aktif),

    CONSTRAINT fk_wajah_enrollment_pengguna
        FOREIGN KEY (pengguna_id) REFERENCES pengguna(id)
        ON DELETE CASCADE
        ON UPDATE CASCADE,

    CONSTRAINT fk_wajah_enrollment_admin
        FOREIGN KEY (didaftarkan_oleh) REFERENCES pengguna(id)
        ON DELETE RESTRICT
        ON UPDATE CASCADE
)
ENGINE=InnoDB
DEFAULT CHARSET=utf8mb4
COLLATE=utf8mb4_unicode_ci
COMMENT='Pemetaan class_name model face recognition ke pengguna database.';


-- ── Verifikasi ────────────────────────────────────────────────────────────────
-- Jalankan ini setelah migration untuk memastikan semua kolom ada:

SELECT
    'kehadiran' AS tabel,
    COUNT(*) AS total_baris,
    SUM(CASE WHEN metode_absensi IS NOT NULL THEN 1 ELSE 0 END) AS baris_dengan_metode
FROM kehadiran

UNION ALL

SELECT
    'kehadiran_piket',
    COUNT(*),
    SUM(CASE WHEN metode_absensi IS NOT NULL THEN 1 ELSE 0 END)
FROM kehadiran_piket

UNION ALL

SELECT
    'kehadiran_kegiatan',
    COUNT(*),
    SUM(CASE WHEN metode_absensi IS NOT NULL THEN 1 ELSE 0 END)
FROM kehadiran_kegiatan

UNION ALL

SELECT
    'wajah_enrollment',
    COUNT(*),
    0
FROM wajah_enrollment;
