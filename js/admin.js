/**
 * DOCUVALID AJA | DASHBOARD ADMIN TUNGGAL
 * Manajemen arsip database SQLite, tinjauan riwayat uji surat, dan aturan template.
 */

document.addEventListener('DOMContentLoaded', async () => {
  let cachedRecords = [];
  let cachedTemplates = [];
  let editingTemplateId = null;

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

  function showToast(msg) {
    const existing = document.querySelector('.toast-popup');
    if (existing) existing.remove();
    const el = document.createElement('div');
    el.className = 'toast-popup';
    el.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#34d399" stroke-width="2.5">
        <polyline points="20 6 9 17 4 12"></polyline>
      </svg>
      <span>${escapeHtml(msg)}</span>
    `;
    document.body.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transition = 'opacity 0.35s ease';
      setTimeout(() => el.remove(), 350);
    }, 3000);
  }

  async function apiFetch(url, options = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      ...options
    });
    if (res.status === 401 || res.status === 403) {
      window.location.href = '/admin/login';
      throw new Error('Unauthorized');
    }
    return res;
  }

  // 1. Verifikasi sesi Admin aktif (defense-in-depth)
  try {
    const verifyRes = await apiFetch('/api/admin/verify');
    const verifyData = await verifyRes.json();
    const user = verifyData.user || {};
    document.getElementById('admName').textContent = user.nama_lengkap || 'Admin Tunggal';
    document.getElementById('admEmail').textContent = user.email || '-';
    const initials = (user.nama_lengkap || 'AD')
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0] || '')
      .join('')
      .toUpperCase();
    document.getElementById('admAvatar').textContent = initials || 'AD';
  } catch (_) {
    return;
  }

  // 2. Navigasi antar section dashboard
  document.querySelectorAll('[data-admin-section]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-admin-section');
      document.querySelectorAll('[data-admin-section]').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      document.querySelectorAll('.admin-section').forEach((sec) => {
        sec.style.display = sec.id === target ? 'block' : 'none';
      });
      if (target === 'secTemplates') loadTemplates();
      if (target === 'secRbac') loadUsersRbac();
    });
  });

  // 3. Logout Admin
  document.getElementById('adminLogoutBtn').addEventListener('click', async () => {
    try {
      await fetch('/api/admin/logout', { method: 'POST', credentials: 'same-origin' });
    } catch (_) {}
    window.location.href = '/admin/login';
  });

  // 4. Muat Statistik & Arsip Riwayat Audit
  async function loadArchiveData() {
    try {
      const [statsRes, histRes] = await Promise.all([
        apiFetch('/api/database/stats'),
        apiFetch('/api/database/history?limit=200')
      ]);
      const statsJson = await statsRes.json();
      const histJson = await histRes.json();

      if (statsJson.status === 'success') {
        const s = statsJson.data;
        document.getElementById('admStatTotal').textContent = s.total_surat_diaudit || 0;
        document.getElementById('admStatPass').textContent = s.total_lolos || 0;
        document.getElementById('admStatWarn').textContent = s.total_revisi || 0;
        document.getElementById('admStatFail').textContent = s.total_ditolak || 0;
        document.getElementById('admStatAvgScore').textContent = `${s.rata_rata_skor || 0}%`;
        document.getElementById('admStatPassRate').textContent = `${s.pass_rate_percentage || 0}%`;
      }

      if (histJson.status === 'success') {
        cachedRecords = histJson.data || [];
        renderArchiveTable();
      }
    } catch (err) {
      if (err.message !== 'Unauthorized') {
        showToast('Gagal memuat data arsip dari server.');
      }
    }
  }

  function renderArchiveTable() {
    const tbody = document.getElementById('admHistoryBody');
    const query = (document.getElementById('admSearchInput').value || '').trim().toLowerCase();
    const filter = document.getElementById('admFilterStatus').value;

    const filtered = cachedRecords.filter((item) => {
      const matchStatus = filter === 'ALL' || item.status_kelayakan === filter;
      const hay = `${item.nomor_surat || ''} ${item.judul_perihal || ''} ${item.nama_file || ''} ${item.pengirim_instansi || ''}`.toLowerCase();
      const matchSearch = !query || hay.includes(query);
      return matchStatus && matchSearch;
    });

    if (filtered.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" style="text-align:center; padding:1.75rem; color:var(--text-muted);">
            Tidak ada arsip surat yang cocok dengan filter.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = filtered.map((row) => {
      let badgeCls = 'pass';
      if (row.status_kelayakan === 'Perlu Revisi') badgeCls = 'warn';
      else if (row.status_kelayakan === 'Cacat / Ditolak') badgeCls = 'fail';

      const sourceLabel = row.nama_pengunggah
        ? `${escapeHtml(row.nama_pengunggah)} (${escapeHtml(row.email_pengunggah || '-')})`
        : escapeHtml(row.pengirim_instansi || 'Pengguna Publik');
      const noteBadge = row.catatan_verifikator
        ? `<div style="font-size:0.68rem; color:#f9a8d4; margin-top:2px;">📝 ${escapeHtml(row.catatan_verifikator.slice(0, 60))}${row.catatan_verifikator.length > 60 ? '...' : ''}</div>`
        : '';

      return `
        <tr>
          <td><code style="font-weight:bold; color:#a5b4fc;">#${row.id}</code></td>
          <td style="font-family:var(--font-mono); font-size:0.74rem; color:var(--text-primary);">${escapeHtml(row.nomor_surat || '-')}</td>
          <td>
            <div style="font-weight:600; color:var(--text-primary);">${escapeHtml(row.judul_perihal || 'Dokumen Surat')}</div>
            <div style="font-size:0.7rem; color:var(--text-muted);">${escapeHtml(row.nama_file || '-')} • ${sourceLabel}</div>
            ${noteBadge}
          </td>
          <td><span style="font-size:0.74rem;">${escapeHtml(row.nama_template || row.kategori_template || '-')}</span></td>
          <td style="text-align:center; font-weight:bold; color:var(--text-primary);">${row.skor_kelayakan}%</td>
          <td style="text-align:center;">
            <span class="db-badge ${badgeCls}">${escapeHtml(row.status_kelayakan)}</span>
            <div><span class="revisi-pill">${escapeHtml(row.status_revisi || 'Menunggu Review')}</span></div>
          </td>
          <td style="font-size:0.72rem; color:var(--text-muted);">${escapeHtml(row.created_at || '-')}</td>
          <td style="text-align:center;">
            <div class="db-action-group">
              <button class="db-action-btn open-adm-detail" data-id="${row.id}">Tinjau</button>
              <button class="db-action-btn danger delete-adm-doc" data-id="${row.id}">Hapus</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.open-adm-detail').forEach((btn) => {
      btn.addEventListener('click', () => openDetailModal(parseInt(btn.getAttribute('data-id'), 10)));
    });

    tbody.querySelectorAll('.delete-adm-doc').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = parseInt(btn.getAttribute('data-id'), 10);
        if (!window.confirm(`Hapus permanen arsip surat #${id}?`)) return;
        try {
          const res = await apiFetch(`/api/database/history/${id}`, { method: 'DELETE' });
          if (res.ok) {
            showToast(`Arsip #${id} dihapus.`);
            loadArchiveData();
          }
        } catch (_) {}
      });
    });
  }

  async function openDetailModal(suratId) {
    const modal = document.getElementById('adminDetailModal');
    const body = document.getElementById('admDetailBody');
    const titleEl = document.getElementById('admDetailTitle');
    const subEl = document.getElementById('admDetailSub');

    body.innerHTML = '<div style="padding:1.5rem; text-align:center; color:var(--text-muted);">Memuat detail arsip...</div>';
    modal.classList.add('active');

    try {
      const res = await apiFetch(`/api/database/history/${suratId}`);
      if (!res.ok) {
        body.innerHTML = '<div class="auth-alert error">Data surat tidak ditemukan.</div>';
        return;
      }
      const { data: item } = await res.json();
      titleEl.textContent = `Arsip #${item.id} • ${item.judul_perihal || 'Dokumen Surat'}`;
      subEl.textContent = `UUID: ${item.uuid} • File: ${item.nama_file} • Waktu: ${item.created_at}`;

      const findings = Array.isArray(item.findings) ? item.findings : [];
      const findingsHtml = findings.length === 0
        ? '<div style="color:var(--text-muted); font-size:0.8rem;">Tidak ada rincian temuan.</div>'
        : findings.map((f) => `
          <div class="detail-finding-item ${escapeHtml(f.severity || 'info')}">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.25rem;">
              <strong style="color:var(--text-primary);">${escapeHtml(f.pesan_temuan)}</strong>
              <span class="meta-chip">${escapeHtml(String(f.komponen || 'umum').toUpperCase())} • ${escapeHtml(String(f.severity || 'info').toUpperCase())}</span>
            </div>
            ${f.penjelasan ? `<div style="color:var(--text-secondary); margin-bottom:0.25rem;">${escapeHtml(f.penjelasan)}</div>` : ''}
            ${f.saran_baku ? `<div style="font-family:var(--font-mono); font-size:0.72rem; color:#bbf7d0;">Saran: ${escapeHtml(f.saran_baku)}</div>` : ''}
          </div>
        `).join('');

      body.innerHTML = `
        <div class="detail-summary-grid">
          <div class="profile-stat-box">
            <div class="lbl">Nomor Surat</div>
            <div class="val" style="font-family:var(--font-mono); font-size:0.78rem;">${escapeHtml(item.nomor_surat || '-')}</div>
          </div>
          <div class="profile-stat-box">
            <div class="lbl">Skor &amp; Kelayakan</div>
            <div class="val">${item.skor_kelayakan}% • ${escapeHtml(item.status_kelayakan)}</div>
          </div>
          <div class="profile-stat-box">
            <div class="lbl">Sumber Pengujian</div>
            <div class="val" style="font-size:0.78rem;">${escapeHtml(item.nama_pengunggah || item.pengirim_instansi || 'Publik')}</div>
          </div>
          <div class="profile-stat-box">
            <div class="lbl">Resolusi &amp; OCR</div>
            <div class="val" style="font-size:0.78rem;">${escapeHtml(item.resolusi_dokumen || '-')} • ${item.ocr_confidence || 0}%</div>
          </div>
        </div>

        <h4 class="detail-section-title">Daftar Temuan Masalah (${findings.length})</h4>
        <div class="detail-findings-list">${findingsHtml}</div>

        <div class="verifier-panel">
          <h4 class="detail-section-title" style="margin-top:0;">Tinjauan &amp; Keputusan Admin</h4>
          <div class="auth-field-row" style="margin-bottom:0.75rem;">
            <div class="auth-field">
              <label for="admStatusKelayakan">Status Kelayakan</label>
              <select id="admStatusKelayakan" class="auth-input">
                <option value="Lolos Validasi" ${item.status_kelayakan === 'Lolos Validasi' ? 'selected' : ''}>Lolos Validasi</option>
                <option value="Perlu Revisi" ${item.status_kelayakan === 'Perlu Revisi' ? 'selected' : ''}>Perlu Revisi</option>
                <option value="Cacat / Ditolak" ${item.status_kelayakan === 'Cacat / Ditolak' ? 'selected' : ''}>Cacat / Ditolak</option>
              </select>
            </div>
            <div class="auth-field">
              <label for="admStatusRevisi">Status Revisi</label>
              <select id="admStatusRevisi" class="auth-input">
                <option value="Menunggu Review" ${item.status_revisi === 'Menunggu Review' ? 'selected' : ''}>Menunggu Review</option>
                <option value="Disetujui" ${item.status_revisi === 'Disetujui' ? 'selected' : ''}>Disetujui</option>
                <option value="Perlu Revisi" ${item.status_revisi === 'Perlu Revisi' ? 'selected' : ''}>Perlu Revisi</option>
                <option value="Ditolak" ${item.status_revisi === 'Ditolak' ? 'selected' : ''}>Ditolak</option>
              </select>
            </div>
          </div>
          <div class="auth-field" style="margin-bottom:0.85rem;">
            <label for="admCatatanInput">Catatan Admin / Revisi</label>
            <textarea id="admCatatanInput" rows="3" class="auth-input" placeholder="Tambahkan catatan revisi atau persetujuan...">${escapeHtml(item.catatan_verifikator || '')}</textarea>
          </div>
          <button type="button" id="admSaveReviewBtn" class="btn-primary">Simpan Perubahan Status</button>
        </div>
      `;

      document.getElementById('admSaveReviewBtn').addEventListener('click', async () => {
        const statusKelayakan = document.getElementById('admStatusKelayakan').value;
        const statusRevisi = document.getElementById('admStatusRevisi').value;
        const catatan = document.getElementById('admCatatanInput').value;

        const patchRes = await apiFetch(`/api/database/history/${suratId}/review`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status_kelayakan: statusKelayakan,
            status_revisi: statusRevisi,
            catatan_verifikator: catatan
          })
        });

        if (patchRes.ok) {
          showToast(`Arsip #${suratId} berhasil diperbarui.`);
          modal.classList.remove('active');
          loadArchiveData();
        } else {
          const err = await patchRes.json().catch(() => ({}));
          showToast(err.detail || 'Gagal memperbarui status.');
        }
      });
    } catch (_) {}
  }

  // 5. Manajemen Aturan & Template Pedoman
  async function loadTemplates() {
    const grid = document.getElementById('admTemplatesGrid');
    grid.innerHTML = '<div style="color:var(--text-muted);">Memuat daftar template...</div>';
    try {
      const res = await apiFetch('/api/database/templates');
      const json = await res.json();
      cachedTemplates = json.data || [];
      renderTemplates();
    } catch (_) {}
  }

  function renderTemplates() {
    const grid = document.getElementById('admTemplatesGrid');
    if (cachedTemplates.length === 0) {
      grid.innerHTML = '<div style="color:var(--text-muted);">Belum ada template pedoman.</div>';
      return;
    }

    grid.innerHTML = cachedTemplates.map((tpl) => {
      const activeBadge = tpl.aktif
        ? '<span class="db-badge pass">Aktif</span>'
        : '<span class="db-badge fail">Nonaktif</span>';
      return `
        <article class="admin-tpl-card">
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:0.5rem;">
            <div>
              <code style="font-size:0.72rem; color:#f9a8d4;">${escapeHtml(tpl.id)}</code>
              <h3 style="font-size:0.95rem; margin-top:0.2rem; color:var(--text-primary);">${escapeHtml(tpl.nama_instansi)}</h3>
            </div>
            ${activeBadge}
          </div>

          <p style="font-size:0.76rem; color:var(--text-secondary);">${escapeHtml(tpl.deskripsi || '-')}</p>

          <div class="admin-tpl-regex">
            <span>Regex Nomor:</span>
            <code>${escapeHtml(tpl.pattern_nomor)}</code>
          </div>

          <div style="display:flex; flex-wrap:wrap; gap:0.4rem;">
            <span class="meta-chip">${tpl.wajib_kop ? '✓ Wajib Kop' : 'Opsional Kop'}</span>
            <span class="meta-chip">${tpl.wajib_stempel ? '✓ Wajib Stempel' : 'Opsional Stempel'}</span>
            <span class="meta-chip">Min TTD: ${tpl.min_tanda_tangan}</span>
          </div>

          <div style="display:flex; justify-content:flex-end; gap:0.5rem; margin-top:auto; padding-top:0.5rem; border-top:1px solid var(--border-subtle);">
            <button type="button" class="db-action-btn edit-tpl-btn" data-id="${escapeHtml(tpl.id)}">Edit Aturan</button>
            <button type="button" class="db-action-btn danger del-tpl-btn" data-id="${escapeHtml(tpl.id)}">Hapus</button>
          </div>
        </article>
      `;
    }).join('');

    grid.querySelectorAll('.edit-tpl-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.getAttribute('data-id');
        const tpl = cachedTemplates.find((t) => t.id === id);
        if (tpl) openTemplateModal(tpl);
      });
    });

    grid.querySelectorAll('.del-tpl-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-id');
        if (!window.confirm(`Hapus template '${id}'?`)) return;
        const res = await apiFetch(`/api/database/templates/${encodeURIComponent(id)}`, { method: 'DELETE' });
        const json = await res.json().catch(() => ({}));
        if (res.ok) {
          showToast(json.message || 'Template dihapus.');
          loadTemplates();
        } else {
          showToast(json.detail || 'Template tidak dapat dihapus.');
        }
      });
    });
  }

  function openTemplateModal(tpl = null) {
    const modal = document.getElementById('templateFormModal');
    const idInput = document.getElementById('tplIdInput');
    const namaInput = document.getElementById('tplNamaInput');
    const regexInput = document.getElementById('tplRegexInput');
    const descInput = document.getElementById('tplDescInput');
    const minTtdInput = document.getElementById('tplMinTtdInput');
    const kopCheck = document.getElementById('tplKopCheck');
    const stempelCheck = document.getElementById('tplStempelCheck');
    const aktifCheck = document.getElementById('tplAktifCheck');
    const errEl = document.getElementById('tplFormError');

    errEl.style.display = 'none';
    editingTemplateId = tpl ? tpl.id : null;
    document.getElementById('tplModalTitle').textContent = tpl
      ? `Edit Template: ${tpl.id}`
      : 'Tambah Template Pedoman Baru';

    idInput.value = tpl ? tpl.id : '';
    idInput.disabled = Boolean(tpl);
    namaInput.value = tpl ? tpl.nama_instansi : '';
    regexInput.value = tpl ? tpl.pattern_nomor : '^[0-9]{3}/[A-Z0-9-]+/[A-Z0-9]+/(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)/[0-9]{4}$';
    descInput.value = tpl ? (tpl.deskripsi || '') : '';
    minTtdInput.value = tpl ? tpl.min_tanda_tangan : 2;
    kopCheck.checked = tpl ? Boolean(tpl.wajib_kop) : true;
    stempelCheck.checked = tpl ? Boolean(tpl.wajib_stempel) : true;
    aktifCheck.checked = tpl ? Boolean(tpl.aktif) : true;

    modal.classList.add('active');
  }

  document.getElementById('addTemplateBtn').addEventListener('click', () => openTemplateModal(null));

  document.getElementById('templateForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('tplFormError');
    errEl.style.display = 'none';

    const payload = {
      id: document.getElementById('tplIdInput').value.trim(),
      nama_instansi: document.getElementById('tplNamaInput').value.trim(),
      pattern_nomor: document.getElementById('tplRegexInput').value.trim(),
      deskripsi: document.getElementById('tplDescInput').value.trim(),
      min_tanda_tangan: parseInt(document.getElementById('tplMinTtdInput').value, 10) || 2,
      wajib_kop: document.getElementById('tplKopCheck').checked,
      wajib_stempel: document.getElementById('tplStempelCheck').checked,
      aktif: document.getElementById('tplAktifCheck').checked
    };

    const url = editingTemplateId
      ? `/api/database/templates/${encodeURIComponent(editingTemplateId)}`
      : '/api/database/templates';
    const method = editingTemplateId ? 'PUT' : 'POST';

    const res = await apiFetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      errEl.style.display = 'block';
      errEl.textContent = json.detail || 'Gagal menyimpan template.';
      return;
    }

    document.getElementById('templateFormModal').classList.remove('active');
    showToast(json.message || 'Template berhasil disimpan.');
    loadTemplates();
  });

  // 6. Manajemen Peran Pengguna (RBAC)
  async function loadUsersRbac() {
    const tbody = document.getElementById('admUsersBody');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:1.5rem; color:var(--text-muted);">Memuat daftar pengguna...</td></tr>';
    try {
      const res = await apiFetch('/api/admin/users');
      const json = await res.json();
      const users = json.data || [];
      if (users.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:1.5rem; color:var(--text-muted);">Belum ada pengguna terdaftar.</td></tr>';
        return;
      }

      tbody.innerHTML = users.map((u) => {
        const metaText = u.kode_prodi && u.angkatan
          ? `${escapeHtml(u.nama_prodi || u.kode_prodi)} (${escapeHtml(u.kode_prodi)}) • ${escapeHtml(u.angkatan)}${u.kelas ? `-${escapeHtml(u.kelas)}` : ''}`
          : escapeHtml(u.tipe_akun || 'Dosen / Staf / Umum');
        const roleCls = u.is_verifikator ? 'verifikator' : 'pengaju';

        return `
          <tr>
            <td><code style="font-weight:bold; color:#a5b4fc;">#${u.id}</code></td>
            <td>
              <div style="font-weight:600; color:var(--text-primary);">${escapeHtml(u.nama_lengkap)}</div>
              <div style="font-family:var(--font-mono); font-size:0.72rem; color:var(--text-muted);">${escapeHtml(u.email)}</div>
            </td>
            <td style="font-size:0.74rem; color:var(--text-secondary);">${metaText}</td>
            <td><span class="role-chip ${roleCls}">${escapeHtml(u.role)}</span></td>
            <td>
              <div style="display:flex; gap:0.4rem; align-items:center;">
                <select class="db-filter-select adm-role-select" data-user-id="${u.id}" style="padding:0.35rem 0.65rem; font-size:0.74rem;">
                  <option value="pengaju" ${u.role === 'pengaju' ? 'selected' : ''}>pengaju</option>
                  <option value="verifikator" ${u.role === 'verifikator' ? 'selected' : ''}>verifikator</option>
                  <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>admin</option>
                </select>
                <button type="button" class="db-action-btn adm-save-role-btn" data-user-id="${u.id}">Simpan</button>
              </div>
            </td>
          </tr>
        `;
      }).join('');

      tbody.querySelectorAll('.adm-save-role-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const uid = parseInt(btn.getAttribute('data-user-id'), 10);
          const sel = tbody.querySelector(`.adm-role-select[data-user-id="${uid}"]`);
          const newRole = sel ? sel.value : 'pengaju';
          const patchRes = await apiFetch(`/api/admin/users/${uid}/role`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ role: newRole })
          });
          const patchJson = await patchRes.json().catch(() => ({}));
          if (patchRes.ok) {
            showToast(patchJson.message || 'Peran diperbarui.');
            loadUsersRbac();
          } else {
            showToast(patchJson.detail || 'Gagal memperbarui peran.');
          }
        });
      });
    } catch (_) {}
  }

  const usersRefreshBtn = document.getElementById('admUsersRefreshBtn');
  if (usersRefreshBtn) {
    usersRefreshBtn.addEventListener('click', loadUsersRbac);
  }

  // 7. Ubah Kata Sandi Admin Tunggal
  document.getElementById('adminPwForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const statusEl = document.getElementById('adminPwStatus');
    statusEl.style.display = 'none';

    const curPw = document.getElementById('curAdminPw').value;
    const newPw = document.getElementById('newAdminPw').value;
    const confirmPw = document.getElementById('confirmAdminPw').value;

    if (newPw.length < 6) {
      statusEl.className = 'auth-alert error';
      statusEl.style.display = 'block';
      statusEl.textContent = 'Kata sandi baru minimal 6 karakter.';
      return;
    }
    if (newPw !== confirmPw) {
      statusEl.className = 'auth-alert error';
      statusEl.style.display = 'block';
      statusEl.textContent = 'Konfirmasi kata sandi baru tidak cocok.';
      return;
    }

    const res = await apiFetch('/api/admin/password', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current_password: curPw, new_password: newPw })
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      statusEl.className = 'auth-alert error';
      statusEl.style.display = 'block';
      statusEl.textContent = json.detail || 'Gagal memperbarui kata sandi.';
      return;
    }

    document.getElementById('adminPwForm').reset();
    statusEl.className = 'auth-meta-preview valid';
    statusEl.style.display = 'block';
    statusEl.textContent = json.message || 'Kata sandi admin berhasil diperbarui.';
    showToast('Kata sandi admin berhasil diperbarui.');
  });

  // 7. Filter, Search, Refresh, & Close Modals
  document.getElementById('admSearchInput').addEventListener('input', renderArchiveTable);
  document.getElementById('admFilterStatus').addEventListener('change', renderArchiveTable);
  document.getElementById('admRefreshBtn').addEventListener('click', loadArchiveData);

  document.querySelectorAll('.close-admin-modal').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById('adminDetailModal').classList.remove('active');
      document.getElementById('templateFormModal').classList.remove('active');
    });
  });

  loadArchiveData();
});
