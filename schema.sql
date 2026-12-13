-- ==============================================================================
-- DATABASE SCHEMA: DOCUVALID AJA (Sistem Audit Kelayakan Format Dokumen Mahasiswa)
-- Universitas Nusa Putra - Badan Eksekutif Mahasiswa (BEM)
-- Capstone Terpadu Kelompok 6: CV, DL, PPL & MPTI
-- Database Engine: SQLite 3
-- ==============================================================================

PRAGMA foreign_keys = ON;

-- 1. TABEL PENGGUNA (Users, Roles & Campus Email Metadata)
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    nama_lengkap TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL CHECK(
        email = lower(trim(email))
        AND instr(email, '@') > 1
        AND substr(email, instr(email, '@')) = '@nusaputra.ac.id'
        AND substr(email, 1, instr(email, '@') - 1) NOT GLOB '*[^a-z0-9._+-]*'
    ),
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'pengaju' CHECK(role IN ('pengaju', 'verifikator', 'admin')),
    institusi TEXT DEFAULT 'Universitas Nusa Putra',
    kode_prodi TEXT,
    nama_prodi TEXT,
    angkatan TEXT,
    kelas TEXT,
    tipe_akun TEXT DEFAULT 'Dosen / Staf / Umum',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 2. TABEL SESI AUTENTIKASI (Persistent User Sessions)
CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

-- 3. TABEL TEMPLATE & PEDOMAN ATURAN (Rule Presets)
CREATE TABLE IF NOT EXISTS template_pedoman (
    id TEXT PRIMARY KEY,
    nama_instansi TEXT NOT NULL,
    pattern_nomor TEXT NOT NULL,
    wajib_kop INTEGER DEFAULT 1,
    wajib_stempel INTEGER DEFAULT 1,
    min_tanda_tangan INTEGER DEFAULT 2,
    deskripsi TEXT,
    aktif INTEGER DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
);

-- 4. TABEL UTAMA: RIWAYAT VALIDASI SURAT (Document Validation History)
CREATE TABLE IF NOT EXISTS riwayat_surat (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    uuid TEXT UNIQUE NOT NULL,
    nomor_surat TEXT,
    judul_perihal TEXT,
    pengirim_instansi TEXT,
    kategori_template TEXT NOT NULL DEFAULT 'bem_univ',
    skor_kelayakan INTEGER NOT NULL CHECK(skor_kelayakan BETWEEN 0 AND 100),
    status_kelayakan TEXT NOT NULL CHECK(status_kelayakan IN ('Lolos Validasi', 'Perlu Revisi', 'Cacat / Ditolak')),
    status_revisi TEXT NOT NULL DEFAULT 'Menunggu Review' CHECK(status_revisi IN ('Menunggu Review', 'Disetujui', 'Perlu Revisi', 'Ditolak')),
    nama_file TEXT NOT NULL,
    ukuran_file_kb REAL DEFAULT 0,
    resolusi_dokumen TEXT DEFAULT '800x1130',
    latency_ms INTEGER DEFAULT 280,
    ocr_confidence REAL DEFAULT 98.9,

    -- Status Tiap Komponen (1 = Memenuhi, 0 = Bermasalah)
    kop_valid INTEGER DEFAULT 1,
    nomor_valid INTEGER DEFAULT 1,
    tanggal_valid INTEGER DEFAULT 1,
    ttd_valid INTEGER DEFAULT 1,
    stempel_valid INTEGER DEFAULT 1,
    ejaan_valid INTEGER DEFAULT 1,

    -- Metrik Temuan & Verifikasi BEM
    jumlah_temuan INTEGER DEFAULT 0,
    catatan_verifikator TEXT,
    verified_by INTEGER,
    verified_at DATETIME,
    hash_verifikasi TEXT,
    user_id INTEGER,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (kategori_template) REFERENCES template_pedoman(id) ON UPDATE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL,
    FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE SET NULL
);

-- 5. TABEL RINCIAN TEMUAN & REKOMENDASI (Issue Findings & Recommendations)
CREATE TABLE IF NOT EXISTS detail_temuan (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    surat_id INTEGER NOT NULL,
    komponen TEXT NOT NULL,
    severity TEXT NOT NULL CHECK(severity IN ('pass', 'info', 'warning', 'danger')),
    pesan_temuan TEXT NOT NULL,
    penjelasan TEXT,
    saran_baku TEXT,
    bbox_x INTEGER DEFAULT 0,
    bbox_y INTEGER DEFAULT 0,
    bbox_w INTEGER DEFAULT 0,
    bbox_h INTEGER DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (surat_id) REFERENCES riwayat_surat(id) ON DELETE CASCADE
);

-- 6. TABEL AUDIT TRAIL / LOG AKTIVITAS (Activity Logs)
CREATE TABLE IF NOT EXISTS log_aktivitas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    surat_id INTEGER,
    user_id INTEGER,
    aksi TEXT NOT NULL,
    rincian TEXT,
    ip_address TEXT DEFAULT '127.0.0.1',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (surat_id) REFERENCES riwayat_surat(id) ON DELETE SET NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

-- ==============================================================================
-- INDEXES UNTUK OPTIMASI PERFORMA QUERY
-- ==============================================================================
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_surat_status ON riwayat_surat(status_kelayakan);
CREATE INDEX IF NOT EXISTS idx_surat_user ON riwayat_surat(user_id);
CREATE INDEX IF NOT EXISTS idx_surat_created ON riwayat_surat(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_surat_template ON riwayat_surat(kategori_template);
CREATE INDEX IF NOT EXISTS idx_temuan_surat ON detail_temuan(surat_id);
CREATE INDEX IF NOT EXISTS idx_log_surat ON log_aktivitas(surat_id);

-- ==============================================================================
-- VIEWS UNTUK DASHBOARD & LAPORAN STATISTIK
-- ==============================================================================
CREATE VIEW IF NOT EXISTS v_statistik_audit AS
SELECT
    COUNT(*) AS total_surat_diaudit,
    SUM(CASE WHEN status_kelayakan = 'Lolos Validasi' THEN 1 ELSE 0 END) AS total_lolos,
    SUM(CASE WHEN status_kelayakan = 'Perlu Revisi' THEN 1 ELSE 0 END) AS total_revisi,
    SUM(CASE WHEN status_kelayakan = 'Cacat / Ditolak' THEN 1 ELSE 0 END) AS total_ditolak,
    ROUND(AVG(skor_kelayakan), 1) AS rata_rata_skor,
    ROUND(AVG(latency_ms), 0) AS rata_rata_latency,
    ROUND(AVG(ocr_confidence), 2) AS rata_rata_ocr_confidence
FROM riwayat_surat;

CREATE VIEW IF NOT EXISTS v_riwayat_lengkap AS
SELECT
    r.id,
    r.uuid,
    r.nomor_surat,
    r.judul_perihal,
    r.pengirim_instansi,
    t.nama_instansi AS nama_template,
    r.skor_kelayakan,
    r.status_kelayakan,
    r.status_revisi,
    r.catatan_verifikator,
    r.verified_at,
    r.nama_file,
    r.jumlah_temuan,
    r.hash_verifikasi,
    r.user_id,
    r.created_at,
    u.nama_lengkap AS nama_pengunggah,
    u.email AS email_pengunggah,
    u.kode_prodi,
    u.nama_prodi,
    u.angkatan,
    v.nama_lengkap AS nama_verifikator
FROM riwayat_surat r
LEFT JOIN template_pedoman t ON r.kategori_template = t.id
LEFT JOIN users u ON r.user_id = u.id
LEFT JOIN users v ON r.verified_by = v.id
ORDER BY r.created_at DESC;

-- ==============================================================================
-- DATA AWAL / SEED DATA
-- ==============================================================================

-- Seed Pedoman Template
INSERT OR IGNORE INTO template_pedoman (id, nama_instansi, pattern_nomor, wajib_kop, wajib_stempel, min_tanda_tangan, deskripsi) VALUES
('bem_univ', 'BEM Universitas (Baku 2026)', '^[0-9]{3}/BEM-UNIV/[A-Z0-9]+/(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)/[0-9]{4}$', 1, 1, 2, 'Standar resmi administrasi BEM Universitas sesuai SK Rektorat.'),
('bem_fakultas', 'BEM Fakultas Teknik', '^[0-9]{3}/BEM-FT/[A-Z0-9]+/(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)/[0-9]{4}$', 1, 1, 2, 'Standar administrasi BEM Fakultas Teknik.'),
('hima', 'HIMA / HMJ Program Studi', '^[0-9]{3}/(HIMA|HMJ)-[A-Z0-9]+/[A-Z0-9]+/(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)/[0-9]{4}$', 1, 1, 2, 'Standar administrasi Himpunan Mahasiswa Program Studi.');
