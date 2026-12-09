/**
 * DOCUVALID AJA | OFFICIAL LETTER REFERENCE PANEL CONTROLLER
 * Mengelola panel kartu "Contoh Acuan Surat Resmi" di kolom kiri bawah
 * secara terisolasi tanpa berbenturan dengan DocumentRenderer atau modal Database.
 */

(() => {
  'use strict';

  function initReferencePanel() {
    const references = window.OFFICIAL_LETTER_REFERENCES;
    if (!Array.isArray(references) || references.length === 0) return;

    const tabsEl = document.getElementById('refTabs');
    const orgEl = document.getElementById('refGuideOrg');
    const badgeEl = document.getElementById('refOriginBadge');
    const imgEl = document.getElementById('refPreviewImg');
    const frameEl = document.getElementById('refImageFrame');
    const metaListEl = document.getElementById('refMetaList');
    const noteEl = document.getElementById('refVariationNote');

    if (!tabsEl || !orgEl || !badgeEl || !imgEl || !frameEl || !metaListEl || !noteEl) {
      return;
    }

    let activeRefId = references[0].id;

    function renderMetaRow(label, value) {
      const row = document.createElement('div');
      row.className = 'ref-meta-row';

      const keySpan = document.createElement('span');
      keySpan.className = 'ref-meta-key';
      keySpan.textContent = label;

      const valSpan = document.createElement('span');
      valSpan.className = 'ref-meta-val';
      valSpan.textContent = value || '-';

      row.appendChild(keySpan);
      row.appendChild(valSpan);
      return row;
    }

    function selectReference(refId) {
      const item = references.find((entry) => entry.id === refId) || references[0];
      activeRefId = item.id;

      // Update status aktif tab
      const tabButtons = tabsEl.querySelectorAll('.ref-tab-btn');
      tabButtons.forEach((btn) => {
        const isActive = btn.dataset.refId === activeRefId;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
      });

      // Update header badge & organisasi
      orgEl.textContent = `${item.judul} • ${item.organisasi}`;
      badgeEl.textContent = `${item.kategori.toUpperCase()} • ${item.tabLabel}`;

      // Update gambar contoh surat (gunakan fallback SVG data URL jika imagePath belum diisi)
      const fallbackUrl = typeof window.buildReferencePreviewDataUrl === 'function'
        ? window.buildReferencePreviewDataUrl(item)
        : '';

      imgEl.onerror = () => {
        imgEl.onerror = null;
        if (fallbackUrl) {
          imgEl.src = fallbackUrl;
        }
      };

      imgEl.src = item.imagePath ? item.imagePath : fallbackUrl;
      imgEl.alt = `Contoh surat resmi ${item.tabLabel} — ${item.judul}`;
      frameEl.scrollTop = 0;

      // Update rincian struktur surat
      metaListEl.innerHTML = '';
      const acara = item.rincianAcara || {};
      const signerList = Array.isArray(item.penandatangan)
        ? item.penandatangan.join(' | ')
        : '-';

      const rows = [
        ['Nomor Surat', item.nomorSurat],
        ['Lampiran / Hal', `${item.lampiran} • ${item.hal}`],
        ['Tanggal Surat', item.tanggalSurat],
        ['Tujuan', item.tujuan],
        ['Hari / Tanggal', acara.hariTanggal],
        ['Waktu', acara.waktu],
        ['Tempat', acara.tempat],
        ['Penandatangan', `${item.jumlahPenandatangan} Pihak (${signerList})`]
      ];

      rows.forEach(([lbl, val]) => {
        metaListEl.appendChild(renderMetaRow(lbl, val));
      });

      // Update catatan variasi struktur
      noteEl.textContent = item.catatanVariasi || '-';
    }

    // Render tombol pilihan tab
    tabsEl.innerHTML = '';
    references.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ref-tab-btn';
      btn.dataset.refId = item.id;
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', 'false');
      btn.textContent = item.tabLabel;

      btn.addEventListener('click', () => {
        if (item.id !== activeRefId) {
          selectReference(item.id);
        }
      });

      tabsEl.appendChild(btn);
    });

    // Muat item pertama saat inisialisasi
    selectReference(activeRefId);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initReferencePanel);
  } else {
    initReferencePanel();
  }
})();

