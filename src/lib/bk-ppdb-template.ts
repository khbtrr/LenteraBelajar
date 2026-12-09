import { DEFAULT_LIKERT_4_OPTIONS, DEFAULT_PPDB_IDENTITY_FIELDS } from './bk-assessment-scoring';

export const PPDB_TEMPLATE_ASPECTS = [
  { key: 'kedisiplinan', name: 'Kedisiplinan dan tanggung jawab', shortName: 'Kedisiplinan' },
  { key: 'interaksi', name: 'Interaksi dan kerja sama', shortName: 'Interaksi & kerja sama' },
  { key: 'kemandirian', name: 'Kemandirian dan pengambilan keputusan', shortName: 'Kemandirian & keputusan' },
  { key: 'pengendalian', name: 'Pengendalian diri dan kematangan emosi', shortName: 'Pengendalian diri' },
  { key: 'etika', name: 'Etika dan sikap menghargai orang lain', shortName: 'Etika' },
  { key: 'motivasi', name: 'Motivasi dan kesiapan belajar', shortName: 'Motivasi belajar' },
] as const;

export const PPDB_TEMPLATE_PART_A_QUESTIONS: { aspectKey: (typeof PPDB_TEMPLATE_ASPECTS)[number]['key']; text: string }[] = [
  // 1. Kedisiplinan dan tanggung jawab (5 item, maks 20)
  { aspectKey: 'kedisiplinan', text: 'Saya berusaha hadir dan mengikuti kegiatan sekolah sesuai jadwal yang telah ditetapkan.' },
  { aspectKey: 'kedisiplinan', text: 'Saya berusaha datang tepat waktu meskipun harus mengatur kegiatan sejak sebelumnya.' },
  { aspectKey: 'kedisiplinan', text: 'Saya berusaha menaati tata tertib sekolah meskipun tidak sedang diawasi.' },
  { aspectKey: 'kedisiplinan', text: 'Saya menyelesaikan tugas sekolah sesuai waktu yang telah disepakati.' },
  { aspectKey: 'kedisiplinan', text: 'Jika melakukan kesalahan, saya bersedia mengakui dan memperbaikinya.' },

  // 2. Interaksi dan kerja sama (6 item, maks 24)
  { aspectKey: 'interaksi', text: 'Saya berusaha mendengarkan pendapat teman meskipun berbeda dengan pendapat saya.' },
  { aspectKey: 'interaksi', text: 'Saat mengerjakan tugas kelompok, saya ikut mengambil bagian dan menyelesaikan tanggung jawab saya.' },
  { aspectKey: 'interaksi', text: 'Saya dapat menyampaikan ketidaksetujuan kepada teman dengan cara yang baik.' },
  { aspectKey: 'interaksi', text: 'Ketika terjadi perbedaan pendapat, saya berusaha mencari jalan keluar bersama.' },
  { aspectKey: 'interaksi', text: 'Saya bersedia membantu teman ketika mereka mengalami kesulitan, sesuai kemampuan saya.' },
  { aspectKey: 'interaksi', text: 'Saya dapat bekerja sama dengan teman yang memiliki kebiasaan atau latar belakang berbeda.' },

  // 3. Kemandirian dan pengambilan keputusan (6 item, maks 24)
  { aspectKey: 'kemandirian', text: 'Saya berusaha menyelesaikan keperluan pribadi dan tugas sekolah tanpa selalu diingatkan.' },
  { aspectKey: 'kemandirian', text: 'Sebelum mengambil keputusan, saya mempertimbangkan akibatnya bagi diri sendiri dan orang lain.' },
  { aspectKey: 'kemandirian', text: 'Ketika mendapat ajakan teman, saya mempertimbangkan terlebih dahulu apakah ajakan itu sesuai dengan prinsip saya.' },
  { aspectKey: 'kemandirian', text: 'Jika menghadapi masalah, saya mencoba mencari beberapa cara untuk mengatasinya.' },
  { aspectKey: 'kemandirian', text: 'Saya berani meminta bantuan ketika masalah tidak dapat saya selesaikan sendiri.' },
  { aspectKey: 'kemandirian', text: 'Saya berusaha bertanggung jawab atas pilihan yang sudah saya ambil.' },

  // 4. Pengendalian diri dan kematangan emosi (5 item, maks 20)
  { aspectKey: 'pengendalian', text: 'Ketika merasa marah atau kecewa, saya berusaha menenangkan diri sebelum bertindak.' },
  { aspectKey: 'pengendalian', text: 'Saat menghadapi hal yang tidak sesuai harapan, saya berusaha mengelola perasaan dengan baik.' },
  { aspectKey: 'pengendalian', text: 'Ketika menerima kritik, saya mencoba memahami isi masukan sebelum menanggapinya.' },
  { aspectKey: 'pengendalian', text: 'Saat menghadapi masalah, saya berusaha tidak mengambil keputusan secara terburu-buru.' },
  { aspectKey: 'pengendalian', text: 'Jika perkataan atau tindakan saya menimbulkan masalah, saya bersedia membicarakannya dengan tenang.' },

  // 5. Etika dan sikap menghargai orang lain (6 item, maks 24)
  { aspectKey: 'etika', text: 'Saya menjaga ucapan agar tidak merendahkan atau mempermalukan orang lain.' },
  { aspectKey: 'etika', text: 'Saya meminta izin sebelum menggunakan barang milik orang lain.' },
  { aspectKey: 'etika', text: 'Saya menjaga cerita, foto, atau informasi pribadi teman agar tidak tersebar tanpa izin.' },
  { aspectKey: 'etika', text: 'Saya menghormati batasan pribadi teman, termasuk ketika mereka tidak ingin diganggu.' },
  { aspectKey: 'etika', text: 'Jika candaan saya membuat teman tidak nyaman, saya bersedia menghentikannya.' },
  { aspectKey: 'etika', text: 'Saya berusaha memperlakukan teman dengan sopan meskipun kami tidak selalu sependapat.' },

  // 6. Motivasi dan kesiapan belajar (5 item, maks 20)
  { aspectKey: 'motivasi', text: 'Saya menyiapkan perlengkapan dan kebutuhan belajar sebelum kegiatan sekolah dimulai.' },
  { aspectKey: 'motivasi', text: 'Saya berusaha tetap mengikuti pelajaran meskipun materi yang dibahas terasa sulit.' },
  { aspectKey: 'motivasi', text: 'Ketika belum memahami pelajaran, saya mencoba bertanya atau mencari penjelasan tambahan.' },
  { aspectKey: 'motivasi', text: 'Saya mengatur waktu agar tugas sekolah dan kegiatan pribadi dapat berjalan seimbang.' },
  { aspectKey: 'motivasi', text: 'Saya memiliki tujuan yang ingin saya capai melalui kegiatan belajar di sekolah.' },
];

export const PPDB_TEMPLATE_PART_B_QUESTIONS: { text: string; helpText?: string }[] = [
  { text: 'Apakah ada cara belajar tertentu yang membuat kamu lebih mudah memahami pelajaran?' },
  { text: 'Apakah kamu membutuhkan bantuan saat melihat, mendengar, bergerak, atau berkomunikasi di sekolah?' },
  { text: 'Apakah ada pelajaran atau kegiatan belajar yang selama ini terasa sulit bagimu dan ingin kamu ceritakan kepada guru BK?' },
  { text: 'Apakah saat di SMP kamu pernah mendapatkan bantuan khusus agar lebih mudah mengikuti pembelajaran?' },
  {
    text: 'Apakah ada kondisi kesehatan atau hal lain yang perlu diketahui sekolah agar kamu bisa belajar dengan nyaman dan aman?',
    helpText: 'Kamu tidak perlu menuliskan nama penyakit atau diagnosis, cukup sampaikan hal yang perlu diketahui sekolah.',
  },
  { text: 'Apakah kamu ingin bercerita secara pribadi kepada guru BK jika ada kesulitan atau kebutuhan selama belajar di sekolah?' },
];

export const PPDB_TEMPLATE_SCORE_BANDS = [
  {
    minScore: 33,
    maxScore: 52,
    isPercentage: false,
    label: 'Perlu banyak bimbingan',
    description: 'Siswa masih membutuhkan pendampingan dalam mengembangkan kebiasaan dan perilaku positif.',
    colorToken: 'rose',
  },
  {
    minScore: 53,
    maxScore: 79,
    isPercentage: false,
    label: 'Perlu pengembangan',
    description: 'Siswa sudah menunjukkan beberapa kebiasaan positif, tetapi masih ada hal yang perlu ditingkatkan.',
    colorToken: 'amber',
  },
  {
    minScore: 80,
    maxScore: 105,
    isPercentage: false,
    label: 'Berkembang dengan baik',
    description: 'Siswa sudah menunjukkan banyak kebiasaan positif dan perlu terus mempertahankannya.',
    colorToken: 'sky',
  },
  {
    minScore: 106,
    maxScore: 132,
    isPercentage: false,
    label: 'Sangat baik',
    description: 'Siswa menunjukkan banyak kebiasaan positif yang sudah berkembang dengan baik.',
    colorToken: 'emerald',
  },
];

export function buildPpdbTemplatePayload(periodLabel = 'PPDB 2027') {
  return {
    title: `Instrumen Asesmen Awal Calon Peserta Didik Baru (${periodLabel})`,
    periodLabel,
    accessMode: 'PUBLIC' as const,
    purposeText:
      'Memetakan kebiasaan dan kebutuhan dukungan calon peserta didik sebagai dasar layanan BK dan persiapan dukungan sekolah.',
    usageDisclaimer:
      'Instrumen ini merupakan pemetaan awal, bukan tes psikologi atau diagnosis, bukan alat ukur kenakalan yang tervalidasi, dan bukan dasar tunggal untuk menerima atau menolak calon siswa.',
    instructionsText:
      'Baca setiap pernyataan, lalu pilih tingkat kesesuaiannya dengan keadaan dan kebiasaan diri Anda. Jawablah berdasarkan keadaan yang paling sering Anda alami, bukan berdasarkan jawaban yang dianggap paling baik. Tidak ada siswa yang harus selalu sempurna; jawaban jujur membantu sekolah memahami dukungan yang mungkin diperlukan.',
    scaleLegendText: '1 = Sangat Tidak Sesuai | 2 = Kurang Sesuai | 3 = Sesuai | 4 = Sangat Sesuai',
    followUpPolicyText:
      'Hasil digunakan sebagai pemetaan awal untuk percakapan dan perencanaan dukungan BK, bukan sebagai label karakter atau dasar tunggal keputusan penerimaan.',
    completionMessage:
      'Terima kasih telah mengisi angket pemetaan awal. Jawaban Anda telah diterima dengan aman oleh tim Bimbingan dan Konseling sekolah untuk perencanaan layanan dukungan belajar.',
    identityFields: DEFAULT_PPDB_IDENTITY_FIELDS,
    likertOptions: DEFAULT_LIKERT_4_OPTIONS,
    aspects: PPDB_TEMPLATE_ASPECTS,
    partAQuestions: PPDB_TEMPLATE_PART_A_QUESTIONS,
    partBQuestions: PPDB_TEMPLATE_PART_B_QUESTIONS,
    scoreBands: PPDB_TEMPLATE_SCORE_BANDS,
  };
}
