"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import api from "@/lib/api";
import FaceCapture from "@/components/FaceCapture/FaceCapture";
import styles from "./scan.module.css";

type Mode = "rapat" | "kegiatan" | "piket";

interface RapatItem {
  id: number;
  nama: string;
  tanggal_rapat: string;
  waktu_rapat: string | null;
  lokasi: string | null;
  jenis_rapat?: { nama: string };
}

interface KegiatanItem {
  id: number;
  nama: string;
  tanggal_kegiatan: string;
  waktu_kegiatan: string | null;
  lokasi: string | null;
}

interface JadwalSaya {
  hariIni: string;
  statusHariIni: {
    hariPiket: boolean;
    sudahAbsen: boolean;
    waktuScan: string | null;
  };
}

interface AbsenResult {
  sukses: boolean;
  pesan?: string;
  tipe: Mode;
  data?: any;
}

interface SelfiePreview {
  file: File;
  preview: string;
}

function detectInAppBrowser(): string | null {
  if (typeof navigator === "undefined") return null;
  const ua = navigator.userAgent || navigator.vendor || "";

  if (/FBAN|FBAV/i.test(ua)) return "Facebook";
  if (/Instagram/i.test(ua)) return "Instagram";
  if (/Line\//i.test(ua)) return "LINE";
  if (/Twitter|X\//i.test(ua)) return "Twitter/X";
  if (/MicroMessenger/i.test(ua)) return "WeChat";
  if (/Snapchat/i.test(ua)) return "Snapchat";
  if (/TikTok/i.test(ua)) return "TikTok";
  if (/WhatsApp/i.test(ua)) return "WhatsApp";

  return null;
}

function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

function getCameraErrorMessage(err: any): string {
  const name = err?.name || "";
  const msg = err?.message || "";

  if (
    name === "NotAllowedError" ||
    msg.includes("Permission denied") ||
    msg.includes("not allowed")
  ) {
    return "Izin kamera ditolak. Aktifkan izin kamera untuk situs ini, lalu refresh halaman.";
  }
  if (name === "NotFoundError" || msg.includes("Requested device not found")) {
    return "Kamera tidak ditemukan di perangkat ini.";
  }
  if (
    name === "NotReadableError" ||
    msg.includes("Could not start video source")
  ) {
    return "Kamera sedang digunakan aplikasi lain. Tutup aplikasi lain lalu coba lagi.";
  }
  if (name === "SecurityError") {
    return "Akses kamera diblokir. Pastikan Anda mengakses lewat HTTPS.";
  }

  return `Gagal mengakses kamera: ${msg || "Error tidak diketahui"}`;
}

export default function ScanPage() {
  const [mode, setMode] = useState<Mode | null>(null);
  const [rapatList, setRapatList] = useState<RapatItem[]>([]);
  const [kegiatanList, setKegiatanList] = useState<KegiatanItem[]>([]);
  const [jadwalSaya, setJadwalSaya] = useState<JadwalSaya | null>(null);
  const [selectedRapatId, setSelectedRapatId] = useState<number | null>(null);
  const [selectedKegiatanId, setSelectedKegiatanId] = useState<number | null>(
    null,
  );
  const [selfie, setSelfie] = useState<SelfiePreview | null>(null);
  const [result, setResult] = useState<AbsenResult | null>(null);
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [loadingRapat, setLoadingRapat] = useState(false);
  const [loadingKegiatan, setLoadingKegiatan] = useState(false);
  const [loadingPiket, setLoadingPiket] = useState(false);
  const inAppBrowser =
    typeof window !== "undefined" ? detectInAppBrowser() : null;
  const currentUrl = typeof window !== "undefined" ? window.location.href : "";

  useEffect(() => {
    return () => {
      if (selfie) {
        URL.revokeObjectURL(selfie.preview);
      }
    };
  }, [selfie]);

  useEffect(() => {
    if (!mode) return;
    setError("");
    setSelfie(null);
    setSelectedRapatId(null);
    setSelectedKegiatanId(null);

    if (mode === "rapat") {
      setLoadingRapat(true);
      api
        .rapatAktif()
        .then((res) => {
          setRapatList(Array.isArray(res.data) ? res.data : []);
        })
        .catch((err: any) => {
          setError(err.message || "Gagal mengambil rapat aktif");
        })
        .finally(() => setLoadingRapat(false));
    }

    if (mode === "kegiatan") {
      setLoadingKegiatan(true);
      api
        .kegiatanAktif()
        .then((res) => {
          setKegiatanList(Array.isArray(res.data) ? res.data : []);
        })
        .catch((err: any) => {
          setError(err.message || "Gagal mengambil kegiatan aktif");
        })
        .finally(() => setLoadingKegiatan(false));
    }

    if (mode === "piket") {
      setLoadingPiket(true);
      api
        .jadwalSaya()
        .then((res) => {
          setJadwalSaya(res.data || null);
        })
        .catch((err: any) => {
          setError(err.message || "Gagal mengambil jadwal piket");
        })
        .finally(() => setLoadingPiket(false));
    }
  }, [mode]);

  /** Dipanggil oleh FaceCapture saat foto berhasil ditangkap */
  const handleCapture = (file: File, preview: string) => {
    if (selfie) {
      URL.revokeObjectURL(selfie.preview);
    }
    setSelfie({ file, preview });
    setError("");
  };

  const canSubmit = () => {
    if (!mode || !selfie) return false;
    if (mode === "rapat" && !selectedRapatId) return false;
    if (mode === "kegiatan" && !selectedKegiatanId) return false;
    if (mode === "piket") {
      if (!jadwalSaya?.statusHariIni?.hariPiket) return false;
      if (jadwalSaya.statusHariIni.sudahAbsen) return false;
    }
    return true;
  };

  const resetForm = () => {
    setResult(null);
    setError("");
    setSelfie(null);
    setSelectedRapatId(null);
    setSelectedKegiatanId(null);
  };

  const handleSubmit = async () => {
    if (!mode) return;
    setError("");

    if (!selfie) {
      setError("Foto selfie wajib diambil");
      return;
    }

    if (mode === "rapat" && !selectedRapatId) {
      setError("Pilih rapat terlebih dahulu");
      return;
    }

    if (mode === "kegiatan" && !selectedKegiatanId) {
      setError("Pilih kegiatan terlebih dahulu");
      return;
    }

    setIsSubmitting(true);
    try {
      let response: any;
      if (mode === "rapat" && selectedRapatId) {
        response = await api.absenRapatSelfie(selectedRapatId, selfie.file);
      } else if (mode === "kegiatan" && selectedKegiatanId) {
        response = await api.absenKegiatanSelfie(
          selectedKegiatanId,
          selfie.file,
        );
      } else if (mode === "piket") {
        response = await api.absenPiketSelfie(selfie.file);
      }

      if (response) {
        setResult({
          sukses: response.sukses,
          pesan: response.pesan,
          tipe: mode,
          data: response.data,
        });
      }
    } catch (err: any) {
      setError(err.message || "Gagal mencatat kehadiran");
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatDate = (date: string) =>
    new Date(date).toLocaleDateString("id-ID", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });

  const formatTime = (date: string) =>
    new Date(date).toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });

  return (
    <motion.div
      className={styles.container}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
    >
      <div className={styles.header}>
        <div className={styles.headerIcon}>
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
            <circle cx="12" cy="13" r="4" />
          </svg>
        </div>
        <div>
          <h1>Absensi</h1>
          <p>Selfie cepat</p>
        </div>
      </div>

      {inAppBrowser && (
        <motion.div
          className={styles.inAppWarning}
          initial={{ opacity: 0, y: -10 }}
          animate={{ opacity: 1, y: 0 }}
        >
          <div className={styles.warningIcon}>
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
          </div>
          <p>
            Anda membuka di browser <strong>{inAppBrowser}</strong> yang mungkin
            tidak bisa mengakses kamera.
          </p>
          <p className={styles.warningHint}>
            {isIOS()
              ? 'Tap ikon ⋯ di bawah → pilih "Buka di Safari"'
              : 'Tap ikon ⋮ di kanan atas → pilih "Buka di Chrome"'}
          </p>
          <button
            className={styles.copyLinkBtn}
            onClick={() => {
              navigator.clipboard
                ?.writeText(currentUrl)
                .then(() => {
                  alert("Link berhasil disalin! Buka di Chrome atau Safari.");
                })
                .catch(() => {
                  prompt("Salin link ini:", currentUrl);
                });
            }}
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
            >
              <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
              <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
            </svg>
            Salin Link
          </button>
        </motion.div>
      )}

      {!result && (
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Pilih</h2>
          <div className={styles.modeGrid}>
            {(
              [
                { key: "rapat", label: "Rapat", desc: "Aktif" },
                { key: "kegiatan", label: "Kegiatan", desc: "Aktif" },
                { key: "piket", label: "Piket", desc: "Harian" },
              ] as { key: Mode; label: string; desc: string }[]
            ).map((item) => (
              <button
                key={item.key}
                className={`${styles.modeCard} ${mode === item.key ? styles.modeCardActive : ""}`}
                onClick={() => setMode(item.key)}
              >
                <div className={styles.modeIcon}>
                  {item.key === "rapat" && (
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                      <line x1="16" y1="2" x2="16" y2="6" />
                      <line x1="8" y1="2" x2="8" y2="6" />
                      <line x1="3" y1="10" x2="21" y2="10" />
                    </svg>
                  )}
                  {item.key === "kegiatan" && (
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path d="M12 2L2 7l10 5 10-5-10-5z" />
                      <path d="M2 17l10 5 10-5" />
                      <path d="M2 12l10 5 10-5" />
                    </svg>
                  )}
                  {item.key === "piket" && (
                    <svg
                      width="18"
                      height="18"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <circle cx="12" cy="12" r="10" />
                      <polyline points="12 6 12 12 16 14" />
                    </svg>
                  )}
                </div>
                <div className={styles.modeTitle}>{item.label}</div>
                <div className={styles.modeDesc}>{item.desc}</div>
              </button>
            ))}
          </div>
        </div>
      )}

      {!result && mode && (
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Agenda</h2>

          {mode === "rapat" && (
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Rapat aktif</label>
              <select
                className={styles.selectInput}
                value={selectedRapatId || ""}
                onChange={(e) =>
                  setSelectedRapatId(
                    e.target.value ? Number(e.target.value) : null,
                  )
                }
                disabled={loadingRapat}
              >
                <option value="">
                  {loadingRapat ? "Memuat rapat..." : "Pilih rapat"}
                </option>
                {rapatList.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.nama} • {formatDate(r.tanggal_rapat)}
                  </option>
                ))}
              </select>
              {!loadingRapat && rapatList.length === 0 && (
                <p className={styles.helperText}>Belum ada rapat aktif</p>
              )}
            </div>
          )}

          {mode === "kegiatan" && (
            <div className={styles.field}>
              <label className={styles.fieldLabel}>Kegiatan aktif</label>
              <select
                className={styles.selectInput}
                value={selectedKegiatanId || ""}
                onChange={(e) =>
                  setSelectedKegiatanId(
                    e.target.value ? Number(e.target.value) : null,
                  )
                }
                disabled={loadingKegiatan}
              >
                <option value="">
                  {loadingKegiatan ? "Memuat kegiatan..." : "Pilih kegiatan"}
                </option>
                {kegiatanList.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.nama} • {formatDate(k.tanggal_kegiatan)}
                  </option>
                ))}
              </select>
              {!loadingKegiatan && kegiatanList.length === 0 && (
                <p className={styles.helperText}>Belum ada kegiatan aktif</p>
              )}
            </div>
          )}

          {mode === "piket" && (
            <div className={styles.piketInfo}>
              {loadingPiket && <p>Memuat jadwal piket...</p>}
              {!loadingPiket && jadwalSaya && (
                <>
                  <p>
                    Hari ini: <strong>{jadwalSaya.hariIni}</strong>
                  </p>
                  <p>
                    Status:{" "}
                    {jadwalSaya.statusHariIni.hariPiket
                      ? jadwalSaya.statusHariIni.sudahAbsen
                        ? "Sudah absen"
                        : "Hari piket Anda"
                      : "Bukan hari piket Anda"}
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {!result && mode && (
        <div className={styles.section}>
          <h2 className={styles.sectionTitle}>Selfie</h2>
          <FaceCapture
            onCapture={handleCapture}
            onError={(msg) => setError(msg)}
            disabled={isSubmitting}
            capturedPreview={selfie?.preview ?? null}
          />
        </div>
      )}

      {!result && (
        <div className={styles.submitRow}>
          <button
            className="btn btn-primary"
            onClick={handleSubmit}
            disabled={isSubmitting}
          >
            {isSubmitting ? "Mengirim..." : "Kirim Absensi"}
          </button>
        </div>
      )}

      {error && (
        <div className={styles.errorBox}>
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <p>{error}</p>
        </div>
      )}

      <AnimatePresence>
        {isSubmitting && (
          <motion.div
            className={styles.processingOverlay}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className="loader"></div>
            <p>Memproses...</p>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {result && (
          <motion.div
            className={styles.resultContainer}
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.95, opacity: 0 }}
          >
            {result.sukses ? (
              <div className={styles.resultSuccess}>
                <div className={styles.successIcon}>
                  <svg
                    width="64"
                    height="64"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
                    <polyline points="22 4 12 14.01 9 11.01" />
                  </svg>
                </div>
                <h2>Kehadiran Tercatat! 🎉</h2>
                <div className={styles.resultInfo}>
                  {result.tipe === "rapat" && (
                    <>
                      <div className={styles.infoItem}>
                        <span>Rapat</span>
                        <strong>{result.data?.rapat}</strong>
                      </div>
                      {result.data?.jenis_rapat && (
                        <div className={styles.infoItem}>
                          <span>Jenis</span>
                          <strong>{result.data.jenis_rapat}</strong>
                        </div>
                      )}
                      {result.data?.tanggal && (
                        <div className={styles.infoItem}>
                          <span>Tanggal</span>
                          <strong>{formatDate(result.data.tanggal)}</strong>
                        </div>
                      )}
                      {result.data?.lokasi && (
                        <div className={styles.infoItem}>
                          <span>Lokasi</span>
                          <strong>{result.data.lokasi}</strong>
                        </div>
                      )}
                      {result.data?.waktu_scan && (
                        <div className={styles.infoItem}>
                          <span>Waktu</span>
                          <strong>{formatTime(result.data.waktu_scan)}</strong>
                        </div>
                      )}
                      {result.data?.face_similarity != null && (
                        <div className={styles.infoItem}>
                          <span>Verifikasi Wajah</span>
                          <strong style={{ color: "#16a34a" }}>
                            ✓ {Math.round(result.data.face_similarity * 100)}%
                            cocok
                          </strong>
                        </div>
                      )}
                    </>
                  )}
                  {result.tipe === "kegiatan" && (
                    <>
                      <div className={styles.infoItem}>
                        <span>Kegiatan</span>
                        <strong>{result.data?.kegiatan}</strong>
                      </div>
                      {result.data?.tanggal && (
                        <div className={styles.infoItem}>
                          <span>Tanggal</span>
                          <strong>{formatDate(result.data.tanggal)}</strong>
                        </div>
                      )}
                      {result.data?.lokasi && (
                        <div className={styles.infoItem}>
                          <span>Lokasi</span>
                          <strong>{result.data.lokasi}</strong>
                        </div>
                      )}
                      {result.data?.waktu_scan && (
                        <div className={styles.infoItem}>
                          <span>Waktu</span>
                          <strong>{formatTime(result.data.waktu_scan)}</strong>
                        </div>
                      )}
                      {result.data?.face_similarity != null && (
                        <div className={styles.infoItem}>
                          <span>Verifikasi Wajah</span>
                          <strong style={{ color: "#16a34a" }}>
                            ✓ {Math.round(result.data.face_similarity * 100)}%
                            cocok
                          </strong>
                        </div>
                      )}
                    </>
                  )}
                  {result.tipe === "piket" && (
                    <>
                      <div className={styles.infoItem}>
                        <span>Piket</span>
                        <strong>{result.data?.hari}</strong>
                      </div>
                      {result.data?.tanggal && (
                        <div className={styles.infoItem}>
                          <span>Tanggal</span>
                          <strong>{formatDate(result.data.tanggal)}</strong>
                        </div>
                      )}
                      {result.data?.waktu_scan && (
                        <div className={styles.infoItem}>
                          <span>Waktu</span>
                          <strong>{formatTime(result.data.waktu_scan)}</strong>
                        </div>
                      )}
                      {result.data?.face_similarity != null && (
                        <div className={styles.infoItem}>
                          <span>Verifikasi Wajah</span>
                          <strong style={{ color: "#16a34a" }}>
                            ✓ {Math.round(result.data.face_similarity * 100)}%
                            cocok
                          </strong>
                        </div>
                      )}
                    </>
                  )}
                </div>
                <button className="btn btn-primary mt-4" onClick={resetForm}>
                  Selesai
                </button>
              </div>
            ) : (
              <div className={styles.resultError}>
                <div className={styles.errorIcon}>
                  <svg
                    width="64"
                    height="64"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                  >
                    <circle cx="12" cy="12" r="10" />
                    <line x1="15" y1="9" x2="9" y2="15" />
                    <line x1="9" y1="9" x2="15" y2="15" />
                  </svg>
                </div>
                <h2>Gagal Mencatat Kehadiran</h2>
                <p>{result.pesan || "Terjadi kesalahan"}</p>
                <button className="btn btn-secondary mt-4" onClick={resetForm}>
                  Coba Lagi
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
