/**
 * DOCUVALID AJA | AUTHENTICATION, CAMPUS DOMAIN VALIDATION & PROFILE MANAGER
 * - Layar Login/Daftar tampil normal saat belum ada sesi aktif (tidak ter-bypass ke Inspektor).
 * - Pendaftaran baru selalu berstatus 'pengaju' (tanpa pilihan Verifikator/Admin).
 * - Penanganan aman jika dibuka di luar server HTTP (file://) atau backend API offline.
 */

(function () {
  const TOKEN_STORAGE_KEY = 'docuvalid_auth_token';
  const CAMPUS_EMAIL_REGEX = /^[a-z0-9._+-]+@nusaputra\.ac\.id$/;
  const STUDENT_SUFFIX_REGEX = /_([a-z]{2,6})(\d{2})([a-z]?)$/;

  const PRODI_MAP = {
    ti: 'Teknik Informatika',
    si: 'Sistem Informasi',
    te: 'Teknik Elektro',
    tm: 'Teknik Mesin',
    ts: 'Teknik Sipil',
    mn: 'Manajemen',
    ak: 'Akuntansi',
    hk: 'Ilmu Hukum',
    pgsd: 'Pendidikan Guru Sekolah Dasar (PGSD)',
    dkv: 'Desain Komunikasi Visual (DKV)',
    ars: 'Arsitektur',
    ilkom: 'Ilmu Komunikasi',
    bd: 'Bisnis Digital',
    pai: 'Pendidikan Agama Islam',
    psi: 'Psikologi'
  };

  let currentUser = null;

  function normalizeEmail(rawEmail) {
    return String(rawEmail || '').trim().toLowerCase();
  }

  function validateCampusEmail(rawEmail) {
    const email = normalizeEmail(rawEmail);
    if (!email) {
      return { valid: false, email, error: 'Alamat email kampus wajib diisi.' };
    }
    if (!CAMPUS_EMAIL_REGEX.test(email)) {
      return {
        valid: false,
        email,
        error:
          'Akses ditolak: gunakan email resmi Universitas Nusa Putra berakhiran @nusaputra.ac.id (contoh: ahmad.budi_ti25a@nusaputra.ac.id atau staf@nusaputra.ac.id).'
      };
    }
    return { valid: true, email, error: '' };
  }

  function extractEmailMetadata(email) {
    const normalized = normalizeEmail(email);
    const localPart = normalized.split('@')[0] || '';
    const match = localPart.match(STUDENT_SUFFIX_REGEX);
    if (!match) {
      return {
        matched: false,
        kode_prodi: null,
        nama_prodi: null,
        angkatan: null,
        kelas: null,
        tipe_akun: 'Dosen / Staf / Umum'
      };
    }
    const rawProdi = match[1].toLowerCase();
    const kodeProdi = rawProdi.toUpperCase();
    const angkatan = `20${match[2]}`;
    const kelas = match[3] ? match[3].toUpperCase() : null;
    const namaProdi = PRODI_MAP[rawProdi] || `Program Studi ${kodeProdi}`;

    return {
      matched: true,
      kode_prodi: kodeProdi,
      nama_prodi: namaProdi,
      angkatan,
      kelas,
      tipe_akun: 'Mahasiswa'
    };
  }

  function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str).replace(/[&<>"']/g, (m) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[m]));
  }

  function getInitials(name) {
    const parts = String(name || 'NP').trim().split(/\s+/);
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return `${parts[0][0] || ''}${parts[parts.length - 1][0] || ''}`.toUpperCase();
  }

  function getToken() {
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
    } catch (_) {
      return '';
    }
  }

  function setToken(token) {
    try {
      if (token) localStorage.setItem(TOKEN_STORAGE_KEY, token);
      else localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch (_) {}
  }

  function getAuthHeaders() {
    const token = getToken();
    return token ? { Authorization: `Bearer ${token}` } : {};
  }

  function setConnectionBanner(message) {
    const banner = document.getElementById('authConnectionBanner');
    if (!banner) return;
    if (!message) {
      banner.style.display = 'none';
      banner.textContent = '';
    } else {
      banner.style.display = 'block';
      banner.textContent = message;
    }
  }

  function isFileProtocol() {
    return window.location.protocol === 'file:';
  }

  function updateEmailPreview(inputEl, previewEl) {
    if (!inputEl || !previewEl) return;
    const raw = inputEl.value;
    if (!raw.trim()) {
      inputEl.classList.remove('input-valid', 'input-invalid');
      previewEl.className = 'auth-meta-preview neutral';
      previewEl.innerHTML = 'Wajib menggunakan domain <code>@nusaputra.ac.id</code>';
      return;
    }

    const check = validateCampusEmail(raw);
    if (!check.valid) {
      inputEl.classList.remove('input-valid');
      inputEl.classList.add('input-invalid');
      previewEl.className = 'auth-meta-preview invalid';
      previewEl.textContent = check.error;
      return;
    }

    inputEl.classList.remove('input-invalid');
    inputEl.classList.add('input-valid');
    previewEl.className = 'auth-meta-preview valid';

    const meta = extractEmailMetadata(check.email);
    if (meta.matched) {
      const kelasText = meta.kelas ? ` • Kelas ${escapeHtml(meta.kelas)}` : '';
      previewEl.innerHTML = `<strong>Terdeteksi Mahasiswa:</strong> ${escapeHtml(meta.nama_prodi)} (${escapeHtml(meta.kode_prodi)}) • Angkatan ${escapeHtml(meta.angkatan)}${kelasText}`;
    } else {
      previewEl.innerHTML = `<strong>Email Kampus Valid:</strong> Akun Dosen / Staf / Umum (<code>${escapeHtml(check.email)}</code>)`;
    }
  }

  function renderHeaderProfile() {
    const container = document.getElementById('userProfileArea');
    const dbBtn = document.getElementById('databaseBtn');
    if (!container) return;

    if (!currentUser) {
      container.innerHTML = `
        <button type="button" id="openAuthBtn" class="btn-auth-trigger">
          Masuk / Daftar
        </button>
      `;
      const openBtn = document.getElementById('openAuthBtn');
      if (openBtn) {
        openBtn.addEventListener('click', () => openAuthScreen('login'));
      }
      if (dbBtn) dbBtn.textContent = 'Riwayat Audit';
      return;
    }

    const roleClass = currentUser.is_verifikator ? 'verifikator' : 'pengaju';
    const roleLabel = currentUser.role_label || (currentUser.is_verifikator ? 'Verifikator BEM' : 'Pengaju');
    const metaLabel = currentUser.kode_prodi && currentUser.angkatan
      ? `${currentUser.kode_prodi} • ${currentUser.angkatan}${currentUser.kelas ? `-${currentUser.kelas}` : ''}`
      : currentUser.tipe_akun || 'Staf / Dosen';
    const adminShortcut = currentUser.is_admin
      ? `<a href="/admin" class="btn-ghost" style="padding:0.42rem 0.85rem; font-size:0.68rem; text-decoration:none;">Panel Admin</a>`
      : '';

    container.innerHTML = `
      ${adminShortcut}
      <button type="button" id="userProfileTrigger" class="user-profile-pill" title="Lihat detail profil & metadata email kampus">
        <span class="user-avatar-circle">${escapeHtml(getInitials(currentUser.nama_lengkap))}</span>
        <span class="user-pill-info">
          <span class="user-pill-name">${escapeHtml(currentUser.nama_lengkap)}</span>
          <span class="user-pill-sub">
            <span class="role-chip ${roleClass}">${escapeHtml(roleLabel)}</span>
            <span class="meta-chip">${escapeHtml(metaLabel)}</span>
          </span>
        </span>
      </button>
      <button type="button" id="headerLogoutBtn" class="btn-logout-mini" title="Keluar dari akun">Keluar</button>
    `;

    const trigger = document.getElementById('userProfileTrigger');
    const logoutBtn = document.getElementById('headerLogoutBtn');
    if (trigger) trigger.addEventListener('click', () => openProfileModal());
    if (logoutBtn) logoutBtn.addEventListener('click', () => logout());

    if (dbBtn) {
      dbBtn.textContent = currentUser.is_verifikator
        ? 'Antrean & Arsip Audit BEM'
        : 'Riwayat Audit Saya';
    }
  }

  function openProfileModal() {
    if (!currentUser) {
      openAuthScreen('login');
      return;
    }
    const modal = document.getElementById('profileModal');
    const body = document.getElementById('profileModalBody');
    if (!modal || !body) return;

    const roleClass = currentUser.is_verifikator ? 'verifikator' : 'pengaju';
    const roleDesc = currentUser.is_admin
      ? 'Admin Pemilik Sistem: akses penuh antrean audit, manajemen aturan/template, dan RBAC.'
      : (currentUser.is_verifikator
        ? 'Verifikator BEM: dapat melihat seluruh antrean surat masuk, memberi catatan revisi, dan memperbarui status kelayakan.'
        : 'Pengaju: dapat mengunggah dokumen surat, menjalankan audit AI, dan memantau riwayat serta catatan revisi milik pribadi.');

    body.innerHTML = `
      <div class="profile-card-head">
        <div class="profile-avatar-lg">${escapeHtml(getInitials(currentUser.nama_lengkap))}</div>
        <div>
          <div style="font-size:1rem; font-weight:700; color:var(--text-primary);">${escapeHtml(currentUser.nama_lengkap)}</div>
          <div style="font-family:var(--font-mono); font-size:0.78rem; color:var(--text-secondary); margin:0.15rem 0 0.35rem;">${escapeHtml(currentUser.email)}</div>
          <span class="role-chip ${roleClass}">${escapeHtml(currentUser.role_label || roleClass)}</span>
          <span class="meta-chip" style="margin-left:0.3rem;">${escapeHtml(currentUser.tipe_akun || 'Pengguna Kampus')}</span>
        </div>
      </div>

      <div class="profile-grid">
        <div class="profile-stat-box">
          <div class="lbl">Program Studi</div>
          <div class="val">${escapeHtml(currentUser.nama_prodi || 'Umum / Non-Mahasiswa')}</div>
        </div>
        <div class="profile-stat-box">
          <div class="lbl">Kode Prodi &amp; Angkatan</div>
          <div class="val">${currentUser.kode_prodi ? `${escapeHtml(currentUser.kode_prodi)} • Angkatan ${escapeHtml(currentUser.angkatan || '-')}${currentUser.kelas ? ` (Kelas ${escapeHtml(currentUser.kelas)})` : ''}` : '- (Akun Staf / Dosen)'}</div>
        </div>
        <div class="profile-stat-box">
          <div class="lbl">Unit / Institusi</div>
          <div class="val">${escapeHtml(currentUser.institusi || 'Universitas Nusa Putra')}</div>
        </div>
        <div class="profile-stat-box">
          <div class="lbl">Hak Akses Peran</div>
          <div class="val" style="font-size:0.76rem; font-weight:500; color:var(--text-secondary);">${escapeHtml(roleDesc)}</div>
        </div>
      </div>
    `;

    modal.classList.add('active');
  }

  function showAuthAlert(boxId, msg) {
    const el = document.getElementById(boxId);
    if (!el) return;
    if (!msg) {
      el.style.display = 'none';
      el.textContent = '';
    } else {
      el.style.display = 'block';
      el.textContent = msg;
    }
  }

  function switchAuthTab(tabName) {
    const loginTab = document.getElementById('authTabLogin');
    const regTab = document.getElementById('authTabRegister');
    const loginForm = document.getElementById('loginForm');
    const regForm = document.getElementById('registerForm');

    const isLogin = tabName !== 'register';
    if (loginTab) loginTab.classList.toggle('active', isLogin);
    if (regTab) regTab.classList.toggle('active', !isLogin);
    if (loginForm) loginForm.style.display = isLogin ? 'flex' : 'none';
    if (regForm) regForm.style.display = isLogin ? 'none' : 'flex';
    showAuthAlert('loginErrorBox', '');
    showAuthAlert('registerErrorBox', '');
  }

  function openAuthScreen(tab = 'login') {
    const screen = document.getElementById('authScreen');
    if (screen) {
      screen.classList.add('active');
      screen.style.display = '';
    }
    switchAuthTab(tab);
  }

  function closeAuthScreen() {
    const screen = document.getElementById('authScreen');
    if (screen) {
      screen.classList.remove('active');
    }
  }

  function emitAuthChange() {
    renderHeaderProfile();
    window.dispatchEvent(new CustomEvent('docuvalid:auth-changed', { detail: { user: currentUser } }));
  }

  async function parseApiError(res, fallbackMsg) {
    try {
      const data = await res.json();
      if (res.status === 503 || data.status === 'backend_offline') {
        const msg = 'Backend API (FastAPI port 8000) belum aktif. Jalankan .venv\\Scripts\\python.exe backend.py.';
        setConnectionBanner(msg);
        return msg;
      }
      return data.detail || data.message || fallbackMsg;
    } catch (_) {
      return fallbackMsg;
    }
  }

  async function handleLoginSubmit(emailRaw, password) {
    showAuthAlert('loginErrorBox', '');
    if (isFileProtocol()) {
      const msg = 'Aplikasi dibuka di luar server HTTP (file://). Akses melalui http://localhost:3000 untuk masuk.';
      setConnectionBanner(msg);
      showAuthAlert('loginErrorBox', msg);
      return false;
    }

    const check = validateCampusEmail(emailRaw);
    if (!check.valid) {
      showAuthAlert('loginErrorBox', check.error);
      return false;
    }
    if (!password) {
      showAuthAlert('loginErrorBox', 'Kata sandi wajib diisi.');
      return false;
    }

    const loginInput = document.getElementById('loginEmail');
    if (loginInput) loginInput.value = check.email;

    const submitBtn = document.getElementById('loginSubmitBtn');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Memverifikasi...';
    }

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ email: check.email, password })
      });
      if (!res.ok) {
        const errMsg = await parseApiError(res, 'Gagal masuk. Periksa kembali email dan kata sandi Anda.');
        showAuthAlert('loginErrorBox', errMsg);
        return false;
      }
      const data = await res.json();
      setConnectionBanner('');
      setToken(data.token);
      currentUser = data.user;
      closeAuthScreen();
      emitAuthChange();
      if (typeof window.showDocuToast === 'function') {
        window.showDocuToast(`Selamat datang, ${currentUser.nama_lengkap} (${currentUser.role_label})!`);
      }
      return true;
    } catch (_) {
      const msg = 'Koneksi ke server autentikasi gagal. Pastikan server berjalan di http://localhost:3000 dan backend port 8000 aktif.';
      setConnectionBanner(msg);
      showAuthAlert('loginErrorBox', msg);
      return false;
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Masuk ke DOCUVALID AJA';
      }
    }
  }

  async function handleRegisterSubmit() {
    showAuthAlert('registerErrorBox', '');
    if (isFileProtocol()) {
      const msg = 'Aplikasi dibuka di luar server HTTP (file://). Akses melalui http://localhost:3000 untuk mendaftar.';
      setConnectionBanner(msg);
      showAuthAlert('registerErrorBox', msg);
      return;
    }

    const nama = (document.getElementById('regNama')?.value || '').trim();
    const emailRaw = document.getElementById('regEmail')?.value || '';
    const institusi = (document.getElementById('regInstitusi')?.value || '').trim();
    const password = document.getElementById('regPassword')?.value || '';
    const passwordConfirm = document.getElementById('regPasswordConfirm')?.value || '';

    if (nama.length < 2) {
      showAuthAlert('registerErrorBox', 'Nama lengkap minimal terdiri dari 2 karakter.');
      return;
    }

    const check = validateCampusEmail(emailRaw);
    if (!check.valid) {
      showAuthAlert('registerErrorBox', check.error);
      return;
    }
    const regEmailInput = document.getElementById('regEmail');
    if (regEmailInput) regEmailInput.value = check.email;

    if (password.length < 6) {
      showAuthAlert('registerErrorBox', 'Kata sandi minimal 6 karakter.');
      return;
    }
    if (password !== passwordConfirm) {
      showAuthAlert('registerErrorBox', 'Konfirmasi kata sandi tidak cocok.');
      return;
    }

    const submitBtn = document.getElementById('registerSubmitBtn');
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Mendaftarkan Akun...';
    }

    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          nama_lengkap: nama,
          email: check.email,
          password,
          institusi: institusi || null
        })
      });
      if (!res.ok) {
        const errMsg = await parseApiError(res, 'Pendaftaran akun gagal.');
        showAuthAlert('registerErrorBox', errMsg);
        return;
      }
      const data = await res.json();
      setConnectionBanner('');
      setToken(data.token);
      currentUser = data.user;
      closeAuthScreen();
      emitAuthChange();
      if (typeof window.showDocuToast === 'function') {
        window.showDocuToast(`Akun terdaftar sebagai Pengaju! Selamat datang, ${currentUser.nama_lengkap}.`);
      }
    } catch (_) {
      const msg = 'Koneksi ke server pendaftaran gagal. Pastikan http://localhost:3000 dan backend port 8000 aktif.';
      setConnectionBanner(msg);
      showAuthAlert('registerErrorBox', msg);
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Daftar Akun Pengaju & Masuk';
      }
    }
  }

  async function logout() {
    const token = getToken();
    setToken('');
    currentUser = null;
    ['profileModal', 'databaseModal', 'auditDetailModal'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.classList.remove('active');
    });

    if (token && !isFileProtocol()) {
      try {
        await fetch('/api/auth/logout', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { Authorization: `Bearer ${token}` }
        });
      } catch (_) {}
    }

    emitAuthChange();
    openAuthScreen('login');
    if (typeof window.showDocuToast === 'function') {
      window.showDocuToast('Anda telah keluar dari sesi.');
    }
  }

  async function restoreSession() {
    if (isFileProtocol()) {
      currentUser = null;
      setConnectionBanner(
        'Halaman dibuka langsung dari file lokal (file://). Jalankan server dan buka http://localhost:3000 agar login, pendaftaran, dan database berjalan.'
      );
      emitAuthChange();
      openAuthScreen('login');
      return;
    }

    const token = getToken();
    if (!token) {
      // Cek konektivitas backend agar indikator jelas bila backend offline
      try {
        const ping = await fetch('/api/rules/active');
        if (ping.status === 503) {
          setConnectionBanner('Backend API (port 8000) belum aktif. Jalankan .venv\\Scripts\\python.exe backend.py.');
        } else {
          setConnectionBanner('');
        }
      } catch (_) {
        setConnectionBanner('Tidak dapat menjangkau server aplikasi. Pastikan server berjalan di http://localhost:3000.');
      }
      currentUser = null;
      emitAuthChange();
      openAuthScreen('login');
      return;
    }

    try {
      const res = await fetch('/api/auth/me', {
        credentials: 'same-origin',
        headers: { Authorization: `Bearer ${token}` }
      });
      if (res.status === 503) {
        setConnectionBanner('Backend API (port 8000) belum aktif. Jalankan .venv\\Scripts\\python.exe backend.py.');
        currentUser = null;
        emitAuthChange();
        openAuthScreen('login');
        return;
      }
      if (res.ok) {
        const data = await res.json();
        if (data.status === 'success' && data.user) {
          setConnectionBanner('');
          currentUser = data.user;
          closeAuthScreen();
          emitAuthChange();
          return;
        }
      }
      setConnectionBanner('');
    } catch (_) {
      setConnectionBanner('Gagal memeriksa sesi ke backend. Pastikan http://localhost:3000 dan backend port 8000 aktif.');
    }

    // Jangan pernah bypass ke Inspektor jika sesi gagal diverifikasi
    setToken('');
    currentUser = null;
    emitAuthChange();
    openAuthScreen('login');
  }

  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('.auth-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchAuthTab(btn.getAttribute('data-auth-tab'));
      });
    });

    const loginEmailInput = document.getElementById('loginEmail');
    const loginPreview = document.getElementById('loginEmailMetaPreview');
    const regEmailInput = document.getElementById('regEmail');
    const regPreview = document.getElementById('regEmailMetaPreview');

    if (loginEmailInput) {
      loginEmailInput.addEventListener('input', () => updateEmailPreview(loginEmailInput, loginPreview));
      loginEmailInput.addEventListener('blur', () => {
        loginEmailInput.value = normalizeEmail(loginEmailInput.value);
        updateEmailPreview(loginEmailInput, loginPreview);
      });
    }

    if (regEmailInput) {
      regEmailInput.addEventListener('input', () => updateEmailPreview(regEmailInput, regPreview));
      regEmailInput.addEventListener('blur', () => {
        regEmailInput.value = normalizeEmail(regEmailInput.value);
        updateEmailPreview(regEmailInput, regPreview);
      });
    }

    document.querySelectorAll('.toggle-pw-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = document.getElementById(btn.getAttribute('data-target'));
        if (!target) return;
        const isHidden = target.type === 'password';
        target.type = isHidden ? 'text' : 'password';
        btn.textContent = isHidden ? 'Tutup' : 'Lihat';
      });
    });

    const loginForm = document.getElementById('loginForm');
    if (loginForm) {
      loginForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const email = document.getElementById('loginEmail')?.value || '';
        const pw = document.getElementById('loginPassword')?.value || '';
        handleLoginSubmit(email, pw);
      });
    }

    const regForm = document.getElementById('registerForm');
    if (regForm) {
      regForm.addEventListener('submit', (e) => {
        e.preventDefault();
        handleRegisterSubmit();
      });
    }

    document.querySelectorAll('.auth-demo-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const demoEmail = btn.getAttribute('data-demo-email');
        const demoPass = btn.getAttribute('data-demo-pass');
        switchAuthTab('login');
        if (loginEmailInput) {
          loginEmailInput.value = demoEmail;
          updateEmailPreview(loginEmailInput, loginPreview);
        }
        const pwInput = document.getElementById('loginPassword');
        if (pwInput) pwInput.value = demoPass;
        handleLoginSubmit(demoEmail, demoPass);
      });
    });

    const profileLogoutBtn = document.getElementById('profileLogoutBtn');
    if (profileLogoutBtn) {
      profileLogoutBtn.addEventListener('click', () => logout());
    }

    restoreSession();
  });

  window.docuAuth = {
    normalizeEmail,
    validateCampusEmail,
    extractEmailMetadata,
    getCurrentUser: () => currentUser,
    getAuthHeaders,
    openAuthScreen,
    closeAuthScreen,
    openProfileModal,
    logout
  };
})();
