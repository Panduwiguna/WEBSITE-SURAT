/**
 * DOCUVALID-AI | ADAPTIVE RULES ENGINE
 * Evaluasi berbasis konfigurasi variasi dan komponen inti surat resmi organisasi/kepanitiaan.
 * Terhubung ke katalog acuan OFFICIAL_LETTER_REFERENCES di js/sample-letters.js.
 */

const RULE_PRESETS = {
  bem_univ: {
    name: "BEM Universitas (Pedoman Baku 2026)",
    org_level: "Tingkat Universitas Nusa Putra Sukabumi",
    kop_required_keywords: ["UNIVERSITAS", "BADAN EKSEKUTIF MAHASISWA"],
    nomor_regex: /^([0-9]{2,3})\/(BEM-U|BEM-UNIV)\/([A-Z0-9\-]+)\/(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)\/(202[0-9])$/,
    nomor_example: "045/BEM-U/UND/X/2026",
    require_stamp: true,
    min_signatures: 2,
    puebi_strict: true
  },
  bem_fakultas: {
    name: "BEM Fakultas Teknik (FT)",
    org_level: "Tingkat Fakultas",
    kop_required_keywords: ["UNIVERSITAS", "FAKULTAS TEKNIK", "BEM FT"],
    nomor_regex: /^([0-9]{2,3})\/BEM-FT\/([A-Z0-9\-]+)\/(I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)\/(202[0-9])$/,
    nomor_example: "021/BEM-FT/EKS/XI/2026",
    require_stamp: true,
    min_signatures: 2,
    puebi_strict: true
  },
  hima: {
    name: "Himpunan Mahasiswa & Kepanitiaan (HIMA / KPUM)",
    org_level: "Tingkat Program Studi / Ormawa / Kepanitiaan",
    kop_required_keywords: ["HIMPUNAN MAHASISWA", "UNIVERSITAS"],
    nomor_regex: /^([0-9]{2,3})\/(HIMA[A-Z0-9\-]*|HIMAKUM|HMSI|PANPEL-[A-Z0-9\-]+|KPUM[A-Z0-9\-]*)\/([A-Z0-9\-\/]+)\/((I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)|([0]?[1-9]|1[0-2]))\/(202[0-9])$/,
    nomor_example: "06/HIMAPGSD-VII/NPU/01/A-I/10/2026",
    require_stamp: true,
    min_signatures: 2,
    puebi_strict: false
  }
};

/**
 * Konfigurasi variasi format yang sah di lingkungan organisasi/prodi/kepanitiaan kampus.
 * Penambahan entitas atau pola baru cukup dilakukan di konfigurasi ini atau di sample-letters.js.
 */
const VARIATION_CONFIG = {
  institutionMarkers: [
    "UNIVERSITAS NUSA PUTRA",
    "NUSA PUTRA UNIVERSITY",
    "NUSA PUTRA",
    "KEMENTERIAN PENDIDIKAN",
    "FAKULTAS TEKNIK",
    "INSTITUT",
    "UNIVERSITAS"
  ],

  entities: [
    { id: "hima-pgsd", label: "HIMA PGSD", keywords: ["HIMA PGSD", "HIMAPGSD", "PENDIDIKAN GURU SEKOLAH DASAR"] },
    { id: "himakum", label: "HIMAKUM", keywords: ["HIMAKUM", "HIMPUNAN MAHASISWA HUKUM"] },
    { id: "hmsi", label: "HMSI", keywords: ["HMSI", "HIMPUNAN MAHASISWA SISTEM INFORMASI"] },
    { id: "kpum-msa", label: "Panitia Pelaksana KPUM / MSA", keywords: ["PANPEL-KPUM", "PANITIA PELAKSANA KPUM", "MANAGEMENT STUDENT ASSOCIATION", "MSA"] },
    { id: "kpum-unp", label: "KPUM Universitas Nusa Putra", keywords: ["KPUM", "KOMISI PEMILIHAN UMUM MAHASISWA"] },
    { id: "bem", label: "BEM / BEM Fakultas", keywords: ["BADAN EKSEKUTIF MAHASISWA", "BEM-U", "BEM FT", "BEM-FT", "BEM"] },
    { id: "hima-generic", label: "HIMA / HMJ / Prodi", keywords: ["HIMPUNAN MAHASISWA", "HIMA", "HMJ"] },
    { id: "panpel-generic", label: "Panitia Pelaksana Kegiatan", keywords: ["PANITIA PELAKSANA", "PANPEL"] }
  ],

  numberFormats: [
    {
      id: "slash_multi_segment",
      label: "Kode Ber-slash Multi-Segmen",
      regex: /^([0-9]{1,3})\/([A-Z0-9\-]+)(?:\/[A-Z0-9\-]+){1,5}\/((I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)|([0]?[1-9]|1[0-2]))\/(202[0-9])$/i,
      variationNote: "Penomoran ber-slash 5–7 segmen (bulan Romawi atau angka 1–12) merupakan variasi resmi antar-himpunan dan kepanitiaan."
    },
    {
      id: "special_keyword",
      label: "Nomor Khusus (Istimewa)",
      regex: /^(istimewa)$/i,
      variationNote: "Penomoran khusus 'Istimewa' / 'ISTIMEWA' diterima sebagai variasi resmi pada surat himpunan (contoh HIMAKUM & HMSI)."
    }
  ],

  dateFormats: {
    months: [
      "Januari", "Februari", "Maret", "April", "Mei", "Juni",
      "Juli", "Agustus", "September", "Oktober", "November", "Desember"
    ],
    cityFullMonthRegex: /^([A-Za-z\s]+),\s+([0-9]{1,2})\s+([A-Za-z]+)\s+(202[0-9])$/,
    plainFullMonthRegex: /^([0-9]{1,2})\s+([A-Za-z]+)\s+(202[0-9])$/
  },

  scheduleVariations: [
    { id: "label_slash", label: 'label "Hari/Tanggal"', regex: /hari\s*\/\s*tanggal/i },
    { id: "label_comma", label: 'label "Hari, Tanggal"', regex: /hari\s*,\s*tanggal/i },
    { id: "time_sd", label: 'rentang waktu "s.d."', regex: /\b\d{1,2}[.:]\d{2}\s*(?:wib\s*)?s\.?\s*d\.?\s*selesai\b/i },
    { id: "time_dash", label: 'rentang waktu "-" / "–"', regex: /\b\d{1,2}[.:]\d{2}\s*(?:wib\s*)?[-–]\s*selesai\b/i }
  ],

  closingPatterns: {
    collectiveKeywords: ["hormat kami", "demikian", "atas perhatian", "wassalam"],
    personalSingularRegex: /\bhormat\s+saya\b/i
  },

  signatureProfiles: {
    standardTwoLabel: "2 penandatangan inti (Ketua & Sekretaris)",
    committeeThreeLabel: "3 pihak termasuk kolom Mengetahui / Ketua Organisasi Induk"
  }
};

const PUEBI_SPELL_CHECK = [
  { regex: /\bijin\b/gi, word: "ijin", correct: "izin", explanation: "Berdasarkan KBBI dan kaidah PUEBI, penulisan baku adalah 'izin', bukan 'ijin'." },
  { regex: /\bjadual\b/gi, word: "jadual", correct: "jadwal", explanation: "Berdasarkan KBBI, penulisan baku adalah 'jadwal', bukan 'jadual'." },
  { regex: /\banalisa\b/gi, word: "analisa", correct: "analisis", explanation: "Berdasarkan KBBI, kata serapan yang baku adalah 'analisis', bukan 'analisa'." },
  { regex: /\bkwitansi\b/gi, word: "kwitansi", correct: "kuitansi", explanation: "Berdasarkan KBBI, penulisan baku adalah 'kuitansi', bukan 'kwitansi'." },
  { regex: /\bantri\b/gi, word: "antri", correct: "antre", explanation: "Berdasarkan KBBI, penulisan baku adalah 'antre', bukan 'antri'." },
  { regex: /\bresiko\b/gi, word: "resiko", correct: "risiko", explanation: "Berdasarkan KBBI, penulisan baku adalah 'risiko', bukan 'resiko'." },
  { regex: /\bmerubah\b/gi, word: "merubah", correct: "mengubah", explanation: "Bentuk dasar 'ubah' diberi awalan me- menjadi 'mengubah', bukan 'merubah'." },
  { regex: /\bpebruari\b/gi, word: "pebruari", correct: "Februari", explanation: "Nama bulan resmi menurut PUEBI adalah 'Februari' (dengan huruf F)." },
  { regex: /\bnopember\b/gi, word: "nopember", correct: "November", explanation: "Nama bulan resmi menurut PUEBI adalah 'November' (dengan huruf V)." },
  { regex: /\bsekertaris\b/gi, word: "sekertaris", correct: "sekretaris", explanation: "Penulisan jabatan yang baku adalah 'sekretaris', bukan 'sekertaris'." },
  { regex: /\bdi laksanakan\b/gi, word: "di laksanakan", correct: "dilaksanakan", explanation: "Sebagai kata kerja pasif, 'dilaksanakan' wajib ditulis serangkai tanpa spasi." },
  { regex: /\bdi hadiri\b/gi, word: "di hadiri", correct: "dihadiri", explanation: "Sebagai kata kerja pasif, 'dihadiri' wajib ditulis serangkai tanpa spasi." },
  { regex: /\byg\b/gi, word: "yg", correct: "yang", explanation: "Surat dinas resmi tidak diperkenankan menggunakan singkatan informal 'yg'." },
  { regex: /\bdgn\b/gi, word: "dgn", correct: "dengan", explanation: "Surat dinas resmi tidak diperkenankan menggunakan singkatan 'dgn'." },
  { regex: /\butk\b/gi, word: "utk", correct: "untuk", explanation: "Surat dinas resmi tidak diperkenankan menggunakan singkatan 'utk'." },
  { regex: /\bsbg\b/gi, word: "sbg", correct: "sebagai", explanation: "Surat dinas resmi tidak diperkenankan menggunakan singkatan 'sbg'." },
  { regex: /\btsb\b/gi, word: "tsb", correct: "tersebut", explanation: "Gunakan kata lengkap 'tersebut' alih-alih singkatan 'tsb'." }
];

class RulesEngine {
  constructor() {
    this.currentPresetKey = 'bem_univ';
  }

  setPreset(key) {
    if (RULE_PRESETS[key]) {
      this.currentPresetKey = key;
    }
  }

  getCurrentPreset() {
    return RULE_PRESETS[this.currentPresetKey];
  }

  /**
   * Mengambil katalog acuan dari js/sample-letters.js jika tersedia
   */
  getReferenceCatalog() {
    return Array.isArray(window.OFFICIAL_LETTER_REFERENCES)
      ? window.OFFICIAL_LETTER_REFERENCES
      : [];
  }

  /**
   * Menggabungkan entitas spesifik dari katalog sample-letters.js sebelum fallback generik
   */
  getAdaptiveEntities() {
    const knownIds = new Set(VARIATION_CONFIG.entities.map((e) => e.id));
    const catalogExtras = this.getReferenceCatalog()
      .filter((ref) => ref.id !== 'acuan-umum' && !knownIds.has(ref.id))
      .map((ref) => ({
        id: ref.id,
        label: ref.tabLabel || ref.organisasi,
        keywords: [
          (ref.tabLabel || "").toUpperCase(),
          (ref.organisasi || "").toUpperCase()
        ].filter(Boolean)
      }));

    const genericIds = new Set(["bem", "hima-generic", "panpel-generic"]);
    const specificStatic = VARIATION_CONFIG.entities.filter((e) => !genericIds.has(e.id));
    const genericStatic = VARIATION_CONFIG.entities.filter((e) => genericIds.has(e.id));

    return [...specificStatic, ...catalogExtras, ...genericStatic];
  }

  createIssue({ id, category, bboxId, severity, title, desc, autofix = null, deduction = 0 }) {
    return { id, category, bboxId, severity, title, desc, autofix, deduction };
  }

  /**
   * Membangun konteks dokumen aktif dari hasil OCR/ekstraksi serta profil referensi
   */
  buildDocumentContext(doc) {
    const extracted = doc.extracted || {};
    const kopUpper = (extracted.kop_text || "").toUpperCase();
    const nomorUpper = (extracted.nomor_surat || "").toUpperCase();
    const combinedUpper = `${kopUpper} ${nomorUpper} ${(doc.name || "").toUpperCase()}`;

    const matchedEntity = this.getAdaptiveEntities().find((entity) =>
      entity.keywords.some((kw) => kw && combinedUpper.includes(kw))
    ) || null;

    const hasInstitution = VARIATION_CONFIG.institutionMarkers.some((marker) =>
      kopUpper.includes(marker)
    );

    const matchedReference = matchedEntity
      ? this.getReferenceCatalog().find((ref) => ref.id === matchedEntity.id) || null
      : null;

    const fullText = [
      extracted.kop_text || "",
      extracted.hal || "",
      extracted.tujuan || "",
      extracted.isi_text || "",
      extracted.raw_text || ""
    ].join(" ");

    return {
      docLabel: doc.name || "Dokumen Aktif",
      extracted,
      kopUpper,
      combinedUpper,
      fullText,
      matchedEntity,
      hasInstitution,
      matchedReference
    };
  }

  /**
   * Komponen 1: Kop & Identitas Organisasi
   */
  evaluateKop(doc, preset, ctx) {
    const findings = [];

    if (!doc.layout || !doc.layout.kop_surat || !doc.layout.kop_surat.detected) {
      findings.push(this.createIssue({
        id: "kop_missing",
        category: "Kop Surat",
        bboxId: "bbox-kop",
        severity: "error",
        title: "Kop Surat Resmi Tidak Terdeteksi",
        desc: `Pada "${ctx.docLabel}", blok Kop Surat tidak terdeteksi di area atas dokumen.`,
        deduction: 30
      }));
      return findings;
    }

    if (!ctx.extracted.has_logo) {
      findings.push(this.createIssue({
        id: "kop_no_logo",
        category: "Kop Surat",
        bboxId: "bbox-kop",
        severity: "warning",
        title: "Logo Instansi / Organisasi Tidak Terdeteksi",
        desc: `Dokumen "${ctx.docLabel}" belum menyertakan lambang resmi organisasi atau universitas pada area kop.`,
        autofix: "Sematkan lambang resmi organisasi atau universitas pada sisi kiri/tengah kop surat.",
        deduction: 10
      }));
    }

    const missingPresetKeywords = preset.kop_required_keywords.filter((kw) => !ctx.kopUpper.includes(kw));
    const hasGenericOrgAndInst = Boolean(ctx.matchedEntity && ctx.hasInstitution);

    if (!hasGenericOrgAndInst && missingPresetKeywords.length > 0) {
      findings.push(this.createIssue({
        id: "kop_hierarchy",
        category: "Kop Surat",
        bboxId: "bbox-kop",
        severity: "warning",
        title: "Identitas Lembaga / Universitas pada Kop Kurang Lengkap",
        desc: `Kop "${ctx.extracted.kop_text || '-'}" belum mencantumkan identitas organisasi serta institusi kampus yang lengkap.`,
        autofix: `Lengkapi kop dengan nama organisasi dan institusi kampus (misal: Universitas Nusa Putra).`,
        deduction: 8
      }));
      return findings;
    }

    const entityLabel = ctx.matchedEntity ? ctx.matchedEntity.label : preset.name;
    findings.push(this.createIssue({
      id: "kop_valid",
      category: "Kop Surat",
      bboxId: "bbox-kop",
      severity: "success",
      title: "Komponen Kop & Identitas Terpenuhi",
      desc: `Kop "${ctx.docLabel}" dikenali sebagai entitas ${entityLabel} dengan identitas institusi resmi.`
    }));

    if (missingPresetKeywords.length > 0) {
      const refHint = ctx.matchedReference
        ? `Sesuai acuan ${ctx.matchedReference.tabLabel} di katalog referensi.`
        : "Susunan baris instansi/periode termasuk variasi wajar antar-organisasi kampus.";
      findings.push(this.createIssue({
        id: "kop_variation_note",
        category: "Variasi Format Wajar",
        bboxId: "bbox-kop",
        severity: "info",
        title: `Variasi Susunan Kop ${entityLabel} Diterima`,
        desc: `Susunan kop berbeda dari template ${preset.name}, namun komponen identitas inti lengkap. ${refHint}`
      }));
    }

    return findings;
  }

  /**
   * Komponen 2: Metadata Surat (Nomor, Lampiran, Hal)
   */
  evaluateMetadata(preset, ctx) {
    const findings = [];
    const rawNomor = (ctx.extracted.nomor_surat || "").trim();

    if (!rawNomor) {
      findings.push(this.createIssue({
        id: "nomor_empty",
        category: "Nomor Surat",
        bboxId: "bbox-meta",
        severity: "error",
        title: "Nomor Surat Tidak Ditemukan",
        desc: `Dokumen "${ctx.docLabel}" wajib memiliki nomor surat (kode ber-slash atau nilai khusus "Istimewa").`,
        autofix: `Nomor: ${preset.nomor_example}`,
        deduction: 25
      }));
    } else {
      const matchesPreset = preset.nomor_regex.test(rawNomor);
      const matchedVariation = VARIATION_CONFIG.numberFormats.find((fmt) => fmt.regex.test(rawNomor));

      if (!matchesPreset && !matchedVariation) {
        findings.push(this.createIssue({
          id: "nomor_invalid_format",
          category: "Nomor Surat",
          bboxId: "bbox-meta",
          severity: "error",
          title: "Format Nomor Surat Tidak Sesuai Struktur",
          desc: `Tercatat "${rawNomor}" pada "${ctx.docLabel}". Nomor ber-slash harus memuat nomor urut, kode organisasi, bulan (Romawi/angka 1–12), dan tahun (atau nilai khusus "Istimewa").`,
          autofix: `Perbaiki ke format baku, contoh: ${preset.nomor_example}`,
          deduction: 15
        }));
      } else {
        findings.push(this.createIssue({
          id: "nomor_valid",
          category: "Nomor Surat",
          bboxId: "bbox-meta",
          severity: "success",
          title: "Nomor Surat Valid & Terstruktur",
          desc: `Nomor "${rawNomor}" pada "${ctx.docLabel}" memenuhi pola penomoran organisasi yang berlaku.`
        }));

        if (!matchesPreset && matchedVariation) {
          findings.push(this.createIssue({
            id: "nomor_variation_note",
            category: "Variasi Format Wajar",
            bboxId: "bbox-meta",
            severity: "info",
            title: `Variasi ${matchedVariation.label}: "${rawNomor}"`,
            desc: matchedVariation.variationNote
          }));
        }
      }
    }

    const rawHal = (ctx.extracted.hal || "").trim();
    if (rawHal.length < 3) {
      findings.push(this.createIssue({
        id: "hal_missing",
        category: "Meta Surat",
        bboxId: "bbox-meta",
        severity: "warning",
        title: "Baris Perihal / Hal Surat Belum Jelas",
        desc: `Baris Hal/Perihal pada "${ctx.docLabel}" perlu ditulis ringkas namun spesifik (misal: Undangan atau Pemberitahuan).`,
        autofix: "Hal: Undangan",
        deduction: 5
      }));
    }

    return findings;
  }

  /**
   * Komponen 3: Tanggal Surat (Kaidah Bulan Lengkap PUEBI)
   */
  evaluateDate(ctx) {
    const rawTanggal = (ctx.extracted.tanggal || "").trim();
    if (!rawTanggal) {
      return [this.createIssue({
        id: "tanggal_missing",
        category: "Tanggal Surat",
        bboxId: "bbox-tanggal",
        severity: "error",
        title: "Tanggal Pembuatan Surat Tidak Ditemukan",
        desc: `Dokumen "${ctx.docLabel}" belum mencantumkan tanggal pembuatan surat.`,
        autofix: "Sukabumi, 23 Oktober 2026",
        deduction: 15
      })];
    }

    const { months, cityFullMonthRegex, plainFullMonthRegex } = VARIATION_CONFIG.dateFormats;
    const normalizeMonth = (m) => m.charAt(0).toUpperCase() + m.slice(1).toLowerCase();

    const cityMatch = rawTanggal.match(cityFullMonthRegex);
    if (cityMatch && months.includes(normalizeMonth(cityMatch[3]))) {
      return [this.createIssue({
        id: "tanggal_valid",
        category: "Tanggal Surat",
        bboxId: "bbox-tanggal",
        severity: "success",
        title: "Penulisan Tanggal Sesuai Kaidah PUEBI",
        desc: `Tanggal "${rawTanggal}" mencantumkan kota dan nama bulan lengkap secara baku.`
      })];
    }

    const plainMatch = rawTanggal.match(plainFullMonthRegex);
    if (plainMatch && months.includes(normalizeMonth(plainMatch[2]))) {
      return [
        this.createIssue({
          id: "tanggal_valid_plain",
          category: "Tanggal Surat",
          bboxId: "bbox-tanggal",
          severity: "success",
          title: "Tanggal Bulan Lengkap Diterima",
          desc: `Tanggal "${rawTanggal}" menggunakan nama bulan lengkap sesuai PUEBI.`
        }),
        this.createIssue({
          id: "tanggal_variation_city",
          category: "Variasi Format Wajar",
          bboxId: "bbox-tanggal",
          severity: "info",
          title: "Variasi Tanggal Tanpa Nama Kota",
          desc: `Penulisan "${rawTanggal}" sudah baku pada nama bulan; dapat ditambahkan nama kota (misal "Sukabumi, ${rawTanggal}").`
        })
      ];
    }

    return [this.createIssue({
      id: "tanggal_non_standard",
      category: "Tanggal Surat",
      bboxId: "bbox-tanggal",
      severity: "warning",
      title: "Penulisan Tanggal Tidak Sesuai PUEBI",
      desc: `Tercatat "${rawTanggal}" pada "${ctx.docLabel}". Bulan tidak boleh disingkat (misal "Okt" -> "Oktober") dan gunakan format "[Kota], [Tanggal] [Bulan Lengkap] [Tahun]".`,
      autofix: "Sukabumi, 23 Oktober 2026",
      deduction: 8
    })];
  }

  /**
   * Komponen 4: Tujuan Surat
   */
  evaluateRecipient(ctx) {
    const rawTujuan = (ctx.extracted.tujuan || "").trim();
    if (!rawTujuan) {
      return [this.createIssue({
        id: "tujuan_missing",
        category: "Tujuan Surat",
        bboxId: "bbox-tujuan",
        severity: "warning",
        title: "Pihak Tujuan Surat Belum Tercantum",
        desc: `Dokumen "${ctx.docLabel}" perlu mencantumkan penerima/tujuan surat secara jelas.`,
        autofix: "Yth. Ketua Badan Eksekutif Mahasiswa\ndi Tempat",
        deduction: 5
      })];
    }

    if (rawTujuan.toLowerCase().includes("kepada yth")) {
      return [this.createIssue({
        id: "tujuan_pleonasme",
        category: "Tujuan Surat",
        bboxId: "bbox-tujuan",
        severity: "warning",
        title: "Pleonasme: Penulisan 'Kepada Yth.'",
        desc: `Pada "${ctx.docLabel}", penulisan "${rawTujuan.split('\n')[0]}" menggabungkan 'Kepada' dan 'Yth.' (catatan PUEBI ringan; bentuk baku cukup 'Yth.').`,
        autofix: rawTujuan.replace(/kepada\s+yth[.,]?/i, "Yth."),
        deduction: 5
      })];
    }

    return [];
  }

  /**
   * Komponen 5: Isi Surat, Ejaan PUEBI & Variasi Rincian Acara
   */
  evaluateBodyAndSchedule(ctx) {
    const findings = [];
    const bodyText = (ctx.extracted.isi_text || ctx.extracted.raw_text || "").trim();

    if (bodyText.length < 15) {
      findings.push(this.createIssue({
        id: "isi_too_short",
        category: "Isi Surat",
        bboxId: "bbox-isi",
        severity: "warning",
        title: "Isi / Maksud Surat Terlalu Singkat",
        desc: `Badan surat pada "${ctx.docLabel}" belum menjabarkan maksud kegiatan atau informasi acara secara memadai.`,
        deduction: 8
      }));
    }

    let typoCount = 0;
    PUEBI_SPELL_CHECK.forEach((item) => {
      item.regex.lastIndex = 0;
      if (item.regex.test(ctx.fullText)) {
        typoCount++;
        findings.push(this.createIssue({
          id: `typo_${item.word}`,
          category: "Ejaan & Kata Baku (PUEBI)",
          bboxId: "bbox-isi",
          severity: "warning",
          title: `Kesalahan Kata Tidak Baku: "${item.word}"`,
          desc: `${item.explanation} (Terdeteksi pada "${ctx.docLabel}").`,
          autofix: `Ganti '${item.word}' menjadi '${item.correct}'`,
          deduction: 2
        }));
      }
    });

    if (typoCount === 0) {
      findings.push(this.createIssue({
        id: "puebi_clean",
        category: "Ejaan & Kata Baku (PUEBI)",
        bboxId: "bbox-isi",
        severity: "success",
        title: "Kaidah Bahasa & Ejaan Baku Terpenuhi",
        desc: `Tidak terdeteksi kata tidak baku atau singkatan informal pada "${ctx.docLabel}".`
      }));
    }

    const detectedScheduleVars = VARIATION_CONFIG.scheduleVariations
      .filter((rule) => rule.regex.test(ctx.fullText))
      .map((rule) => rule.label);

    if (detectedScheduleVars.length > 0) {
      findings.push(this.createIssue({
        id: "schedule_variation_note",
        category: "Variasi Format Wajar",
        bboxId: "bbox-isi",
        severity: "info",
        title: "Variasi Penulisan Rincian Acara Diterima",
        desc: `Terdeteksi ${detectedScheduleVars.join(" dan ")} yang merupakan variasi format wajar pada surat undangan/pemberitahuan kampus.`
      }));
    }

    return findings;
  }

  /**
   * Komponen 6: Penutup Surat
   */
  evaluateClosing(ctx) {
    const rawPenutup = (ctx.extracted.penutup || "").trim();
    const combinedClosing = `${rawPenutup} ${ctx.fullText}`.toLowerCase();

    if (VARIATION_CONFIG.closingPatterns.personalSingularRegex.test(rawPenutup)) {
      return [this.createIssue({
        id: "closing_personal_pronoun",
        category: "Penutup Surat",
        bboxId: "bbox-isi",
        severity: "warning",
        title: "Salam Penutup Bersifat Personal ('Hormat saya,')",
        desc: `Pada "${ctx.docLabel}", surat organisasi/kepanitiaan sebaiknya memakai salam penutup kolektif 'Hormat kami,' alih-alih 'Hormat saya,'.`,
        autofix: "Hormat kami,",
        deduction: 2
      })];
    }

    const hasClosingSignal = rawPenutup.length > 0 ||
      VARIATION_CONFIG.closingPatterns.collectiveKeywords.some((kw) => combinedClosing.includes(kw));

    if (!hasClosingSignal) {
      return [this.createIssue({
        id: "closing_variation_note",
        category: "Penutup Surat",
        bboxId: "bbox-isi",
        severity: "info",
        title: "Catatan Bagian Penutup Surat",
        desc: `Pastikan "${ctx.docLabel}" memuat kalimat penutup dan salam penutup kolektif ("Hormat kami,").`
      })];
    }

    return [];
  }

  /**
   * Komponen 7: Legalitas Tanda Tangan (2 vs 3 Pihak) & Stempel Organisasi
   */
  evaluateLegalAndStamp(preset, ctx) {
    const findings = [];
    const sigCount = Number(ctx.extracted.signature_count || 0);

    if (sigCount < preset.min_signatures) {
      findings.push(this.createIssue({
        id: "sig_insufficient",
        category: "Legalitas & Tanda Tangan",
        bboxId: "bbox-ttd",
        severity: "error",
        title: `Jumlah Tanda Tangan Kurang (Terdeteksi: ${sigCount}/${preset.min_signatures})`,
        desc: `Dokumen "${ctx.docLabel}" hanya memuat ${sigCount} penandatangan. Minimal diperlukan ${preset.min_signatures} pihak (Ketua & Sekretaris / Ketua Pelaksana).`,
        autofix: "Lengkapi kolom tanda tangan Ketua dan Sekretaris berdampingan.",
        deduction: 20
      }));
    } else {
      const isThreeParty = sigCount >= 3;
      findings.push(this.createIssue({
        id: "sig_valid",
        category: "Legalitas & Tanda Tangan",
        bboxId: "bbox-ttd",
        severity: "success",
        title: isThreeParty
          ? "Tanda Tangan Lengkap (3 Pihak + Mengetahui)"
          : "Tanda Tangan Pejabat Terdeteksi Lengkap",
        desc: isThreeParty
          ? `Terdeteksi ${sigCount} penandatangan sesuai ${VARIATION_CONFIG.signatureProfiles.committeeThreeLabel}.`
          : `Terdeteksi ${sigCount} penandatangan sesuai ${VARIATION_CONFIG.signatureProfiles.standardTwoLabel}.`
      }));
    }

    if (preset.require_stamp) {
      if (!ctx.extracted.has_official_stamp) {
        findings.push(this.createIssue({
          id: "stamp_missing",
          category: "Stempel Organisasi",
          bboxId: "bbox-ttd",
          severity: "error",
          title: "Stempel Basah Organisasi Tidak Terdeteksi",
          desc: `Dokumen "${ctx.docLabel}" belum memiliki cap/stempel resmi organisasi pada area tanda tangan.`,
          autofix: "Bubuhkan cap stempel resmi organisasi pada area tanda tangan pimpinan.",
          deduction: 15
        }));
      } else {
        findings.push(this.createIssue({
          id: "stamp_valid",
          category: "Stempel Organisasi",
          bboxId: "bbox-ttd",
          severity: "success",
          title: "Cap Stempel Resmi Terverifikasi",
          desc: `Cap stempel organisasi terdeteksi pada dokumen "${ctx.docLabel}".`
        }));
      }
    }

    return findings;
  }

  /**
   * Menjalankan orkestrasi evaluasi 7 komponen inti pada dokumen aktif
   */
  evaluate(doc) {
    const preset = this.getCurrentPreset();
    const ctx = this.buildDocumentContext(doc);

    const issues = [
      ...this.evaluateKop(doc, preset, ctx),
      ...this.evaluateMetadata(preset, ctx),
      ...this.evaluateDate(ctx),
      ...this.evaluateRecipient(ctx),
      ...this.evaluateBodyAndSchedule(ctx),
      ...this.evaluateClosing(ctx),
      ...this.evaluateLegalAndStamp(preset, ctx)
    ];

    const totalDeductions = issues.reduce((sum, item) => sum + (item.deduction || 0), 0);
    const finalScore = Math.max(0, 100 - totalDeductions);

    let statusLabel = "Lolos Validasi";
    let statusClass = "pass";

    if (finalScore < 60) {
      statusLabel = "Format Ditolak (Kritis)";
      statusClass = "fail";
    } else if (finalScore < 85) {
      statusLabel = "Perlu Perbaikan (Revisi)";
      statusClass = "warn";
    }

    return {
      score: finalScore,
      statusLabel,
      statusClass,
      presetUsed: preset.name,
      detectedEntity: ctx.matchedEntity ? ctx.matchedEntity.label : null,
      issues,
      summary: {
        totalIssues: issues.filter((i) => i.severity === 'error' || i.severity === 'warning').length,
        errors: issues.filter((i) => i.severity === 'error').length,
        warnings: issues.filter((i) => i.severity === 'warning').length,
        variations: issues.filter((i) => i.severity === 'info').length,
        passes: issues.filter((i) => i.severity === 'success').length
      }
    };
  }
}

// Global instance & konfigurasi publik
window.rulesEngine = new RulesEngine();
window.RULE_PRESETS = RULE_PRESETS;
window.VARIATION_CONFIG = VARIATION_CONFIG;
