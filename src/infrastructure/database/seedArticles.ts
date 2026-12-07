import { resolve } from 'node:path'
import { config } from '../../config/env'
import { ensureBucket, putObject } from '../storage/objectStorage'
import { getOwnerPool } from './client'
import { SEED_IDS } from './seed'

/**
 * Artikel contoh (FR-EDU) + foto sampulnya untuk development:
 *   bun run seed            → data awal (admin, dusun, laporan)
 *   bun run seed:articles   → 6 artikel contoh; sampul dari seed-assets/articles/ diunggah ke
 *                             RustFS (atau folder uploads/ bila S3 tidak diisi) di photos/articles/
 * Idempoten: dijalankan ulang = artikel & foto ditimpa, tidak dobel.
 * Sampul artikel terbit bisa dibuka publik lewat GET /api/v1/storage/photos/articles/<slug>.jpg
 * (RLS media mengikuti artikelnya); sampul draf hanya untuk admin.
 */

interface SampleArticle {
  slug: string
  judul: string
  ringkasan: string
  /** Markdown sederhana: paragraf, `## subjudul`, `- poin`, `**tebal**`. */
  isi: string
  kategori: 'pengumuman' | 'edukasi' | 'panduan' | 'berita'
  status: 'draf' | 'terbit'
  pinned: boolean
  publishedAt: string | null
}

const COVER_WIDTH = 1200
const COVER_HEIGHT = 675

export const SAMPLE_ARTICLES: readonly SampleArticle[] = [
  {
    slug: 'jadwal-dropping-air-bersih-dusun-ngoho',
    judul: 'Jadwal Penyaluran Air Bersih Dusun Ngoho Pekan Ini',
    ringkasan:
      'Pemerintah Desa Kemitir bersama BPBD menyalurkan air bersih ke Dusun Ngoho pada Selasa dan Jumat pekan ini. Siapkan wadah bersih di titik kumpul.',
    isi: `Menindaklanjuti laporan warga dengan status **Siaga** di wilayah RT 01 hingga RT 04 Dusun Ngoho, Pemerintah Desa Kemitir bersama BPBD Kabupaten Semarang menjadwalkan penyaluran air bersih.

## Jadwal
- **Selasa** pukul 08.00 s/d 11.00 WIB
- **Jumat** pukul 08.00 s/d 11.00 WIB

## Titik kumpul
- Halaman Balai Dusun Ngoho
- Pertigaan dekat mushola RT 03 RW 03 Dusun Ngoho

## Yang perlu disiapkan warga
- Jeriken atau ember bersih bertutup, maksimal 4 wadah per KK
- Antre sesuai urutan kedatangan; lansia dan ibu hamil didahulukan

Bila sumur di rumah Anda mengering di luar jadwal ini, laporkan langsung lewat tombol **Lapor Kekeringan** di WebGIS atau aplikasi warga agar masuk ke prioritas penyaluran berikutnya.`,
    kategori: 'pengumuman',
    status: 'terbit',
    pinned: true,
    publishedAt: '2026-12-01T07:00:00.000Z',
  },
  {
    slug: 'mengenal-status-kekeringan-desa',
    judul: 'Mengenal Status Kekeringan: Normal, Waspada, Siaga, dan Awas',
    ringkasan:
      'Empat tingkat status kekeringan dipakai di peta dan laporan desa. Kenali artinya agar warga tahu langkah yang perlu diambil.',
    isi: `Peta risiko dan laporan warga di Kemitir Tangguh memakai empat tingkat status kekeringan. Warnanya sama di aplikasi HP dan WebGIS desa.

## Normal (hijau)
Ketersediaan air sumur dan irigasi masih mencukupi kebutuhan harian.

## Waspada (kuning)
Debit mata air mulai turun. Warga mulai menghemat air dan memeriksa kondisi sumur secara berkala.

## Siaga (oranye)
Sebagian sumur warga mengering. Desa mengatur jadwal distribusi air bersih dari tandon atau embung.

## Awas (merah)
Krisis air bersih meluas dan lahan pertanian terdampak. Penanganan utama adalah dropping air bersih dan pendataan KK terdampak.

Status di peta diperbarui dari laporan warga yang sudah **diverifikasi** admin desa, jadi semakin banyak laporan akurat, semakin tepat penanganannya.`,
    kategori: 'edukasi',
    status: 'terbit',
    pinned: false,
    publishedAt: '2026-11-28T03:00:00.000Z',
  },
  {
    slug: 'tips-hemat-air-musim-kemarau',
    judul: 'Tips Hemat Air di Musim Kemarau untuk Rumah Tangga',
    ringkasan:
      'Langkah sederhana menghemat air di rumah: menampung air bekas, memperbaiki kebocoran, dan mengatur jadwal menyiram tanaman.',
    isi: `Musim kemarau membuat debit sumur dan mata air di Kemitir menurun. Beberapa kebiasaan kecil berikut bisa menghemat banyak air.

## Di dalam rumah
- Perbaiki keran dan pipa yang bocor; tetesan kecil bisa membuang puluhan liter per hari
- Gunakan gayung atau ember saat mandi, bukan air mengalir terus
- Tampung air bekas cucian beras dan sayur untuk menyiram tanaman

## Di kebun dan ternak
- Siram tanaman pagi atau sore hari agar air tidak cepat menguap
- Beri mulsa (jerami atau daun kering) di sekitar tanaman untuk menjaga kelembapan tanah
- Bersihkan tempat minum ternak secara rutin agar air tidak terbuang

## Simpan air dengan aman
Tutup rapat tandon dan jeriken agar air tetap bersih dan tidak menjadi sarang nyamuk.`,
    kategori: 'edukasi',
    status: 'terbit',
    pinned: false,
    publishedAt: '2026-11-25T02:00:00.000Z',
  },
  {
    slug: 'cara-melapor-kondisi-kekeringan-lewat-aplikasi',
    judul: 'Cara Melapor Kondisi Kekeringan Lewat Aplikasi Kemitir Tangguh',
    ringkasan:
      'Panduan singkat mengirim laporan kekeringan dari HP: lokasi GPS otomatis, foto kondisi, dan pantau status verifikasinya.',
    isi: `Laporan warga membantu desa mengetahui lokasi yang paling membutuhkan air bersih. Berikut caranya.

## Langkah melapor
- Masuk ke aplikasi dengan akun Google atau email dan kata sandi
- Buka menu **Lapor**
- Tekan **Ambil GPS Otomatis** saat berada di lokasi
- Ambil foto kondisi sumur, sawah, atau sumber air
- Pilih tingkat keparahan, isi keterangan singkat, lalu kirim

## Setelah laporan terkirim
Admin desa akan memverifikasi laporan Anda. Laporan yang sudah diverifikasi tampil di peta risiko desa dan menjadi dasar prioritas penanganan.

Tidak ada sinyal? Laporan tetap tersimpan di HP dan akan dikirim otomatis saat koneksi kembali.`,
    kategori: 'panduan',
    status: 'terbit',
    pinned: false,
    publishedAt: '2026-11-20T04:00:00.000Z',
  },
  {
    slug: 'kerja-bakti-membersihkan-embung-desa',
    judul: 'Warga dan Mahasiswa KKNT Kerja Bakti Membersihkan Embung Desa',
    ringkasan:
      'Puluhan warga bersama mahasiswa KKNT membersihkan sedimen dan sampah di embung desa agar daya tampung air meningkat menjelang puncak kemarau.',
    isi: `Minggu pagi, puluhan warga Desa Kemitir bersama mahasiswa KKNT bergotong royong membersihkan embung desa.

Kegiatan meliputi pengangkatan sedimen di tepi embung, pembersihan sampah plastik, dan perbaikan saluran masuk air. Dengan berkurangnya endapan, daya tampung embung diharapkan meningkat sehingga cadangan air untuk pertanian dan kebutuhan darurat lebih terjaga.

## Rencana lanjutan
- Pemasangan papan penanda batas aman embung
- Penanaman pohon penahan erosi di sekitar tanggul
- Pemantauan ketinggian air embung yang akan ditampilkan di WebGIS desa

Terima kasih kepada seluruh warga yang telah meluangkan waktu dan tenaga.`,
    kategori: 'berita',
    status: 'terbit',
    pinned: false,
    publishedAt: '2026-11-16T01:30:00.000Z',
  },
  {
    slug: 'rencana-sumur-bor-dusun-kemitir',
    judul: 'Rencana Sumur Bor untuk Dusun Rawan Kering (Draf)',
    ringkasan: 'Draf rencana pembangunan sumur bor berdasarkan data laporan dan peta risiko kekeringan.',
    isi: `Draf ini belum diterbitkan dan hanya terlihat oleh admin.

## Usulan lokasi
- Dusun dengan laporan status Siaga/Awas terbanyak selama dua musim kemarau terakhir

## Data yang masih dibutuhkan
- Hasil survei geolistrik
- Estimasi anggaran dan sumber dana`,
    kategori: 'berita',
    status: 'draf',
    pinned: false,
    publishedAt: null,
  },
]

export const articleCoverKey = (slug: string) => `photos/articles/${slug}.jpg`

export async function seedArticles(): Promise<void> {
  // Unggah sampul dulu: bila storage gagal, database belum menunjuk ke foto yang tidak ada
  await ensureBucket()
  const sizes = new Map<string, number>()
  for (const article of SAMPLE_ARTICLES) {
    const file = Bun.file(resolve(import.meta.dir, '../../../seed-assets/articles', `${article.slug}.jpg`))
    if (!(await file.exists())) {
      throw new Error(`Sampul tidak ditemukan: seed-assets/articles/${article.slug}.jpg`)
    }
    const bytes = new Uint8Array(await file.arrayBuffer())
    await putObject(articleCoverKey(article.slug), bytes)
    sizes.set(article.slug, bytes.byteLength)
  }

  const pool = getOwnerPool()
  await pool.begin(async (tx) => {
    await tx.unsafe(
      `SELECT set_config('app.user_id', $1, true), set_config('app.user_role', 'admin', true)`,
      [SEED_IDS.adminUserId]
    )
    const [admin] = await tx.unsafe(`SELECT id FROM users WHERE id = $1::uuid`, [SEED_IDS.adminUserId])
    if (!admin) throw new Error('Admin seed belum ada. Jalankan "bun run seed" dulu.')

    for (const a of SAMPLE_ARTICLES) {
      const [row] = await tx.unsafe(
        `INSERT INTO articles (slug, judul, ringkasan, isi, cover_key, kategori, status, pinned, published_at, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz, $10::uuid)
         ON CONFLICT (slug) DO UPDATE SET
           judul = EXCLUDED.judul, ringkasan = EXCLUDED.ringkasan, isi = EXCLUDED.isi,
           cover_key = EXCLUDED.cover_key, kategori = EXCLUDED.kategori, status = EXCLUDED.status,
           pinned = EXCLUDED.pinned, published_at = EXCLUDED.published_at
         RETURNING id`,
        [
          a.slug,
          a.judul,
          a.ringkasan,
          a.isi,
          articleCoverKey(a.slug),
          a.kategori,
          a.status,
          a.pinned,
          a.publishedAt,
          SEED_IDS.adminUserId,
        ]
      )
      await tx.unsafe(
        `INSERT INTO media (storage_key, mime, size_bytes, width, height, uploaded_by, article_id, confirmed_at)
         VALUES ($1, 'image/jpeg', $2, $3, $4, $5::uuid, $6::uuid, NOW())
         ON CONFLICT (storage_key) DO UPDATE SET
           size_bytes = EXCLUDED.size_bytes, article_id = EXCLUDED.article_id, confirmed_at = NOW()`,
        [
          articleCoverKey(a.slug),
          sizes.get(a.slug),
          COVER_WIDTH,
          COVER_HEIGHT,
          SEED_IDS.adminUserId,
          (row as { id: string }).id,
        ]
      )
    }
  })
}

if (import.meta.main) {
  const target = config.isS3Configured ? `RustFS bucket "${config.S3_BUCKET}"` : `folder ${config.LOCAL_UPLOAD_DIR}`
  seedArticles()
    .then(() => {
      console.log(`[SEED] ${SAMPLE_ARTICLES.length} artikel contoh tersimpan; sampul di ${target} (photos/articles/).`)
      process.exit(0)
    })
    .catch((err) => {
      console.error('[SEED ERROR]', err instanceof Error ? err.message : err)
      process.exit(1)
    })
}
