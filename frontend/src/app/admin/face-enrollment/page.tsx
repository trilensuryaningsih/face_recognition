'use client';

import { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import api from '@/lib/api';
import styles from './face-enrollment.module.css';

interface Anggota {
    id: number;
    nama_lengkap: string;
    nama_panggilan: string;
    nim: string;
}

interface Enrollment {
    id: number;
    pengguna_id: number;
    class_name: string;
    aktif: boolean;
    terdaftar_pada: string;
    pengguna?: Anggota;
}

export default function FaceEnrollmentPage() {
    const [enrollments, setEnrollments]     = useState<Enrollment[]>([]);
    const [anggotaList, setAnggotaList]     = useState<Anggota[]>([]);
    const [classNames, setClassNames]       = useState<string[]>([]);
    const [serviceUp, setServiceUp]         = useState<boolean | null>(null);
    const [loading, setLoading]             = useState(true);
    const [showModal, setShowModal]         = useState(false);
    const [isSubmitting, setIsSubmitting]   = useState(false);
    const [error, setError]                 = useState('');
    const [successMsg, setSuccessMsg]       = useState('');
    const [searchAnggota, setSearchAnggota] = useState('');
    const [searchClass, setSearchClass]     = useState('');

    // Form state
    const [selectedPengguna, setSelectedPengguna] = useState<number | ''>('');
    const [selectedClass, setSelectedClass]       = useState('');
    const [catatan, setCatatan]                   = useState('');

    const fetchAll = async () => {
        setLoading(true);
        try {
            const [enrollRes, anggotaRes, classRes, healthRes] = await Promise.allSettled([
                api.listEnrollment(),
                api.semuaPengguna(),
                api.listClassNames(),
                api.faceServiceHealth(),
            ]);

            if (enrollRes.status === 'fulfilled') {
                setEnrollments(Array.isArray(enrollRes.value.data) ? enrollRes.value.data : []);
            }
            if (anggotaRes.status === 'fulfilled') {
                setAnggotaList(Array.isArray(anggotaRes.value.data) ? anggotaRes.value.data : []);
            }
            if (classRes.status === 'fulfilled') {
                setClassNames(Array.isArray(classRes.value.data) ? classRes.value.data : []);
            }
            if (healthRes.status === 'fulfilled') {
                setServiceUp(!!(healthRes.value as any).face_service_up);
            } else {
                setServiceUp(false);
            }
        } catch (err) {
            console.error(err);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { fetchAll(); }, []);

    // ID pengguna dan class_name yang sudah ter-enroll
    const enrolledPenggunaIds = enrollments.map(e => e.pengguna_id);
    const enrolledClassNames  = enrollments.map(e => e.class_name);

    // Filter dropdown — hanya tampilkan yang belum terdaftar
    const availableAnggota = anggotaList.filter(a =>
        !enrolledPenggunaIds.includes(a.id) &&
        (searchAnggota === '' ||
            a.nama_lengkap.toLowerCase().includes(searchAnggota.toLowerCase()) ||
            a.nama_panggilan.toLowerCase().includes(searchAnggota.toLowerCase()))
    );

    const availableClasses = classNames.filter(c =>
        !enrolledClassNames.includes(c) &&
        (searchClass === '' || c.toLowerCase().includes(searchClass.toLowerCase()))
    );

    const handleSubmit = async () => {
        if (!selectedPengguna || !selectedClass) {
            setError('Pilih anggota dan class name terlebih dahulu');
            return;
        }
        setError('');
        setIsSubmitting(true);
        try {
            await api.buatEnrollment(Number(selectedPengguna), selectedClass, catatan || undefined);
            setSuccessMsg('Enrollment berhasil didaftarkan!');
            setShowModal(false);
            setSelectedPengguna('');
            setSelectedClass('');
            setCatatan('');
            setSearchAnggota('');
            setSearchClass('');
            fetchAll();
            setTimeout(() => setSuccessMsg(''), 3000);
        } catch (err: any) {
            setError(err.message || 'Gagal mendaftarkan enrollment');
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleHapus = async (id: number, nama: string) => {
        if (!confirm(`Hapus enrollment untuk "${nama}"? Anggota ini tidak akan diverifikasi wajah saat absensi.`)) return;
        try {
            await api.hapusEnrollment(id);
            setSuccessMsg('Enrollment berhasil dihapus');
            fetchAll();
            setTimeout(() => setSuccessMsg(''), 3000);
        } catch (err: any) {
            setError(err.message || 'Gagal menghapus enrollment');
        }
    };

    const formatDate = (d: string) =>
        new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });

    if (loading) {
        return (
            <div className={styles.loadingWrap}>
                <div className="loader" />
                <p>Memuat data enrollment...</p>
            </div>
        );
    }

    return (
        <motion.div
            className={styles.container}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
        >
            {/* Header */}
            <div className={styles.pageHeader}>
                <div className={styles.headerLeft}>
                    <div className={styles.headerIcon}>
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2z"/>
                            <path d="M8 14s1.5 2 4 2 4-2 4-2"/>
                            <line x1="9" y1="9" x2="9.01" y2="9"/>
                            <line x1="15" y1="9" x2="15.01" y2="9"/>
                        </svg>
                    </div>
                    <div>
                        <h1 className={styles.pageTitle}>Face Recognition</h1>
                        <p className={styles.pageSubtitle}>Kelola enrollment wajah anggota untuk verifikasi absensi</p>
                    </div>
                </div>
                <button className="btn btn-primary" onClick={() => { setShowModal(true); setError(''); }}>
                    + Daftarkan Wajah
                </button>
            </div>

            {/* Stats + Service Status */}
            <div className={styles.statsRow}>
                <div className={styles.statCard}>
                    <div className={styles.statNum}>{enrollments.length}</div>
                    <div className={styles.statLabel}>Terdaftar</div>
                </div>
                <div className={styles.statCard}>
                    <div className={styles.statNum}>{anggotaList.length - enrollments.length}</div>
                    <div className={styles.statLabel}>Belum Terdaftar</div>
                </div>
                <div className={styles.statCard}>
                    <div className={styles.statNum}>{classNames.length}</div>
                    <div className={styles.statLabel}>Class di Model</div>
                </div>
                <div className={`${styles.statCard} ${serviceUp ? styles.statCardUp : styles.statCardDown}`}>
                    <div className={styles.statDot} />
                    <div className={styles.statLabel}>
                        Face Service {serviceUp === null ? '...' : serviceUp ? 'Online' : 'Offline'}
                    </div>
                </div>
            </div>

            {/* Info box kalau service offline */}
            {serviceUp === false && (
                <div className={styles.warningBox}>
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
                        <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
                    </svg>
                    <p>
                        Face-service tidak berjalan. Absensi selfie akan fallback ke mode tanpa verifikasi wajah.
                        Jalankan <code>python main.py</code> di folder <code>face-service/</code>.
                    </p>
                </div>
            )}

            {/* Success / Error messages */}
            <AnimatePresence>
                {successMsg && (
                    <motion.div className={styles.successBox} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        ✓ {successMsg}
                    </motion.div>
                )}
                {error && !showModal && (
                    <motion.div className={styles.errorBox} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        {error}
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Tabel enrollment */}
            <div className={styles.tableCard}>
                <h2 className={styles.tableTitle}>Daftar Enrollment ({enrollments.length})</h2>

                {enrollments.length === 0 ? (
                    <div className={styles.emptyState}>
                        <p>Belum ada enrollment. Klik "+ Daftarkan Wajah" untuk memulai.</p>
                    </div>
                ) : (
                    <div className={styles.tableWrap}>
                        <table className={styles.table}>
                            <thead>
                                <tr>
                                    <th>#</th>
                                    <th>Nama Anggota</th>
                                    <th>NIM</th>
                                    <th>Class Name (Model)</th>
                                    <th>Terdaftar</th>
                                    <th>Aksi</th>
                                </tr>
                            </thead>
                            <tbody>
                                {enrollments.map((e, i) => (
                                    <tr key={e.id}>
                                        <td className={styles.tdNum}>{i + 1}</td>
                                        <td>
                                            <div className={styles.nameCell}>
                                                <div className={styles.avatar}>
                                                    {e.pengguna?.nama_panggilan?.[0]?.toUpperCase() || '?'}
                                                </div>
                                                <div>
                                                    <div className={styles.namaLengkap}>{e.pengguna?.nama_lengkap || '-'}</div>
                                                    <div className={styles.namaPanggilan}>{e.pengguna?.nama_panggilan || ''}</div>
                                                </div>
                                            </div>
                                        </td>
                                        <td className={styles.tdMono}>{e.pengguna?.nim || '-'}</td>
                                        <td>
                                            <span className={styles.classBadge}>{e.class_name}</span>
                                        </td>
                                        <td className={styles.tdDate}>{formatDate(e.terdaftar_pada)}</td>
                                        <td>
                                            <button
                                                className={styles.btnHapus}
                                                onClick={() => handleHapus(e.id, e.pengguna?.nama_lengkap || `ID ${e.pengguna_id}`)}
                                            >
                                                Hapus
                                            </button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {/* Modal tambah enrollment */}
            <AnimatePresence>
                {showModal && (
                    <motion.div
                        className="modal-overlay"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        onClick={(e) => { if (e.target === e.currentTarget) setShowModal(false); }}
                    >
                        <motion.div
                            className="modal"
                            style={{ maxWidth: 480 }}
                            initial={{ scale: 0.9, opacity: 0 }}
                            animate={{ scale: 1, opacity: 1 }}
                            exit={{ scale: 0.9, opacity: 0 }}
                        >
                            <div className="modal-header">
                                <h3>Daftarkan Wajah Anggota</h3>
                            </div>
                            <div className="modal-body">
                                <p style={{ fontSize: '0.85rem', color: 'var(--abu-500)', marginBottom: '1.25rem', lineHeight: 1.5 }}>
                                    Pilih anggota dan class name yang sesuai dari model. Setelah terdaftar, sistem akan memverifikasi wajah anggota saat absensi selfie.
                                </p>

                                {/* Pilih Anggota */}
                                <div className={styles.formGroup}>
                                    <label className={styles.label}>Anggota</label>
                                    <input
                                        className="input-field"
                                        placeholder="Cari nama anggota..."
                                        value={searchAnggota}
                                        onChange={e => { setSearchAnggota(e.target.value); setSelectedPengguna(''); }}
                                        style={{ marginBottom: '0.4rem' }}
                                    />
                                    <select
                                        className="input-field"
                                        value={selectedPengguna}
                                        onChange={e => setSelectedPengguna(e.target.value ? Number(e.target.value) : '')}
                                    >
                                        <option value="">-- Pilih anggota --</option>
                                        {availableAnggota.map(a => (
                                            <option key={a.id} value={a.id}>
                                                {a.nama_lengkap} ({a.nim})
                                            </option>
                                        ))}
                                    </select>
                                    {availableAnggota.length === 0 && (
                                        <p style={{ fontSize: '0.78rem', color: 'var(--abu-400)', marginTop: '0.3rem' }}>
                                            {searchAnggota ? 'Tidak ada anggota yang cocok' : 'Semua anggota sudah terdaftar'}
                                        </p>
                                    )}
                                </div>

                                {/* Pilih Class Name */}
                                <div className={styles.formGroup}>
                                    <label className={styles.label}>Class Name (dari model)</label>
                                    <input
                                        className="input-field"
                                        placeholder="Cari class name..."
                                        value={searchClass}
                                        onChange={e => { setSearchClass(e.target.value); setSelectedClass(''); }}
                                        style={{ marginBottom: '0.4rem' }}
                                    />
                                    <select
                                        className="input-field"
                                        value={selectedClass}
                                        onChange={e => setSelectedClass(e.target.value)}
                                    >
                                        <option value="">-- Pilih class name --</option>
                                        {availableClasses.map(c => (
                                            <option key={c} value={c}>{c}</option>
                                        ))}
                                    </select>
                                    <p style={{ fontSize: '0.78rem', color: 'var(--abu-400)', marginTop: '0.3rem' }}>
                                        Class name harus sesuai dengan nama pada dataset training model.
                                    </p>
                                </div>

                                {/* Catatan opsional */}
                                <div className={styles.formGroup}>
                                    <label className={styles.label}>Catatan <span style={{ color: 'var(--abu-400)' }}>(opsional)</span></label>
                                    <input
                                        className="input-field"
                                        placeholder="Misal: foto diambil 2025-01-15"
                                        value={catatan}
                                        onChange={e => setCatatan(e.target.value)}
                                    />
                                </div>

                                {error && (
                                    <div className={styles.errorBox} style={{ marginTop: '0.5rem' }}>
                                        {error}
                                    </div>
                                )}
                            </div>
                            <div className="modal-footer">
                                <button
                                    className="btn btn-secondary"
                                    onClick={() => { setShowModal(false); setError(''); }}
                                    disabled={isSubmitting}
                                >
                                    Batal
                                </button>
                                <button
                                    className="btn btn-primary"
                                    onClick={handleSubmit}
                                    disabled={isSubmitting || !selectedPengguna || !selectedClass}
                                >
                                    {isSubmitting ? 'Mendaftarkan...' : 'Daftarkan'}
                                </button>
                            </div>
                        </motion.div>
                    </motion.div>
                )}
            </AnimatePresence>
        </motion.div>
    );
}
