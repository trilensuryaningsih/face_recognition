/**
 * faceService.js
 * HTTP client untuk berkomunikasi dengan Python face-service (FastAPI :8000).
 * Hanya digunakan secara internal oleh Express — tidak pernah dipanggil dari frontend.
 *
 * Semua fungsi melempar Error jika face-service tidak bisa dihubungi,
 * sehingga caller bisa memutuskan fallback atau reject request.
 */

const FACE_SERVICE_URL    = process.env.FACE_SERVICE_URL    || 'http://localhost:8000';
const FACE_SERVICE_SECRET = process.env.FACE_SERVICE_SECRET || 'change-me-in-production';
const TIMEOUT_MS          = 15_000; // 15 detik

/**
 * Kirim gambar ke face-service untuk dikenali.
 *
 * @param {Buffer} imageBuffer  - Buffer isi file gambar (jpg / png / webp)
 * @param {string} filename     - Nama file asli (digunakan sebagai filename di FormData)
 * @returns {Promise<{
 *   sukses: boolean,
 *   dikenali: boolean,
 *   class_name: string|null,
 *   similarity: number,
 *   det_confidence: number,
 *   pesan: string
 * }>}
 */
async function recognizeFace(imageBuffer, filename = 'selfie.jpg') {
    const formData = new FormData();
    const blob = new Blob([imageBuffer], { type: 'image/jpeg' });
    formData.append('file', blob, filename);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

    try {
        const response = await fetch(`${FACE_SERVICE_URL}/recognize`, {
            method: 'POST',
            headers: { 'x-internal-secret': FACE_SERVICE_SECRET },
            body: formData,
            signal: controller.signal,
        });

        if (!response.ok) {
            const text = await response.text().catch(() => '');
            throw new Error(`Face service error ${response.status}: ${text}`);
        }

        return await response.json();
    } finally {
        clearTimeout(timer);
    }
}

/**
 * Cek apakah face-service sedang berjalan (untuk health check endpoint admin).
 * @returns {Promise<boolean>}
 */
async function checkFaceServiceHealth() {
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3_000);

        const response = await fetch(`${FACE_SERVICE_URL}/health`, {
            headers: { 'x-internal-secret': FACE_SERVICE_SECRET },
            signal: controller.signal,
        });

        clearTimeout(timer);
        return response.ok;
    } catch {
        return false;
    }
}

module.exports = { recognizeFace, checkFaceServiceHealth };
