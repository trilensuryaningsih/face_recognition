"""
Real-time Face Recognition — MTCNN + FaceNet + Cosine Similarity
Pendekatan: nearest-neighbor cosine similarity pada embedding database.
Lebih akurat dari SVM probability untuk dataset kecil (< 20 foto/orang).

Jalankan : python realtime_recognition.py
Debug    : python realtime_recognition.py --debug
Tekan Q = keluar, D = toggle debug overlay.
"""

import argparse
import json
import time
from pathlib import Path

import cv2
import numpy as np
import torch
from facenet_pytorch import MTCNN, InceptionResnetV1
from PIL import Image

# ── Config ────────────────────────────────────────────────────────────────────
MODEL_DIR         = Path('model_output')
CAMERA_INDEX      = 0        # ganti ke 1 atau 2 jika kamera tidak terdeteksi
FRAME_WIDTH       = 1280
FRAME_HEIGHT      = 720
DETECTION_INTERVAL = 1       # proses setiap N frame (naikkan ke 2 jika FPS rendah)

# Cosine similarity threshold (lebih intuitif dari SVM probability):
#   1.0  = wajah identik
#   0.55-0.80 = orang yang sama (rentang normal FaceNet)
#   < 0.45 = kemungkinan orang berbeda
# Rekomendasi awal: 0.50. Turunkan ke 0.45 jika masih Unknown.
RECOG_THRESH = 0.50

FONT  = cv2.FONT_HERSHEY_SIMPLEX
TOP_K = 3

# ── Load label map ────────────────────────────────────────────────────────────
with open(MODEL_DIR / 'label_map.json', encoding='utf-8') as f:
    lm = json.load(f)

IDX_TO_CLASS  = {int(k): v for k, v in lm['idx_to_class'].items()}
CLASS_TO_IDX  = lm['class_to_idx']
CLASS_NAMES   = lm['class_names']
NUM_CLASSES   = lm['num_classes']

with open(MODEL_DIR / 'model_config.json', encoding='utf-8') as f:
    cfg = json.load(f)
FACE_MIN_SIZE = cfg.get('face_min_size', 40)

# ── Device ────────────────────────────────────────────────────────────────────
DEVICE = 'cuda' if torch.cuda.is_available() else 'cpu'
print(f'Device  : {DEVICE}')
if torch.cuda.is_available():
    print(f'GPU     : {torch.cuda.get_device_name(0)}')

# ── Load embedding database ───────────────────────────────────────────────────
print('Loading embedding database...')
DB_EMBEDDINGS = np.load(MODEL_DIR / 'embeddings_db.npy')      # (N, 512) L2-normalized
DB_LABELS     = np.load(MODEL_DIR / 'embeddings_labels.npy')  # (N,) class indices
print(f'  {DB_EMBEDDINGS.shape[0]} embedding, {NUM_CLASSES} class')

# ── Load MTCNN + FaceNet ──────────────────────────────────────────────────────
print('Loading MTCNN...')
mtcnn = MTCNN(
    image_size=160,
    keep_all=True,
    min_face_size=FACE_MIN_SIZE,
    thresholds=[0.6, 0.7, 0.7],
    post_process=True,
    device=DEVICE,
)

print('Loading FaceNet...')
facenet = InceptionResnetV1(pretrained='vggface2').eval().to(DEVICE)
for p in facenet.parameters():
    p.requires_grad = False

print(f'Siap. Threshold cosine: {RECOG_THRESH}  (edit RECOG_THRESH di file ini)\n')


# ── Cosine similarity recognition ────────────────────────────────────────────
def recognize_by_cosine(query_emb):
    """
    Bandingkan query embedding ke seluruh database menggunakan cosine similarity.
    Return (name, best_sim, top_k_list).
    Karena semua embedding L2-normalized, cosine sim = dot product.
    """
    # Hitung similarity ke semua embedding: (N,)
    sims = DB_EMBEDDINGS @ query_emb

    # Agregasi per class: ambil MAX similarity per class
    class_max_sim = {}
    for sim, lbl in zip(sims, DB_LABELS):
        cls_idx = int(lbl)
        if cls_idx not in class_max_sim or sim > class_max_sim[cls_idx]:
            class_max_sim[cls_idx] = float(sim)

    # Urutkan berdasarkan similarity
    sorted_cls = sorted(class_max_sim.items(), key=lambda x: x[1], reverse=True)

    best_idx, best_sim = sorted_cls[0]
    name = IDX_TO_CLASS[best_idx] if best_sim >= RECOG_THRESH else 'Unknown'

    top_k = [(IDX_TO_CLASS[idx], sim) for idx, sim in sorted_cls[:TOP_K]]
    return name, best_sim, top_k


# ── Per-frame inference ───────────────────────────────────────────────────────
def predict_frame(img_pil):
    boxes, probs, _ = mtcnn.detect(img_pil, landmarks=True)
    if boxes is None:
        return []

    faces = mtcnn(img_pil)
    if faces is None:
        return []
    if faces.ndim == 3:
        faces = faces.unsqueeze(0)

    results = []
    n = min(len(boxes), len(faces))

    with torch.no_grad():
        for i in range(n):
            det_conf = float(probs[i]) if probs[i] is not None else 0.0
            if det_conf < 0.80:
                continue

            face_t = faces[i].unsqueeze(0).to(DEVICE)
            emb    = facenet(face_t).cpu().numpy()[0]
            emb    = emb / (np.linalg.norm(emb) + 1e-8)

            name, best_sim, top_k = recognize_by_cosine(emb)

            x1, y1, x2, y2 = [int(v) for v in boxes[i]]
            results.append({
                'bbox':     (x1, y1, x2, y2),
                'name':     name,
                'sim':      best_sim,
                'det_conf': det_conf,
                'top_k':    top_k,
            })

    return results


# ── Drawing ───────────────────────────────────────────────────────────────────
def draw_results(frame, results, fps, debug):
    h, w = frame.shape[:2]

    for r in results:
        x1, y1, x2, y2 = r['bbox']
        x1, y1 = max(0, x1), max(0, y1)
        x2, y2 = min(w - 1, x2), min(h - 1, y2)

        known = r['name'] != 'Unknown'
        color = (0, 210, 0) if known else (0, 0, 220)

        # Bounding box dengan ketebalan sesuai confidence
        thickness = 3 if known else 2
        cv2.rectangle(frame, (x1, y1), (x2, y2), color, thickness)

        # Label: nama + cosine similarity
        label = f"{r['name']}  {r['sim']:.2f}"
        (tw, th), _ = cv2.getTextSize(label, FONT, 0.6, 1)
        by = max(y1 - 6, th + 6)
        cv2.rectangle(frame, (x1, by - th - 5), (x1 + tw + 6, by + 2), color, -1)
        cv2.putText(frame, label, (x1 + 3, by - 2),
                    FONT, 0.6, (255, 255, 255), 1, cv2.LINE_AA)

        # Similarity bar di bawah bbox
        bar_total = x2 - x1
        bar_filled = int(bar_total * max(0, min(1, r['sim'])))
        bar_y = y2 + 4
        cv2.rectangle(frame, (x1, bar_y), (x2, bar_y + 6), (60, 60, 60), -1)
        cv2.rectangle(frame, (x1, bar_y), (x1 + bar_filled, bar_y + 6), color, -1)

        # Debug overlay: Top-K + detection confidence
        if debug:
            dy = y2 + 18
            cv2.putText(frame, f'det:{r["det_conf"]:.2f}', (x1, dy),
                        FONT, 0.42, (255, 220, 0), 1, cv2.LINE_AA)
            dy += 15
            for rank, (nm, sim) in enumerate(r['top_k']):
                bar_w = int(sim * 100)
                c_bar = (80, 180, 80) if rank == 0 else (60, 100, 60)
                cv2.rectangle(frame, (x1, dy), (x1 + bar_w, dy + 11), c_bar, -1)
                txt = f'{nm[:16]}: {sim:.3f}'
                cv2.putText(frame, txt, (x1 + 2, dy + 9),
                            FONT, 0.36, (255, 255, 255), 1, cv2.LINE_AA)
                dy += 14

    # HUD
    cv2.putText(frame, f'FPS:{fps:.1f}', (10, 28),
                FONT, 0.7, (0, 255, 255), 2, cv2.LINE_AA)
    cv2.putText(frame, f'Wajah:{len(results)}', (10, 54),
                FONT, 0.6, (0, 255, 255), 1, cv2.LINE_AA)
    cv2.putText(frame, f'Thresh:{RECOG_THRESH:.2f}', (10, 78),
                FONT, 0.55, (200, 200, 200), 1, cv2.LINE_AA)
    mode_txt = 'DEBUG ON (D=off)' if debug else 'D=Debug'
    cv2.putText(frame, mode_txt, (10, h - 30), FONT, 0.5, (180, 180, 180), 1)
    cv2.putText(frame, 'Q=Keluar', (10, h - 12), FONT, 0.5, (180, 180, 180), 1)
    return frame


# ── Main loop ─────────────────────────────────────────────────────────────────
def main(debug_init=False):
    cap = cv2.VideoCapture(CAMERA_INDEX)
    if not cap.isOpened():
        print(f'ERROR: Kamera {CAMERA_INDEX} tidak bisa dibuka.')
        print('Coba ganti CAMERA_INDEX = 1 atau 2 di bagian atas file ini.')
        return

    cap.set(cv2.CAP_PROP_FRAME_WIDTH,  FRAME_WIDTH)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, FRAME_HEIGHT)
    cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)

    print('Kamera aktif. Tekan Q keluar, D untuk debug overlay.')

    debug        = debug_init
    frame_count  = 0
    last_results = []
    fps          = 0.0
    t_prev       = time.perf_counter()

    while True:
        ret, frame = cap.read()
        if not ret:
            break

        frame_count += 1
        if frame_count % DETECTION_INTERVAL == 0:
            img_pil      = Image.fromarray(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
            last_results = predict_frame(img_pil)
            t_now        = time.perf_counter()
            fps          = DETECTION_INTERVAL / max(t_now - t_prev, 1e-9)
            t_prev       = t_now

        draw_results(frame, last_results, fps, debug)
        cv2.imshow('Face Recognition  (Q=Keluar, D=Debug)', frame)

        key = cv2.waitKey(1) & 0xFF
        if key == ord('q'):
            break
        elif key == ord('d'):
            debug = not debug
            print(f'Debug: {"ON" if debug else "OFF"}')

    cap.release()
    cv2.destroyAllWindows()


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--debug', action='store_true')
    args = parser.parse_args()
    main(debug_init=args.debug)
