/**
 * DOCUVALID-AI | SAMPLE LETTERS GENERATOR
 * Merender dokumen surat A4 realistis beresolusi tinggi ke dalam Canvas 2D
 * Lengkap dengan kop surat, lambang instansi, stempel basah, tanda tangan, dan teks resmi
 */

const SAMPLE_LETTERS = {
  case1: {
    id: "case1",
    name: "Surat Undangan Pelantikan (Format Sempurna)",
    badge: "96% Lolos Baku",
    badgeType: "pass",
    description: "Surat resmi BEM dengan struktur kop, nomor baku, tanggal PUEBI, 2 tanda tangan, dan stempel basah.",
    layout: {
      kop_surat: { detected: true, x: 40, y: 35, width: 720, height: 145 },
      tanggal: { detected: true, x: 500, y: 195, width: 250, height: 35 },
      meta: { detected: true, x: 40, y: 195, width: 440, height: 80 },
      tujuan: { detected: true, x: 40, y: 290, width: 350, height: 75 },
      isi: { detected: true, x: 40, y: 380, width: 720, height: 430 },
      ttd: { detected: true, x: 40, y: 830, width: 720, height: 230 }
    },
    extracted: {
      has_logo: true,
      kop_text: "KEMENTERIAN PENDIDIKAN, KEBUDAYAAN, RISET, DAN TEKNOLOGI UNIVERSITAS NUSA PUTRA SUKABUMI BADAN EKSEKUTIF MAHASISWA Jln. Raya Cibolang No. 21, Sukabumi Email: bem@nusaputra.ac.id",
      nomor_surat: "045/BEM-U/UND/X/2026",
      lampiran: "1 (satu) Berkas",
      hal: "Undangan Rapat Kerja Terbuka",
      tanggal: "Sukabumi, 24 Oktober 2026",
      tujuan: "Yth. Ketua Dewan Perwakilan Mahasiswa\nUniversitas Nusa Putra Sukabumi\ndi Tempat",
      signature_count: 2,
      has_official_stamp: true,
      isi_text: "Sehubungan dengan akan dilaksanakannya agenda kerja rutin Dewan Pengurus Badan Eksekutif Mahasiswa (BEM) periode 2026/2027 guna membahas program pengabdian masyarakat dan sinergi ormawa, melalui surat ini kami bermaksud mengundang Saudara/i untuk dapat hadir pada forum resmi tersebut:",
      pembuka: "Dengan hormat,",
      penutup: "Hormat kami,"
    }
  },

  case2: {
    id: "case2",
    name: "Surat Peminjaman Aula (Format Butuh Revisi)",
    badge: "68% Perlu Revisi",
    badgeType: "warn",
    description: "Nomor surat melewatkan angka Romawi bulan, tanggal disingkat, dan pleonasme 'Kepada Yth'.",
    layout: {
      kop_surat: { detected: true, x: 40, y: 35, width: 720, height: 145 },
      tanggal: { detected: true, x: 520, y: 195, width: 230, height: 35 },
      meta: { detected: true, x: 40, y: 195, width: 440, height: 80 },
      tujuan: { detected: true, x: 40, y: 290, width: 380, height: 75 },
      isi: { detected: true, x: 40, y: 380, width: 720, height: 430 },
      ttd: { detected: true, x: 40, y: 830, width: 720, height: 230 }
    },
    extracted: {
      has_logo: true,
      kop_text: "UNIVERSITAS NUSA PUTRA SUKABUMI FAKULTAS TEKNIK BEM FT Gd. Graha Teknik Lt. 1 Email: bem.ft@nusaputra.ac.id",
      nomor_surat: "021/BEM-FT/PINJAM/2026", // ERROR: Tanpa bulan romawi
      lampiran: "-",
      hal: "Permohonan Peminjaman Aula",
      tanggal: "24 Okt 2026", // WARN: Singkatan, tanpa nama kota
      tujuan: "Kepada Yth. Kepala Bagian Sarana & Prasarana\ndi Sukabumi", // WARN: Pleonasme
      isi_text: "Sehubungan dengan agenda program mahasiswa, kami bermaksud memohon ijin peminjaman aula gedung pertemuan utk kegiatan yang akan di laksanakan dgn susunan jadual terlampir sebagai berikut:",
      signature_count: 2,
      has_official_stamp: true,
      pembuka: "Dengan hormat,",
      penutup: "Hormat kami,"
    }
  },

  case3: {
    id: "case3",
    name: "Surat Permohonan Dana (Kritis / Cacat Format)",
    badge: "42% Ditolak",
    badgeType: "fail",
    description: "Kop surat tanpa logo resmi, tanpa tanggal surat, tanda tangan tunggal, dan TANPA stempel basah.",
    layout: {
      kop_surat: { detected: true, x: 40, y: 35, width: 720, height: 110 },
      tanggal: { detected: false, x: 500, y: 170, width: 250, height: 35 },
      meta: { detected: true, x: 40, y: 170, width: 440, height: 80 },
      tujuan: { detected: true, x: 40, y: 265, width: 350, height: 75 },
      isi: { detected: true, x: 40, y: 360, width: 720, height: 450 },
      ttd: { detected: true, x: 40, y: 830, width: 720, height: 230 }
    },
    extracted: {
      has_logo: false, // ERROR: Tanpa logo
      kop_text: "ORGANISASI MAHASISWA BEM\nSekretariat Kampus Timur",
      nomor_surat: "SURAT-01/DANA/2026", // ERROR: Asal-asalan
      lampiran: "1 Bundel",
      hal: "Pengajuan Sponsor",
      tanggal: "", // ERROR: Kosong
      tujuan: "Yth. Pimpinan PT Cahaya Abadi\ndi Tempat",
      signature_count: 1, // ERROR: Kurang tanda tangan
      has_official_stamp: false, // ERROR: Tanpa stempel
      isi_text: "Proposal permohonan bantuan dana ini kami ajukan sbg bahan pertimbangan sponsorship dan kwitansi rincian jadual kegiatan terlampir:",
      pembuka: "Dengan hormat,",
      penutup: "Hormat saya,"
    }
  }
};

/**
 * Generator Gambar Surat Nyata pada Canvas HTML5
 */
class DocumentRenderer {
  constructor(canvasId) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext('2d');
    this.currentCase = SAMPLE_LETTERS.case1;
    this.filterMode = 'normal'; // 'normal', 'grayscale', 'binary', 'heatmap'

    // Ukuran Kanvas Standar Kertas A4 (800 x 1130 px)
    this.width = 800;
    this.height = 1130;
    this.canvas.width = this.width;
    this.canvas.height = this.height;
  }

  loadCase(caseKey) {
    if (SAMPLE_LETTERS[caseKey]) {
      this.currentCase = SAMPLE_LETTERS[caseKey];
      this.render();
      return this.currentCase;
    }
    return null;
  }

  setFilterMode(mode) {
    this.filterMode = mode;
    this.render();
  }

  render() {
    const ctx = this.ctx;
    const doc = this.currentCase;

    // Bersihkan canvas
    ctx.clearRect(0, 0, this.width, this.height);

    // 1. Kertas A4 (Latar Putih Alami)
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, this.width, this.height);

    // Jika dokumen berasal dari unggahan gambar raster, gambar langsung dengan menjaga rasio
    if (doc.uploadedImage) {
      this.renderUploadedRasterImage(doc.uploadedImage);
    } else if (doc.isPdfPlaceholder) {
      this.renderPdfNoticeSheet(doc);
    } else {
      // Batas Margin Halaman Halus
      ctx.strokeStyle = "#f1f5f9";
      ctx.strokeRect(20, 20, this.width - 40, this.height - 40);

      // 2. RENDER KOP SURAT
      this.renderKop(doc);

      // 3. RENDER NOMOR & TANGGAL
      this.renderMetaAndDate(doc);

      // 4. RENDER TUJUAN
      this.renderRecipient(doc);

      // 5. RENDER ISI SURAT
      this.renderBody(doc);

      // 6. RENDER TANDA TANGAN & STEMPEL
      this.renderSignatures(doc);
    }

    // 7. Jika ada efek Computer Vision Filter aktif
    if (this.filterMode !== 'normal') {
      this.applyFilterEffect(this.filterMode);
    }
  }

  renderUploadedRasterImage(img) {
    const ctx = this.ctx;
    const padding = 24;
    const maxW = this.width - padding * 2;
    const maxH = this.height - padding * 2;
    const scale = Math.min(maxW / (img.naturalWidth || maxW), maxH / (img.naturalHeight || maxH));
    const drawW = Math.round((img.naturalWidth || maxW) * scale);
    const drawH = Math.round((img.naturalHeight || maxH) * scale);
    const offsetX = Math.round((this.width - drawW) / 2);
    const offsetY = Math.round((this.height - drawH) / 2);

    ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
    ctx.strokeStyle = "#e2e8f0";
    ctx.lineWidth = 1;
    ctx.strokeRect(offsetX, offsetY, drawW, drawH);
  }

  renderPdfNoticeSheet(doc) {
    const ctx = this.ctx;
    ctx.strokeStyle = "#cbd5e1";
    ctx.lineWidth = 1.5;
    ctx.strokeRect(24, 24, this.width - 48, this.height - 48);

    ctx.fillStyle = "#280C0E";
    ctx.fillRect(48, 56, this.width - 96, 86);
    ctx.fillStyle = "#FFFFFF";
    ctx.textAlign = "left";
    ctx.font = "bold 18px Arial";
    ctx.fillText("PRATINJAU DOKUMEN PDF (MODE STRUKTURAL)", 72, 95);
    ctx.font = "12px Arial";
    ctx.fillStyle = "#e2e8f0";
    ctx.fillText(`Berkas: ${doc.name} • Ukuran: ${doc.fileSizeLabel || '-'}`, 72, 120);

    ctx.fillStyle = "#0f172a";
    ctx.font = "bold 14px Arial";
    ctx.fillText("Status Pemrosesan Kanvas Browser:", 56, 190);
    ctx.font = "13px Arial";
    ctx.fillStyle = "#334155";
    this.wrapText(
      ctx,
      "Kanvas browser hanya merender file gambar (PNG/JPG/WEBP) secara piksel langsung. Untuk file PDF tanpa layanan ekstraksi server aktif, sistem menampilkan ringkasan struktur dokumen agar audit dan inspeksi tetap dapat ditinjau aman.",
      56,
      218,
      688,
      22
    );

    ctx.strokeStyle = "#cbd5e1";
    ctx.beginPath();
    ctx.moveTo(56, 305);
    ctx.lineTo(744, 305);
    ctx.stroke();

    const ext = doc.extracted || {};
    const rows = [
      ["Instansi / Kop", ext.kop_text || "-"],
      ["Nomor Surat", ext.nomor_surat || "-"],
      ["Lampiran", ext.lampiran || "-"],
      ["Perihal / Hal", ext.hal || "-"],
      ["Tanggal Surat", ext.tanggal || "-"],
      ["Tujuan", (ext.tujuan || "-").replace(/\n/g, " ")],
      ["Jumlah TTD", `${ext.signature_count || 0} pihak`],
      ["Stempel", ext.has_official_stamp ? "Terdeteksi" : "Tidak terdeteksi"]
    ];

    let y = 345;
    rows.forEach(([k, v]) => {
      ctx.fillStyle = "#475569";
      ctx.font = "bold 12px Arial";
      ctx.fillText(k, 56, y);
      ctx.fillStyle = "#0f172a";
      ctx.font = "12px Arial";
      this.wrapText(ctx, `: ${v}`, 210, y, 520, 18);
      y += 42;
    });
  }

  renderKop(doc) {
    const ctx = this.ctx;
    const isCase3 = doc.id === 'case3';
    const kopText = (doc.extracted && doc.extracted.kop_text) || "";

    if (doc.extracted.has_logo) {
      // Gambar Logo BEM / Universitas / Ormawa (Vektor Emblem)
      ctx.save();
      ctx.translate(65, 85);
      
      // Lingkaran luar emas
      ctx.beginPath();
      ctx.arc(0, 0, 36, 0, Math.PI * 2);
      ctx.fillStyle = "#1e3a8a";
      ctx.fill();
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#d97706";
      ctx.stroke();

      // Bintang & Obor Universitas
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      ctx.arc(0, -6, 14, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 8.5px Arial";
      ctx.textAlign = "center";
      ctx.fillText(doc.orgBadge || "ORMAWA", 0, 18);
      ctx.restore();
    }

    // Teks Kop
    ctx.fillStyle = "#0f172a";
    ctx.textAlign = "center";
    const kopCenterX = doc.extracted.has_logo ? 430 : 400;

    if (!isCase3) {
      if (doc.id === 'case1' || doc.id === 'case2') {
        ctx.font = "bold 13px 'Times New Roman', serif";
        ctx.fillText("KEMENTERIAN PENDIDIKAN, KEBUDAYAAN, RISET, DAN TEKNOLOGI", kopCenterX, 55);
        ctx.font = "bold 15px 'Times New Roman', serif";
        ctx.fillText("UNIVERSITAS NUSA PUTRA SUKABUMI", kopCenterX, 76);
        ctx.font = "bold 18px 'Times New Roman', serif";
        ctx.fillText(doc.id === 'case2' ? "BADAN EKSEKUTIF MAHASISWA FAKULTAS TEKNIK" : "BADAN EKSEKUTIF MAHASISWA (BEM-U)", kopCenterX, 100);
      } else {
        ctx.font = "bold 15px 'Times New Roman', serif";
        ctx.fillText(kopText.slice(0, 56).toUpperCase() || "ORGANISASI MAHASISWA", kopCenterX, 66);
        ctx.font = "bold 14px 'Times New Roman', serif";
        ctx.fillText("UNIVERSITAS NUSA PUTRA SUKABUMI", kopCenterX, 90);
        if (doc.extracted.periode) {
          ctx.font = "bold 12px 'Times New Roman', serif";
          ctx.fillText(doc.extracted.periode.toUpperCase(), kopCenterX, 108);
        }
      }

      ctx.font = "normal 10.5px 'Times New Roman', serif";
      ctx.fillStyle = "#334155";
      ctx.fillText("Sekretariat Jl. Raya Cibolang No. 21, Sukabumi Lt. 1 Gedung B • Kode Pos 43152", kopCenterX, 125);
      ctx.fillText("Website: www.nusaputra.ac.id | Dokumen Administrasi Ormawa", kopCenterX, 140);

      // Garis Ganda Pembatas Kop Surat
      ctx.lineWidth = 3;
      ctx.strokeStyle = "#000000";
      ctx.beginPath();
      ctx.moveTo(40, 152);
      ctx.lineTo(760, 152);
      ctx.stroke();

      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(40, 157);
      ctx.lineTo(760, 157);
      ctx.stroke();
    } else {
      // Case 3 Cacat: Kop asal-asalan tanpa standar
      ctx.font = "bold 16px Arial";
      ctx.fillText("ORGANISASI MAHASISWA KAMPUS", kopCenterX, 65);
      ctx.font = "normal 11px Arial";
      ctx.fillText("Sekretariat Kampus Timur - Kota", kopCenterX, 85);
      ctx.lineWidth = 1;
      ctx.strokeStyle = "#94a3b8";
      ctx.beginPath();
      ctx.moveTo(100, 105);
      ctx.lineTo(700, 105);
      ctx.stroke();
    }
  }

  renderMetaAndDate(doc) {
    const ctx = this.ctx;
    ctx.textAlign = "left";
    ctx.font = "12.5px 'Times New Roman', serif";
    ctx.fillStyle = "#000000";

    // Tanggal di kanan atas
    if (doc.extracted.tanggal) {
      ctx.fillText(doc.extracted.tanggal, 520, 195);
    }

    // Nomor, Lampiran, Hal di kiri
    const startY = 195;
    ctx.fillText("Nomor", 50, startY);
    ctx.fillText(":", 120, startY);
    ctx.font = "bold 12.5px 'Times New Roman', serif";
    ctx.fillText(doc.extracted.nomor_surat, 135, startY);

    ctx.font = "12.5px 'Times New Roman', serif";
    ctx.fillText("Lampiran", 50, startY + 24);
    ctx.fillText(":", 120, startY + 24);
    ctx.fillText(doc.extracted.lampiran, 135, startY + 24);

    ctx.fillText("Perihal", 50, startY + 48);
    ctx.fillText(":", 120, startY + 48);
    ctx.font = "bold 12.5px 'Times New Roman', serif";
    ctx.fillText(doc.extracted.hal, 135, startY + 48);
  }

  renderRecipient(doc) {
    const ctx = this.ctx;
    ctx.textAlign = "left";
    ctx.font = "12.5px 'Times New Roman', serif";
    ctx.fillStyle = "#000000";

    const lines = doc.extracted.tujuan.split('\n');
    let y = 300;
    lines.forEach(line => {
      ctx.fillText(line, 50, y);
      y += 20;
    });
  }

  renderBody(doc) {
    const ctx = this.ctx;
    ctx.textAlign = "left";
    ctx.font = "12.5px 'Times New Roman', serif";
    ctx.fillStyle = "#000000";

    // Salam Pembuka
    ctx.fillText(doc.extracted.pembuka || "Dengan hormat,", 50, 400);

    // Paragraf Pembuka
    const p1 = doc.extracted.isi_text || "Sehubungan dengan agenda resmi organisasi mahasiswa, melalui surat ini kami bermaksud menyampaikan pemberitahuan/undangan sebagai berikut:";
    this.wrapText(ctx, p1, 50, 430, 700, 22);

    // Detail Acara (Dinamis dari doc.extracted.rincian_acara jika tersedia)
    const acara = doc.extracted.rincian_acara;
    const details = acara
      ? [
          [acara.labelHari || "Hari, Tanggal", `:  ${acara.hariTanggal || "-"}`],
          ["Waktu", `:  ${acara.waktu || "-"}`],
          ["Tempat", `:  ${acara.tempat || "-"}`],
          ...(acara.detailTambahan ? [["Catatan", `:  ${acara.detailTambahan.slice(0, 64)}`]] : [])
        ]
      : [
          ["Hari, Tanggal", ":  Senin, 02 November 2026"],
          ["Waktu", ":  08.30 WIB s.d. Selesai"],
          ["Tempat", ":  Auditorium Utama Lantai 3, Gd. Rektorat"],
          ["Agenda", ":  Rapat Pleno Koordinasi Mahasiswa"]
        ];

    let detY = 515;
    details.forEach(([lbl, val]) => {
      ctx.fillText(lbl, 90, detY);
      ctx.fillText(val, 210, detY);
      detY += 22;
    });

    // Paragraf Penutup
    const p2 = doc.extracted.penutup_paragraf || "Demikian surat ini kami sampaikan. Atas perhatian, dukungan, dan kerja sama yang baik, kami ucapkan terima kasih.";
    this.wrapText(ctx, p2, 50, 640, 700, 22);

    // Salam Penutup
    ctx.fillText(doc.extracted.penutup || "Hormat kami,", 50, 755);
  }

  renderSignatures(doc) {
    const ctx = this.ctx;
    ctx.font = "12px 'Times New Roman', serif";
    ctx.fillStyle = "#000000";
    const signers = Array.isArray(doc.extracted.signers) ? doc.extracted.signers : null;

    if (doc.extracted.signature_count >= 2) {
      ctx.textAlign = "center";
      const leftSigner = signers && signers[1] ? signers[1] : "Sekretaris Jenderal";
      const rightSigner = signers && signers[0] ? signers[0] : "Ketua Umum BEM";

      ctx.fillText(leftSigner.split("—")[0].trim(), 180, 840);
      this.drawSignatureStroke(ctx, 180, 895, "#1e3a8a");
      ctx.font = "bold 12px 'Times New Roman', serif";
      ctx.fillText((leftSigner.split("—")[1] || "Anisa Rahmawati, S.T.").trim().slice(0, 32), 180, 940);

      ctx.font = "12px 'Times New Roman', serif";
      ctx.fillText(rightSigner.split("—")[0].trim(), 600, 840);
      this.drawSignatureStroke(ctx, 600, 895, "#0f172a");
      ctx.font = "bold 12px 'Times New Roman', serif";
      ctx.fillText((rightSigner.split("—")[1] || "Muhammad Pandu, S.Kom.").trim().slice(0, 32), 600, 940);

      if (doc.extracted.signature_count >= 3) {
        const thirdSigner = signers && signers[2] ? signers[2] : "Mengetahui, Ketua Organisasi";
        ctx.font = "12px 'Times New Roman', serif";
        ctx.fillText(thirdSigner.split("—")[0].trim(), 400, 975);
        this.drawSignatureStroke(ctx, 400, 1020, "#0f172a");
        ctx.font = "bold 12px 'Times New Roman', serif";
        ctx.fillText((thirdSigner.split("—")[1] || "Ketua Ormawa Induk").trim().slice(0, 34), 400, 1060);
      }

      if (doc.extracted.has_official_stamp) {
        this.drawOfficialStamp(ctx, 520, 910);
      }
    } else {
      ctx.textAlign = "center";
      ctx.fillText("Tertanda,", 600, 840);
      this.drawSignatureStroke(ctx, 600, 895, "#000000");
      ctx.font = "bold 13px 'Times New Roman', serif";
      ctx.fillText("Pandu W.", 600, 940);
      ctx.font = "11px 'Times New Roman', serif";
      ctx.fillText("(Tanpa NIM/NPM)", 600, 958);
    }

    // QR Code Verifikasi Legalitas di kiri bawah
    this.drawSecurityQR(ctx, 50, 990);
  }

  drawSignatureStroke(ctx, x, y, color) {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(x - 45, y + 10);
    ctx.bezierCurveTo(x - 20, y - 35, x - 10, y + 25, x + 10, y - 20);
    ctx.bezierCurveTo(x + 25, y - 45, x + 35, y + 15, x + 55, y - 5);
    ctx.stroke();

    // Garis bawah tanda tangan
    ctx.beginPath();
    ctx.moveTo(x - 35, y + 15);
    ctx.lineTo(x + 50, y + 15);
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }

  drawOfficialStamp(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-0.15); // Sedikit miring alami seperti cap stempel manual

    // Tinta Stempel Ungu Khas BEM Mahasiswa
    ctx.strokeStyle = "rgba(109, 40, 217, 0.78)";
    ctx.fillStyle = "rgba(109, 40, 217, 0.78)";

    // Lingkaran Luar Ganda
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 48, 0, Math.PI * 2);
    ctx.stroke();

    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(0, 0, 43, 0, Math.PI * 2);
    ctx.stroke();

    // Teks Melingkar Stempel
    ctx.font = "bold 8.5px Arial";
    ctx.textAlign = "center";
    ctx.fillText("BADAN EKSEKUTIF MAHASISWA", 0, -25);
    ctx.fillText("UNIVERSITAS NUSA PUTRA SUKABUMI", 0, 32);

    // Bintang Stempel
    ctx.font = "bold 12px Arial";
    ctx.fillText("★  SEKRETARIAT  ★", 0, 5);

    ctx.restore();
  }

  drawSecurityQR(ctx, x, y) {
    ctx.save();
    ctx.fillStyle = "#1e293b";
    // QR block dummy realistis
    ctx.fillRect(x, y, 65, 65);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(x + 5, y + 5, 20, 20);
    ctx.fillRect(x + 40, y + 5, 20, 20);
    ctx.fillRect(x + 5, y + 40, 20, 20);

    ctx.fillStyle = "#1e293b";
    ctx.fillRect(x + 9, y + 9, 12, 12);
    ctx.fillRect(x + 44, y + 9, 12, 12);
    ctx.fillRect(x + 9, y + 44, 12, 12);

    ctx.fillStyle = "#64748b";
    ctx.font = "8px Arial";
    ctx.textAlign = "left";
    ctx.fillText("Security Hash: 8F2A-BEM-2026", x + 75, y + 25);
    ctx.fillText("Tervalidasi Sistem DOCUVALID AJA", x + 75, y + 40);
    ctx.fillText("Standard: ISO/IEC 27001 Organisasi", x + 75, y + 55);
    ctx.restore();
  }

  wrapText(ctx, text, x, y, maxWidth, lineHeight) {
    const words = text.split(' ');
    let line = '';

    for (let n = 0; n < words.length; n++) {
      const testLine = line + words[n] + ' ';
      const metrics = ctx.measureText(testLine);
      const testWidth = metrics.width;
      if (testWidth > maxWidth && n > 0) {
        ctx.fillText(line, x, y);
        line = words[n] + ' ';
        y += lineHeight;
      } else {
        line = testLine;
      }
    }
    ctx.fillText(line, x, y);
  }

  /**
   * Filter OpenCV Simulasi (Grayscale, Adaptive Thresholding / Binarization, Heatmap)
   */
  applyFilterEffect(mode) {
    const imgData = this.ctx.getImageData(0, 0, this.width, this.height);
    const data = imgData.data;

    for (let i = 0; i < data.length; i += 4) {
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const gray = 0.299 * r + 0.587 * g + 0.114 * b;

      if (mode === 'grayscale') {
        data[i] = gray;
        data[i + 1] = gray;
        data[i + 2] = gray;
      } else if (mode === 'binary') {
        // Otsu / Adaptive Thresholding Simulator
        const val = gray < 210 ? 0 : 255;
        data[i] = val;
        data[i + 1] = val;
        data[i + 2] = val;
      } else if (mode === 'heatmap') {
        // Gradien visualisasi atensi model Deep Learning
        if (gray < 150) {
          data[i] = 239;     // Merah
          data[i + 1] = 68;   // Hijau
          data[i + 2] = 68;   // Biru
        } else if (gray < 220) {
          data[i] = 99;
          data[i + 1] = 102;
          data[i + 2] = 241;
        }
      }
    }

    this.ctx.putImageData(imgData, 0, 0);
  }
}

/**
 * Katalog Data Acuan Surat Resmi Ormawa Universitas Nusa Putra
 * Diekstrak dari dokumen PDF resmi: HIMA PGSD, HIMAKUM, HMSI, Panpel KPUM MSA, dan KPUM UNP.
 * Dikelola terpisah dari SAMPLE_LETTERS agar tidak mengubah logika kasus uji atau rules-engine.js.
 */
const OFFICIAL_LETTER_REFERENCES = [
  {
    id: 'acuan-umum',
    tabLabel: 'Acuan Umum',
    judul: 'Pola Standar & Variasi Surat Resmi Ormawa',
    organisasi: 'Ormawa Universitas Nusa Putra (Ringkasan 5 Surat Resmi)',
    kategori: 'undangan',
    nomorSurat: 'Kode Ber-slash / Nomor Khusus (Istimewa / ISTIMEWA)',
    lampiran: '- atau 1 (Satu) Lembar (Agenda Kegiatan)',
    hal: 'Undangan / Pemberitahuan',
    tanggalSurat: 'Sukabumi, DD Bulan YYYY',
    tujuan: 'Kepada Yth[.] Ketua / BEM Universitas Nusa Putra di Tempat',
    rincianAcara: {
      hariTanggal: 'Hari, Tanggal (atau Hari/Tanggal), DD Bulan YYYY',
      waktu: 'HH.MM WIB – Selesai / s.d Selesai',
      tempat: 'Lokasi Kampus / Luar Kampus (+ tautan Maps / Dresscode jika perlu)',
      detailTambahan: 'Mendukung halaman ke-2 Lampiran Agenda Kegiatan untuk surat undangan berjadwal'
    },
    jumlahPenandatangan: '2 (Ketua & Sekretaris) atau 3 (+ Mengetahui)',
    penandatangan: [
      'Ketua Himpunan / Ketua Pelaksana / Ketua KPUM',
      'Sekretaris Himpunan / Sekretaris Panitia',
      'Mengetahui: Ketua Ormawa Induk (opsional pada kepanitiaan)'
    ],
    catatanVariasi: 'Dari 6 PDF referensi (HIMA PGSD, HIMAKUM, HMSI, 2 dokumen identik Panpel KPUM MSA, dan KPUM UNP), ditemukan 4 variasi sah: (1) Nomor kode ber-slash vs Istimewa/ISTIMEWA, (2) Label "Hari, Tanggal" vs "Hari/Tanggal", (3) Penulisan rentang waktu "– Selesai" vs "s.d Selesai", dan (4) 2 penandatangan vs 3 penandatangan dengan blok "Mengetahui".',
    imagePath: '',
    expectedImagePath: 'assets/references/acuan-umum.png'
  },
  {
    id: 'hima-pgsd',
    tabLabel: 'HIMA PGSD',
    judul: 'Surat Undangan Pelantikan Pengurus Kabinet "CAKRAWALA"',
    organisasi: 'Himpunan Mahasiswa Pendidikan Guru Sekolah Dasar (HIMA PGSD) Periode 2026–2027',
    kategori: 'undangan',
    nomorSurat: '06/HIMAPGSD-VII/NPU/01/A-I/10/2026',
    lampiran: '1 (Satu) Lembar',
    hal: 'Undangan',
    tanggalSurat: 'Sukabumi, 23 Oktober 2026',
    tujuan: 'Kepada Yth, Ketua Badan Eksekutif Mahasiswa (BEM) Nusa Putra University Di Tempat',
    rincianAcara: {
      hariTanggal: 'Minggu, 25 Oktober 2026',
      waktu: '13.00 WIB – Selesai',
      tempat: 'Kantor Desa Caringin Kulon',
      detailTambahan: 'Tautan lokasi Google Maps & Halaman 2 Lampiran Agenda Kegiatan (8 sesi, 13.00–16.00)'
    },
    jumlahPenandatangan: 2,
    penandatangan: [
      'Ketua Himpunan Mahasiswa PGSD — Sahrul Ginanjar (NIM. 20240100082)',
      'Sekretaris Himpunan Mahasiswa PGSD — Kenny Varistian Yahya (NIM. 20240100051)'
    ],
    catatanVariasi: 'Menggunakan nomor kode ber-slash lengkap 7 segmen, label "Hari, Tanggal" (dengan koma), tanda en-dash "–" pada "13.00 WIB – Selesai", menyisipkan tautan Google Maps pada baris Tempat, serta melampirkan tabel Agenda Kegiatan pada halaman ke-2.',
    imagePath: '',
    expectedImagePath: 'assets/references/hima-pgsd.png'
  },
  {
    id: 'himakum',
    tabLabel: 'HIMAKUM',
    judul: 'Surat Pemberitahuan Pelantikan Pengurus HIMAKUM',
    organisasi: 'Himpunan Mahasiswa Hukum (HIMAKUM) Universitas Nusa Putra Periode 2026–2027',
    kategori: 'pemberitahuan',
    nomorSurat: 'ISTIMEWA',
    lampiran: '-',
    hal: 'Pemberitahuan',
    tanggalSurat: 'Sukabumi, 23 Oktober 2026',
    tujuan: 'Kepada Yth. Ketua Badan Eksekutif Mahasiswa Universitas Nusa Putra di Tempat',
    rincianAcara: {
      hariTanggal: 'Senin, 26 Oktober 2026',
      waktu: '08.00 WIB - Selesai',
      tempat: 'Auditorium Universitas Nusa Putra',
      detailTambahan: 'Pemberitahuan pelaksanaan Pelantikan Pengurus HIMAKUM Periode 2026/2027'
    },
    jumlahPenandatangan: 2,
    penandatangan: [
      'Ketua Himpunan Mahasiswa Hukum — M Faisal (NIM.20240090089)',
      'Sekretaris — Laila Tazkiah Gemilang (NIM.20240090043)'
    ],
    catatanVariasi: 'Memakai nomor khusus "ISTIMEWA" (huruf kapital) alih-alih kode ber-slash, label ringkas "No" & "Lamp", tanpa lampiran ("-"), tanda hubung "-" pada "08.00 WIB - Selesai", kata depan "di Tempat" huruf kecil, dan 2 penandatangan beserta stempel organisasi.',
    imagePath: '',
    expectedImagePath: 'assets/references/himakum.png'
  },
  {
    id: 'hmsi',
    tabLabel: 'HMSI',
    judul: 'Surat Undangan Pelantikan Pengurus Kabinet NAVA GATRA',
    organisasi: 'Himpunan Mahasiswa Sistem Informasi (HMSI) Universitas Nusa Putra Periode 2026–2027',
    kategori: 'undangan',
    nomorSurat: 'Istimewa',
    lampiran: '1 (Satu) Lembar',
    hal: 'Undangan',
    tanggalSurat: 'Sukabumi, 09 Oktober 2026',
    tujuan: 'Kepada Yth Ketua Badan Eksekutif Mahasiswa (BEM) Universitas Nusa Putra Di Tempat',
    rincianAcara: {
      hariTanggal: 'Senin, 12 Oktober 2026',
      waktu: '07.00 WIB - Selesai',
      tempat: 'Auditorium Universitas Nusa Putra',
      detailTambahan: 'Catatan "(Terlampir)" pada isi & Halaman 2 Lampiran Agenda Acara Kegiatan (6 sesi, 07.00–Selesai)'
    },
    jumlahPenandatangan: 2,
    penandatangan: [
      'Ketua Himpunan Mahasiswa Sistem Informasi — Denta Haikal Padila (NIM. 20240050068)',
      'Sekretaris Himpunan — Annisa Nurullaili H.H (NIM. 20240050112)'
    ],
    catatanVariasi: 'Nomor khusus "Istimewa" (Title Case), menggunakan label "Hari, Tanggal" pada surat utama namun "Hari/Tanggal" pada halaman lampiran, menyertakan "(Terlampir)" dan tabel Agenda Acara halaman ke-2, serta 2 penandatangan dengan stempel ungu HMSI.',
    imagePath: '',
    expectedImagePath: 'assets/references/hmsi.png'
  },
  {
    id: 'kpum-msa',
    tabLabel: 'KPUM / MSA',
    judul: 'Surat Pemberitahuan Pemilihan Calon Ketua & Wakil Ketua MSA',
    organisasi: 'Panitia Pelaksana KPUM Management Student Association (MSA) Periode 2025–2026',
    kategori: 'pemberitahuan',
    nomorSurat: '04/PANPEL-KPUM/01/A-III/9/2026',
    lampiran: '-',
    hal: 'Pemberitahuan',
    tanggalSurat: 'Sukabumi, 04 September 2026',
    tujuan: 'Kepada Yth Badan Eksekutif Mahasiswa (BEM) Universitas Nusa Putra Di Tempat',
    rincianAcara: {
      hariTanggal: 'Kamis, 10 September 2026',
      waktu: '14.00 WIB s.d Selesai',
      tempat: 'Gedung Islamic Centre',
      detailTambahan: 'Tema: "Leading Through Democracy: One Voice, One Choice, One Vision" (PDF lampiran ke-4 & ke-6 identik)'
    },
    jumlahPenandatangan: 3,
    penandatangan: [
      'Ketua Pelaksana — M. Gunawan Firdaus (NIM : 20250080010)',
      'Sekretaris — Zahra Alifah Ramadhani (NIM : 20250080043)',
      'Mengetahui, Ketua MSA — Kresna Ramadhan (NIM : 20230080251)'
    ],
    catatanVariasi: 'Nomor panitia ber-slash, label acara memakai garis miring "Hari/Tanggal", waktu menggunakan "14.00 WIB s.d Selesai", dan memiliki 3 penandatangan (Ketua Pelaksana, Sekretaris, serta blok tengah "Mengetahui, Ketua MSA") dengan 2 stempel.',
    imagePath: '',
    expectedImagePath: 'assets/references/kpum-msa.png'
  },
  {
    id: 'kpum-unp',
    tabLabel: 'KPUM UNP',
    judul: 'Surat Undangan Sosialisasi Pemilihan Umum Raya (BEM)',
    organisasi: 'Komisi Pemilihan Umum Mahasiswa (KPUM) Universitas Nusa Putra Periode 2026–2027',
    kategori: 'undangan',
    nomorSurat: '20/KPUM-VI/UNP/01/A-I/10/2026',
    lampiran: '-',
    hal: 'Undangan',
    tanggalSurat: 'Sukabumi, 07 Oktober 2026',
    tujuan: 'Kepada Yth Badan Eksekutif Mahasiswa (BEM) Universitas Nusa Putra Di Tempat',
    rincianAcara: {
      hariTanggal: 'Kamis, 08 Oktober 2026',
      waktu: '10.00 s.d selesai',
      tempat: 'Ruang Ormawa Universitas Nusa Putra',
      detailTambahan: 'Dresscode: Pakaian Dinas Harian (PDH)'
    },
    jumlahPenandatangan: 2,
    penandatangan: [
      'Ketua Komisi Pemilihan Umum Mahasiswa — Hikmah Ilahiyah (NIM. 20250010040)',
      'Sekretaris Komisi Pemilihan Umum Mahasiswa — Widya Rahma Aprila (NIM. 20250010028)'
    ],
    catatanVariasi: 'Nomor kode ber-slash 6 segmen, label "Hari, tanggal" (huruf t kecil), format waktu ringkas tanpa "WIB" ("10.00 s.d selesai"), menambahkan baris rincian "Dresscode", serta 2 penandatangan (Ketua & Sekretaris + stempel KPUM).',
    imagePath: '',
    expectedImagePath: 'assets/references/kpum-unp.png'
  }
];

/**
 * Menghasilkan pratinjau visual lembar A4 (SVG Data URL) dari data acuan surat resmi
 * sebagai fallback bersih saat file gambar eksternal belum diletakkan di assets/references/.
 */
function buildReferencePreviewDataUrl(item) {
  const esc = (val) => String(val || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

  const sigList = Array.isArray(item.penandatangan) ? item.penandatangan : [];
  const sigLeft = sigList[0] || 'Ketua Pelaksana';
  const sigRight = sigList[1] || 'Sekretaris';
  const sigCenter = sigList[2] || '';

  const sigCenterBlock = sigCenter
    ? `<text x="300" y="692" text-anchor="middle" font-size="10.5" font-weight="700" fill="#111111">Mengetahui,</text>
       <text x="300" y="742" text-anchor="middle" font-size="10" fill="#222222">${esc(sigCenter.slice(0, 56))}</text>`
    : '';

  const extraLine = item.rincianAcara?.detailTambahan
    ? `<text x="72" y="456" font-size="10" font-weight="700" fill="#111111">Catatan</text>
       <text x="160" y="456" font-size="10" fill="#333333">: ${esc(item.rincianAcara.detailTambahan.slice(0, 62))}</text>`
    : '';

  const svg = `
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 800" width="600" height="800">
      <rect width="600" height="800" fill="#FFFFFF" />
      <rect x="20" y="20" width="560" height="760" fill="none" stroke="#E5E7EB" stroke-width="1" />

      <!-- Kop Surat -->
      <circle cx="72" cy="74" r="24" fill="#280C0E" stroke="#D92B6B" stroke-width="2.5" />
      <text x="72" y="78" text-anchor="middle" font-family="Arial, sans-serif" font-size="9.5" font-weight="700" fill="#FFFFFF">ORMAWA</text>
      <text x="320" y="58" text-anchor="middle" font-family="Times New Roman, serif" font-size="12.5" font-weight="700" fill="#111111">${esc(item.organisasi.slice(0, 54).toUpperCase())}</text>
      <text x="320" y="77" text-anchor="middle" font-family="Times New Roman, serif" font-size="11.5" font-weight="700" fill="#111111">UNIVERSITAS NUSA PUTRA SUKABUMI</text>
      <text x="320" y="95" text-anchor="middle" font-family="Times New Roman, serif" font-size="9.5" fill="#4B5563">Sekretariat: Jl. Raya Cibolang No. 21, Sukabumi • Kode Pos 43152</text>
      <line x1="42" y1="112" x2="558" y2="112" stroke="#111111" stroke-width="2.5" />
      <line x1="42" y1="117" x2="558" y2="117" stroke="#111111" stroke-width="0.9" />

      <!-- Metadata & Tanggal -->
      <g font-family="Times New Roman, serif" font-size="11" fill="#111111">
        <text x="556" y="148" text-anchor="end">${esc(item.tanggalSurat)}</text>
        <text x="44" y="148">Nomor</text>
        <text x="112" y="148" font-weight="700">: ${esc(item.nomorSurat)}</text>
        <text x="44" y="166">Lampiran</text>
        <text x="112" y="166">: ${esc(item.lampiran)}</text>
        <text x="44" y="184">Hal</text>
        <text x="112" y="184" font-weight="700">: ${esc(item.hal)}</text>

        <!-- Tujuan -->
        <text x="44" y="224">Kepada Yth,</text>
        <text x="54" y="242" font-weight="700">${esc(item.tujuan.slice(0, 62))}</text>
        <text x="54" y="259">Di Tempat</text>

        <!-- Pembuka & Isi -->
        <text x="44" y="295" font-style="italic" font-weight="700">Assalamu'alaikum W.W</text>
        <text x="44" y="324">Sehubungan dengan akan dilaksanakannya agenda resmi organisasi,</text>
        <text x="44" y="342" font-weight="700">${esc(item.judul.slice(0, 66))}</text>
        <text x="44" y="360">yang akan dilaksanakan pada:</text>

        <!-- Rincian Acara -->
        <text x="72" y="394" font-weight="700">Hari/Tanggal</text>
        <text x="160" y="394">: ${esc(item.rincianAcara?.hariTanggal)}</text>
        <text x="72" y="414" font-weight="700">Waktu</text>
        <text x="160" y="414">: ${esc(item.rincianAcara?.waktu)}</text>
        <text x="72" y="434" font-weight="700">Tempat</text>
        <text x="160" y="434">: ${esc(item.rincianAcara?.tempat)}</text>
        ${extraLine}

        <!-- Penutup -->
        <text x="44" y="494">Demikian surat ${esc(item.kategori)} ini kami sampaikan. Atas perhatian dan kerja</text>
        <text x="44" y="512">samanya, kami ucapkan terima kasih.</text>
        <text x="44" y="542" font-style="italic" font-weight="700">Wassalamu'alaikum W.W</text>
        <text x="300" y="566" text-anchor="middle" font-weight="700">Hormat Kami,</text>

        <!-- Tanda Tangan & Stempel -->
        <text x="145" y="594" text-anchor="middle" font-weight="700">Ketua</text>
        <circle cx="115" cy="622" r="24" fill="none" stroke="#6A2C70" stroke-width="1.5" stroke-dasharray="3 2" opacity="0.7" />
        <path d="M 110 628 Q 135 604 152 624 T 180 612" fill="none" stroke="#111111" stroke-width="1.6" />
        <text x="145" y="656" text-anchor="middle" font-size="9.5">${esc(sigLeft.slice(0, 34))}</text>

        <text x="455" y="594" text-anchor="middle" font-weight="700">Sekretaris</text>
        <path d="M 420 626 Q 445 602 465 624 T 490 614" fill="none" stroke="#111111" stroke-width="1.6" />
        <text x="455" y="656" text-anchor="middle" font-size="9.5">${esc(sigRight.slice(0, 34))}</text>

        ${sigCenterBlock}
      </g>
    </svg>
  `.trim();

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

/**
 * Mendaftarkan seluruh profil resmi dari OFFICIAL_LETTER_REFERENCES ke SAMPLE_LETTERS
 * agar dapat dipilih langsung sebagai dokumen uji aktif di kanvas inspektor.
 */
function buildSampleFromReference(ref, sampleKey) {
  const acara = ref.rincianAcara || {};
  const labelHari = ref.id === 'kpum-msa' ? 'Hari/Tanggal' : 'Hari, Tanggal';
  const isiRingkas = [
    `Sehubungan dengan akan dilaksanakannya ${ref.judul} oleh ${ref.organisasi},`,
    `yang akan diselenggarakan pada ${labelHari} : ${acara.hariTanggal || '-'},`,
    `Waktu : ${acara.waktu || '-'}, Tempat : ${acara.tempat || '-'}.`,
    acara.detailTambahan ? `Keterangan tambahan: ${acara.detailTambahan}.` : ''
  ].filter(Boolean).join(' ');

  return {
    id: sampleKey,
    referenceId: ref.id,
    orgBadge: ref.tabLabel,
    name: `${ref.tabLabel}: ${ref.judul}`,
    badge: ref.kategori === 'pemberitahuan' ? 'Pemberitahuan' : 'Undangan',
    badgeType: 'pass',
    description: ref.catatanVariasi,
    layout: {
      kop_surat: { detected: true, x: 40, y: 35, width: 720, height: 145 },
      tanggal: { detected: true, x: 500, y: 195, width: 250, height: 35 },
      meta: { detected: true, x: 40, y: 195, width: 440, height: 80 },
      tujuan: { detected: true, x: 40, y: 290, width: 380, height: 75 },
      isi: { detected: true, x: 40, y: 380, width: 720, height: 430 },
      ttd: { detected: true, x: 40, y: 830, width: 720, height: 230 }
    },
    extracted: {
      has_logo: true,
      kop_text: `${ref.organisasi} UNIVERSITAS NUSA PUTRA`,
      periode: "PERIODE 2026 - 2027",
      nomor_surat: ref.nomorSurat,
      lampiran: ref.lampiran,
      hal: ref.hal,
      tanggal: ref.tanggalSurat,
      tujuan: ref.tujuan,
      isi_text: isiRingkas,
      rincian_acara: {
        labelHari,
        hariTanggal: acara.hariTanggal || "-",
        waktu: acara.waktu || "-",
        tempat: acara.tempat || "-",
        detailTambahan: acara.detailTambahan || ""
      },
      signature_count: Number(ref.jumlahPenandatangan) || 2,
      signers: Array.isArray(ref.penandatangan) ? ref.penandatangan : [],
      has_official_stamp: true,
      pembuka: "Assalamu'alaikum W.W",
      penutup: "Hormat kami,"
    }
  };
}

OFFICIAL_LETTER_REFERENCES
  .filter((ref) => ref.id !== 'acuan-umum')
  .forEach((ref) => {
    const key = ref.id.replace(/-/g, '_');
    if (!SAMPLE_LETTERS[key]) {
      SAMPLE_LETTERS[key] = buildSampleFromReference(ref, key);
    }
  });

window.SAMPLE_LETTERS = SAMPLE_LETTERS;
window.DocumentRenderer = DocumentRenderer;
window.OFFICIAL_LETTER_REFERENCES = OFFICIAL_LETTER_REFERENCES;
window.buildReferencePreviewDataUrl = buildReferencePreviewDataUrl;
window.buildSampleFromReference = buildSampleFromReference;
