/**
 * faceEnrollmentController.js
 * CRUD untuk pemetaan class_name (model face recognition) ↔ pengguna_id (database).
 * Hanya Admin yang bisa mengakses semua endpoint di sini.
 *
 * Enrollment = admin menghubungkan "abrar" (class dari model) dengan Abrar Fatih (pengguna_id=42).
 * Setelah enrollment, sistem akan memverifikasi wajah selfie saat absensi.
 */

const path = require('path');
const fs   = require('fs');
const { WajahEnrollment, Pengguna } = require('../models');
const { checkFaceServiceHealth }    = require('../services/faceService');

// Path ke label_map.json — bisa di-override via env var
const LABEL_MAP_PATH = process.env.LABEL_MAP_PATH
    || path.join(__dirname, '..', '..', 'face-service', 'model_output', 'label_map.json');

/**
 * GET /api/face-enrollment/class-names
 * Kembalikan semua class_name yang tersedia di model (baca dari label_map.json).
 * Tidak butuh face-service sedang berjalan.
 */
exports.listClassNames = async (req, res) => {
    try {
        if (!fs.existsSync(LABEL_MAP_PATH)) {
            return res.status(503).json({
                sukses: false,
                pesan: `label_map.json tidak ditemukan di: ${LABEL_MAP_PATH}. `
                    + 'Pastikan LABEL_MAP_PATH sudah benar di .env backend.'
            });
        }

        const raw       = fs.readFileSync(LABEL_MAP_PATH, 'utf-8');
        const labelMap  = JSON.parse(raw);
        const classNames = labelMap.class_names || Object.values(labelMap.idx_to_class || {});

        return res.json({
            sukses: true,
            data: classNames.sort(),
            total: classNames.length
        });
    } catch (err) {
        console.error('Error listClassNames:', err);
        return res.status(500).json({ sukses: false, pesan: 'Gagal membaca daftar class name' });
    }
};

/**
 * GET /api/face-enrollment
 * List semua enrollment beserta data pengguna.
 */
exports.listEnrollment = async (req, res) => {
    try {
        const enrollments = await WajahEnrollment.findAll({
            include: [
                {
                    model: Pengguna,
                    as: 'pengguna',
                    attributes: ['id', 'nama_lengkap', 'nama_panggilan', 'nim']
                }
            ],
            order: [['terdaftar_pada', 'DESC']]
        });

        const totalAnggota = await Pengguna.count({
            where: { peran: 'anggota', aktif: true }
        });

        return res.json({
            sukses: true,
            data: enrollments,
            total_terdaftar: enrollments.length,
            total_anggota: totalAnggota
        });
    } catch (err) {
        console.error('Error listEnrollment:', err);
        return res.status(500).json({ sukses: false, pesan: 'Gagal mengambil data enrollment' });
    }
};

/**
 * POST /api/face-enrollment
 * Daftarkan pemetaan baru.
 * Body: { pengguna_id: number, class_name: string, catatan?: string }
 */
exports.buatEnrollment = async (req, res) => {
    try {
        const { pengguna_id, class_name, catatan } = req.body;

        if (!pengguna_id || !class_name) {
            return res.status(400).json({
                sukses: false,
                pesan: 'pengguna_id dan class_name wajib diisi'
            });
        }

        // Validasi pengguna ada
        const pengguna = await Pengguna.findByPk(pengguna_id, {
            attributes: ['id', 'nama_lengkap', 'nama_panggilan']
        });
        if (!pengguna) {
            return res.status(404).json({ sukses: false, pesan: 'Pengguna tidak ditemukan' });
        }

        // Validasi class_name valid (ada di label_map)
        if (fs.existsSync(LABEL_MAP_PATH)) {
            const labelMap   = JSON.parse(fs.readFileSync(LABEL_MAP_PATH, 'utf-8'));
            const validNames = labelMap.class_names || Object.values(labelMap.idx_to_class || {});
            if (!validNames.includes(class_name)) {
                return res.status(400).json({
                    sukses: false,
                    pesan: `class_name "${class_name}" tidak ditemukan di model. `
                        + 'Gunakan GET /api/face-enrollment/class-names untuk melihat daftar yang valid.'
                });
            }
        }

        // Cek duplikat pengguna_id
        const existingByPengguna = await WajahEnrollment.findOne({ where: { pengguna_id } });
        if (existingByPengguna) {
            return res.status(400).json({
                sukses: false,
                pesan: `Anggota "${pengguna.nama_lengkap}" sudah memiliki enrollment. Hapus dulu sebelum mendaftarkan ulang.`
            });
        }

        // Cek duplikat class_name
        const existingByClass = await WajahEnrollment.findOne({ where: { class_name } });
        if (existingByClass) {
            return res.status(400).json({
                sukses: false,
                pesan: `class_name "${class_name}" sudah digunakan oleh anggota lain.`
            });
        }

        const enrollment = await WajahEnrollment.create({
            pengguna_id,
            class_name: class_name.trim().toLowerCase(),
            didaftarkan_oleh: req.pengguna.id,
            catatan: catatan || null,
            aktif: true
        });

        return res.status(201).json({
            sukses: true,
            pesan: `Enrollment berhasil. "${pengguna.nama_lengkap}" dipetakan ke class "${class_name}".`,
            data: {
                id: enrollment.id,
                pengguna_id,
                nama_pengguna: pengguna.nama_lengkap,
                class_name: enrollment.class_name,
                terdaftar_pada: enrollment.terdaftar_pada
            }
        });
    } catch (err) {
        console.error('Error buatEnrollment:', err);
        return res.status(500).json({ sukses: false, pesan: 'Gagal mendaftarkan enrollment' });
    }
};

/**
 * DELETE /api/face-enrollment/:id
 * Hapus enrollment berdasarkan ID.
 */
exports.hapusEnrollment = async (req, res) => {
    try {
        const enrollment = await WajahEnrollment.findByPk(req.params.id, {
            include: [{ model: Pengguna, as: 'pengguna', attributes: ['nama_lengkap'] }]
        });

        if (!enrollment) {
            return res.status(404).json({ sukses: false, pesan: 'Enrollment tidak ditemukan' });
        }

        const namaAnggota = enrollment.pengguna?.nama_lengkap || `ID ${enrollment.pengguna_id}`;
        await enrollment.destroy();

        return res.json({
            sukses: true,
            pesan: `Enrollment "${namaAnggota}" berhasil dihapus.`
        });
    } catch (err) {
        console.error('Error hapusEnrollment:', err);
        return res.status(500).json({ sukses: false, pesan: 'Gagal menghapus enrollment' });
    }
};

/**
 * GET /api/face-service/health
 * Cek apakah Python face-service sedang berjalan.
 */
exports.faceServiceHealth = async (req, res) => {
    const isUp = await checkFaceServiceHealth();
    return res.json({ sukses: true, face_service_up: isUp });
};
