# DOCUVALID AJA | Sistem Pengecekan Otomatis Format & Struktur Surat BEM

> **Dibuat oleh Kelompok 6**  
> **Tugas Capstone Terpadu 4 Mata Kuliah:**
> 1. Computer Vision (CV)
> 2. Deep Learning (DL)
> 3. Proyek Perangkat Lunak (PPL)
> 4. Manajemen Proyek TI (MPTI)

Aplikasi web cerdas untuk memvalidasi kepatuhan tata naskah dinas dan format baku surat organisasi mahasiswa (Kop Surat, Nomor Surat, Tanggal PUEBI, Tanda Tangan, dan Stempel Resmi) dengan visualisasi interaktif *Split-Screen Bounding Box*, *Auto-Fix Suggestion*, dan *Certificate Scorecard*.

---

## 🌟 Fitur Utama & Kepatuhan Standar Kualitas (FURPS)

| Atribut FURPS | Implementasi Teknis pada Sistem |
| :--- | :--- |
| **Functionality** | Ekstraksi teks & koordinat spasial dokumen (*Document Layout Analysis*), validasi regex nomor surat baku SK Rektorat, kaidah PUEBI tanggal & pleonasme, deteksi 2 tanda tangan, dan verifikasi cap stempel basah. |
| **Usability** | Desain modern berestetika tinggi (*Dark Glassmorphism*), **Interactive Split-Screen Inspector**, fitur sinkronisasi **Click-to-Focus** (mengklik kartu masalah langsung menggeser dan menyorot *bounding box* surat), serta tombol *Salin Rekomendasi Perbaikan Baku*. |
| **Reliability** | Dilengkapi simulasi filter pra-pemrosesan Computer Vision (*Grayscale*, *Adaptive Thresholding / Otsu*, dan *Attention Heatmap*); toleran terhadap orientasi miring dan kualitas dokumen scan. |
| **Performance** | Pipeline inferensi asinkron ringan (&lt;300ms) dengan rendering berbasis Canvas 2D murni beresolusi tinggi tanpa *lagging*. |
| **Supportability** | Arsitektur *Rule Engine* tersentralisasi (`js/rules-engine.js`), modular, serta mudah diperluas untuk template organisasi lain (BEM Universitas, BEM Fakultas, HIMA, atau UKM). |

---

## 🚀 Cara Menjalankan Aplikasi dengan MySQL

### 1. Siapkan Database MySQL (phpMyAdmin / MySQL Workbench / CLI)
- Pastikan layanan **MySQL / MariaDB** sudah berjalan (misal melalui XAMPP, Laragon, atau MySQL Server).
- **Opsi A (Otomatis via Python):** Backend akan membuat database (`DB_NAME`) dan seluruh tabel/view secara otomatis saat dijalankan.
- **Opsi B (Manual via phpMyAdmin / MySQL Workbench):**
  1. Buka **phpMyAdmin** (`http://localhost/phpmyadmin`) atau **MySQL Workbench**.
  2. Impor atau jalankan file [`schema.sql`](schema.sql) untuk membuat database `docuvalid_aja`, tabel berelasi `InnoDB`, *foreign key* (siap dilihat sebagai ERD di Workbench/Designer), *view* statistik, dan template awal.

### 2. Konfigurasi Variabel Lingkungan (`.env`)
Salin `.env.example` menjadi `.env`, lalu sesuaikan kredensial MySQL Anda:
```env
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=docuvalid_aja
```

### 3. Instal Dependensi & Inisialisasi / Migrasi Data (Opsional)
```powershell
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe database.py
```
*(Opsional)* Jika Anda memiliki data lama di `surat_database.db` (SQLite), salin ke MySQL dengan:
```powershell
.venv\Scripts\python.exe migrate_sqlite_to_mysql.py
```

### 4. Jalankan Server Backend & Web Lokal
Jalankan pada dua terminal:
```powershell
# Terminal 1: FastAPI Backend (port 8000)
.venv\Scripts\python.exe backend.py

# Terminal 2: Node Web Server & API Proxy (port 3000)
node server.js
```

Buka peramban (browser) dan akses:
- Halaman Utama (Login/Daftar & Inspektor): **[http://localhost:3000](http://localhost:3000)**
- Portal Login Admin: **[http://localhost:3000/admin/login](http://localhost:3000/admin/login)** (`admin.bem@nusaputra.ac.id`)

---

## 📂 Struktur Direktori Proyek

```
WEBSITE SURAT/
├── index.html            # Antarmuka web utama (Semantic HTML5, Accessible)
├── server.js             # HTTP server Node.js dengan Reverse Proxy API port 8000
├── backend.py            # REST API FastAPI (Auth, RBAC, Scan & Database Audit)
├── database.py           # Module Python MySQL (PyMySQL, .env, CRUD, Stats & CLI)
├── migrate_sqlite_to_mysql.py # Skrip opsional migrasi data surat_database.db -> MySQL
├── schema.sql            # Skema DDL Relasional MySQL (InnoDB, FK, Views & Seed)
├── .env.example          # Contoh konfigurasi variabel lingkungan MySQL
├── requirements.txt      # Dependensi Python (FastAPI, PyMySQL, python-dotenv)
├── css/
│   └── style.css         # Desain sistem Glassmorphism, Split View & Modal Database
└── js/
    ├── rules-engine.js   # Aturan validasi format, regex nomor, PUEBI & pembobotan skor
    ├── sample-letters.js # Generator Canvas 2D dokumen A4 realistis (3 skenario uji)
    ├── cv-pipeline.js    # Visualisator alur inferensi 5 tahap CV/DL & Bounding Box SVG
    └── app.js            # Orkestrasi UI, zoom/pan viewport, integrasi database & ekspor
```

---

## 🧪 Skenario Kasus Uji Siap Pakai

Sistem telah dilengkapi dengan 3 data uji interaktif yang dapat langsung diklik pada bilah *Pilih Kasus Uji*:
1. **Kasus 1: Format Sempurna (Skor: 96%)** — Surat Undangan Resmi BEM dengan kop lengkap, logo vektor, nomor surat sesuai pola bulan Romawi, tanggal baku PUEBI, 2 tanda tangan pejabat, dan stempel basah resmi.
2. **Kasus 2: Butuh Revisi (Skor: 68%)** — Surat Peminjaman Aula dengan nomor tanpa bulan Romawi, penulisan tanggal disingkat ("24 Okt 2026"), dan pleonasme bahasa ("Kepada Yth.").
3. **Kasus 3: Cacat / Ditolak (Skor: 42%)** — Surat Pengajuan Sponsor dengan kop cacat tanpa logo, tanpa tanggal surat, tanda tangan tunggal, dan **tanpa stempel basah**.

---

## 📑 Manajemen Proyek TI (WBS 4-Sprint Agile)
- **Sprint 1:** SRS, Riset Anotasi Dataset DocLayNet & Desain Figma UI.
- **Sprint 2:** Core Pipeline Preprocessing OpenCV & Layout Detection (YOLOv8 + PaddleOCR).
- **Sprint 3:** Rule Engine Validator, Split-Screen Canvas Interactive Inspector, & Click-to-Focus.
- **Sprint 4:** Pengujian FURPS (Blackbox & SUS Usability Survey), Dokumentasi Capstone, & Deployment.
