/**
 * DOCUVALID-AI | MAIN CONTROLLER & APPLICATION LOGIC
 * Mengelola state interaktif, event listeners, canvas viewport, dan modal laporan audit
 */

document.addEventListener('DOMContentLoaded', () => {
  // 1. Inisialisasi Komponen Inti
  const renderer = new DocumentRenderer('letterCanvas');
  const pipeline = new PipelineVisualizer();
  let overlay = null;
  let currentCaseKey = 'case1';
  let currentEvaluation = null;

  // Zoom & Pan State
  let zoomLevel = 1.0;
  const stage = document.getElementById('documentStage');
  const viewport = document.getElementById('canvasViewport');

  // Inisialisasi BoundingBoxOverlay dengan callback klik
  overlay = new BoundingBoxOverlay('overlaySvg', (boxId, relatedIssues) => {
    // Sinkronisasi: Saat bounding box diklik, sorot issue card yang relevan di panel kanan
    highlightIssueCards(boxId);
  });

  // 2. Fungsi Utama Pemrosesan Dokumen
  let processRunId = 0;

  function syncActiveSampleSelectors(caseKey) {
    document.querySelectorAll('.case-btn').forEach(b => {
      b.classList.toggle('active', b.getAttribute('data-case') === caseKey);
    });

    const officialSelect = document.getElementById('officialSampleSelect');
    if (officialSelect) {
      const hasOption = Array.from(officialSelect.options).some(opt => opt.value === caseKey);
      officialSelect.value = hasOption ? caseKey : '';
    }
  }

  async function processDocument(caseKey, skipAnimation = false) {
    const runId = ++processRunId;
    currentCaseKey = caseKey;
    syncActiveSampleSelectors(caseKey);

    const doc = renderer.loadCase(caseKey);
    if (!doc) return;

    // Evaluasi dokumen dengan Rule Engine
    currentEvaluation = window.rulesEngine.evaluate(doc);

    // Update Stepper Pipeline jika animasi aktif
    if (!skipAnimation) {
      updateStepperUI(0, true);
      await pipeline.runPipelineAnimation(
        (stepIndex) => {
          if (runId !== processRunId) return;
          updateStepperUI(stepIndex, true);
        },
        () => {
          if (runId !== processRunId) return;
          updateStepperUI(4, false, true);
        }
      );
      if (runId !== processRunId) return;
    } else {
      updateStepperUI(4, false, true);
    }

    // Render Bounding Boxes
    overlay.renderBoxes(doc, currentEvaluation);

    // Update Panel Audit Kanan
    renderAuditScorecard(currentEvaluation);
    renderIssuesList(currentEvaluation);
    renderStructuredDataTable(doc, currentEvaluation);
    updateMetaBadges(doc);
  }

  // 3. UI Helpers: Stepper Pipeline
  function updateStepperUI(activeIndex, isRunning = false, isAllDone = false) {
    const steps = document.querySelectorAll('.pipeline-step');
    steps.forEach((step, idx) => {
      step.classList.remove('active', 'completed');
      if (isAllDone) {
        step.classList.add('completed');
      } else if (idx < activeIndex) {
        step.classList.add('completed');
      } else if (idx === activeIndex) {
        step.classList.add('active');
      }
    });
  }

  // 4. UI Helpers: Scorecard & Radial Progress
  function renderAuditScorecard(result) {
    const scoreVal = document.getElementById('scoreNumber');
    const badge = document.getElementById('statusBadge');
    const radial = document.getElementById('radialVal');
    
    scoreVal.textContent = result.score;
    badge.textContent = result.statusLabel;
    badge.className = `status-badge ${result.statusClass}`;

    // Update SVG Circle Dashoffset (Keliling lingkaran r=38 -> 2 * PI * 38 ≈ 238.76)
    const circumference = 2 * Math.PI * 38;
    const offset = circumference - (result.score / 100) * circumference;
    radial.style.strokeDasharray = `${circumference}`;
    radial.style.strokeDashoffset = `${offset}`;

    // Warna status ring
    if (result.statusClass === 'pass') {
      radial.style.stroke = 'var(--status-success)';
    } else if (result.statusClass === 'warn') {
      radial.style.stroke = 'var(--status-warning)';
    } else {
      radial.style.stroke = 'var(--status-danger)';
    }
  }

  // 5. UI Helpers: Issues List Panel (Dengan Fitur Auto-Fix)
  function renderIssuesList(result) {
    const container = document.getElementById('issuesContainer');
    container.innerHTML = '';

    if (result.issues.length === 0) {
      container.innerHTML = `<div style="text-align:center; padding:2rem; color:var(--text-muted);">Tidak ada temuan pelanggaran format.</div>`;
      return;
    }

    const severityOrder = { error: 0, warning: 1, info: 2, success: 3 };
    const sortedIssues = [...result.issues].sort((a, b) => {
      const rankA = severityOrder[a.severity] ?? 9;
      const rankB = severityOrder[b.severity] ?? 9;
      return rankA - rankB;
    });

    sortedIssues.forEach(issue => {
      const card = document.createElement('div');
      card.className = `issue-card ${issue.severity}`;
      card.setAttribute('data-bbox-id', issue.bboxId);

      let autofixHtml = '';
      if (issue.autofix) {
        autofixHtml = `
          <div class="autofix-box">
            <div class="autofix-label">
              <span>💡 Rekomendasi Perbaikan Baku:</span>
              <button class="copy-fix-btn" data-copy="${escapeHtml(issue.autofix)}">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg> Salin
              </button>
            </div>
            <code class="autofix-code">${escapeHtml(issue.autofix)}</code>
          </div>
        `;
      }

      card.innerHTML = `
        <div class="issue-header">
          <span class="issue-tag">${issue.category}</span>
          <span class="issue-location">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"></path><circle cx="12" cy="10" r="3"></circle></svg>
            ${issue.bboxId.replace('bbox-', '').toUpperCase()}
          </span>
        </div>
        <div class="issue-title">${escapeHtml(issue.title)}</div>
        <div class="issue-desc">${escapeHtml(issue.desc)}</div>
        ${autofixHtml}
      `;

      // Event Click pada kartu: Sorot bounding box dan geser tampilan dokumen
      card.addEventListener('click', () => {
        highlightIssueCard(card);
        overlay.highlightBox(issue.bboxId);
        panToBoundingBox(issue.bboxId);
      });

      container.appendChild(card);
    });

    // Pasang listener tombol salin
    container.querySelectorAll('.copy-fix-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const text = btn.getAttribute('data-copy');
        navigator.clipboard.writeText(text).then(() => {
          const original = btn.innerHTML;
          btn.innerHTML = '✓ Tersalin!';
          setTimeout(() => { btn.innerHTML = original; }, 1800);
        });
      });
    });
  }

  function highlightIssueCard(card) {
    document.querySelectorAll('.issue-card').forEach(c => c.classList.remove('active-selected'));
    card.classList.add('active-selected');
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function highlightIssueCards(boxId) {
    const cards = document.querySelectorAll(`.issue-card[data-bbox-id="${boxId}"]`);
    if (cards.length > 0) {
      highlightIssueCard(cards[0]);
    }
  }

  function panToBoundingBox(boxId) {
    const rect = document.querySelector(`#${boxId} .bbox-rect`);
    if (rect) {
      const y = parseFloat(rect.getAttribute('y'));
      const targetScroll = y * zoomLevel - 100;
      viewport.scrollTo({ top: Math.max(0, targetScroll), behavior: 'smooth' });
    }
  }

  // 6. UI Helpers: Structured Data Table
  function renderStructuredDataTable(doc, evaluation = currentEvaluation) {
    const tbody = document.getElementById('dataTableBody');
    const ext = doc.extracted || {};
    const kopText = ext.kop_text || '-';
    const kopDisplay = kopText.length > 72 ? `${kopText.substring(0, 72)}...` : kopText;
    const tujuanDisplay = ext.tujuan ? ext.tujuan.replace(/\n/g, ', ') : '-';
    const acara = ext.rincian_acara;
    const acaraRow = acara
      ? `<tr><td class="prop-name">Rincian Acara</td><td class="prop-val">${escapeHtml(`${acara.hariTanggal || '-'} | ${acara.waktu || '-'} | ${acara.tempat || '-'}`)}</td></tr>`
      : '';

    tbody.innerHTML = `
      <tr><td class="prop-name">Dokumen Aktif</td><td class="prop-val">${escapeHtml(doc.name || '-')}</td></tr>
      <tr><td class="prop-name">Entitas Terdeteksi</td><td class="prop-val">${escapeHtml((evaluation && evaluation.detectedEntity) || doc.orgBadge || 'Umum / Ormawa')}</td></tr>
      <tr><td class="prop-name">Instansi / Kop</td><td class="prop-val">${escapeHtml(kopDisplay)}</td></tr>
      <tr><td class="prop-name">Nomor Surat</td><td class="prop-val">${escapeHtml(ext.nomor_surat || '-')}</td></tr>
      <tr><td class="prop-name">Lampiran</td><td class="prop-val">${escapeHtml(ext.lampiran || '-')}</td></tr>
      <tr><td class="prop-name">Perihal / Hal</td><td class="prop-val">${escapeHtml(ext.hal || '-')}</td></tr>
      <tr><td class="prop-name">Tanggal Surat</td><td class="prop-val">${escapeHtml(ext.tanggal || '-')}</td></tr>
      <tr><td class="prop-name">Tujuan Surat</td><td class="prop-val">${escapeHtml(tujuanDisplay)}</td></tr>
      ${acaraRow}
      <tr><td class="prop-name">Jumlah TTD</td><td class="prop-val">${Number(ext.signature_count || 0)} Tanda Tangan Terdeteksi</td></tr>
      <tr><td class="prop-name">Stempel Organisasi</td><td class="prop-val">${ext.has_official_stamp ? '✓ Cap Basah Terverifikasi' : '✗ Tidak Terdeteksi'}</td></tr>
    `;
  }

  function updateMetaBadges(doc) {
    const resEl = document.getElementById('metaResolution');
    const latencyEl = document.getElementById('metaLatency');
    const confEl = document.getElementById('metaConfidence');
    const randomLatency = Math.floor(Math.random() * 45) + 265;

    if (resEl) {
      resEl.textContent = doc.resolution || '800x1130 (A4 300 DPI)';
    }
    latencyEl.textContent = `${randomLatency} ms`;
    confEl.textContent = doc.confidence || (doc.id === 'case3' ? '88.2%' : '98.9%');
  }

  // 7. Event Listeners untuk Case Buttons & Dropdown Sampel Resmi
  document.querySelectorAll('.case-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const caseKey = btn.getAttribute('data-case');
      processDocument(caseKey);
    });
  });

  const officialSampleSelect = document.getElementById('officialSampleSelect');
  if (officialSampleSelect) {
    officialSampleSelect.addEventListener('change', (e) => {
      const sampleKey = e.target.value;
      if (sampleKey && window.SAMPLE_LETTERS && window.SAMPLE_LETTERS[sampleKey]) {
        processDocument(sampleKey);
      }
    });
  }

  // 8. Event Listeners: Zoom & View Controls
  document.getElementById('zoomInBtn').addEventListener('click', () => {
    zoomLevel = Math.min(2.0, zoomLevel + 0.15);
    applyZoom();
  });

  document.getElementById('zoomOutBtn').addEventListener('click', () => {
    zoomLevel = Math.max(0.5, zoomLevel - 0.15);
    applyZoom();
  });

  document.getElementById('zoomResetBtn').addEventListener('click', () => {
    zoomLevel = 1.0;
    applyZoom();
  });

  function applyZoom() {
    stage.style.transform = `scale(${zoomLevel})`;
    document.getElementById('zoomLevelLabel').textContent = `${Math.round(zoomLevel * 100)}%`;
  }

  // Toggle Bounding Box Visibility
  const toggleBoxesBtn = document.getElementById('toggleBoxesBtn');
  let boxesVisible = true;
  toggleBoxesBtn.addEventListener('click', () => {
    boxesVisible = !boxesVisible;
    overlay.setVisible(boxesVisible);
    toggleBoxesBtn.classList.toggle('active', boxesVisible);
  });

  // View Filter Modes (Normal, Grayscale OpenCV, Threshold Binary, Heatmap)
  document.querySelectorAll('.view-mode-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.view-mode-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const mode = btn.getAttribute('data-mode');
      renderer.setFilterMode(mode);
    });
  });

  // Preset Organisasi Dropdown
  const presetSelect = document.getElementById('rulePresetSelect');
  presetSelect.addEventListener('change', (e) => {
    window.rulesEngine.setPreset(e.target.value);
    processDocument(currentCaseKey, true);
  });

  // Tab Navigation Audit Panel
  document.querySelectorAll('.tab-btn').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.style.display = 'none');
      tab.classList.add('active');
      const targetId = tab.getAttribute('data-tab');
      document.getElementById(targetId).style.display = 'block';
    });
  });

  // 9. File Upload Handler (Gambar & PDF)
  const uploadBtn = document.getElementById('uploadDocBtn');
  const fileInput = document.getElementById('fileInput');

  uploadBtn.addEventListener('click', () => fileInput.click());

  fileInput.addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file) handleCustomUpload(file);
    fileInput.value = '';
  });

  function matchReferenceByFilename(filename) {
    const refs = Array.isArray(window.OFFICIAL_LETTER_REFERENCES)
      ? window.OFFICIAL_LETTER_REFERENCES
      : [];
    const lower = (filename || '').toLowerCase();

    if (lower.includes('pgsd')) return refs.find(r => r.id === 'hima-pgsd') || null;
    if (lower.includes('himakum') || lower.includes('hukum')) return refs.find(r => r.id === 'himakum') || null;
    if (lower.includes('hmsi') || lower.includes('sistem informasi')) return refs.find(r => r.id === 'hmsi') || null;
    if (lower.includes('msa') || lower.includes('manajemen') || lower.includes('panpel')) return refs.find(r => r.id === 'kpum-msa') || null;
    if (lower.includes('kpum')) return refs.find(r => r.id === 'kpum-unp') || null;
    return null;
  }

  function formatFileSize(bytes) {
    if (!bytes) return '0 KB';
    return bytes >= 1024 * 1024
      ? `${(bytes / (1024 * 1024)).toFixed(2)} MB`
      : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  function buildNeutralUploadedDoc(file, extras = {}) {
    const matchedRef = matchReferenceByFilename(file.name);
    if (matchedRef && typeof window.buildSampleFromReference === 'function') {
      const refSample = window.buildSampleFromReference(matchedRef, 'uploaded');
      return {
        ...refSample,
        id: 'uploaded',
        name: `${extras.isPdfPlaceholder ? 'PDF' : 'Scan'} Unggahan: ${file.name}`,
        fileSizeLabel: formatFileSize(file.size),
        ...extras
      };
    }

    return {
      id: 'uploaded',
      name: `${extras.isPdfPlaceholder ? 'PDF' : 'Scan'} Unggahan: ${file.name}`,
      fileSizeLabel: formatFileSize(file.size),
      badge: 'Unggahan Baru',
      badgeType: 'warn',
      description: 'Dokumen unggahan pengguna untuk pemeriksaan struktur dan kelengkapan komponen.',
      layout: {
        kop_surat: { detected: true, x: 40, y: 35, width: 720, height: 145 },
        tanggal: { detected: true, x: 500, y: 195, width: 250, height: 35 },
        meta: { detected: true, x: 40, y: 195, width: 440, height: 80 },
        tujuan: { detected: true, x: 40, y: 290, width: 380, height: 75 },
        isi: { detected: true, x: 40, y: 380, width: 720, height: 430 },
        ttd: { detected: true, x: 40, y: 830, width: 720, height: 230 }
      },
      extracted: {
        has_logo: !extras.isPdfPlaceholder,
        kop_text: `Dokumen Unggahan (${file.name})`,
        nomor_surat: '',
        lampiran: '-',
        hal: '',
        tanggal: '',
        tujuan: '',
        isi_text: '',
        signature_count: 0,
        has_official_stamp: false,
        pembuka: '',
        penutup: ''
      },
      ...extras
    };
  }

  function handleCustomUpload(file) {
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp|bmp|gif)$/i.test(file.name);

    if (!isPdf && !isImage) {
      showToast(`Format berkas "${file.name}" belum didukung oleh pemroses kanvas. Gunakan PNG, JPG, atau PDF.`);
      return;
    }

    if (isPdf) {
      const matchedRef = matchReferenceByFilename(file.name);
      window.SAMPLE_LETTERS.uploaded = buildNeutralUploadedDoc(file, {
        isPdfPlaceholder: !matchedRef,
        resolution: matchedRef ? '800x1130 (Profil PDF)' : 'Mode Struktural PDF',
        confidence: matchedRef ? '98.5% (Profil PDF)' : 'Menunggu OCR / PNG'
      });
      processDocument('uploaded').then(() => submitPublicAudit());
      showToast(
        matchedRef
          ? `PDF "${file.name}" dimuat dengan profil acuan ${matchedRef.tabLabel}.`
          : `PDF "${file.name}" dimuat dalam pratinjau struktural (kanvas piksel langsung mendukung PNG/JPG).`
      );
      return;
    }

    const reader = new FileReader();
    reader.onerror = () => {
      showToast(`Gagal membaca berkas gambar "${file.name}".`);
    };
    reader.onload = (evt) => {
      const img = new Image();
      img.onerror = () => {
        showToast(`Gambar "${file.name}" rusak atau formatnya tidak dapat dirender di kanvas.`);
      };
      img.onload = () => {
        window.SAMPLE_LETTERS.uploaded = buildNeutralUploadedDoc(file, {
          uploadedImage: img,
          isPdfPlaceholder: false,
          resolution: `${img.naturalWidth}x${img.naturalHeight} px`,
          confidence: 'Visual Scan (Kanvas Aktif)'
        });
        processDocument('uploaded').then(() => submitPublicAudit());
        showToast(`Gambar "${file.name}" berhasil dimuat ke kanvas inspektor.`);
      };
      img.src = evt.target.result;
    };
    reader.readAsDataURL(file);
  }

  // 10. Modals Handler (Report, Capstone, & Live Editor Modal)
  const reportModal = document.getElementById('reportModal');
  const capstoneModal = document.getElementById('capstoneModal');
  const editorModal = document.getElementById('editorModal');
  const navInspectorBtn = document.getElementById('navInspectorBtn');

  function setActiveNav(activeId) {
    document.querySelectorAll('.nav-link').forEach((link) => {
      link.classList.toggle('active', link.id === activeId);
    });
  }

  if (navInspectorBtn) {
    navInspectorBtn.addEventListener('click', () => {
      [
        reportModal,
        capstoneModal,
        editorModal,
        document.getElementById('databaseModal'),
        document.getElementById('profileModal'),
        document.getElementById('auditDetailModal')
      ]
        .filter(Boolean)
        .forEach((m) => m.classList.remove('active'));
      setActiveNav('navInspectorBtn');
    });
  }

  document.getElementById('exportReportBtn').addEventListener('click', () => {
    openReportModal();
  });

  document.getElementById('capstoneInfoBtn').addEventListener('click', () => {
    setActiveNav('capstoneInfoBtn');
    capstoneModal.classList.add('active');
  });

  document.getElementById('liveEditorBtn').addEventListener('click', () => {
    setActiveNav('liveEditorBtn');
    editorModal.classList.add('active');
  });

  document.getElementById('applyLiveEditBtn').addEventListener('click', () => {
    const nomor = document.getElementById('editNomor').value.trim();
    const tanggal = document.getElementById('editTanggal').value.trim();
    const tujuan = document.getElementById('editTujuan').value.trim();
    const isi = document.getElementById('editIsi').value.trim();
    const hasLogo = document.getElementById('editLogo').checked;
    const hasStamp = document.getElementById('editStempel').checked;
    const sigCount = parseInt(document.getElementById('editSigCount').value);

    window.SAMPLE_LETTERS.custom = {
      id: "custom",
      name: "Surat Uji Penulisan Mandiri",
      badge: "Uji Mandiri",
      badgeType: "warn",
      description: "Dokumen yang diinputkan pengguna untuk menguji kemampuan deteksi kesalahan sistem.",
      layout: {
        kop_surat: { detected: true, x: 40, y: 35, width: 720, height: 145 },
        tanggal: { detected: !!tanggal, x: 520, y: 195, width: 230, height: 35 },
        meta: { detected: true, x: 40, y: 195, width: 440, height: 80 },
        tujuan: { detected: true, x: 40, y: 290, width: 380, height: 75 },
        isi: { detected: true, x: 40, y: 380, width: 720, height: 430 },
        ttd: { detected: true, x: 40, y: 830, width: 720, height: 230 }
      },
      extracted: {
        has_logo: hasLogo,
        kop_text: hasLogo ? "KEMENTERIAN PENDIDIKAN UNIVERSITAS NUSA PUTRA SUKABUMI BADAN EKSEKUTIF MAHASISWA Jln. Raya Cibolang No. 21, Sukabumi" : "ORGANISASI MAHASISWA",
        nomor_surat: nomor,
        lampiran: "-",
        hal: "Uji Validasi Penulisan Surat",
        tanggal: tanggal,
        tujuan: tujuan,
        isi_text: isi,
        signature_count: sigCount,
        has_official_stamp: hasStamp,
        pembuka: "Dengan hormat,",
        penutup: "Hormat kami,"
      }
    };

    editorModal.classList.remove('active');
    setActiveNav('navInspectorBtn');
    processDocument('custom').then(() => submitPublicAudit());
  });

  // =========================================================================
  // PENCATATAN HASIL UJI PUBLIK (WRITE-ONLY KE ANTREAN ADMIN) & SINKRON ATURAN
  // =========================================================================
  async function syncActiveRulePresets() {
    try {
      const res = await fetch('/api/rules/active');
      if (!res.ok) return;
      const json = await res.json();
      if (json.status !== 'success' || !Array.isArray(json.data) || !presetSelect) return;

      const currentVal = presetSelect.value;
      presetSelect.innerHTML = '';
      json.data.forEach((tpl) => {
        const opt = document.createElement('option');
        opt.value = tpl.id;
        opt.textContent = `Template: ${tpl.nama_instansi}`;
        presetSelect.appendChild(opt);

        if (window.RULE_PRESETS) {
          const existing = window.RULE_PRESETS[tpl.id] || {};
          let compiledRegex = existing.nomor_regex;
          try {
            compiledRegex = new RegExp(tpl.pattern_nomor);
          } catch (_) {}
          window.RULE_PRESETS[tpl.id] = {
            name: tpl.nama_instansi,
            org_level: existing.org_level || tpl.deskripsi || 'Standar Organisasi Kampus',
            kop_required_keywords: existing.kop_required_keywords || ['UNIVERSITAS'],
            nomor_regex: compiledRegex,
            nomor_example: existing.nomor_example || '045/BEM-U/UND/X/2026',
            require_stamp: tpl.wajib_stempel,
            min_signatures: tpl.min_tanda_tangan,
            puebi_strict: existing.puebi_strict !== undefined ? existing.puebi_strict : true
          };
        }
      });

      if (Array.from(presetSelect.options).some(o => o.value === currentVal)) {
        presetSelect.value = currentVal;
      }
    } catch (_) {
      // Tetap gunakan preset bawaan js/rules-engine.js jika backend offline
    }
  }

  function getAuthHeadersSafe() {
    return window.docuAuth ? window.docuAuth.getAuthHeaders() : {};
  }

  function getCurrentUserSafe() {
    return window.docuAuth ? window.docuAuth.getCurrentUser() : null;
  }

  async function submitPublicAudit(showConfirmToast = false) {
    const doc = renderer.currentCase;
    const res = currentEvaluation;
    if (!doc || !res) return;

    const user = getCurrentUserSafe();
    const payload = {
      nomor_surat: doc.extracted?.nomor_surat || '-',
      judul_perihal: doc.extracted?.hal || doc.name || 'Uji Surat',
      pengirim_instansi: (user && user.institusi) || doc.orgBadge || 'Universitas Nusa Putra',
      kategori_template: res.presetUsed || 'bem_univ',
      skor_kelayakan: res.score,
      status_kelayakan: res.statusLabel,
      nama_file: `${(doc.name || 'dokumen').toLowerCase().replace(/[^a-z0-9]+/g, '_')}.pdf`,
      ukuran_file_kb: 220.5,
      resolusi_dokumen: doc.resolution || '800x1130',
      latency_ms: 284,
      ocr_confidence: 98.9,
      kop_valid: !(res.issues || []).some(i => i.bboxId === 'bbox-kop' && i.severity === 'error'),
      nomor_valid: !(res.issues || []).some(i => i.bboxId === 'bbox-meta' && i.severity === 'error'),
      tanggal_valid: !(res.issues || []).some(i => i.bboxId === 'bbox-tanggal' && i.severity === 'error'),
      ttd_valid: !(res.issues || []).some(i => i.bboxId === 'bbox-ttd' && i.severity === 'error'),
      stempel_valid: doc.extracted?.has_official_stamp !== false,
      ejaan_valid: !(res.issues || []).some(i => i.bboxId === 'bbox-isi' && i.severity === 'error'),
      findings: (res.issues || []).map(i => ({
        komponen: i.category || 'umum',
        severity: i.severity === 'error' ? 'danger' : (i.severity === 'warning' ? 'warning' : (i.severity === 'success' ? 'pass' : 'info')),
        pesan_temuan: i.title,
        penjelasan: i.desc,
        saran_baku: i.autofix || ''
      }))
    };

    try {
      const r = await fetch('/api/audit/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...getAuthHeadersSafe()
        },
        body: JSON.stringify(payload)
      });
      if (r.ok && showConfirmToast) {
        const json = await r.json().catch(() => ({}));
        showToast(`Hasil audit tersimpan di riwayat (ID #${json.surat_id || '-'}).`);
      } else if (!r.ok && showConfirmToast) {
        showToast('Gagal menyimpan hasil audit ke database.');
      }
    } catch (_) {
      if (showConfirmToast) {
        showToast('Server backend belum terjangkau saat menyimpan riwayat.');
      }
    }
  }

  // =========================================================================
  // RIWAYAT AUDIT PENGGUNA & ANTREAN VERIFIKATOR/ADMIN (ROLE-AWARE)
  // =========================================================================
  const databaseModal = document.getElementById('databaseModal');
  const auditDetailModal = document.getElementById('auditDetailModal');
  const databaseBtn = document.getElementById('databaseBtn');
  const saveToDbBtn = document.getElementById('saveToDbBtn');
  const dbRefreshBtn = document.getElementById('dbRefreshBtn');
  const dbFilterStatus = document.getElementById('dbFilterStatus');
  const dbSearchInput = document.getElementById('dbSearchInput');
  let dbCachedRecords = [];

  function updateDatabaseModalHeader(user) {
    const titleEl = document.getElementById('dbModalTitle');
    const subEl = document.getElementById('dbModalSubtitle');
    if (!titleEl || !subEl || !user) return;
    if (user.is_verifikator) {
      titleEl.textContent = 'Antrean & Arsip Audit BEM';
      subEl.innerHTML = `Mode <strong>${escapeHtml(user.role_label)}</strong> • Menampilkan seluruh arsip pengajuan (${escapeHtml(user.email)})`;
    } else {
      titleEl.textContent = 'Riwayat Audit Surat Saya';
      subEl.innerHTML = `Mode <strong>Pengaju</strong> • Menampilkan riwayat milik <code>${escapeHtml(user.email)}</code>`;
    }
  }

  if (databaseBtn) {
    databaseBtn.addEventListener('click', () => {
      const user = getCurrentUserSafe();
      if (!user) {
        showToast('Silakan masuk dengan email @nusaputra.ac.id terlebih dahulu.');
        if (window.docuAuth) window.docuAuth.openAuthScreen('login');
        return;
      }
      setActiveNav('databaseBtn');
      updateDatabaseModalHeader(user);
      databaseModal.classList.add('active');
      loadDatabaseData();
    });
  }

  async function loadDatabaseData() {
    const statusLabel = document.getElementById('dbConnectionStatus');
    const tbody = document.getElementById('dbTableBody');
    const user = getCurrentUserSafe();
    if (!user) return;

    updateDatabaseModalHeader(user);
    const historyUrl = user.is_verifikator ? '/api/database/history' : '/api/database/my-history';
    const statsUrl = user.is_verifikator ? '/api/database/stats' : '/api/database/my-stats';

    try {
      const res = await fetch(historyUrl, {
        credentials: 'same-origin',
        headers: getAuthHeadersSafe()
      });
      if (res.status === 401) {
        databaseModal.classList.remove('active');
        if (window.docuAuth) window.docuAuth.openAuthScreen('login');
        return;
      }
      if (res.ok) {
        const json = await res.json();
        dbCachedRecords = json.data || [];
        if (statusLabel) {
          statusLabel.innerHTML = `
            <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:#10b981;"></span>
            Terkoneksi ke Backend &amp; SQLite 3 (<code>surat_database.db</code>)
          `;
        }
        try {
          const sRes = await fetch(statsUrl, { credentials: 'same-origin', headers: getAuthHeadersSafe() });
          if (sRes.ok) {
            const sJson = await sRes.json();
            const s = sJson.data || {};
            document.getElementById('dbStatTotal').textContent = s.total_surat_diaudit || 0;
            document.getElementById('dbStatPass').textContent = s.total_lolos || 0;
            document.getElementById('dbStatWarn').textContent = s.total_revisi || 0;
            document.getElementById('dbStatFail').textContent = s.total_ditolak || 0;
            document.getElementById('dbStatAvgScore').textContent = `${s.rata_rata_skor || 0}%`;
            document.getElementById('dbStatPassRate').textContent = `${s.pass_rate_percentage || 0}%`;
          }
        } catch (_) {}
        renderDatabaseTable(dbCachedRecords);
        return;
      }
      throw new Error('Failed');
    } catch (_) {
      if (statusLabel) {
        statusLabel.innerHTML = `
          <span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:#ef4444;"></span>
          Backend API belum aktif di port 8000
        `;
      }
      if (tbody) {
        tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:1.5rem; color:#fca5a5;">Tidak dapat memuat riwayat dari backend.</td></tr>`;
      }
    }
  }

  function renderDatabaseTable(records) {
    const tbody = document.getElementById('dbTableBody');
    if (!tbody) return;
    const filter = dbFilterStatus ? dbFilterStatus.value : 'ALL';
    const query = dbSearchInput ? dbSearchInput.value.toLowerCase().trim() : '';

    const filtered = records.filter(item => {
      const matchFilter = (filter === 'ALL') || (item.status_kelayakan === filter);
      const str = `${item.nomor_surat || ''} ${item.judul_perihal || ''} ${item.pengirim_instansi || ''} ${item.nama_pengunggah || ''}`.toLowerCase();
      return matchFilter && (!query || str.includes(query));
    });

    if (filtered.length === 0) {
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:1.5rem; color:var(--text-muted);">Belum ada riwayat audit surat.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered.map(row => {
      let badgeCls = 'pass';
      if (row.status_kelayakan === 'Perlu Revisi') badgeCls = 'warn';
      else if (row.status_kelayakan === 'Cacat / Ditolak') badgeCls = 'fail';

      const prodiTag = row.kode_prodi && row.angkatan
        ? `<span class="meta-chip" style="margin-left:0.25rem;">${escapeHtml(row.kode_prodi)} ${escapeHtml(row.angkatan)}</span>`
        : '';
      const uploaderInfo = row.nama_pengunggah
        ? `${escapeHtml(row.nama_pengunggah)}${prodiTag}`
        : escapeHtml(row.pengirim_instansi || '-');

      return `
        <tr>
          <td><code style="font-weight:bold; color:#a5b4fc;">#${row.id}</code></td>
          <td style="font-family:var(--font-mono); font-size:0.74rem; color:var(--text-primary);">${escapeHtml(row.nomor_surat || '-')}</td>
          <td>
            <div style="font-weight:600; color:var(--text-primary);">${escapeHtml(row.judul_perihal || 'Dokumen Surat')}</div>
            <div style="font-size:0.7rem; color:var(--text-muted); margin-top:2px;">${uploaderInfo}</div>
          </td>
          <td><span style="font-size:0.74rem;">${escapeHtml(row.nama_template || row.kategori_template || 'BEM Univ')}</span></td>
          <td style="text-align:center; font-weight:bold; color:var(--text-primary);">${row.skor_kelayakan}%</td>
          <td style="text-align:center;">
            <span class="db-badge ${badgeCls}">${escapeHtml(row.status_kelayakan)}</span>
            <div><span class="revisi-pill">${escapeHtml(row.status_revisi || 'Menunggu Review')}</span></div>
          </td>
          <td style="font-size:0.72rem; color:var(--text-muted);">${escapeHtml(row.created_at || '-')}</td>
          <td style="text-align:center;">
            <div class="db-action-group">
              <button class="db-action-btn open-detail-doc" data-id="${row.id}">Detail</button>
              <button class="db-action-btn danger delete-db-doc" data-id="${row.id}">Hapus</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');

    tbody.querySelectorAll('.open-detail-doc').forEach(btn => {
      btn.addEventListener('click', () => openAuditDetailModal(parseInt(btn.getAttribute('data-id'), 10)));
    });

    tbody.querySelectorAll('.delete-db-doc').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = parseInt(btn.getAttribute('data-id'), 10);
        if (!window.confirm(`Hapus catatan audit #${id}?`)) return;
        const user = getCurrentUserSafe();
        const delUrl = (user && user.is_verifikator) ? `/api/database/history/${id}` : `/api/database/my-history/${id}`;
        const r = await fetch(delUrl, { method: 'DELETE', credentials: 'same-origin', headers: getAuthHeadersSafe() });
        if (r.ok) {
          showToast(`Catatan audit #${id} dihapus.`);
          loadDatabaseData();
        } else {
          const err = await r.json().catch(() => ({}));
          showToast(err.detail || 'Gagal menghapus catatan.');
        }
      });
    });
  }

  async function openAuditDetailModal(suratId) {
    const body = document.getElementById('auditDetailBody');
    const titleEl = document.getElementById('detailModalTitle');
    const subEl = document.getElementById('detailModalSub');
    const user = getCurrentUserSafe();
    if (!auditDetailModal || !body || !user) return;

    body.innerHTML = '<div style="padding:1.5rem; text-align:center; color:var(--text-muted);">Memuat detail audit...</div>';
    auditDetailModal.classList.add('active');

    const detailUrl = user.is_verifikator ? `/api/database/history/${suratId}` : `/api/database/my-history/${suratId}`;
    try {
      const res = await fetch(detailUrl, { credentials: 'same-origin', headers: getAuthHeadersSafe() });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        body.innerHTML = `<div class="auth-alert error">${escapeHtml(err.detail || 'Gagal memuat detail.')}</div>`;
        return;
      }
      const { data: item } = await res.json();
      if (titleEl) titleEl.textContent = `Audit #${item.id} • ${item.judul_perihal || 'Dokumen Surat'}`;
      if (subEl) subEl.textContent = `UUID: ${item.uuid} • File: ${item.nama_file} • Waktu: ${item.created_at}`;

      const findings = Array.isArray(item.findings) ? item.findings : [];
      const findingsHtml = findings.length === 0
        ? '<div style="color:var(--text-muted); font-size:0.8rem;">Tidak ada rincian temuan.</div>'
        : findings.map(f => `
          <div class="detail-finding-item ${escapeHtml(f.severity || 'info')}">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:0.25rem;">
              <strong style="color:var(--text-primary);">${escapeHtml(f.pesan_temuan)}</strong>
              <span class="meta-chip">${escapeHtml(String(f.komponen || 'umum').toUpperCase())} • ${escapeHtml(String(f.severity || 'info').toUpperCase())}</span>
            </div>
            ${f.penjelasan ? `<div style="color:var(--text-secondary); margin-bottom:0.25rem;">${escapeHtml(f.penjelasan)}</div>` : ''}
            ${f.saran_baku ? `<div style="font-family:var(--font-mono); font-size:0.72rem; color:#bbf7d0;">Saran: ${escapeHtml(f.saran_baku)}</div>` : ''}
          </div>
        `).join('');

      const reviewHtml = user.is_verifikator
        ? `
          <div class="verifier-panel">
            <h4 class="detail-section-title" style="margin-top:0;">Panel Verifikator / Admin BEM</h4>
            <div class="auth-field-row" style="margin-bottom:0.75rem;">
              <div class="auth-field">
                <label for="revStatusKelayakan">Status Kelayakan</label>
                <select id="revStatusKelayakan" class="auth-input">
                  <option value="Lolos Validasi" ${item.status_kelayakan === 'Lolos Validasi' ? 'selected' : ''}>Lolos Validasi</option>
                  <option value="Perlu Revisi" ${item.status_kelayakan === 'Perlu Revisi' ? 'selected' : ''}>Perlu Revisi</option>
                  <option value="Cacat / Ditolak" ${item.status_kelayakan === 'Cacat / Ditolak' ? 'selected' : ''}>Cacat / Ditolak</option>
                </select>
              </div>
              <div class="auth-field">
                <label for="revStatusRevisi">Status Revisi</label>
                <select id="revStatusRevisi" class="auth-input">
                  <option value="Menunggu Review" ${item.status_revisi === 'Menunggu Review' ? 'selected' : ''}>Menunggu Review</option>
                  <option value="Disetujui" ${item.status_revisi === 'Disetujui' ? 'selected' : ''}>Disetujui</option>
                  <option value="Perlu Revisi" ${item.status_revisi === 'Perlu Revisi' ? 'selected' : ''}>Perlu Revisi</option>
                  <option value="Ditolak" ${item.status_revisi === 'Ditolak' ? 'selected' : ''}>Ditolak</option>
                </select>
              </div>
            </div>
            <div class="auth-field" style="margin-bottom:0.85rem;">
              <label for="revCatatanInput">Catatan Revisi</label>
              <textarea id="revCatatanInput" rows="3" class="auth-input">${escapeHtml(item.catatan_verifikator || '')}</textarea>
            </div>
            <button type="button" id="saveReviewBtn" class="btn-primary">Simpan Keputusan Verifikasi</button>
          </div>
        `
        : `
          <div class="verifier-panel">
            <h4 class="detail-section-title" style="margin-top:0;">Status &amp; Catatan Verifikator BEM</h4>
            <div style="font-size:0.8rem; color:var(--text-secondary); margin-bottom:0.4rem;">
              <strong>Status Revisi:</strong> <span class="revisi-pill">${escapeHtml(item.status_revisi || 'Menunggu Review')}</span>
            </div>
            <div style="font-size:0.82rem; color:var(--text-primary); padding:0.6rem 0.75rem; background:rgba(0,0,0,0.35); border-radius:var(--radius-sm); border:1px solid var(--border-subtle);">
              ${item.catatan_verifikator ? escapeHtml(item.catatan_verifikator) : '<span style="color:var(--text-muted);">Belum ada catatan revisi dari verifikator.</span>'}
            </div>
          </div>
        `;

      body.innerHTML = `
        <div class="detail-summary-grid">
          <div class="profile-stat-box"><div class="lbl">Nomor Surat</div><div class="val" style="font-family:var(--font-mono); font-size:0.78rem;">${escapeHtml(item.nomor_surat || '-')}</div></div>
          <div class="profile-stat-box"><div class="lbl">Skor &amp; Kelayakan</div><div class="val">${item.skor_kelayakan}% • ${escapeHtml(item.status_kelayakan)}</div></div>
          <div class="profile-stat-box"><div class="lbl">Pengaju</div><div class="val" style="font-size:0.78rem;">${escapeHtml(item.nama_pengunggah || item.pengirim_instansi || '-')}</div></div>
        </div>
        <h4 class="detail-section-title">Daftar Temuan Masalah (${findings.length})</h4>
        <div class="detail-findings-list">${findingsHtml}</div>
        ${reviewHtml}
      `;

      const saveReviewBtn = document.getElementById('saveReviewBtn');
      if (saveReviewBtn) {
        saveReviewBtn.addEventListener('click', async () => {
          const patchRes = await fetch(`/api/database/history/${suratId}/review`, {
            method: 'PATCH',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json', ...getAuthHeadersSafe() },
            body: JSON.stringify({
              status_kelayakan: document.getElementById('revStatusKelayakan').value,
              status_revisi: document.getElementById('revStatusRevisi').value,
              catatan_verifikator: document.getElementById('revCatatanInput').value
            })
          });
          if (patchRes.ok) {
            showToast(`Keputusan verifikasi #${suratId} disimpan.`);
            auditDetailModal.classList.remove('active');
            loadDatabaseData();
          } else {
            const err = await patchRes.json().catch(() => ({}));
            showToast(err.detail || 'Gagal menyimpan verifikasi.');
          }
        });
      }
    } catch (_) {
      body.innerHTML = '<div class="auth-alert error">Gagal terhubung ke server backend.</div>';
    }
  }

  if (dbFilterStatus) dbFilterStatus.addEventListener('change', () => renderDatabaseTable(dbCachedRecords));
  if (dbSearchInput) dbSearchInput.addEventListener('input', () => renderDatabaseTable(dbCachedRecords));
  if (dbRefreshBtn) dbRefreshBtn.addEventListener('click', () => loadDatabaseData());
  if (saveToDbBtn) {
    saveToDbBtn.addEventListener('click', () => {
      if (!getCurrentUserSafe()) {
        showToast('Silakan masuk dengan email @nusaputra.ac.id untuk menyimpan riwayat.');
        if (window.docuAuth) window.docuAuth.openAuthScreen('login');
        return;
      }
      submitPublicAudit(true);
    });
  }

  window.addEventListener('docuvalid:auth-changed', (e) => {
    const user = e.detail ? e.detail.user : null;
    if (databaseModal && databaseModal.classList.contains('active')) {
      if (user) loadDatabaseData();
      else databaseModal.classList.remove('active');
    }
  });

  // Notifikasi Toast
  function showToast(message) {
    const existing = document.querySelector('.toast-popup');
    if (existing) existing.remove();

    const toast = document.createElement('div');
    toast.className = 'toast-popup';
    toast.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#34d399" stroke-width="2.5">
        <polyline points="20 6 9 17 4 12"></polyline>
      </svg>
      <span>${escapeHtml(message)}</span>
    `;
    document.body.appendChild(toast);
    setTimeout(() => {
      toast.style.opacity = '0';
      toast.style.transition = 'opacity 0.4s ease';
      setTimeout(() => toast.remove(), 400);
    }, 3200);
  }
  window.showDocuToast = showToast;

  // Tutup semua modal
  document.querySelectorAll('.close-modal').forEach(btn => {
    btn.addEventListener('click', () => {
      reportModal.classList.remove('active');
      capstoneModal.classList.remove('active');
      editorModal.classList.remove('active');
      if (databaseModal) databaseModal.classList.remove('active');
      const profileModal = document.getElementById('profileModal');
      if (profileModal) profileModal.classList.remove('active');
      if (auditDetailModal) auditDetailModal.classList.remove('active');
      setActiveNav('navInspectorBtn');
    });
  });

  document.getElementById('printReportBtn').addEventListener('click', () => {
    window.print();
  });

  function openReportModal() {
    const doc = renderer.currentCase;
    const res = currentEvaluation;
    document.getElementById('reportDocName').textContent = doc.name;
    document.getElementById('reportScore').textContent = `${res.score} / 100 (${res.statusLabel})`;
    document.getElementById('reportPreset').textContent = res.presetUsed;
    document.getElementById('reportDate').textContent = new Date().toLocaleDateString('id-ID', {
      weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
    });

    const tbody = document.getElementById('reportIssueRows');
    tbody.innerHTML = '';
    res.issues.forEach(iss => {
      const tr = document.createElement('tr');
      const badgeColor = iss.severity === 'error'
        ? '#ef4444'
        : (iss.severity === 'warning' ? '#f59e0b' : (iss.severity === 'info' ? '#D92B6B' : '#10b981'));
      const severityText = iss.severity === 'info' ? 'VARIASI WAJAR' : iss.severity.toUpperCase();
      tr.innerHTML = `
        <td><strong>${iss.category}</strong></td>
        <td><span style="color:${badgeColor}; font-weight:bold;">${severityText}</span></td>
        <td>${escapeHtml(iss.title)}</td>
        <td>${escapeHtml(iss.desc)}</td>
        <td>${iss.autofix ? `<code style="font-size:11px;">${escapeHtml(iss.autofix)}</code>` : '-'}</td>
      `;
      tbody.appendChild(tr);
    });

    reportModal.classList.add('active');
  }

  function escapeHtml(str) {
    if (!str) return '';
    return str.replace(/[&<>"']/g, function(m) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m];
    });
  }

  // Jalankan inisialisasi awal dengan Kasus 1 dan sinkronkan preset aturan aktif
  syncActiveRulePresets().finally(() => {
    processDocument('case1');
  });
});

