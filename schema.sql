-- ==============================================================================
-- DATABASE SCHEMA: DOCUVALID AJA (Sistem Audit Kelayakan Format Dokumen Mahasiswa)
-- Universitas Nusa Putra - Badan Eksekutif Mahasiswa (BEM)
-- Capstone Terpadu Kelompok 6: CV, DL, PPL & MPTI
-- Database Engine: MySQL 8.0+ / MariaDB 10.4+ (InnoDB, utf8mb4)
-- ==============================================================================

CREATE DATABASE IF NOT EXISTS docuvalid_aja
    CHARACTER SET utf8mb4
    COLLATE utf8mb4_unicode_ci;

USE docuvalid_aja;

-- 1. TABEL PENGGUNA (Users, Roles & Campus Email Metadata)
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(100) NOT NULL UNIQUE,
    nama_lengkap VARCHAR(150) NOT NULL,
    email VARCHAR(191) NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'pengaju',
    institusi VARCHAR(150) DEFAULT 'Universitas Nusa Putra',
    kode_prodi VARCHAR(20) NULL,
    nama_prodi VARCHAR(120) NULL,
    angkatan VARCHAR(10) NULL,
    kelas VARCHAR(10) NULL,
    tipe_akun VARCHAR(60) DEFAULT 'Dosen / Staf / Umum',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_users_email (email),
    CONSTRAINT chk_users_campus_email CHECK (
        email = LOWER(TRIM(email))
        AND CAST(email AS BINARY) REGEXP '^[a-z0-9._+-]+@nusaputra\\.ac\\.id$'
    ),
    CONSTRAINT chk_users_role CHECK (role IN ('pengaju', 'verifikator', 'admin'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. TABEL SESI AUTENTIKASI (Persistent User Sessions)
CREATE TABLE IF NOT EXISTS sessions (
    token VARCHAR(128) PRIMARY KEY,
    user_id INT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME NOT NULL,
    INDEX idx_sessions_user (user_id),
    CONSTRAINT fk_sessions_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. TABEL TEMPLATE & PEDOMAN ATURAN (Rule Presets)
CREATE TABLE IF NOT EXISTS template_pedoman (
    id VARCHAR(64) PRIMARY KEY,
    nama_instansi VARCHAR(150) NOT NULL,
    pattern_nomor VARCHAR(500) NOT NULL,
    wajib_kop TINYINT(1) NOT NULL DEFAULT 1,
    wajib_stempel TINYINT(1) NOT NULL DEFAULT 1,
    min_tanda_tangan INT NOT NULL DEFAULT 2,
    deskripsi TEXT NULL,
    aktif TINYINT(1) NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. TABEL UTAMA: RIWAYAT VALIDASI SURAT (Document Validation History)
CREATE TABLE IF NOT EXISTS riwayat_surat (
    id INT AUTO_INCREMENT PRIMARY KEY,
    uuid VARCHAR(64) NOT NULL UNIQUE,
    nomor_surat VARCHAR(150) NULL,
    judul_perihal VARCHAR(255) NULL,
    pengirim_instansi VARCHAR(150) NULL,
    kategori_template VARCHAR(64) NOT NULL DEFAULT 'bem_univ',
    skor_kelayakan INT NOT NULL,
    status_kelayakan VARCHAR(32) NOT NULL,
    status_revisi VARCHAR(32) NOT NULL DEFAULT 'Menunggu Review',
    nama_file VARCHAR(255) NOT NULL,
    ukuran_file_kb DECIMAL(10, 2) DEFAULT 0.00,
    resolusi_dokumen VARCHAR(64) DEFAULT '800x1130',
    latency_ms INT DEFAULT 280,
    ocr_confidence DECIMAL(5, 2) DEFAULT 98.90,

    -- Status Tiap Komponen (1 = Memenuhi, 0 = Bermasalah)
    kop_valid TINYINT(1) NOT NULL DEFAULT 1,
    nomor_valid TINYINT(1) NOT NULL DEFAULT 1,
    tanggal_valid TINYINT(1) NOT NULL DEFAULT 1,
    ttd_valid TINYINT(1) NOT NULL DEFAULT 1,
    stempel_valid TINYINT(1) NOT NULL DEFAULT 1,
    ejaan_valid TINYINT(1) NOT NULL DEFAULT 1,

    -- Metrik Temuan & Verifikasi BEM
    jumlah_temuan INT NOT NULL DEFAULT 0,
    catatan_verifikator TEXT NULL,
    verified_by INT NULL,
    verified_at DATETIME NULL,
    hash_verifikasi VARCHAR(64) NULL,
    user_id INT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    INDEX idx_surat_status (status_kelayakan),
    INDEX idx_surat_user (user_id),
    INDEX idx_surat_created (created_at),
    INDEX idx_surat_template (kategori_template),
    CONSTRAINT chk_surat_skor CHECK (skor_kelayakan BETWEEN 0 AND 100),
    CONSTRAINT chk_surat_status CHECK (status_kelayakan IN ('Lolos Validasi', 'Perlu Revisi', 'Cacat / Ditolak')),
    CONSTRAINT chk_surat_revisi CHECK (status_revisi IN ('Menunggu Review', 'Disetujui', 'Perlu Revisi', 'Ditolak')),
    CONSTRAINT fk_surat_template
        FOREIGN KEY (kategori_template) REFERENCES template_pedoman(id)
        ON UPDATE CASCADE,
    CONSTRAINT fk_surat_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE SET NULL,
    CONSTRAINT fk_surat_verifier
        FOREIGN KEY (verified_by) REFERENCES users(id)
        ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. TABEL RINCIAN TEMUAN & REKOMENDASI (Issue Findings & Recommendations)
CREATE TABLE IF NOT EXISTS detail_temuan (
    id INT AUTO_INCREMENT PRIMARY KEY,
    surat_id INT NOT NULL,
    komponen VARCHAR(50) NOT NULL,
    severity VARCHAR(20) NOT NULL,
    pesan_temuan VARCHAR(255) NOT NULL,
    penjelasan TEXT NULL,
    saran_baku TEXT NULL,
    bbox_x INT DEFAULT 0,
    bbox_y INT DEFAULT 0,
    bbox_w INT DEFAULT 0,
    bbox_h INT DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_temuan_surat (surat_id),
    CONSTRAINT chk_temuan_severity CHECK (severity IN ('pass', 'info', 'warning', 'danger')),
    CONSTRAINT fk_temuan_surat
        FOREIGN KEY (surat_id) REFERENCES riwayat_surat(id)
        ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. TABEL AUDIT TRAIL / LOG AKTIVITAS (Activity Logs)
CREATE TABLE IF NOT EXISTS log_aktivitas (
    id INT AUTO_INCREMENT PRIMARY KEY,
    surat_id INT NULL,
    user_id INT NULL,
    aksi VARCHAR(64) NOT NULL,
    rincian TEXT NULL,
    ip_address VARCHAR(45) DEFAULT '127.0.0.1',
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_log_surat (surat_id),
    INDEX idx_log_user (user_id),
    CONSTRAINT fk_log_surat
        FOREIGN KEY (surat_id) REFERENCES riwayat_surat(id)
        ON DELETE SET NULL,
    CONSTRAINT fk_log_user
        FOREIGN KEY (user_id) REFERENCES users(id)
        ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ==============================================================================
-- VIEWS UNTUK DASHBOARD & LAPORAN STATISTIK
-- ==============================================================================
CREATE OR REPLACE VIEW v_statistik_audit AS
SELECT
    COUNT(*) AS total_surat_diaudit,
    COALESCE(SUM(CASE WHEN status_kelayakan = 'Lolos Validasi' THEN 1 ELSE 0 END), 0) AS total_lolos,
    COALESCE(SUM(CASE WHEN status_kelayakan = 'Perlu Revisi' THEN 1 ELSE 0 END), 0) AS total_revisi,
    COALESCE(SUM(CASE WHEN status_kelayakan = 'Cacat / Ditolak' THEN 1 ELSE 0 END), 0) AS total_ditolak,
    ROUND(AVG(skor_kelayakan), 1) AS rata_rata_skor,
    ROUND(AVG(latency_ms), 0) AS rata_rata_latency,
    ROUND(AVG(ocr_confidence), 2) AS rata_rata_ocr_confidence
FROM riwayat_surat;

CREATE OR REPLACE VIEW v_riwayat_lengkap AS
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
-- DATA AWAL / SEED TEMPLATE PEDOMAN
-- ==============================================================================
INSERT IGNORE INTO template_pedoman (id, nama_instansi, pattern_nomor, wajib_kop, wajib_stempel, min_tanda_tangan, deskripsi) VALUES
('bem_univ', 'BEM Universitas (Baku 2026)', '^[0-9]{3}/BEM-UNIV/[A-Z0-9]+/(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)/[0-9]{4}$', 1, 1, 2, 'Standar resmi administrasi BEM Universitas sesuai SK Rektorat.'),
('bem_fakultas', 'BEM Fakultas Teknik', '^[0-9]{3}/BEM-FT/[A-Z0-9]+/(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)/[0-9]{4}$', 1, 1, 2, 'Standar administrasi BEM Fakultas Teknik.'),
('hima', 'HIMA / HMJ Program Studi', '^[0-9]{3}/(HIMA|HMJ)-[A-Z0-9]+/[A-Z0-9]+/(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)/[0-9]{4}$', 1, 1, 2, 'Standar administrasi Himpunan Mahasiswa Program Studi.');
