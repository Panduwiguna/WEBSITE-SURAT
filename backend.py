"""
==============================================================================
BACKEND API: DOCUVALID AJA
Sistem Deteksi & Audit Struktur Dokumen Surat BEM - Universitas Nusa Putra
Arsitektur Akses: Autentikasi Kampus (@nusaputra.ac.id) + RBAC + Admin Tunggal
FastAPI + OpenCV + MySQL Database (PyMySQL)
==============================================================================
"""

import os
from typing import Dict, Any, Optional, List
from fastapi import FastAPI, UploadFile, File, HTTPException, Query, Header, Depends, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from pydantic import BaseModel

import database

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ADMIN_SESSION_COOKIE = "docuvalid_admin_session"

app = FastAPI(
    title="DocuValid-AI API",
    description="REST API Pengecekan Format Surat BEM & Dashboard Admin Tunggal",
    version="3.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ==============================================================================
# MODEL VALIDASI PYDANTIC
# ==============================================================================

class AdminLoginRequest(BaseModel):
    email: str
    password: str


class PublicRegisterRequest(BaseModel):
    nama_lengkap: str
    email: str
    password: str
    role: Optional[str] = "pengaju"  # Diabaikan di server; selalu dipaksa menjadi 'pengaju'
    institusi: Optional[str] = None


class UpdateUserRoleRequest(BaseModel):
    role: str


class UpdatePasswordRequest(BaseModel):
    current_password: str
    new_password: str


class FindingItem(BaseModel):
    komponen: str = "umum"
    severity: str = "info"
    pesan_temuan: str
    penjelasan: Optional[str] = ""
    saran_baku: Optional[str] = ""
    bbox_x: Optional[int] = 0
    bbox_y: Optional[int] = 0
    bbox_w: Optional[int] = 0
    bbox_h: Optional[int] = 0


class SaveValidationRequest(BaseModel):
    nomor_surat: Optional[str] = "-"
    judul_perihal: Optional[str] = "Surat Administrasi Mahasiswa"
    pengirim_instansi: Optional[str] = "Pengguna Publik"
    kategori_template: Optional[str] = "bem_univ"
    skor_kelayakan: int
    status_kelayakan: str
    status_revisi: Optional[str] = None
    nama_file: str
    ukuran_file_kb: Optional[float] = 0.0
    resolusi_dokumen: Optional[str] = "800x1130"
    latency_ms: Optional[int] = 280
    ocr_confidence: Optional[float] = 98.9
    kop_valid: Optional[bool] = True
    nomor_valid: Optional[bool] = True
    tanggal_valid: Optional[bool] = True
    ttd_valid: Optional[bool] = True
    stempel_valid: Optional[bool] = True
    ejaan_valid: Optional[bool] = True
    catatan_verifikator: Optional[str] = None
    findings: List[FindingItem] = []


class ReviewValidationRequest(BaseModel):
    status_kelayakan: str
    status_revisi: str
    catatan_verifikator: Optional[str] = ""


class TemplateUpsertRequest(BaseModel):
    id: str
    nama_instansi: str
    pattern_nomor: str
    wajib_kop: bool = True
    wajib_stempel: bool = True
    min_tanda_tangan: int = 2
    deskripsi: Optional[str] = ""
    aktif: bool = True


# ==============================================================================
# DEPENDENCY AUTENTIKASI & OTORISASI ADMIN TUNGGAL
# ==============================================================================

def _extract_token(request: Request, authorization: Optional[str] = None) -> Optional[str]:
    cookie_token = request.cookies.get(ADMIN_SESSION_COOKIE)
    if cookie_token:
        return cookie_token.strip()
    if authorization:
        parts = authorization.strip().split(" ", 1)
        if len(parts) == 2 and parts[0].lower() == "bearer":
            return parts[1].strip()
        return authorization.strip() or None
    return None


def get_optional_user(
    request: Request,
    authorization: Optional[str] = Header(None),
) -> Optional[Dict[str, Any]]:
    token = _extract_token(request, authorization)
    if not token:
        return None
    return database.get_user_by_token(token)


def require_user(
    request: Request,
    authorization: Optional[str] = Header(None),
) -> Dict[str, Any]:
    token = _extract_token(request, authorization)
    user = database.get_user_by_token(token) if token else None
    if not user:
        raise HTTPException(
            status_code=401,
            detail="Sesi tidak valid atau telah berakhir. Silakan masuk dengan email @nusaputra.ac.id."
        )
    return user


def get_optional_admin(
    request: Request,
    authorization: Optional[str] = Header(None),
) -> Optional[Dict[str, Any]]:
    token = _extract_token(request, authorization)
    if not token:
        return None
    user = database.get_user_by_token(token)
    if not user or not user.get("is_admin"):
        return None
    return user


def require_admin(
    request: Request,
    authorization: Optional[str] = Header(None),
) -> Dict[str, Any]:
    token = _extract_token(request, authorization)
    user = database.get_user_by_token(token) if token else None
    if not user:
        raise HTTPException(
            status_code=401,
            detail="Akses ditolak: sesi Admin tidak valid atau telah berakhir."
        )
    if not user.get("is_admin"):
        raise HTTPException(
            status_code=403,
            detail="Akses ditolak: hanya akun Admin pemilik sistem yang diizinkan."
        )
    return user


def require_verifier_or_admin(
    request: Request,
    authorization: Optional[str] = Header(None),
) -> Dict[str, Any]:
    token = _extract_token(request, authorization)
    user = database.get_user_by_token(token) if token else None
    if not user:
        raise HTTPException(
            status_code=401,
            detail="Akses ditolak: silakan login dengan sesi yang valid."
        )
    if not user.get("is_verifikator"):
        raise HTTPException(
            status_code=403,
            detail="Akses ditolak: fitur arsip dan verifikasi hanya untuk Admin / Verifikator BEM."
        )
    return user


# ==============================================================================
# LIFECYCLE & RUTE HALAMAN ADMIN TERPROTEKSI (DIRECT PORT 8000 ACCESS)
# ==============================================================================

@app.on_event("startup")
def startup_event():
    
    """Inisialisasi skema hanya jika AUTO_MIGRATE=true."""
    if os.getenv("AUTO_MIGRATE", "false").strip().lower() == "true":
        try:
            database.ensure_schema_and_migrate()
        except Exception as e:
            print(f"[WARN] Startup migration skipped/failed: {e}")


@app.get("/")
def root():
    cfg = database.get_db_config()
    return {
        "app": "DOCUVALID AJA - API",
        "status": "online",
        "version": "3.1.0",
        "database": f"MySQL ({cfg['host']}:{cfg['port']}/{cfg['database']})",
        "docs_url": "/docs"
    }


@app.get("/api/health")
def health_check():
    """Memeriksa kesehatan API dan koneksi MySQL."""
    try:
        db_info = database.check_db_connection()
        return {"status": "ok", "database": db_info}
    except Exception as e:
        raise HTTPException(status_code=503, detail=f"Koneksi MySQL gagal: {e}")


@app.get("/admin/login")
def serve_admin_login_direct(admin: Optional[Dict[str, Any]] = Depends(get_optional_admin)):
    if admin:
        return RedirectResponse(url="/admin", status_code=302)
    return FileResponse(os.path.join(BASE_DIR, "admin-login.html"))


@app.get("/admin")
def serve_admin_dashboard_direct(admin: Optional[Dict[str, Any]] = Depends(get_optional_admin)):
    if not admin:
        return RedirectResponse(url="/admin/login", status_code=302)
    return FileResponse(os.path.join(BASE_DIR, "admin.html"))


@app.get("/admin.html")
def block_direct_admin_html():
    return RedirectResponse(url="/admin", status_code=302)


@app.get("/admin-login.html")
def redirect_admin_login_html():
    return RedirectResponse(url="/admin/login", status_code=302)


# ==============================================================================
# ENDPOINTS AUTENTIKASI ADMIN TUNGGAL
# ==============================================================================

@app.post("/api/admin/login")
def admin_login(req: AdminLoginRequest, response: Response):
    """Autentikasi khusus Admin Tunggal dengan validasi @nusaputra.ac.id & HttpOnly cookie."""
    try:
        admin = database.authenticate_admin(raw_email=req.email, password=req.password)
        token = database.create_session(admin["id"], ttl_hours=72)
        response.set_cookie(
            key=ADMIN_SESSION_COOKIE,
            value=token,
            httponly=True,
            samesite="lax",
            path="/",
            max_age=72 * 3600,
        )
        return {
            "status": "success",
            "message": f"Selamat datang, {admin['nama_lengkap']}.",
            "user": admin,
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except PermissionError as e:
        raise HTTPException(status_code=401, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/admin/verify")
def admin_verify(admin: Dict[str, Any] = Depends(require_admin)):
    """Memverifikasi sesi Admin Tunggal untuk middleware proxy & halaman /admin."""
    return {"status": "success", "authenticated": True, "user": admin}


@app.post("/api/admin/logout")
def admin_logout(
    request: Request,
    response: Response,
    authorization: Optional[str] = Header(None),
):
    """Menghapus sesi Admin dari MySQL dan membersihkan cookie."""
    token = _extract_token(request, authorization)
    if token:
        database.delete_session(token)
    response.delete_cookie(key=ADMIN_SESSION_COOKIE, path="/")
    return {"status": "success", "message": "Sesi Admin telah diakhiri."}


@app.patch("/api/admin/password")
def change_admin_password(
    req: UpdatePasswordRequest,
    admin: Dict[str, Any] = Depends(require_admin),
):
    """Memperbarui kata sandi Admin Tunggal."""
    try:
        database.update_admin_password(admin["id"], req.current_password, req.new_password)
        return {"status": "success", "message": "Kata sandi Admin berhasil diperbarui."}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except PermissionError as e:
        raise HTTPException(status_code=401, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/admin/users")
def list_users_admin(admin: Dict[str, Any] = Depends(require_admin)):
    """Mengambil daftar akun pengguna untuk manajemen peran RBAC (Admin Only)."""
    try:
        return {"status": "success", "data": database.get_all_users()}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.patch("/api/admin/users/{user_id}/role")
def change_user_role_admin(
    user_id: int,
    req: UpdateUserRoleRequest,
    admin: Dict[str, Any] = Depends(require_admin),
):
    """Mengubah peran akun pengguna melalui panel Admin (Admin Only)."""
    try:
        updated = database.update_user_role(user_id, req.role, actor_admin_id=admin["id"])
        if not updated:
            raise HTTPException(status_code=404, detail="Pengguna tidak ditemukan.")
        return {
            "status": "success",
            "message": f"Peran pengguna {updated['email']} diubah menjadi {updated['role']}.",
            "user": updated,
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ==============================================================================
# ENDPOINTS REGISTRASI & LOGIN PENGGUNA BIASA (ROLE DIPAKSA 'pengaju')
# ==============================================================================

@app.post("/api/auth/register")
def register_pengaju_only(req: PublicRegisterRequest):
    """
    Mendaftarkan akun baru dengan validasi @nusaputra.ac.id.
    Keamanan RBAC: input role dari client diabaikan dan selalu dipaksa menjadi 'pengaju'.
    """
    try:
        user = database.register_user(
            nama_lengkap=req.nama_lengkap,
            raw_email=req.email,
            password=req.password,
            role="pengaju",
            institusi=req.institusi,
        )
        token = database.create_session(user["id"], ttl_hours=72)
        return {
            "status": "success",
            "message": "Pendaftaran akun pengaju berhasil.",
            "token": token,
            "user": user,
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except FileExistsError as e:
        raise HTTPException(status_code=409, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/auth/login")
def login_user(req: AdminLoginRequest, response: Response):
    """Autentikasi pengguna (@nusaputra.ac.id); cookie /admin hanya diberikan bila role == 'admin'."""
    try:
        user = database.authenticate_user(raw_email=req.email, password=req.password)
        token = database.create_session(user["id"], ttl_hours=72)
        if user.get("is_admin"):
            response.set_cookie(
                key=ADMIN_SESSION_COOKIE,
                value=token,
                httponly=True,
                samesite="lax",
                path="/",
                max_age=72 * 3600,
            )
        else:
            response.delete_cookie(key=ADMIN_SESSION_COOKIE, path="/")
        return {
            "status": "success",
            "message": f"Berhasil masuk sebagai {user['nama_lengkap']}.",
            "token": token,
            "user": user,
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except PermissionError as e:
        raise HTTPException(status_code=401, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/auth/me")
def get_auth_me(user: Dict[str, Any] = Depends(require_user)):
    """Memverifikasi sesi pengguna aktif beserta metadata prodi/angkatan."""
    return {"status": "success", "user": user}


@app.post("/api/auth/logout")
def logout_user(
    request: Request,
    response: Response,
    authorization: Optional[str] = Header(None),
):
    """Mengakhiri sesi pengguna aktif dan menghapus cookie bila ada."""
    token = _extract_token(request, authorization)
    if token:
        database.delete_session(token)
    response.delete_cookie(key=ADMIN_SESSION_COOKIE, path="/")
    return {"status": "success", "message": "Anda telah keluar dari sesi."}


@app.get("/api/database/my-stats")
def get_my_stats(user: Dict[str, Any] = Depends(require_user)):
    """Mengambil statistik riwayat audit pribadi milik pengguna yang sedang login."""
    try:
        return {"status": "success", "data": database.get_statistics(user_id=user["id"])}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/database/my-history")
def get_my_history(
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    status: Optional[str] = None,
    user: Dict[str, Any] = Depends(require_user),
):
    """Mengambil riwayat audit surat pribadi milik pengguna yang sedang login."""
    try:
        data = database.get_all_validations(
            limit=limit,
            offset=offset,
            status_filter=status,
            user_id=user["id"],
        )
        return {"status": "success", "scope": "own", "count": len(data), "data": data}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/database/my-history/{surat_id}")
def get_my_history_detail(surat_id: int, user: Dict[str, Any] = Depends(require_user)):
    """Mengambil detail riwayat audit pribadi beserta temuan dan catatan verifikator."""
    surat = database.get_validation_by_id(surat_id)
    if not surat:
        raise HTTPException(status_code=404, detail="Data surat tidak ditemukan")
    if not user.get("is_verifikator") and surat.get("user_id") != user["id"]:
        raise HTTPException(status_code=403, detail="Akses ditolak: Anda hanya dapat melihat riwayat milik sendiri.")
    return {"status": "success", "data": surat}


@app.delete("/api/database/my-history/{surat_id}")
def delete_my_history_item(surat_id: int, user: Dict[str, Any] = Depends(require_user)):
    """Menghapus riwayat audit pribadi milik pengguna yang login."""
    success = database.delete_validation(
        surat_id=surat_id,
        requester_id=user["id"],
        is_verifier=bool(user.get("is_verifikator")),
    )
    if not success:
        raise HTTPException(status_code=404, detail="Data surat tidak ditemukan atau Anda tidak berwenang menghapusnya")
    return {"status": "success", "message": f"Data surat ID {surat_id} berhasil dihapus"}


# ==============================================================================
# ENDPOINTS PUBLIK (HANYA UJI SURAT, TANPA BACA ARSIP DATABASE)
# ==============================================================================

@app.get("/api/rules/active")
def get_public_active_rules():
    """Mengambil daftar aturan template aktif untuk sinkronisasi Rule Engine halaman publik."""
    try:
        templates = database.get_templates(include_inactive=False)
        safe_rules = [
            {
                "id": t["id"],
                "nama_instansi": t["nama_instansi"],
                "pattern_nomor": t["pattern_nomor"],
                "wajib_kop": bool(t["wajib_kop"]),
                "wajib_stempel": bool(t["wajib_stempel"]),
                "min_tanda_tangan": int(t["min_tanda_tangan"]),
                "deskripsi": t.get("deskripsi") or "",
            }
            for t in templates
        ]
        return {"status": "success", "data": safe_rules}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/audit/submit")
def submit_public_audit(
    req: SaveValidationRequest,
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
):
    """
    Endpoint write-only untuk mencatat hasil evaluasi ke database (terhubung ke user_id bila login).
    Tidak mengembalikan isi arsip database.
    """
    try:
        payload = req.model_dump()
        payload["user_id"] = user["id"] if user else None
        surat_id = database.save_validation_result(payload)
        return {
            "status": "success",
            "message": "Hasil audit berhasil dicatat ke database.",
            "surat_id": surat_id,
            "submission_ref": f"AUDIT-{surat_id}",
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/scan-surat")
async def scan_surat(
    file: UploadFile = File(...),
    user: Optional[Dict[str, Any]] = Depends(get_optional_user),
):
    """
    Endpoint pemrosesan berkas gambar/PDF surat (pipeline CV/DL publik).
    Mengekstraksi resolusi dan mensimulasikan inferensi CV/DL,
    lalu mencatat hasil awal ke database tanpa membuka akses baca arsip ke publik.
    """
    try:
        contents = await file.read()
        file_size_kb = round(len(contents) / 1024, 2)

        width, height = 800, 1130
        try:
            # pyrefly: ignore[missing-import]
            import cv2
            # pyrefly: ignore[missing-import]
            import numpy as np
            nparr = np.frombuffer(contents, np.uint8)
            img = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
            if img is not None:
                height, width, _ = img.shape
        except Exception:
            pass

        result_data = {
            "nomor_surat": "045/BEM-UNIV/UND/X/2026",
            "judul_perihal": f"Audit Dokumen: {file.filename}",
            "pengirim_instansi": "Pengguna Publik",
            "kategori_template": "bem_univ",
            "skor_kelayakan": 92,
            "status_kelayakan": "Lolos Validasi",
            "nama_file": file.filename,
            "ukuran_file_kb": file_size_kb,
            "resolusi_dokumen": f"{width}x{height}",
            "latency_ms": 284,
            "ocr_confidence": 98.9,
            "kop_valid": True,
            "nomor_valid": True,
            "tanggal_valid": True,
            "ttd_valid": True,
            "stempel_valid": True,
            "ejaan_valid": True,
            "user_id": user["id"] if user else None,
            "findings": [
                {
                    "komponen": "kop",
                    "severity": "pass",
                    "title": "Struktur Kop Surat Lengkap",
                    "desc": "Logo instansi dan garis ganda terdeteksi baik.",
                    "fix": "Format kop surat telah memenuhi standar."
                },
                {
                    "komponen": "tanggal",
                    "severity": "info",
                    "title": "Kaidah Tanggal PUEBI",
                    "desc": "Penulisan tanggal sudah sesuai kaidah EYD.",
                    "fix": "Pertahankan penulisan tanggal lengkap."
                }
            ]
        }

        surat_id = database.save_validation_result(result_data)

        return {
            "status": "success",
            "surat_id": surat_id,
            "filename": file.filename,
            "resolution": f"{width}x{height}",
            "score": result_data["skor_kelayakan"],
            "findings": result_data["findings"]
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


# ==============================================================================
# ENDPOINTS DATABASE & MANAJEMEN ATURAN (KHUSUS ADMIN TERAUTENTIKASI)
# ==============================================================================

@app.get("/api/database/stats")
def get_stats(user: Dict[str, Any] = Depends(require_verifier_or_admin)):
    """Mengambil metrik statistik keseluruhan validasi surat di database (Admin / Verifikator)."""
    try:
        return {"status": "success", "data": database.get_statistics()}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/database/history")
def get_history(
    limit: int = Query(100, ge=1, le=500),
    offset: int = Query(0, ge=0),
    status: Optional[str] = None,
    user: Dict[str, Any] = Depends(require_verifier_or_admin),
):
    """Mengambil seluruh riwayat arsip dokumen yang diaudit (Admin / Verifikator)."""
    try:
        data = database.get_all_validations(limit=limit, offset=offset, status_filter=status)
        return {
            "status": "success",
            "count": len(data),
            "data": data,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.get("/api/database/history/{surat_id}")
def get_history_detail(surat_id: int, user: Dict[str, Any] = Depends(require_verifier_or_admin)):
    """Mengambil detail lengkap hasil audit surat beserta seluruh temuannya (Admin / Verifikator)."""
    surat = database.get_validation_by_id(surat_id)
    if not surat:
        raise HTTPException(status_code=404, detail="Data surat tidak ditemukan")
    return {"status": "success", "data": surat}


@app.post("/api/database/save")
def save_validation_admin(
    req: SaveValidationRequest,
    user: Dict[str, Any] = Depends(require_verifier_or_admin),
):
    """Menyimpan hasil audit secara manual dari sesi Admin/Verifikator ke database MySQL."""
    try:
        payload = req.model_dump()
        payload["user_id"] = user["id"]
        surat_id = database.save_validation_result(payload)
        return {
            "status": "success",
            "message": "Hasil audit berhasil disimpan ke database",
            "surat_id": surat_id,
        }
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.patch("/api/database/history/{surat_id}/review")
def review_history_item(
    surat_id: int,
    req: ReviewValidationRequest,
    user: Dict[str, Any] = Depends(require_verifier_or_admin),
):
    """Memberikan catatan revisi & mengubah status kelayakan surat (Admin / Verifikator)."""
    try:
        updated = database.review_validation(
            surat_id=surat_id,
            reviewer_id=user["id"],
            status_kelayakan=req.status_kelayakan,
            status_revisi=req.status_revisi,
            catatan_verifikator=req.catatan_verifikator,
        )
        if not updated:
            raise HTTPException(status_code=404, detail="Data surat tidak ditemukan")
        return {
            "status": "success",
            "message": "Status kelayakan dan catatan revisi berhasil diperbarui.",
            "data": updated,
        }
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.delete("/api/database/history/{surat_id}")
def delete_history_item(surat_id: int, user: Dict[str, Any] = Depends(require_verifier_or_admin)):
    """Menghapus catatan riwayat audit dari database (Admin / Verifikator)."""
    success = database.delete_validation(surat_id=surat_id, is_verifier=True)
    if not success:
        raise HTTPException(status_code=404, detail="Data surat tidak ditemukan atau gagal dihapus")
    return {"status": "success", "message": f"Data surat ID {surat_id} berhasil dihapus"}


@app.get("/api/database/templates")
def get_templates_admin(admin: Dict[str, Any] = Depends(require_admin)):
    """Mengambil seluruh template pedoman (termasuk yang nonaktif) untuk manajemen Admin."""
    try:
        return {"status": "success", "data": database.get_templates(include_inactive=True)}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.post("/api/database/templates")
def create_template_admin(
    req: TemplateUpsertRequest,
    admin: Dict[str, Any] = Depends(require_admin),
):
    """Membuat atau memperbarui template aturan pedoman surat (Admin Only)."""
    try:
        tpl = database.upsert_template(req.model_dump(), admin_id=admin["id"])
        return {"status": "success", "message": "Aturan template berhasil disimpan.", "data": tpl}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.put("/api/database/templates/{template_id}")
def update_template_admin(
    template_id: str,
    req: TemplateUpsertRequest,
    admin: Dict[str, Any] = Depends(require_admin),
):
    """Memperbarui aturan template pedoman surat berdasarkan ID (Admin Only)."""
    try:
        payload = req.model_dump()
        payload["id"] = template_id
        tpl = database.upsert_template(payload, admin_id=admin["id"])
        return {"status": "success", "message": "Aturan template berhasil diperbarui.", "data": tpl}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


@app.delete("/api/database/templates/{template_id}")
def delete_template_admin(
    template_id: str,
    admin: Dict[str, Any] = Depends(require_admin),
):
    """Menghapus template pedoman surat yang belum terpakai (Admin Only)."""
    try:
        deleted = database.delete_template(template_id, admin_id=admin["id"])
        if not deleted:
            raise HTTPException(status_code=404, detail="Template tidak ditemukan")
        return {"status": "success", "message": f"Template '{template_id}' berhasil dihapus."}
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
