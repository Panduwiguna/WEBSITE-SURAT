"""
==============================================================================
MIGRATION TOOL: SQLite (surat_database.db) -> MySQL (DOCUVALID AJA)
==============================================================================
Menyalin data lama dari file SQLite ke database MySQL yang dikonfigurasi di .env.
Aman dijalankan berulang (idempotent) dan mempertahankan relasi Foreign Key.

Cara menjalankan:
  .venv\\Scripts\\python.exe migrate_sqlite_to_mysql.py
"""

import os
import sys
import sqlite3
from typing import Dict, Any

import database

SQLITE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "surat_database.db")


def migrate_sqlite_to_mysql(sqlite_path: str = SQLITE_FILE) -> Dict[str, int]:
    """Memindahkan data users, template_pedoman, riwayat_surat, detail_temuan, log_aktivitas, dan sessions."""
    if not os.path.exists(sqlite_path):
        raise FileNotFoundError(f"File SQLite tidak ditemukan: {sqlite_path}")

    # Pastikan database & skema MySQL sudah siap (tanpa mengisi seed jika kita mau migrasi data lama dulu)
    cfg = database.get_db_config()
    db_name = cfg["database"]
    with database.db_session(commit=True, use_database=False) as (_, cur):
        cur.execute(
            f"CREATE DATABASE IF NOT EXISTS `{db_name}` "
            "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
        )
    if os.path.exists(database.SCHEMA_FILE):
        with open(database.SCHEMA_FILE, "r", encoding="utf-8") as f:
            statements = database._parse_sql_statements(f.read())
        with database.db_session(commit=True, use_database=True) as (_, cur):
            for stmt in statements:
                upper_stmt = stmt.upper()
                if upper_stmt.startswith("CREATE DATABASE") or upper_stmt.startswith("USE "):
                    continue
                cur.execute(stmt)

    sq_conn = sqlite3.connect(sqlite_path)
    sq_conn.row_factory = sqlite3.Row

    counts = {
        "template_pedoman": 0,
        "users": 0,
        "riwayat_surat": 0,
        "detail_temuan": 0,
        "log_aktivitas": 0,
        "sessions": 0,
    }

    try:
        with database.db_session(commit=True, use_database=True) as (_, cur):
            # 1. template_pedoman
            for r in sq_conn.execute("SELECT * FROM template_pedoman").fetchall():
                row = dict(r)
                cur.execute("""
                    INSERT IGNORE INTO template_pedoman (
                        id, nama_instansi, pattern_nomor, wajib_kop, wajib_stempel,
                        min_tanda_tangan, deskripsi, aktif, created_at, updated_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """, (
                    row["id"], row["nama_instansi"], row["pattern_nomor"],
                    row.get("wajib_kop", 1), row.get("wajib_stempel", 1),
                    row.get("min_tanda_tangan", 2), row.get("deskripsi"),
                    row.get("aktif", 1), row.get("created_at"), row.get("updated_at"),
                ))
                counts["template_pedoman"] += cur.rowcount

            # 2. users
            for r in sq_conn.execute("SELECT * FROM users").fetchall():
                row = dict(r)
                email = database.normalize_and_validate_email(row["email"])
                cur.execute("""
                    INSERT IGNORE INTO users (
                        id, username, nama_lengkap, email, password_hash, role, institusi,
                        kode_prodi, nama_prodi, angkatan, kelas, tipe_akun, created_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """, (
                    row["id"], row["username"], row["nama_lengkap"], email,
                    row["password_hash"], row.get("role", "pengaju"),
                    row.get("institusi", "Universitas Nusa Putra"),
                    row.get("kode_prodi"), row.get("nama_prodi"),
                    row.get("angkatan"), row.get("kelas"),
                    row.get("tipe_akun", "Dosen / Staf / Umum"), row.get("created_at"),
                ))
                counts["users"] += cur.rowcount

            # 3. riwayat_surat
            for r in sq_conn.execute("SELECT * FROM riwayat_surat").fetchall():
                row = dict(r)
                cur.execute("""
                    INSERT IGNORE INTO riwayat_surat (
                        id, uuid, nomor_surat, judul_perihal, pengirim_instansi, kategori_template,
                        skor_kelayakan, status_kelayakan, status_revisi, nama_file, ukuran_file_kb,
                        resolusi_dokumen, latency_ms, ocr_confidence, kop_valid, nomor_valid,
                        tanggal_valid, ttd_valid, stempel_valid, ejaan_valid, jumlah_temuan,
                        catatan_verifikator, verified_by, verified_at, hash_verifikasi, user_id, created_at
                    ) VALUES (
                        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                        %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s
                    )
                """, (
                    row["id"], row["uuid"], row.get("nomor_surat"), row.get("judul_perihal"),
                    row.get("pengirim_instansi"), row.get("kategori_template", "bem_univ"),
                    row["skor_kelayakan"], row["status_kelayakan"],
                    row.get("status_revisi", "Menunggu Review"), row["nama_file"],
                    row.get("ukuran_file_kb", 0), row.get("resolusi_dokumen", "800x1130"),
                    row.get("latency_ms", 280), row.get("ocr_confidence", 98.9),
                    row.get("kop_valid", 1), row.get("nomor_valid", 1),
                    row.get("tanggal_valid", 1), row.get("ttd_valid", 1),
                    row.get("stempel_valid", 1), row.get("ejaan_valid", 1),
                    row.get("jumlah_temuan", 0), row.get("catatan_verifikator"),
                    row.get("verified_by"), row.get("verified_at"),
                    row.get("hash_verifikasi"), row.get("user_id"), row.get("created_at"),
                ))
                counts["riwayat_surat"] += cur.rowcount

            # 4. detail_temuan
            for r in sq_conn.execute("SELECT * FROM detail_temuan").fetchall():
                row = dict(r)
                cur.execute("""
                    INSERT IGNORE INTO detail_temuan (
                        id, surat_id, komponen, severity, pesan_temuan, penjelasan,
                        saran_baku, bbox_x, bbox_y, bbox_w, bbox_h, created_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
                """, (
                    row["id"], row["surat_id"], row["komponen"], row["severity"],
                    row["pesan_temuan"], row.get("penjelasan"), row.get("saran_baku"),
                    row.get("bbox_x", 0), row.get("bbox_y", 0),
                    row.get("bbox_w", 0), row.get("bbox_h", 0), row.get("created_at"),
                ))
                counts["detail_temuan"] += cur.rowcount

            # 5. log_aktivitas
            for r in sq_conn.execute("SELECT * FROM log_aktivitas").fetchall():
                row = dict(r)
                cur.execute("""
                    INSERT IGNORE INTO log_aktivitas (
                        id, surat_id, user_id, aksi, rincian, ip_address, created_at
                    ) VALUES (%s, %s, %s, %s, %s, %s, %s)
                """, (
                    row["id"], row.get("surat_id"), row.get("user_id"),
                    row["aksi"], row.get("rincian"),
                    row.get("ip_address", "127.0.0.1"), row.get("created_at"),
                ))
                counts["log_aktivitas"] += cur.rowcount

            # 6. sessions (opsional bila ada sesi aktif di SQLite)
            sq_tables = {
                r[0] for r in sq_conn.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                ).fetchall()
            }
            if "sessions" in sq_tables:
                for r in sq_conn.execute("SELECT * FROM sessions").fetchall():
                    row = dict(r)
                    cur.execute("""
                        INSERT IGNORE INTO sessions (token, user_id, created_at, expires_at)
                        VALUES (%s, %s, %s, %s)
                    """, (row["token"], row["user_id"], row.get("created_at"), row["expires_at"]))
                    counts["sessions"] += cur.rowcount

            # Pastikan AUTO_INCREMENT berada di atas ID maksimum yang dimigrasikan
            for tbl in ("users", "riwayat_surat", "detail_temuan", "log_aktivitas"):
                cur.execute(f"SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM `{tbl}`")
                next_id = int(cur.fetchone()["next_id"])
                cur.execute(f"ALTER TABLE `{tbl}` AUTO_INCREMENT = {next_id}")

    finally:
        sq_conn.close()

    # Pastikan akun dasar/template bawaan tetap ada jika SQLite kosong
    database.seed_initial_data()
    return counts


if __name__ == "__main__":
    if sys.platform == "win32":
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except Exception:
            pass

    print("=" * 60)
    print("DOCUVALID AJA - Migrasi Data SQLite -> MySQL")
    print("=" * 60)
    result = migrate_sqlite_to_mysql()
    for table, inserted in result.items():
        print(f" - {table:<18}: {inserted} baris baru ditambahkan")
    print("[OK] Migrasi selesai.")
