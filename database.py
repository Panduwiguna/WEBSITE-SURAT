"""
==============================================================================
DATABASE MODULE: DOCUVALID AJA
Sistem Audit Kelayakan Format Dokumen Surat BEM - Universitas Nusa Putra
Kelompok 6 - Capstone CV, DL, PPL & MPTI
==============================================================================
Mengelola koneksi MySQL/MariaDB (PyMySQL + .env), inisialisasi skema,
autentikasi akun kampus (@nusaputra.ac.id), ekstraksi metadata prodi/angkatan,
manajemen sesi, RBAC, CRUD validasi surat, review verifikator, dan statistik.
"""

import os
import ssl
import re
import hmac
import uuid
import hashlib
import secrets
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import List, Dict, Any, Optional

import pymysql
from pymysql.cursors import DictCursor
from dotenv import load_dotenv

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
SCHEMA_FILE = os.path.join(BASE_DIR, "schema.sql")

# Muat variabel lingkungan dari .env jika tersedia
load_dotenv(os.path.join(BASE_DIR, ".env"))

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


def get_db_config() -> Dict[str, Any]:
    """Mengambil konfigurasi koneksi MySQL dari environment variables."""
    port_raw = os.getenv("DB_PORT", "4000").strip() or "4000"
    return {
        "host": os.getenv("DB_HOST", "127.0.0.1").strip() or "127.0.0.1",
        "port": int(port_raw),
        "user": os.getenv("DB_USER", "root").strip() or "root",
        "password": os.getenv("DB_PASSWORD", ""),
        "database": os.getenv("DB_NAME", "docuvalid_aja").strip() or "docuvalid_aja",
    }


def get_connection(use_database: bool = True) -> pymysql.connections.Connection:
    """Membuka koneksi baru ke MySQL/MariaDB dengan DictCursor & utf8mb4."""
    cfg = get_db_config()
    ssl_ctx = ssl.create_default_context()
    ca_path = os.getenv("DB_SSL_CA", "").strip()
    if ca_path and os.path.exists(ca_path):
        ssl_ctx.load_verify_locations(cafile=ca_path)
        
    kwargs: Dict[str, Any] = {
        "host": cfg["host"],
        "port": cfg["port"],
        "user": cfg["user"],
        "password": cfg["password"],
        "charset": "utf8mb4",
        "cursorclass": DictCursor,
        "autocommit": False,
        "connect_timeout": 10,
        "ssl": ssl_ctx,
    }
    if use_database:
        kwargs["database"] = cfg["database"]
    return pymysql.connect(**kwargs)


@contextmanager
def db_session(commit: bool = True, use_database: bool = True):
    """Context manager koneksi & cursor MySQL dengan commit/rollback dan penutupan otomatis."""
    conn = get_connection(use_database=use_database)
    cur = conn.cursor()
    try:
        yield conn, cur
        if commit:
            conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        try:
            cur.close()
        finally:
            conn.close()


def check_db_connection() -> Dict[str, Any]:
    """Memeriksa status koneksi ke server MySQL dan database aktif."""
    cfg = get_db_config()
    with db_session(commit=False, use_database=True) as (_, cur):
        cur.execute("SELECT VERSION() AS version, DATABASE() AS db_name")
        row = cur.fetchone() or {}
        return {
            "connected": True,
            "host": cfg["host"],
            "port": cfg["port"],
            "database": row.get("db_name") or cfg["database"],
            "server_version": row.get("version", "MySQL"),
        }


def _normalize_row(row: Optional[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """Menormalisasi tipe data datetime dan Decimal dari MySQL agar konsisten untuk JSON."""
    if row is None:
        return None
    normalized: Dict[str, Any] = {}
    for k, v in row.items():
        if isinstance(v, datetime):
            normalized[k] = v.strftime("%Y-%m-%d %H:%M:%S")
        elif isinstance(v, Decimal):
            normalized[k] = int(v) if v == v.to_integral_value() and k.startswith("total_") else float(v)
        else:
            normalized[k] = v
    return normalized


def _normalize_rows(rows: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    return [_normalize_row(r) for r in rows if r is not None]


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


def _sanitize_user(row: Dict[str, Any]) -> Dict[str, Any]:
    """Mengubah record user menjadi dictionary aman tanpa password_hash."""
    user = _normalize_row(dict(row)) or {}
    user.pop("password_hash", None)
    role = user.get("role", "pengaju")
    user["role_label"] = (
        "Admin Tunggal" if role == "admin" else ("Verifikator BEM" if role == "verifikator" else "Pengaju")
    )
    user["is_admin"] = role == "admin"
    user["is_verifikator"] = role in ("verifikator", "admin")
    return user


# ============================================================================
# INISIALISASI SKEMA MYSQL & SEED DATA AWAL
# ============================================================================

def _parse_sql_statements(sql_text: str) -> List[str]:
    """Memecah skrip SQL menjadi daftar pernyataan SQL yang bersih dari komentar."""
    lines = []
    for line in sql_text.splitlines():
        stripped = line.strip()
        if stripped.startswith("--") or not stripped:
            continue
        lines.append(line)
    cleaned = "\n".join(lines)
    return [stmt.strip() for stmt in cleaned.split(";") if stmt.strip()]


def ensure_schema_and_migrate():
    """Membuat database (jika belum ada), menjalankan schema.sql, dan mengisi seed data awal."""
    cfg = get_db_config()
    db_name = cfg["database"]
    if not re.fullmatch(r"[A-Za-z0-9_]+", db_name):
        raise ValueError(f"Nama database MySQL tidak valid: {db_name}")

    # 1. Pastikan database sudah ada
    with db_session(commit=True, use_database=False) as (_, cur):
        cur.execute(
            f"CREATE DATABASE IF NOT EXISTS `{db_name}` "
            "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
        )

    # 2. Eksekusi DDL tabel, index, foreign key, view, dan seed template
    if os.path.exists(SCHEMA_FILE):
        with open(SCHEMA_FILE, "r", encoding="utf-8") as f:
            statements = _parse_sql_statements(f.read())

        with db_session(commit=True, use_database=True) as (_, cur):
            for stmt in statements:
                upper_stmt = stmt.upper()
                if upper_stmt.startswith("CREATE DATABASE") or upper_stmt.startswith("USE "):
                    continue
                cur.execute(stmt)

    seed_initial_data()


def seed_initial_data():
    """Mengisi data awal template, akun dasar, dan kasus uji standar jika tabel masih kosong."""
    with db_session(commit=True, use_database=True) as (_, cur):
        cur.execute("""
            INSERT IGNORE INTO template_pedoman (id, nama_instansi, pattern_nomor, wajib_kop, wajib_stempel, min_tanda_tangan, deskripsi) VALUES
            ('bem_univ', 'BEM Universitas (Baku 2026)', '^[0-9]{3}/BEM-UNIV/[A-Z0-9]+/(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)/[0-9]{4}$', 1, 1, 2, 'Standar resmi administrasi BEM Universitas sesuai SK Rektorat.'),
            ('bem_fakultas', 'BEM Fakultas Teknik', '^[0-9]{3}/BEM-FT/[A-Z0-9]+/(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)/[0-9]{4}$', 1, 1, 2, 'Standar administrasi BEM Fakultas Teknik.'),
            ('hima', 'HIMA / HMJ Program Studi', '^[0-9]{3}/(HIMA|HMJ)-[A-Z0-9]+/[A-Z0-9]+/(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)/[0-9]{4}$', 1, 1, 2, 'Standar administrasi Himpunan Mahasiswa Program Studi.')
        """)

        cur.execute("SELECT COUNT(*) AS cnt FROM users")
        user_count = cur.fetchone()["cnt"]
        if user_count == 0:
            demo_pw = hash_password("DocuValid2026!")
            demo_users = [
                (1, "admin_bem", "M. Pandu Wiguna", "admin.bem@nusaputra.ac.id", demo_pw, "admin", "BEM Universitas Nusa Putra"),
                (2, "verifikator_bem", "Sekretariat Jenderal BEM", "verifikator.bem@nusaputra.ac.id", demo_pw, "verifikator", "BEM Universitas Nusa Putra"),
                (3, "ahmad_budi_ti25a", "Ahmad Budi", "ahmad.budi_ti25a@nusaputra.ac.id", demo_pw, "pengaju", "HIMA Teknik Informatika"),
            ]
            for uid, uname, nama, email, pw_hash, role, inst in demo_users:
                meta = extract_email_metadata(email)
                cur.execute("""
                    INSERT IGNORE INTO users (
                        id, username, nama_lengkap, email, password_hash, role, institusi,
                        kode_prodi, nama_prodi, angkatan, kelas, tipe_akun
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """, (
                    uid, uname, nama, email, pw_hash, role, inst,
                    meta["kode_prodi"], meta["nama_prodi"], meta["angkatan"], meta["kelas"], meta["tipe_akun"]
                ))

        cur.execute("SELECT COUNT(*) AS cnt FROM riwayat_surat")
        surat_count = cur.fetchone()["cnt"]
        if surat_count == 0:
            cur.execute("""
                INSERT INTO riwayat_surat (
                    id, uuid, nomor_surat, judul_perihal, pengirim_instansi, kategori_template,
                    skor_kelayakan, status_kelayakan, status_revisi, nama_file, ukuran_file_kb, resolusi_dokumen,
                    latency_ms, ocr_confidence, kop_valid, nomor_valid, tanggal_valid, ttd_valid,
                    stempel_valid, ejaan_valid, jumlah_temuan, catatan_verifikator, hash_verifikasi, user_id
                ) VALUES
                (
                    1, '9FA1-2026-VAL-001', '045/BEM-UNIV/UND/X/2026', 'Undangan Rapat Koordinasi Wilayah',
                    'BEM Universitas Nusa Putra', 'bem_univ', 96, 'Lolos Validasi', 'Disetujui',
                    'surat_undangan_resmi_bem.pdf', 248.50, '800x1130', 284, 98.90,
                    1, 1, 1, 1, 1, 1, 3, 'Format surat telah memenuhi standar administrasi BEM UNP.', '#9FA1-2026-VAL', 1
                ),
                (
                    2, '9FA2-2026-VAL-002', '021/BEM-FT/PINJAM/2026', 'Permohonan Peminjaman Aula Gedung',
                    'BEM Fakultas Teknik', 'bem_fakultas', 68, 'Perlu Revisi', 'Perlu Revisi',
                    'surat_peminjaman_aula.pdf', 195.20, '800x1130', 312, 97.40,
                    1, 0, 0, 1, 1, 0, 3, 'Mohon lengkapi bulan Romawi pada nomor surat dan hilangkan kata Kepada sebelum Yth.', '#9FA2-2026-REV', 3
                ),
                (
                    3, '9FA3-2026-VAL-003', '005/SPONSOR-EVENT', 'Permohonan Dana Kerjasama',
                    'Panitia Dies Natalis', 'bem_univ', 42, 'Cacat / Ditolak', 'Ditolak',
                    'surat_pengajuan_sponsor.pdf', 142.80, '800x1130', 265, 94.80,
                    0, 0, 0, 0, 0, 0, 5, 'Dokumen belum memiliki logo resmi, stempel basah, dan tanggal surat.', '#9FA3-2026-REJ', 3
                )
            """)
            cur.execute("""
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
                (3, 'ttd', 'warning', 'Tanda Tangan Pejabat Tunggal', 'Surat hanya ditandatangani 1 orang, dibutuhkan minimal 2 pejabat berwenang.', 'Wajib menyertakan tanda tangan Ketua dan Sekretaris.', 120, 750, 560, 140)
            """)


def init_db(force: bool = False):
    """Menginisialisasi ulang seluruh tabel dan seed data di MySQL."""
    if force:
        cfg = get_db_config()
        db_name = cfg["database"]
        if not re.fullmatch(r"[A-Za-z0-9_]+", db_name):
            raise ValueError(f"Nama database MySQL tidak valid: {db_name}")
        with db_session(commit=True, use_database=False) as (_, cur):
            cur.execute(f"DROP DATABASE IF EXISTS `{db_name}`")
            print(f"[INFO] Database MySQL ({db_name}) direset untuk re-inisialisasi.")

    ensure_schema_and_migrate()
    cfg = get_db_config()
    print(f"[SUCCESS] Database MySQL siap digunakan: {cfg['host']}:{cfg['port']}/{cfg['database']}")


# ============================================================================
# OPERASI AUTENTIKASI, RBAC & SESI PENGGUNA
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

    normalized_role = "pengaju"
    meta = extract_email_metadata(email)
    local_part = email.split("@", 1)[0][:80]
    pw_hash = hash_password(password)
    inst_val = (institusi or "").strip() or (
        f"Mahasiswa {meta['nama_prodi']}" if meta["nama_prodi"] else "Universitas Nusa Putra"
    )

    with db_session(commit=True, use_database=True) as (_, cur):
        cur.execute("SELECT id FROM users WHERE email = %s", (email,))
        if cur.fetchone():
            raise FileExistsError("Email kampus tersebut sudah terdaftar. Silakan masuk (login).")

        username = local_part
        suffix = 1
        while True:
            cur.execute("SELECT id FROM users WHERE username = %s", (username,))
            if not cur.fetchone():
                break
            suffix += 1
            username = f"{local_part}_{suffix}"

        cur.execute("""
            INSERT INTO users (
                username, nama_lengkap, email, password_hash, role, institusi,
                kode_prodi, nama_prodi, angkatan, kelas, tipe_akun
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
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
            VALUES (%s, 'REGISTER_AKUN', %s)
        """, (new_user_id, f"Registrasi akun baru ({normalized_role}): {email}"))

        cur.execute("SELECT * FROM users WHERE id = %s", (new_user_id,))
        row = cur.fetchone()
        return _sanitize_user(row)


def authenticate_user(raw_email: str, password: str) -> Dict[str, Any]:
    """Memvalidasi email kampus @nusaputra.ac.id dan memverifikasi kredensial pengguna."""
    email = normalize_and_validate_email(raw_email)
    if not password:
        raise ValueError("Kata sandi wajib diisi.")

    with db_session(commit=True, use_database=True) as (_, cur):
        cur.execute("SELECT * FROM users WHERE email = %s", (email,))
        row = cur.fetchone()
        if not row or not verify_password(password, row["password_hash"]):
            raise PermissionError("Email kampus atau kata sandi tidak sesuai.")

        meta = extract_email_metadata(email)
        if row["kode_prodi"] != meta["kode_prodi"] or row["angkatan"] != meta["angkatan"]:
            cur.execute("""
                UPDATE users
                SET kode_prodi = %s, nama_prodi = %s, angkatan = %s, kelas = %s, tipe_akun = %s
                WHERE id = %s
            """, (
                meta["kode_prodi"],
                meta["nama_prodi"],
                meta["angkatan"],
                meta["kelas"],
                meta["tipe_akun"],
                row["id"],
            ))
            cur.execute("SELECT * FROM users WHERE id = %s", (row["id"],))
            row = cur.fetchone()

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
    with db_session(commit=True, use_database=True) as (_, cur):
        cur.execute("SELECT * FROM users WHERE id = %s AND role = 'admin'", (admin_id,))
        row = cur.fetchone()
        if not row or not verify_password(current_password, row["password_hash"]):
            raise PermissionError("Kata sandi saat ini tidak sesuai.")
        new_hash = hash_password(new_password)
        cur.execute("UPDATE users SET password_hash = %s WHERE id = %s", (new_hash, admin_id))
        cur.execute(
            "INSERT INTO log_aktivitas (user_id, aksi, rincian) VALUES (%s, 'UPDATE_PASSWORD_ADMIN', 'Kata sandi admin diperbarui')",
            (admin_id,),
        )
    return True


def get_all_users() -> List[Dict[str, Any]]:
    """Mengambil daftar seluruh akun pengguna untuk manajemen peran oleh Admin."""
    with db_session(commit=False, use_database=True) as (_, cur):
        cur.execute("SELECT * FROM users ORDER BY id ASC")
        rows = cur.fetchall()
        return [_sanitize_user(r) for r in rows]


def update_user_role(target_user_id: int, new_role: str, actor_admin_id: int) -> Optional[Dict[str, Any]]:
    """Memperbarui peran pengguna (hanya dapat dilakukan oleh Admin melalui panel/DB)."""
    clean_role = (new_role or "").strip().lower()
    if clean_role not in ALLOWED_ROLES:
        raise ValueError("Role tidak valid. Pilih: pengaju, verifikator, atau admin.")
    if target_user_id == actor_admin_id and clean_role != "admin":
        raise ValueError("Admin aktif tidak dapat menurunkan perannya sendiri.")

    with db_session(commit=True, use_database=True) as (_, cur):
        cur.execute("SELECT * FROM users WHERE id = %s", (target_user_id,))
        existing = cur.fetchone()
        if not existing:
            return None
        cur.execute("UPDATE users SET role = %s WHERE id = %s", (clean_role, target_user_id))
        cur.execute(
            "INSERT INTO log_aktivitas (user_id, aksi, rincian) VALUES (%s, 'UPDATE_ROLE_RBAC', %s)",
            (actor_admin_id, f"Ubah role user ID {target_user_id} ({existing['email']}) -> {clean_role}"),
        )
        cur.execute("SELECT * FROM users WHERE id = %s", (target_user_id,))
        updated = cur.fetchone()
        return _sanitize_user(updated)


def create_session(user_id: int, ttl_hours: int = 72) -> str:
    """Membuat token sesi baru di database MySQL."""
    token = secrets.token_urlsafe(32)
    expires_at = (datetime.now(timezone.utc) + timedelta(hours=ttl_hours)).strftime("%Y-%m-%d %H:%M:%S")
    with db_session(commit=True, use_database=True) as (_, cur):
        cur.execute(
            "INSERT INTO sessions (token, user_id, expires_at) VALUES (%s, %s, %s)",
            (token, user_id, expires_at),
        )
    return token


def get_user_by_token(token: str) -> Optional[Dict[str, Any]]:
    """Mengambil data pengguna aktif berdasarkan token sesi yang valid dan belum kedaluwarsa."""
    if not token:
        return None
    now_str = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S")
    with db_session(commit=False, use_database=True) as (_, cur):
        cur.execute("""
            SELECT u.*
            FROM sessions s
            JOIN users u ON s.user_id = u.id
            WHERE s.token = %s AND s.expires_at > %s
        """, (token, now_str))
        row = cur.fetchone()
        if not row:
            return None
        return _sanitize_user(row)


def delete_session(token: str) -> bool:
    """Menghapus token sesi saat pengguna logout."""
    if not token:
        return False
    with db_session(commit=True, use_database=True) as (_, cur):
        cur.execute("DELETE FROM sessions WHERE token = %s", (token,))
        return cur.rowcount > 0


# ============================================================================
# STATISTIK & METRIK AUDIT (DASHBOARD)
# ============================================================================

def get_statistics(user_id: Optional[int] = None) -> Dict[str, Any]:
    """Mengambil ringkasan metrik statistik audit (global untuk verifikator/admin, per-user untuk pengaju)."""
    with db_session(commit=False, use_database=True) as (_, cur):
        if user_id is not None:
            cur.execute("""
                SELECT
                    COUNT(*) AS total_surat_diaudit,
                    COALESCE(SUM(CASE WHEN status_kelayakan = 'Lolos Validasi' THEN 1 ELSE 0 END), 0) AS total_lolos,
                    COALESCE(SUM(CASE WHEN status_kelayakan = 'Perlu Revisi' THEN 1 ELSE 0 END), 0) AS total_revisi,
                    COALESCE(SUM(CASE WHEN status_kelayakan = 'Cacat / Ditolak' THEN 1 ELSE 0 END), 0) AS total_ditolak,
                    ROUND(AVG(skor_kelayakan), 1) AS rata_rata_skor,
                    ROUND(AVG(latency_ms), 0) AS rata_rata_latency,
                    ROUND(AVG(ocr_confidence), 2) AS rata_rata_ocr_confidence
                FROM riwayat_surat
                WHERE user_id = %s
            """, (user_id,))
        else:
            cur.execute("SELECT * FROM v_statistik_audit")

        row = _normalize_row(cur.fetchone()) or {}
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
            if row.get(k) is None:
                row[k] = v

        total = int(row["total_surat_diaudit"] or 0)
        lolos = int(row["total_lolos"] or 0)
        row["pass_rate_percentage"] = round((lolos / total * 100), 1) if total > 0 else 0.0
        return row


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
        conditions.append("r.user_id = %s")
        params.append(user_id)
    if status_filter:
        conditions.append("r.status_kelayakan = %s")
        params.append(status_filter)

    if conditions:
        query += " WHERE " + " AND ".join(conditions)

    query += " ORDER BY r.created_at DESC, r.id DESC LIMIT %s OFFSET %s"
    params.extend([int(limit), int(offset)])

    with db_session(commit=False, use_database=True) as (_, cur):
        cur.execute(query, tuple(params))
        return _normalize_rows(cur.fetchall())


def get_validation_by_id(surat_id: int) -> Optional[Dict[str, Any]]:
    """Mengambil detail surat berdasarkan ID beserta seluruh rincian temuannya."""
    with db_session(commit=False, use_database=True) as (_, cur):
        cur.execute("""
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
            WHERE r.id = %s
        """, (surat_id,))
        surat_row = cur.fetchone()
        if not surat_row:
            return None

        surat = _normalize_row(surat_row) or {}

        cur.execute("""
            SELECT * FROM detail_temuan
            WHERE surat_id = %s
            ORDER BY
                CASE severity
                    WHEN 'danger' THEN 1
                    WHEN 'warning' THEN 2
                    WHEN 'info' THEN 3
                    ELSE 4
                END
        """, (surat_id,))
        surat["findings"] = _normalize_rows(cur.fetchall())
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

    doc_uuid = data.get("uuid") or f"DOC-{uuid.uuid4().hex[:8].upper()}-2026"
    hash_val = data.get("hash_verifikasi") or f"#{doc_uuid[:8]}-VAL"
    user_id = data.get("user_id")
    kategori_tpl = data.get("kategori_template") or "bem_univ"

    with db_session(commit=True, use_database=True) as (_, cur):
        # Pastikan kategori_template valid (fallback ke 'bem_univ' bila template kustom dihapus)
        cur.execute("SELECT id FROM template_pedoman WHERE id = %s", (kategori_tpl,))
        if not cur.fetchone():
            kategori_tpl = "bem_univ"

        cur.execute("""
            INSERT INTO riwayat_surat (
                uuid, nomor_surat, judul_perihal, pengirim_instansi, kategori_template,
                skor_kelayakan, status_kelayakan, status_revisi, nama_file, ukuran_file_kb,
                resolusi_dokumen, latency_ms, ocr_confidence, kop_valid, nomor_valid,
                tanggal_valid, ttd_valid, stempel_valid, ejaan_valid, jumlah_temuan,
                catatan_verifikator, hash_verifikasi, user_id
            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
        """, (
            doc_uuid,
            (data.get("nomor_surat") or "-")[:150],
            (data.get("judul_perihal") or "Surat Administrasi Organisasi")[:255],
            (data.get("pengirim_instansi") or "BEM Universitas Nusa Putra")[:150],
            kategori_tpl,
            max(0, min(100, int(data.get("skor_kelayakan", 0)))),
            status_kelayakan,
            status_revisi,
            (data.get("nama_file") or "dokumen_surat.pdf")[:255],
            float(data.get("ukuran_file_kb", 150.0)),
            (data.get("resolusi_dokumen") or "800x1130")[:64],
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
            hash_val[:64],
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
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """, (
                new_surat_id,
                (f.get("komponen") or "umum")[:50],
                sev,
                (f.get("pesan_temuan", f.get("title", "Temuan Audit")) or "Temuan Audit")[:255],
                f.get("penjelasan", f.get("desc", "")),
                f.get("saran_baku", f.get("fix", "")),
                int(f.get("bbox_x", 0) or 0),
                int(f.get("bbox_y", 0) or 0),
                int(f.get("bbox_w", 0) or 0),
                int(f.get("bbox_h", 0) or 0),
            ))

        cur.execute("""
            INSERT INTO log_aktivitas (surat_id, user_id, aksi, rincian)
            VALUES (%s, %s, %s, %s)
        """, (
            new_surat_id,
            user_id,
            "AUDIT_SELESAI",
            f"Dokumen {data.get('nama_file')} diaudit dengan skor {data.get('skor_kelayakan')}% ({status_kelayakan})",
        ))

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

    with db_session(commit=True, use_database=True) as (_, cur):
        cur.execute("SELECT id FROM riwayat_surat WHERE id = %s", (surat_id,))
        if not cur.fetchone():
            return None

        cur.execute("""
            UPDATE riwayat_surat
            SET status_kelayakan = %s,
                status_revisi = %s,
                catatan_verifikator = %s,
                verified_by = %s,
                verified_at = CURRENT_TIMESTAMP
            WHERE id = %s
        """, (
            status_kelayakan,
            status_revisi,
            (catatan_verifikator or "").strip() or None,
            reviewer_id,
            surat_id,
        ))

        cur.execute("""
            INSERT INTO log_aktivitas (surat_id, user_id, aksi, rincian)
            VALUES (%s, %s, 'VERIFIKASI_BEM', %s)
        """, (
            surat_id,
            reviewer_id,
            f"Status diubah menjadi {status_kelayakan} ({status_revisi})",
        ))

    return get_validation_by_id(surat_id)


def delete_validation(
    surat_id: int,
    requester_id: Optional[int] = None,
    is_verifier: bool = False,
) -> bool:
    """Menghapus catatan validasi surat (pengaju hanya bisa menghapus miliknya sendiri)."""
    with db_session(commit=True, use_database=True) as (_, cur):
        if is_verifier or requester_id is None:
            cur.execute("DELETE FROM riwayat_surat WHERE id = %s", (surat_id,))
        else:
            cur.execute(
                "DELETE FROM riwayat_surat WHERE id = %s AND user_id = %s",
                (surat_id, requester_id),
            )
        return cur.rowcount > 0


# ============================================================================
# TEMPLATE PEDOMAN
# ============================================================================

def get_templates(include_inactive: bool = False) -> List[Dict[str, Any]]:
    """Mengambil daftar template pedoman aturan penulisan surat."""
    with db_session(commit=False, use_database=True) as (_, cur):
        if include_inactive:
            cur.execute("SELECT * FROM template_pedoman ORDER BY created_at ASC, id ASC")
        else:
            cur.execute("SELECT * FROM template_pedoman WHERE aktif = 1 ORDER BY created_at ASC, id ASC")
        return _normalize_rows(cur.fetchall())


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

    with db_session(commit=True, use_database=True) as (_, cur):
        cur.execute("SELECT id FROM template_pedoman WHERE id = %s", (tid,))
        existing = cur.fetchone()
        if existing:
            cur.execute("""
                UPDATE template_pedoman
                SET nama_instansi = %s, pattern_nomor = %s, wajib_kop = %s, wajib_stempel = %s,
                    min_tanda_tangan = %s, deskripsi = %s, aktif = %s, updated_at = CURRENT_TIMESTAMP
                WHERE id = %s
            """, (nama_instansi, pattern_nomor, wajib_kop, wajib_stempel, min_ttd, deskripsi, aktif, tid))
            aksi = "UPDATE_TEMPLATE"
        else:
            cur.execute("""
                INSERT INTO template_pedoman (
                    id, nama_instansi, pattern_nomor, wajib_kop, wajib_stempel,
                    min_tanda_tangan, deskripsi, aktif
                ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s)
            """, (tid, nama_instansi, pattern_nomor, wajib_kop, wajib_stempel, min_ttd, deskripsi, aktif))
            aksi = "CREATE_TEMPLATE"

        if admin_id:
            cur.execute(
                "INSERT INTO log_aktivitas (user_id, aksi, rincian) VALUES (%s, %s, %s)",
                (admin_id, aksi, f"Template {tid} ({nama_instansi})"),
            )
        cur.execute("SELECT * FROM template_pedoman WHERE id = %s", (tid,))
        return _normalize_row(cur.fetchone()) or {}


def delete_template(template_id: str, admin_id: Optional[int] = None) -> bool:
    """Menghapus template pedoman (jika tidak sedang dirujuk oleh riwayat surat)."""
    with db_session(commit=True, use_database=True) as (_, cur):
        cur.execute(
            "SELECT COUNT(*) AS cnt FROM riwayat_surat WHERE kategori_template = %s",
            (template_id,),
        )
        ref_count = cur.fetchone()["cnt"]
        if ref_count > 0:
            raise ValueError(
                f"Template '{template_id}' sedang digunakan oleh {ref_count} arsip surat. "
                "Nonaktifkan status aktifnya alih-alih menghapus permanen."
            )
        cur.execute("DELETE FROM template_pedoman WHERE id = %s", (template_id,))
        deleted = cur.rowcount > 0
        if deleted and admin_id:
            cur.execute(
                "INSERT INTO log_aktivitas (user_id, aksi, rincian) VALUES (%s, 'DELETE_TEMPLATE', %s)",
                (admin_id, f"Hapus template {template_id}"),
            )
        return deleted


if __name__ == "__main__":
    import sys

    if sys.platform == "win32":
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except Exception:
            pass

    print("=" * 60)
    print("DOCUVALID AJA - Database Manager (MySQL / PyMySQL)")
    print("=" * 60)

    ensure_schema_and_migrate()
    info = check_db_connection()
    print(f"Terhubung ke : {info['host']}:{info['port']}/{info['database']} ({info['server_version']})")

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
