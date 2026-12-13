"""
==============================================================================
DATABASE MODULE: DOCUVALID AJA
Sistem Audit Kelayakan Format Dokumen Surat BEM - Universitas Nusa Putra
Kelompok 6 - Capstone CV, DL, PPL & MPTI
==============================================================================
Mengelola koneksi SQLite, migrasi skema, autentikasi akun kampus (@nusaputra.ac.id),
ekstraksi metadata prodi/angkatan, sesi login, operasi CRUD validasi surat,
review verifikator BEM, serta agregasi statistik kepatuhan.
"""

import os
import re
import hmac
import uuid
import hashlib
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import List, Dict, Any, Optional

DB_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "surat_database.db")
SCHEMA_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "schema.sql")

CAMPUS_EMAIL_REGEX = re.compile(r"^[a-z0-9._+-]+@nusaputra\.ac\.id$")
STUDENT_SUFFIX_REGEX = re.compile(r"_([a-z]{2,6})(\d{2})([a-z]?)$")

ALLOWED_ROLES = {"pengaju", "verifikator", "admin"}
ALLOWED_STATUS_KELAYAKAN = {"Lolos Validasi", "Perlu Revisi", "Cacat / Ditolak"}
ALLOWED_STATUS_REVISI = {"Menunggu Review", "Disetujui", "Perlu Revisi", "Ditolak"}

PRODI_MAP: Dict[str, str] = {
    "ti": "Teknik Informatika",
    "si": "Sistem Informasi",
    "te": "Teknik Elektro",
    "tm": "Teknik Mesin",
    "ts": "Teknik Sipil",
    "mn": "Manajemen",
    "ak": "Akuntansi",
    "hk": "Ilmu Hukum",
    "pgsd": "Pendidikan Guru Sekolah Dasar (PGSD)",
    "dkv": "Desain Komunikasi Visual (DKV)",
    "ars": "Arsitektur",
    "ilkom": "Ilmu Komunikasi",
    "bd": "Bisnis Digital",
    "pai": "Pendidikan Agama Islam",
    "psi": "Psikologi",
}


def get_connection() -> sqlite3.Connection:
    """Membuka koneksi ke database SQLite dengan row_factory dictionary."""
    conn = sqlite3.connect(DB_FILE)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    return conn


# ============================================================================
# VALIDASI EMAIL KAMPUS, METADATA & KEAMANAN PASSWORD
# ============================================================================

def normalize_and_validate_email(raw_email: str) -> str:
    """Normalisasi input email (trim + lowercase) dan validasi domain @nusaputra.ac.id."""
    email = (raw_email or "").strip().lower()
    if not email:
        raise ValueError("Alamat email kampus wajib diisi.")
    if not CAMPUS_EMAIL_REGEX.fullmatch(email):
        raise ValueError(
            "Akses ditolak: hanya email resmi Universitas Nusa Putra berakhiran "
            "@nusaputra.ac.id yang diizinkan (contoh: ahmad.budi_ti25a@nusaputra.ac.id "
            "atau email staf/dosen@nusaputra.ac.id)."
        )
    return email


def extract_email_metadata(email: str) -> Dict[str, Optional[str]]:
    """
    Mengekstrak metadata kode prodi, nama prodi, angkatan, dan kelas dari email
    jika mengikuti pola seperti `nama_ti25a@nusaputra.ac.id`.
    Untuk email staf/dosen/non-pola, tetap diizinkan masuk tanpa error.
    """
    local_part = email.split("@", 1)[0]
    match = STUDENT_SUFFIX_REGEX.search(local_part)
    if not match:
        return {
            "kode_prodi": None,
            "nama_prodi": None,
            "angkatan": None,
            "kelas": None,
            "tipe_akun": "Dosen / Staf / Umum",
        }

    raw_prodi = match.group(1).lower()
    kode_prodi = raw_prodi.upper()
    angkatan = f"20{match.group(2)}"
    kelas = match.group(3).upper() if match.group(3) else None
    nama_prodi = PRODI_MAP.get(raw_prodi, f"Program Studi {kode_prodi}")

    return {
        "kode_prodi": kode_prodi,
        "nama_prodi": nama_prodi,
        "angkatan": angkatan,
        "kelas": kelas,
        "tipe_akun": "Mahasiswa",
    }


def hash_password(password: str) -> str:
    """Membuat hash password PBKDF2-HMAC-SHA256 dengan salt acak per pengguna."""
    salt = secrets.token_bytes(16)
    iterations = 200_000
    digest = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return f"pbkdf2_sha256${iterations}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    """Memverifikasi password terhadap hash PBKDF2-HMAC-SHA256 secara constant-time."""
    try:
        algo, iter_str, salt_hex, hash_hex = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(hash_hex)
        actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
        return hmac.compare_digest(actual, expected)
    except Exception:
        return False


def _sanitize_user(row: sqlite3.Row | Dict[str, Any]) -> Dict[str, Any]:
    """Mengubah record user menjadi dictionary aman tanpa password_hash."""
    user = dict(row)
    user.pop("password_hash", None)
    role = user.get("role", "pengaju")
    user["role_label"] = (
        "Admin Tunggal" if role == "admin" else ("Verifikator BEM" if role == "verifikator" else "Pengaju")
    )
    user["is_admin"] = role == "admin"
    user["is_verifikator"] = role in ("verifikator", "admin")
    return user


# ============================================================================
# INISIALISASI & MIGRASI SKEMA DATABASE
# ============================================================================

def _column_exists(conn: sqlite3.Connection, table: str, column: str) -> bool:
    rows = conn.execute(f"PRAGMA table_info({table})").fetchall()
    return any(r["name"] == column for r in rows)


def _migrate_legacy_users_table(conn: sqlite3.Connection):
    """Memigrasikan tabel users lama agar memiliki password_hash, metadata & constraint @nusaputra.ac.id."""
    legacy_email_map = {
        "admin@bem.univ.ac.id": ("admin.bem@nusaputra.ac.id", "admin"),
        "sekretariat@bem.univ.ac.id": ("verifikator.bem@nusaputra.ac.id", "verifikator"),
        "panitia@bem.univ.ac.id": ("ahmad.budi_ti25a@nusaputra.ac.id", "pengaju"),
    }

    old_rows = [dict(r) for r in conn.execute("SELECT * FROM users").fetchall()]
    default_pw_hash = hash_password("DocuValid2026!")

    conn.execute("PRAGMA foreign_keys = OFF;")
    conn.execute("DROP VIEW IF EXISTS v_riwayat_lengkap;")
    conn.execute("DROP TABLE IF EXISTS users_new;")
    conn.execute("""
        CREATE TABLE users_new (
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
    """)

    for row in old_rows:
        raw_email = (row.get("email") or "").strip().lower()
        mapped_email, mapped_role = legacy_email_map.get(raw_email, (raw_email, row.get("role", "pengaju")))
        if not CAMPUS_EMAIL_REGEX.fullmatch(mapped_email):
            safe_user = re.sub(r"[^a-z0-9._+-]", "_", row.get("username", f"user{row['id']}").lower())
            mapped_email = f"{safe_user}@nusaputra.ac.id"

        role = mapped_role if mapped_role in ALLOWED_ROLES else (
            "pengaju" if row.get("role") == "mahasiswa" else row.get("role", "pengaju")
        )
        if role not in ALLOWED_ROLES:
            role = "pengaju"

        meta = extract_email_metadata(mapped_email)
        nama_lengkap = row.get("nama_lengkap") or "Pengguna Nusa Putra"
        if mapped_email == "ahmad.budi_ti25a@nusaputra.ac.id":
            nama_lengkap = "Ahmad Budi"

        conn.execute("""
            INSERT INTO users_new (
                id, username, nama_lengkap, email, password_hash, role, institusi,
                kode_prodi, nama_prodi, angkatan, kelas, tipe_akun, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            row["id"],
            row.get("username") or mapped_email.split("@")[0],
            nama_lengkap,
            mapped_email,
            row.get("password_hash") or default_pw_hash,
            role,
            row.get("institusi") or "Universitas Nusa Putra",
            meta["kode_prodi"],
            meta["nama_prodi"],
            meta["angkatan"],
            meta["kelas"],
            meta["tipe_akun"],
            row.get("created_at") or datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S"),
        ))

    conn.execute("DROP TABLE users;")
    conn.execute("ALTER TABLE users_new RENAME TO users;")
    conn.execute("CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);")
    conn.execute("PRAGMA foreign_keys = ON;")


def ensure_schema_and_migrate():
    """Memastikan skema database mutakhir (tabel users, sessions, riwayat_surat, view) dan seed data."""
    with get_connection() as conn:
        table_exists = conn.execute(
            "SELECT name FROM sqlite_master WHERE type='table' AND name='users'"
        ).fetchone()

        if not table_exists and os.path.exists(SCHEMA_FILE):
            with open(SCHEMA_FILE, "r", encoding="utf-8") as f:
                conn.executescript(f.read())
        else:
            # Cek apakah tabel users sudah memiliki kolom password_hash & constraint @nusaputra.ac.id
            user_ddl_row = conn.execute(
                "SELECT sql FROM sqlite_master WHERE type='table' AND name='users'"
            ).fetchone()
            user_ddl = user_ddl_row["sql"] if user_ddl_row else ""
            if not _column_exists(conn, "users", "password_hash") or "@nusaputra.ac.id" not in user_ddl:
                _migrate_legacy_users_table(conn)

            # Pastikan tabel sessions ada
            conn.execute("""
                CREATE TABLE IF NOT EXISTS sessions (
                    token TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL,
                    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
                    expires_at DATETIME NOT NULL,
                    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                );
            """)
            conn.execute("CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);")

            # Tambahkan kolom verifikasi pada riwayat_surat bila belum ada
            if not _column_exists(conn, "riwayat_surat", "status_revisi"):
                conn.execute(
                    "ALTER TABLE riwayat_surat ADD COLUMN status_revisi TEXT NOT NULL DEFAULT 'Menunggu Review'"
                )
            if not _column_exists(conn, "riwayat_surat", "verified_by"):
                conn.execute("ALTER TABLE riwayat_surat ADD COLUMN verified_by INTEGER")
            if not _column_exists(conn, "riwayat_surat", "verified_at"):
                conn.execute("ALTER TABLE riwayat_surat ADD COLUMN verified_at DATETIME")

            conn.execute("CREATE INDEX IF NOT EXISTS idx_surat_user ON riwayat_surat(user_id);")

            # Perbarui view v_riwayat_lengkap
            conn.execute("DROP VIEW IF EXISTS v_riwayat_lengkap;")
            conn.execute("""
                CREATE VIEW v_riwayat_lengkap AS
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
            """)

        conn.commit()

    seed_initial_data()


def seed_initial_data():
    """Mengisi data awal pengguna kampus & kasus uji standar jika tabel masih kosong."""
    with get_connection() as conn:
        user_count = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()["cnt"]
        if user_count == 0:
            demo_pw = hash_password("DocuValid2026!")
            demo_users = [
                (1, "admin_bem", "M. Pandu Wiguna", "admin.bem@nusaputra.ac.id", demo_pw, "admin", "BEM Universitas Nusa Putra"),
                (2, "verifikator_bem", "Sekretariat Jenderal BEM", "verifikator.bem@nusaputra.ac.id", demo_pw, "verifikator", "BEM Universitas Nusa Putra"),
                (3, "ahmad_budi_ti25a", "Ahmad Budi", "ahmad.budi_ti25a@nusaputra.ac.id", demo_pw, "pengaju", "HIMA Teknik Informatika"),
            ]
            for uid, uname, nama, email, pw_hash, role, inst in demo_users:
                meta = extract_email_metadata(email)
                conn.execute("""
                    INSERT OR IGNORE INTO users (
                        id, username, nama_lengkap, email, password_hash, role, institusi,
                        kode_prodi, nama_prodi, angkatan, kelas, tipe_akun
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    uid, uname, nama, email, pw_hash, role, inst,
                    meta["kode_prodi"], meta["nama_prodi"], meta["angkatan"], meta["kelas"], meta["tipe_akun"]
                ))

        # Pastikan template pedoman tersedia
        conn.execute("""
            INSERT OR IGNORE INTO template_pedoman (id, nama_instansi, pattern_nomor, wajib_kop, wajib_stempel, min_tanda_tangan, deskripsi) VALUES
            ('bem_univ', 'BEM Universitas (Baku 2026)', '^[0-9]{3}/BEM-UNIV/[A-Z0-9]+/(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)/[0-9]{4}$', 1, 1, 2, 'Standar resmi administrasi BEM Universitas sesuai SK Rektorat.'),
            ('bem_fakultas', 'BEM Fakultas Teknik', '^[0-9]{3}/BEM-FT/[A-Z0-9]+/(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)/[0-9]{4}$', 1, 1, 2, 'Standar administrasi BEM Fakultas Teknik.'),
            ('hima', 'HIMA / HMJ Program Studi', '^[0-9]{3}/(HIMA|HMJ)-[A-Z0-9]+/[A-Z0-9]+/(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)/[0-9]{4}$', 1, 1, 2, 'Standar administrasi Himpunan Mahasiswa Program Studi.');
        """)

        surat_count = conn.execute("SELECT COUNT(*) AS cnt FROM riwayat_surat").fetchone()["cnt"]
        if surat_count == 0:
            conn.execute("""
                INSERT INTO riwayat_surat (
                    id, uuid, nomor_surat, judul_perihal, pengirim_instansi, kategori_template,
                    skor_kelayakan, status_kelayakan, status_revisi, nama_file, ukuran_file_kb, resolusi_dokumen,
                    latency_ms, ocr_confidence, kop_valid, nomor_valid, tanggal_valid, ttd_valid,
                    stempel_valid, ejaan_valid, jumlah_temuan, catatan_verifikator, hash_verifikasi, user_id
                ) VALUES
                (
                    1, '9FA1-2026-VAL-001', '045/BEM-UNIV/UND/X/2026', 'Undangan Rapat Koordinasi Wilayah',
                    'BEM Universitas Nusa Putra', 'bem_univ', 96, 'Lolos Validasi', 'Disetujui',
                    'surat_undangan_resmi_bem.pdf', 248.5, '800x1130', 284, 98.9,
                    1, 1, 1, 1, 1, 1, 3, 'Format surat telah memenuhi standar administrasi BEM UNP.', '#9FA1-2026-VAL', 1
                ),
                (
                    2, '9FA2-2026-VAL-002', '021/BEM-FT/PINJAM/2026', 'Permohonan Peminjaman Aula Gedung',
                    'BEM Fakultas Teknik', 'bem_fakultas', 68, 'Perlu Revisi', 'Perlu Revisi',
                    'surat_peminjaman_aula.pdf', 195.2, '800x1130', 312, 97.4,
                    1, 0, 0, 1, 1, 0, 3, 'Mohon lengkapi bulan Romawi pada nomor surat dan hilangkan kata Kepada sebelum Yth.', '#9FA2-2026-REV', 3
                ),
                (
                    3, '9FA3-2026-VAL-003', '005/SPONSOR-EVENT', 'Permohonan Dana Kerjasama',
                    'Panitia Dies Natalis', 'bem_univ', 42, 'Cacat / Ditolak', 'Ditolak',
                    'surat_pengajuan_sponsor.pdf', 142.8, '800x1130', 265, 94.8,
                    0, 0, 0, 0, 0, 0, 5, 'Dokumen belum memiliki logo resmi, stempel basah, dan tanggal surat.', '#9FA3-2026-REJ', 3
                );
            """)
            conn.execute("""
                INSERT INTO detail_temuan (surat_id, komponen, severity, pesan_temuan, penjelasan, saran_baku, bbox_x, bbox_y, bbox_w, bbox_h) VALUES
                (1, 'kop', 'pass', 'Struktur Kop Surat Lengkap', 'Logo instansi, nama lembaga, dan garis pemisah ganda terdeteksi akurat.', 'Pertahankan format kop resmi.', 40, 25, 720, 130),
                (1, 'nomor', 'pass', 'Nomor Surat Terverifikasi', 'Pola penomoran mematuhi SK Rektorat dengan klasifikasi dan bulan Romawi.', 'Pola format telah baku.', 70, 175, 300, 75),
                (1, 'ejaan', 'info', 'Rekomendasi EYD Minor', 'Penggunaan huruf kapital pada jabatan sudah tepat.', 'Sesuai PUEBI Edisi V.', 70, 370, 660, 220),
                (2, 'nomor', 'warning', 'Format Nomor Surat Tidak Lengkap', 'Nomor surat tidak menyertakan angka Romawi untuk penanda bulan berjalan.', 'Gunakan format: [No]/BEM-FT/[Klasifikasi]/[Bulan Romawi]/[Tahun]. Contoh: 021/BEM-FT/PINJAM/X/2026', 70, 175, 300, 75),
                (2, 'tanggal', 'warning', 'Penulisan Tanggal Surat Disingkat', 'Bulan disingkat (Okt) dan nama kota administrasi penerbit tidak dicantumkan.', 'Tulis lengkap: Sukabumi, 24 Oktober 2026', 500, 175, 230, 30),
                (2, 'pleonasme', 'warning', 'Terdapat Pleonasme Bahasa', 'Frasa "Kepada Yth." tidak efektif menurut kaidah bahasa Indonesia surat dinas.', 'Gunakan salah satu: "Yth. Pimpinan Lembaga" (tanpa kata Kepada).', 70, 270, 350, 40),
                (3, 'kop', 'danger', 'Kop Surat Rusak / Tanpa Logo', 'Tidak ditemukan lambang/logo vektor resmi organisasi pada kop surat.', 'Wajib mencantumkan logo resmi instansi beresolusi tinggi.', 40, 25, 720, 130),
                (3, 'nomor', 'danger', 'Pola Nomor Tidak Sesuai Standar', 'Struktur nomor tidak memiliki identitas lembaga resmi dan klasifikasi surat.', 'Sesuaikan dengan pola SK Rektorat.', 70, 175, 300, 75),
                (3, 'tanggal', 'danger', 'Tanggal Surat Tidak Ditemukan', 'Bagian tanggal dan tempat penerbitan surat kosong.', 'Tambahkan tanggal lengkap di sudut kanan atas surat.', 500, 175, 230, 30),
                (3, 'stempel', 'danger', 'Cap Stempel Basah Tidak Terdeteksi', 'Ketiadaan stempel basah resmi membatalkan legalitas dokumen.', 'Bubuhkan stempel resmi berwarna ungu/biru di atas tanda tangan ketua.', 440, 730, 160, 160),
                (3, 'ttd', 'warning', 'Tanda Tangan Pejabat Tunggal', 'Surat hanya ditandatangani 1 orang, dibutuhkan minimal 2 pejabat berwenang.', 'Wajib menyertakan tanda tangan Ketua dan Sekretaris.', 120, 750, 560, 140);
            """)

        conn.commit()


def init_db(force: bool = False):
    """Menginisialisasi ulang database dan seed data awal."""
    if force and os.path.exists(DB_FILE):
        try:
            os.remove(DB_FILE)
            print(f"[INFO] Database lama ({DB_FILE}) dihapus untuk re-inisialisasi.")
        except Exception as e:
            print(f"[WARN] Gagal menghapus database lama: {e}")

    ensure_schema_and_migrate()
    print(f"[SUCCESS] Database siap digunakan: {DB_FILE}")


# ============================================================================
# OPERASI AUTENTIKASI & SESI PENGGUNA
# ============================================================================

def register_user(
    nama_lengkap: str,
    raw_email: str,
    password: str,
    role: str = "pengaju",
    institusi: Optional[str] = None,
) -> Dict[str, Any]:
    """
    Mendaftarkan pengguna baru dengan validasi email @nusaputra.ac.id dan ekstraksi metadata.
    Keamanan RBAC: input role dari client selalu diabaikan; akun baru selalu berstatus 'pengaju'.
    """
    email = normalize_and_validate_email(raw_email)
    nama = (nama_lengkap or "").strip()
    if len(nama) < 2:
        raise ValueError("Nama lengkap minimal terdiri dari 2 karakter.")
    if not password or len(password) < 6:
        raise ValueError("Kata sandi minimal 6 karakter.")

    # Paksa role default ke 'pengaju' agar pendaftar tidak bisa melakukan privilege escalation
    normalized_role = "pengaju"

    meta = extract_email_metadata(email)
    local_part = email.split("@", 1)[0]
    pw_hash = hash_password(password)
    inst_val = (institusi or "").strip() or (
        f"Mahasiswa {meta['nama_prodi']}" if meta["nama_prodi"] else "Universitas Nusa Putra"
    )

    with get_connection() as conn:
        existing = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if existing:
            raise FileExistsError("Email kampus tersebut sudah terdaftar. Silakan masuk (login).")

        username = local_part
        suffix = 1
        while conn.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone():
            suffix += 1
            username = f"{local_part}_{suffix}"

        cur = conn.cursor()
        cur.execute("""
            INSERT INTO users (
                username, nama_lengkap, email, password_hash, role, institusi,
                kode_prodi, nama_prodi, angkatan, kelas, tipe_akun
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            username,
            nama,
            email,
            pw_hash,
            normalized_role,
            inst_val,
            meta["kode_prodi"],
            meta["nama_prodi"],
            meta["angkatan"],
            meta["kelas"],
            meta["tipe_akun"],
        ))
        new_user_id = cur.lastrowid

        cur.execute("""
            INSERT INTO log_aktivitas (user_id, aksi, rincian)
            VALUES (?, 'REGISTER_AKUN', ?)
        """, (new_user_id, f"Registrasi akun baru ({normalized_role}): {email}"))
        conn.commit()

        row = conn.execute("SELECT * FROM users WHERE id = ?", (new_user_id,)).fetchone()
        return _sanitize_user(row)


def authenticate_admin(raw_email: str, password: str) -> Dict[str, Any]:
    """Autentikasi khusus akun Admin Tunggal (pemilik sistem) dengan validasi @nusaputra.ac.id."""
    user = authenticate_user(raw_email, password)
    if not user.get("is_admin"):
        raise PermissionError("Akses ditolak: hanya akun Admin Tunggal pemilik sistem yang diizinkan masuk.")
    return user


def update_admin_password(admin_id: int, current_password: str, new_password: str) -> bool:
    """Mengubah kata sandi akun Admin Tunggal."""
    if not new_password or len(new_password) < 6:
        raise ValueError("Kata sandi baru minimal 6 karakter.")
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ? AND role = 'admin'", (admin_id,)).fetchone()
        if not row or not verify_password(current_password, row["password_hash"]):
            raise PermissionError("Kata sandi saat ini tidak sesuai.")
        new_hash = hash_password(new_password)
        conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (new_hash, admin_id))
        conn.execute(
            "INSERT INTO log_aktivitas (user_id, aksi, rincian) VALUES (?, 'UPDATE_PASSWORD_ADMIN', 'Kata sandi admin diperbarui')",
            (admin_id,),
        )
        conn.commit()
    return True


def get_all_users() -> List[Dict[str, Any]]:
    """Mengambil daftar seluruh akun pengguna untuk manajemen peran oleh Admin."""
    with get_connection() as conn:
        rows = conn.execute("SELECT * FROM users ORDER BY id ASC").fetchall()
        return [_sanitize_user(r) for r in rows]


def update_user_role(target_user_id: int, new_role: str, actor_admin_id: int) -> Optional[Dict[str, Any]]:
    """Memperbarui peran pengguna (hanya dapat dilakukan oleh Admin melalui panel/DB)."""
    clean_role = (new_role or "").strip().lower()
    if clean_role not in ALLOWED_ROLES:
        raise ValueError("Role tidak valid. Pilih: pengaju, verifikator, atau admin.")
    if target_user_id == actor_admin_id and clean_role != "admin":
        raise ValueError("Admin aktif tidak dapat menurunkan perannya sendiri.")

    with get_connection() as conn:
        existing = conn.execute("SELECT * FROM users WHERE id = ?", (target_user_id,)).fetchone()
        if not existing:
            return None
        conn.execute("UPDATE users SET role = ? WHERE id = ?", (clean_role, target_user_id))
        conn.execute(
            "INSERT INTO log_aktivitas (user_id, aksi, rincian) VALUES (?, 'UPDATE_ROLE_RBAC', ?)",
            (actor_admin_id, f"Ubah role user ID {target_user_id} ({existing['email']}) -> {clean_role}"),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM users WHERE id = ?", (target_user_id,)).fetchone()
        return _sanitize_user(updated)


def authenticate_user(raw_email: str, password: str) -> Dict[str, Any]:
    """Memvalidasi email kampus @nusaputra.ac.id dan memverifikasi kredensial pengguna."""
    email = normalize_and_validate_email(raw_email)
    if not password:
        raise ValueError("Kata sandi wajib diisi.")

    with get_connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE email = ?", (email,)).fetchone()
        if not row or not verify_password(password, row["password_hash"]):
            raise PermissionError("Email kampus atau kata sandi tidak sesuai.")

        # Sinkronkan metadata email bila belum tersimpan
        meta = extract_email_metadata(email)
        if row["kode_prodi"] != meta["kode_prodi"] or row["angkatan"] != meta["angkatan"]:
            conn.execute("""
                UPDATE users
                SET kode_prodi = ?, nama_prodi = ?, angkatan = ?, kelas = ?, tipe_akun = ?
                WHERE id = ?
            """, (
                meta["kode_prodi"],
                meta["nama_prodi"],
                meta["angkatan"],
                meta["kelas"],
                meta["tipe_akun"],
                row["id"],
            ))
            conn.commit()
            row = conn.execute("SELECT * FROM users WHERE id = ?", (row["id"],)).fetchone()

        return _sanitize_user(row)


def authenticate_admin(raw_email: str, password: str) -> Dict[str, Any]:
    """Autentikasi khusus akun Admin Tunggal (pemilik sistem) dengan validasi @nusaputra.ac.id."""
    user = authenticate_user(raw_email, password)
    if not user.get("is_admin"):
        raise PermissionError("Akses ditolak: hanya akun Admin Tunggal pemilik sistem yang diizinkan masuk.")
    return user


def update_admin_password(admin_id: int, current_password: str, new_password: str) -> bool:
    """Mengubah kata sandi akun Admin Tunggal."""
    if not new_password or len(new_password) < 6:
        raise ValueError("Kata sandi baru minimal 6 karakter.")
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ? AND role = 'admin'", (admin_id,)).fetchone()
        if not row or not verify_password(current_password, row["password_hash"]):
            raise PermissionError("Kata sandi saat ini tidak sesuai.")
        new_hash = hash_password(new_password)
        conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (new_hash, admin_id))
        conn.execute(
            "INSERT INTO log_aktivitas (user_id, aksi, rincian) VALUES (?, 'UPDATE_PASSWORD_ADMIN', 'Kata sandi admin diperbarui')",
            (admin_id,),
        )
        conn.commit()
    return True


def get_all_users() -> List[Dict[str, Any]]:
    """Mengambil daftar seluruh akun pengguna untuk manajemen peran oleh Admin."""
    with get_connection() as conn:
        rows = conn.execute("SELECT * FROM users ORDER BY id ASC").fetchall()
        return [_sanitize_user(r) for r in rows]


def update_user_role(target_user_id: int, new_role: str, actor_admin_id: int) -> Optional[Dict[str, Any]]:
    """Memperbarui peran pengguna (hanya dapat dilakukan oleh Admin melalui panel/DB)."""
    clean_role = (new_role or "").strip().lower()
    if clean_role not in ALLOWED_ROLES:
        raise ValueError("Role tidak valid. Pilih: pengaju, verifikator, atau admin.")
    if target_user_id == actor_admin_id and clean_role != "admin":
        raise ValueError("Admin aktif tidak dapat menurunkan perannya sendiri.")

    with get_connection() as conn:
        existing = conn.execute("SELECT * FROM users WHERE id = ?", (target_user_id,)).fetchone()
        if not existing:
            return None
        conn.execute("UPDATE users SET role = ? WHERE id = ?", (clean_role, target_user_id))
        conn.execute(
            "INSERT INTO log_aktivitas (user_id, aksi, rincian) VALUES (?, 'UPDATE_ROLE_RBAC', ?)",
            (actor_admin_id, f"Ubah role user ID {target_user_id} ({existing['email']}) -> {clean_role}"),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM users WHERE id = ?", (target_user_id,)).fetchone()
        return _sanitize_user(updated)


def create_session(user_id: int, ttl_hours: int = 72) -> str:
    """Membuat token sesi baru di database SQLite."""
    token = secrets.token_urlsafe(32)
    expires_at = (datetime.now(timezone.utc) + timedelta(hours=ttl_hours)).strftime("%Y-%m-%d %H:%M:%S")
    with get_connection() as conn:
        conn.execute(
            "INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)",
            (token, user_id, expires_at),
        )
        conn.commit()
    return token


def get_user_by_token(token: str) -> Optional[Dict[str, Any]]:
    """Mengambil data pengguna aktif berdasarkan token sesi yang valid dan belum kedaluwarsa."""
    if not token:
        return None
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    with get_connection() as conn:
        row = conn.execute("""
            SELECT u.*
            FROM sessions s
            JOIN users u ON s.user_id = u.id
            WHERE s.token = ? AND s.expires_at > ?
        """, (token, now_str)).fetchone()
        if not row:
            return None
        return _sanitize_user(row)


def authenticate_admin(raw_email: str, password: str) -> Dict[str, Any]:
    """Autentikasi khusus akun Admin Tunggal (pemilik sistem) dengan validasi @nusaputra.ac.id."""
    user = authenticate_user(raw_email, password)
    if not user.get("is_admin"):
        raise PermissionError("Akses ditolak: hanya akun Admin Tunggal pemilik sistem yang diizinkan masuk.")
    return user


def update_admin_password(admin_id: int, current_password: str, new_password: str) -> bool:
    """Mengubah kata sandi akun Admin Tunggal."""
    if not new_password or len(new_password) < 6:
        raise ValueError("Kata sandi baru minimal 6 karakter.")
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ? AND role = 'admin'", (admin_id,)).fetchone()
        if not row or not verify_password(current_password, row["password_hash"]):
            raise PermissionError("Kata sandi saat ini tidak sesuai.")
        new_hash = hash_password(new_password)
        conn.execute("UPDATE users SET password_hash = ? WHERE id = ?", (new_hash, admin_id))
        conn.execute(
            "INSERT INTO log_aktivitas (user_id, aksi, rincian) VALUES (?, 'UPDATE_PASSWORD_ADMIN', 'Kata sandi admin diperbarui')",
            (admin_id,),
        )
        conn.commit()
    return True


def get_all_users() -> List[Dict[str, Any]]:
    """Mengambil daftar seluruh akun pengguna untuk manajemen peran oleh Admin."""
    with get_connection() as conn:
        rows = conn.execute("SELECT * FROM users ORDER BY id ASC").fetchall()
        return [_sanitize_user(r) for r in rows]


def update_user_role(target_user_id: int, new_role: str, actor_admin_id: int) -> Optional[Dict[str, Any]]:
    """Memperbarui peran pengguna (hanya dapat dilakukan oleh Admin melalui panel/DB)."""
    clean_role = (new_role or "").strip().lower()
    if clean_role not in ALLOWED_ROLES:
        raise ValueError("Role tidak valid. Pilih: pengaju, verifikator, atau admin.")
    if target_user_id == actor_admin_id and clean_role != "admin":
        raise ValueError("Admin aktif tidak dapat menurunkan perannya sendiri.")

    with get_connection() as conn:
        existing = conn.execute("SELECT * FROM users WHERE id = ?", (target_user_id,)).fetchone()
        if not existing:
            return None
        conn.execute("UPDATE users SET role = ? WHERE id = ?", (clean_role, target_user_id))
        conn.execute(
            "INSERT INTO log_aktivitas (user_id, aksi, rincian) VALUES (?, 'UPDATE_ROLE_RBAC', ?)",
            (actor_admin_id, f"Ubah role user ID {target_user_id} ({existing['email']}) -> {clean_role}"),
        )
        conn.commit()
        updated = conn.execute("SELECT * FROM users WHERE id = ?", (target_user_id,)).fetchone()
        return _sanitize_user(updated)


def delete_session(token: str) -> bool:
    """Menghapus token sesi saat pengguna logout."""
    if not token:
        return False
    with get_connection() as conn:
        cur = conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
        conn.commit()
        return cur.rowcount > 0


# ============================================================================
# STATISTIK & METRIK AUDIT (DASHBOARD)
# ============================================================================

def get_statistics(user_id: Optional[int] = None) -> Dict[str, Any]:
    """Mengambil ringkasan metrik statistik audit (global untuk verifikator, per-user untuk pengaju)."""
    with get_connection() as conn:
        if user_id is not None:
            row = conn.execute("""
                SELECT
                    COUNT(*) AS total_surat_diaudit,
                    SUM(CASE WHEN status_kelayakan = 'Lolos Validasi' THEN 1 ELSE 0 END) AS total_lolos,
                    SUM(CASE WHEN status_kelayakan = 'Perlu Revisi' THEN 1 ELSE 0 END) AS total_revisi,
                    SUM(CASE WHEN status_kelayakan = 'Cacat / Ditolak' THEN 1 ELSE 0 END) AS total_ditolak,
                    ROUND(AVG(skor_kelayakan), 1) AS rata_rata_skor,
                    ROUND(AVG(latency_ms), 0) AS rata_rata_latency,
                    ROUND(AVG(ocr_confidence), 2) AS rata_rata_ocr_confidence
                FROM riwayat_surat
                WHERE user_id = ?
            """, (user_id,)).fetchone()
        else:
            row = conn.execute("SELECT * FROM v_statistik_audit").fetchone()

        stats = dict(row) if row else {}
        defaults = {
            "total_surat_diaudit": 0,
            "total_lolos": 0,
            "total_revisi": 0,
            "total_ditolak": 0,
            "rata_rata_skor": 0.0,
            "rata_rata_latency": 0,
            "rata_rata_ocr_confidence": 0.0,
        }
        for k, v in defaults.items():
            if stats.get(k) is None:
                stats[k] = v

        total = stats["total_surat_diaudit"] or 0
        lolos = stats["total_lolos"] or 0
        stats["pass_rate_percentage"] = round((lolos / total * 100), 1) if total > 0 else 0.0
        return stats


# ============================================================================
# OPERASI CRUD: RIWAYAT VALIDASI SURAT
# ============================================================================

def get_all_validations(
    limit: int = 50,
    offset: int = 0,
    status_filter: Optional[str] = None,
    user_id: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """Mengambil daftar riwayat surat yang diaudit (terfilter sesuai peran pengguna)."""
    query = """
        SELECT
            r.*,
            t.nama_instansi AS nama_template,
            u.nama_lengkap AS nama_pengunggah,
            u.email AS email_pengunggah,
            u.kode_prodi,
            u.nama_prodi,
            u.angkatan,
            u.kelas,
            v.nama_lengkap AS nama_verifikator
        FROM riwayat_surat r
        LEFT JOIN template_pedoman t ON r.kategori_template = t.id
        LEFT JOIN users u ON r.user_id = u.id
        LEFT JOIN users v ON r.verified_by = v.id
    """
    conditions = []
    params: List[Any] = []

    if user_id is not None:
        conditions.append("r.user_id = ?")
        params.append(user_id)
    if status_filter:
        conditions.append("r.status_kelayakan = ?")
        params.append(status_filter)

    if conditions:
        query += " WHERE " + " AND ".join(conditions)

    query += " ORDER BY r.created_at DESC, r.id DESC LIMIT ? OFFSET ?"
    params.extend([limit, offset])

    with get_connection() as conn:
        rows = conn.execute(query, params).fetchall()
        return [dict(row) for row in rows]


def get_validation_by_id(surat_id: int) -> Optional[Dict[str, Any]]:
    """Mengambil detail surat berdasarkan ID beserta seluruh rincian temuannya."""
    with get_connection() as conn:
        surat_row = conn.execute("""
            SELECT
                r.*,
                t.nama_instansi AS nama_template,
                u.nama_lengkap AS nama_pengunggah,
                u.email AS email_pengunggah,
                u.kode_prodi,
                u.nama_prodi,
                u.angkatan,
                u.kelas,
                v.nama_lengkap AS nama_verifikator
            FROM riwayat_surat r
            LEFT JOIN template_pedoman t ON r.kategori_template = t.id
            LEFT JOIN users u ON r.user_id = u.id
            LEFT JOIN users v ON r.verified_by = v.id
            WHERE r.id = ?
        """, (surat_id,)).fetchone()

        if not surat_row:
            return None

        surat = dict(surat_row)

        findings_rows = conn.execute("""
            SELECT * FROM detail_temuan
            WHERE surat_id = ?
            ORDER BY
                CASE severity
                    WHEN 'danger' THEN 1
                    WHEN 'warning' THEN 2
                    WHEN 'info' THEN 3
                    ELSE 4
                END
        """, (surat_id,)).fetchall()
        surat["findings"] = [dict(f) for f in findings_rows]

        return surat


def save_validation_result(data: Dict[str, Any]) -> int:
    """
    Menyimpan hasil audit dokumen surat baru ke tabel riwayat_surat
    dan memasukkan detail temuan masalah ke tabel detail_temuan.
    """
    status_kelayakan = data.get("status_kelayakan", "Perlu Revisi")
    if status_kelayakan not in ALLOWED_STATUS_KELAYAKAN:
        status_kelayakan = "Perlu Revisi"

    default_revisi = (
        "Menunggu Review"
        if status_kelayakan == "Lolos Validasi"
        else ("Perlu Revisi" if status_kelayakan == "Perlu Revisi" else "Ditolak")
    )
    status_revisi = data.get("status_revisi") or default_revisi
    if status_revisi not in ALLOWED_STATUS_REVISI:
        status_revisi = "Menunggu Review"

    with get_connection() as conn:
        cur = conn.cursor()

        doc_uuid = data.get("uuid") or f"DOC-{uuid.uuid4().hex[:8].upper()}-2026"
        hash_val = data.get("hash_verifikasi") or f"#{doc_uuid[:8]}-VAL"
        user_id = data.get("user_id")

        cur.execute("""
            INSERT INTO riwayat_surat (
                uuid, nomor_surat, judul_perihal, pengirim_instansi, kategori_template,
                skor_kelayakan, status_kelayakan, status_revisi, nama_file, ukuran_file_kb,
                resolusi_dokumen, latency_ms, ocr_confidence, kop_valid, nomor_valid,
                tanggal_valid, ttd_valid, stempel_valid, ejaan_valid, jumlah_temuan,
                catatan_verifikator, hash_verifikasi, user_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, (
            doc_uuid,
            data.get("nomor_surat", "-"),
            data.get("judul_perihal", "Surat Administrasi Organisasi"),
            data.get("pengirim_instansi", "BEM Universitas Nusa Putra"),
            data.get("kategori_template", "bem_univ"),
            int(data.get("skor_kelayakan", 0)),
            status_kelayakan,
            status_revisi,
            data.get("nama_file", "dokumen_surat.pdf"),
            float(data.get("ukuran_file_kb", 150.0)),
            data.get("resolusi_dokumen", "800x1130"),
            int(data.get("latency_ms", 280)),
            float(data.get("ocr_confidence", 98.5)),
            1 if data.get("kop_valid", True) else 0,
            1 if data.get("nomor_valid", True) else 0,
            1 if data.get("tanggal_valid", True) else 0,
            1 if data.get("ttd_valid", True) else 0,
            1 if data.get("stempel_valid", True) else 0,
            1 if data.get("ejaan_valid", True) else 0,
            len(data.get("findings", [])),
            data.get("catatan_verifikator"),
            hash_val,
            user_id,
        ))

        new_surat_id = cur.lastrowid

        findings = data.get("findings", [])
        for f in findings:
            sev = f.get("severity", "info")
            if sev not in ("pass", "info", "warning", "danger"):
                sev = "info"
            cur.execute("""
                INSERT INTO detail_temuan (
                    surat_id, komponen, severity, pesan_temuan, penjelasan, saran_baku,
                    bbox_x, bbox_y, bbox_w, bbox_h
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                new_surat_id,
                f.get("komponen", "umum"),
                sev,
                f.get("pesan_temuan", f.get("title", "Temuan Audit")),
                f.get("penjelasan", f.get("desc", "")),
                f.get("saran_baku", f.get("fix", "")),
                f.get("bbox_x", 0),
                f.get("bbox_y", 0),
                f.get("bbox_w", 0),
                f.get("bbox_h", 0),
            ))

        cur.execute("""
            INSERT INTO log_aktivitas (surat_id, user_id, aksi, rincian)
            VALUES (?, ?, ?, ?)
        """, (
            new_surat_id,
            user_id,
            "AUDIT_SELESAI",
            f"Dokumen {data.get('nama_file')} diaudit dengan skor {data.get('skor_kelayakan')}% ({status_kelayakan})",
        ))

        conn.commit()
        return new_surat_id


def review_validation(
    surat_id: int,
    reviewer_id: int,
    status_kelayakan: str,
    status_revisi: str,
    catatan_verifikator: Optional[str] = None,
) -> Optional[Dict[str, Any]]:
    """Memperbarui status kelayakan, status revisi, dan catatan verifikator BEM."""
    if status_kelayakan not in ALLOWED_STATUS_KELAYAKAN:
        raise ValueError("Status kelayakan tidak valid.")
    if status_revisi not in ALLOWED_STATUS_REVISI:
        raise ValueError("Status revisi tidak valid.")

    with get_connection() as conn:
        cur = conn.cursor()
        existing = cur.execute("SELECT id FROM riwayat_surat WHERE id = ?", (surat_id,)).fetchone()
        if not existing:
            return None

        cur.execute("""
            UPDATE riwayat_surat
            SET status_kelayakan = ?,
                status_revisi = ?,
                catatan_verifikator = ?,
                verified_by = ?,
                verified_at = CURRENT_TIMESTAMP
            WHERE id = ?
        """, (
            status_kelayakan,
            status_revisi,
            (catatan_verifikator or "").strip() or None,
            reviewer_id,
            surat_id,
        ))

        cur.execute("""
            INSERT INTO log_aktivitas (surat_id, user_id, aksi, rincian)
            VALUES (?, ?, 'VERIFIKASI_BEM', ?)
        """, (
            surat_id,
            reviewer_id,
            f"Status diubah menjadi {status_kelayakan} ({status_revisi})",
        ))
        conn.commit()

    return get_validation_by_id(surat_id)


def delete_validation(
    surat_id: int,
    requester_id: Optional[int] = None,
    is_verifier: bool = False,
) -> bool:
    """Menghapus catatan validasi surat (pengaju hanya bisa menghapus miliknya sendiri)."""
    with get_connection() as conn:
        cur = conn.cursor()
        if is_verifier or requester_id is None:
            cur.execute("DELETE FROM riwayat_surat WHERE id = ?", (surat_id,))
        else:
            cur.execute(
                "DELETE FROM riwayat_surat WHERE id = ? AND user_id = ?",
                (surat_id, requester_id),
            )
        conn.commit()
        return cur.rowcount > 0


# ============================================================================
# TEMPLATE PEDOMAN
# ============================================================================

def get_templates(include_inactive: bool = False) -> List[Dict[str, Any]]:
    """Mengambil daftar template pedoman aturan penulisan surat."""
    with get_connection() as conn:
        if include_inactive:
            rows = conn.execute("SELECT * FROM template_pedoman ORDER BY created_at ASC, id ASC").fetchall()
        else:
            rows = conn.execute("SELECT * FROM template_pedoman WHERE aktif = 1 ORDER BY created_at ASC, id ASC").fetchall()
        return [dict(r) for r in rows]


def upsert_template(data: Dict[str, Any], admin_id: Optional[int] = None) -> Dict[str, Any]:
    """Menambah atau memperbarui template aturan pedoman surat oleh Admin."""
    tid = re.sub(r"[^a-z0-9_]", "_", (data.get("id") or "").strip().lower())
    if not tid or len(tid) < 2:
        raise ValueError("ID template minimal 2 karakter (huruf kecil, angka, atau underscore).")

    nama_instansi = (data.get("nama_instansi") or "").strip()
    pattern_nomor = (data.get("pattern_nomor") or "").strip()
    if not nama_instansi:
        raise ValueError("Nama instansi/template wajib diisi.")
    if not pattern_nomor:
        raise ValueError("Pola regex nomor surat wajib diisi.")

    try:
        re.compile(pattern_nomor)
    except re.error as err:
        raise ValueError(f"Pola regex nomor surat tidak valid: {err}")

    wajib_kop = 1 if data.get("wajib_kop", True) else 0
    wajib_stempel = 1 if data.get("wajib_stempel", True) else 0
    min_ttd = max(1, min(5, int(data.get("min_tanda_tangan", 2))))
    deskripsi = (data.get("deskripsi") or "").strip()
    aktif = 1 if data.get("aktif", True) else 0

    with get_connection() as conn:
        existing = conn.execute("SELECT id FROM template_pedoman WHERE id = ?", (tid,)).fetchone()
        if existing:
            conn.execute("""
                UPDATE template_pedoman
                SET nama_instansi = ?, pattern_nomor = ?, wajib_kop = ?, wajib_stempel = ?,
                    min_tanda_tangan = ?, deskripsi = ?, aktif = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ?
            """, (nama_instansi, pattern_nomor, wajib_kop, wajib_stempel, min_ttd, deskripsi, aktif, tid))
            aksi = "UPDATE_TEMPLATE"
        else:
            conn.execute("""
                INSERT INTO template_pedoman (
                    id, nama_instansi, pattern_nomor, wajib_kop, wajib_stempel,
                    min_tanda_tangan, deskripsi, aktif
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """, (tid, nama_instansi, pattern_nomor, wajib_kop, wajib_stempel, min_ttd, deskripsi, aktif))
            aksi = "CREATE_TEMPLATE"

        if admin_id:
            conn.execute(
                "INSERT INTO log_aktivitas (user_id, aksi, rincian) VALUES (?, ?, ?)",
                (admin_id, aksi, f"Template {tid} ({nama_instansi})"),
            )
        conn.commit()
        row = conn.execute("SELECT * FROM template_pedoman WHERE id = ?", (tid,)).fetchone()
        return dict(row)


def delete_template(template_id: str, admin_id: Optional[int] = None) -> bool:
    """Menghapus template pedoman (jika tidak sedang dirujuk oleh riwayat surat)."""
    with get_connection() as conn:
        ref_count = conn.execute(
            "SELECT COUNT(*) AS cnt FROM riwayat_surat WHERE kategori_template = ?",
            (template_id,),
        ).fetchone()["cnt"]
        if ref_count > 0:
            raise ValueError(
                f"Template '{template_id}' sedang digunakan oleh {ref_count} arsip surat. "
                "Nonaktifkan status aktifnya alih-alih menghapus permanen."
            )
        cur = conn.execute("DELETE FROM template_pedoman WHERE id = ?", (template_id,))
        if cur.rowcount > 0 and admin_id:
            conn.execute(
                "INSERT INTO log_aktivitas (user_id, aksi, rincian) VALUES (?, 'DELETE_TEMPLATE', ?)",
                (admin_id, f"Hapus template {template_id}"),
            )
        conn.commit()
        return cur.rowcount > 0


if __name__ == "__main__":
    import sys

    if sys.platform == "win32":
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except Exception:
            pass

    print("=" * 60)
    print("DOCUVALID AJA - Database Manager (SQLite3)")
    print("=" * 60)

    ensure_schema_and_migrate()
    stats = get_statistics()
    print("\n[STATISTIK AUDIT SISTEM]")
    print(f"Total Surat Diaudit  : {stats['total_surat_diaudit']} dokumen")
    print(f"Surat Lolos Validasi : {stats['total_lolos']}")
    print(f"Surat Perlu Revisi   : {stats['total_revisi']}")
    print(f"Surat Cacat / Ditolak: {stats['total_ditolak']}")
    print(f"Rata-rata Skor       : {stats['rata_rata_skor']}%")
    print(f"Rasio Kelulusan      : {stats['pass_rate_percentage']}%")

    validations = get_all_validations()
    print(f"\n[DAFTAR RIWAYAT DOKUMEN TERSIMPAN ({len(validations)})]")
    for item in validations:
        print(
            f" - [ID:{item['id']}] {item['nomor_surat']} | {item['judul_perihal']} "
            f"| Skor: {item['skor_kelayakan']}% ({item['status_kelayakan']} / {item.get('status_revisi')})"
        )
