"use client";

/**
 * FaceCapture.tsx
 * Komponen reusable untuk mengambil foto selfie via webcam.
 *
 * Sesuai PRD Section 9.1:
 * - Akses navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user' } })
 * - Tampilkan video stream di <video>
 * - Tombol "Ambil Foto" → capture ke <canvas> → canvas.toBlob() → File
 * - Tampilkan preview gambar sebelum submit
 * - Handle error kamera dengan pesan yang jelas
 */

import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./FaceCapture.module.css";

export interface FaceCaptureProps {
  /** Dipanggil saat foto berhasil diambil */
  onCapture: (file: File, preview: string) => void;
  /** Dipanggil saat terjadi error kamera */
  onError?: (msg: string) => void;
  /** Nonaktifkan semua kontrol */
  disabled?: boolean;
  /** Label tombol kustom */
  label?: string;
  /** Foto yang sudah ditangkap sebelumnya (untuk tampilkan preview eksternal) */
  capturedPreview?: string | null;
}

function getCameraErrorMessage(err: unknown): string {
  const e = err as { name?: string; message?: string };
  const name = e?.name || "";
  const msg = e?.message || "";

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

export default function FaceCapture({
  onCapture,
  onError,
  disabled = false,
  label,
  capturedPreview = null,
}: FaceCaptureProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [isCameraActive, setIsCameraActive] = useState(false);
  const [preview, setPreview] = useState<string | null>(capturedPreview);
  const [cameraError, setCameraError] = useState("");
  const [isCapturing, setIsCapturing] = useState(false);

  // Sync preview dari parent jika berubah
  useEffect(() => {
    setPreview(capturedPreview);
  }, [capturedPreview]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
  }, []);

  // Cleanup saat unmount
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const startCamera = async () => {
    if (disabled) return;
    setCameraError("");

    if (streamRef.current) return; // sudah aktif

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user" },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setIsCameraActive(true);
    } catch (err) {
      const errMsg = getCameraErrorMessage(err);
      setCameraError(errMsg);
      onError?.(errMsg);
      stopCamera();
    }
  };

  const capturePhoto = () => {
    if (!videoRef.current || !canvasRef.current) {
      const errMsg = "Kamera belum siap. Coba aktifkan ulang kamera.";
      setCameraError(errMsg);
      onError?.(errMsg);
      return;
    }

    setIsCapturing(true);

    const video = videoRef.current;
    const canvas = canvasRef.current;
    const width = video.videoWidth || 640;
    const height = video.videoHeight || 480;

    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      const errMsg = "Gagal memproses foto. Coba lagi.";
      setCameraError(errMsg);
      onError?.(errMsg);
      setIsCapturing(false);
      return;
    }

    ctx.drawImage(video, 0, 0, width, height);

    canvas.toBlob(
      (blob) => {
        setIsCapturing(false);
        if (!blob) {
          const errMsg = "Gagal mengambil foto. Coba lagi.";
          setCameraError(errMsg);
          onError?.(errMsg);
          return;
        }

        const file = new File([blob], `selfie-${Date.now()}.jpg`, {
          type: "image/jpeg",
        });

        // Revoke URL lama
        if (preview) {
          URL.revokeObjectURL(preview);
        }

        const previewUrl = URL.createObjectURL(blob);
        setPreview(previewUrl);
        stopCamera();
        onCapture(file, previewUrl);
      },
      "image/jpeg",
      0.92,
    );
  };

  const handleReset = () => {
    if (preview) {
      URL.revokeObjectURL(preview);
    }
    setPreview(null);
    setCameraError("");
    startCamera();
  };

  const handleButtonClick = () => {
    if (disabled) return;
    if (!isCameraActive) {
      // Jika ada preview, reset dulu
      if (preview) {
        handleReset();
      } else {
        startCamera();
      }
    } else {
      capturePhoto();
    }
  };

  const buttonLabel = label
    ? label
    : isCameraActive
      ? "Ambil Foto"
      : preview
        ? "Ambil Ulang"
        : "Aktifkan Kamera";

  return (
    <div className={styles.wrapper}>
      {/* Preview area */}
      <div className={styles.previewArea}>
        {/* Overlay panduan */}
        {isCameraActive && (
          <div className={styles.faceGuide}>
            <div className={styles.faceOval} />
            <p className={styles.guideText}>
              Hadapkan wajah ke kamera, pastikan pencahayaan cukup
            </p>
          </div>
        )}

        {/* Video stream */}
        <video
          ref={videoRef}
          className={`${styles.video} ${isCameraActive ? styles.videoVisible : styles.videoHidden}`}
          muted
          playsInline
          aria-label="Live camera feed"
        />

        {/* Preview foto yang sudah diambil */}
        {!isCameraActive && preview && (
          <img
            src={preview}
            alt="Preview selfie"
            className={styles.previewImg}
          />
        )}

        {/* Placeholder kosong */}
        {!isCameraActive && !preview && (
          <div className={styles.placeholder}>
            <svg
              width="48"
              height="48"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.5"
            >
              <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
              <circle cx="12" cy="13" r="4" />
            </svg>
            <span>Belum ada foto</span>
          </div>
        )}

        {/* Canvas tersembunyi untuk capture */}
        <canvas ref={canvasRef} className={styles.hiddenCanvas} />
      </div>

      {/* Error message */}
      {cameraError && (
        <div className={styles.errorMsg} role="alert">
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="8" x2="12" y2="12" />
            <line x1="12" y1="16" x2="12.01" y2="16" />
          </svg>
          <span>{cameraError}</span>
        </div>
      )}

      {/* Preview sukses badge */}
      {!isCameraActive && preview && !cameraError && (
        <div className={styles.successBadge}>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
          >
            <polyline points="20 6 9 17 4 12" />
          </svg>
          <span>Foto siap dikirim</span>
        </div>
      )}

      {/* Tombol kontrol */}
      <button
        type="button"
        className={`${styles.captureBtn} ${isCameraActive ? styles.captureBtnActive : ""}`}
        onClick={handleButtonClick}
        disabled={disabled || isCapturing}
        aria-label={buttonLabel}
      >
        {isCapturing ? (
          <>
            <span className={styles.spinner} />
            Memproses...
          </>
        ) : (
          <>
            {isCameraActive ? (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <circle cx="12" cy="12" r="10" />
              </svg>
            ) : (
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="4" />
              </svg>
            )}
            {buttonLabel}
          </>
        )}
      </button>
    </div>
  );
}
