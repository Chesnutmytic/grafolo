# PRD — BukaKelas

**Versi:** 1.0 (MVP)  
**Status:** Draft untuk direview  
**Tanggal:** 31 Desember 2026  
**Nama kerja:** BukaKelas  
**Rujukan desain:** [DESIGN.md](./DESIGN.md)

## 1. Ringkasan

BukaKelas adalah website satu halaman tanpa login yang membantu guru mendapatkan 3 ide aktivitas pembuka kelas. Guru mengisi mata pelajaran, jenjang, dan durasi, lalu aplikasi menampilkan tiga ide yang masing-masing muat dalam durasi tersebut dan siap dicoba di kelas.

## 2. Masalah

Guru sering butuh pemanasan singkat sebelum masuk materi. Mencari ide di internet atau buku memakan waktu, belum tentu sesuai jenjang, dan tetap harus disesuaikan sendiri dengan durasi serta kondisi kelas. BukaKelas mempersingkat langkah itu menjadi satu form dan tiga kartu ide.

## 3. Tujuan dan metrik

**Tujuan MVP**

- Guru mendapat 3 ide yang layak dipakai tanpa membuat akun.
- Waktu dari klik "Buat 3 ide" sampai kartu tampil di bawah 15 detik.
- Setiap ide realistis dijalankan di kelas biasa dengan alat minimal.

**Metrik awal** (dibaca dari log server, tanpa alat analytics tambahan)

| Metrik | Target |
| --- | --- |
| Waktu respons cache hit | p50 < 1 detik |
| Waktu generasi baru | p50 < 12 detik, p95 < 20 detik |
| Permintaan valid yang menghasilkan 3 kartu | ≥ 95% (di luar 429 dan gangguan penyedia AI) |
| Kartu terisi per hasil | selalu 3 dari 3 |

## 4. Pengguna

Guru SD/MI, SMP/MTs, SMA/MA, dan SMK di Indonesia. Mereka membuka aplikasi di sela persiapan mengajar, sering lewat HP, dan butuh hasil cepat tanpa proses daftar.

## 5. Keputusan produk (asumsi MVP)

1. **Sumber ide:** LLM dengan keluaran JSON tervalidasi, lalu disimpan di cache Postgres. Alternatif bank aktivitas kurasi tanpa AI bisa dipakai, tetapi PRD ini memakai asumsi AI.
2. **Tanpa akun:** tidak ada login, profil, atau data pribadi. Tidak ada riwayat yang bisa dilihat pengguna.
3. **Durasi tetap:** pilihan 5, 10, atau 15 menit (default 10). Setiap ide harus selesai dalam durasi tersebut, bukan total ketiganya.
4. **Tiga ide selalu:** tidak ada pilihan jumlah ide lain.
5. **Hasil tidak bertahan setelah reload:** tidak ada URL berbagi atau penyimpanan riwayat. Cukup salin teks ide.
6. **Batasan tanpa login:** 30 permintaan POST per IP per jam, IP disimpan dalam bentuk hash.

## 6. Alur utama

1. Guru membuka `/` (satu-satunya halaman).
2. Mengisi **Mata pelajaran** (2–60 karakter), memilih **Jenjang**, dan memilih **Durasi**.
3. Menekan **Buat 3 ide**.
4. Melihat status memuat, lalu 3 kartu ide:
   - ide 1, 2, dan 3 memakai format berbeda;
   - tiap kartu berisi judul, ringkasan, 3–4 langkah, alat (atau "Tanpa alat"), dan tips guru.
5. Guru bisa **Salin** satu ide, menekan **Cari ide lain** untuk mendapat 3 ide baru dengan input yang sama, atau mengubah input lalu membuat ulang.

## 7. Kebutuhan fungsional

| ID | Kebutuhan | Prioritas |
| --- | --- | --- |
| FR-01 | Halaman `/` menampilkan form: Mata pelajaran (teks), Jenjang (pilihan), Durasi (5/10/15 menit, default 10), dan tombol "Buat 3 ide". | Wajib |
| FR-02 | Validasi di klien dan server: mapel wajib 2–60 karakter, jenjang salah satu dari 4 pilihan, durasi salah satu dari 3 pilihan. Pesan error tampil di dekat field. | Wajib |
| FR-03 | Saat diproses, tombol nonaktif dan berubah menjadi "Menyiapkan ide…", area hasil menampilkan 3 kartu skeleton. Permintaan ganda dicegah. | Wajib |
| FR-04 | Hasil sukses selalu berisi tepat 3 kartu ide dengan field sesuai bagian 8. Heading hasil menyebut mapel, jenjang, dan durasi. | Wajib |
| FR-05 | Tombol "Salin" menyalin satu ide dalam format teks polos dan menampilkan umpan balik "Tersalin" selama 2 detik. Jika clipboard gagal, tampilkan pesan gagal dan teks tetap bisa diseleksi manual. | Wajib |
| FR-06 | "Cari ide lain" meminta set baru dengan input yang sama, menonaktifkan tombol saat proses, dan mengganti ketiga kartu. Tidak boleh mengembalikan cache lama. | Wajib |
| FR-07 | Jika generasi gagal atau melewati batas waktu, input tetap utuh dan tampil pesan error dengan tombol "Coba lagi". | Wajib |
| FR-08 | Jika batas permintaan tercapai, tampil pesan 429 beserta jam kapan bisa mencoba lagi. | Wajib |
| FR-09 | Permintaan dengan mapel, jenjang, dan durasi yang sama (setelah normalisasi) memakai cache berumur 7 hari. | Wajib |
| FR-10 | Setelah hasil muncul, fokus berpindah ke heading hasil dan pembaca layar mengumumkan "3 ide berhasil dibuat". | Wajib |

## 8. Konten ide

Setiap ide wajib memiliki field berikut:

| Field | Aturan |
| --- | --- |
| `title` | Maksimal 8 kata, spesifik dan menarik, tanpa klaim berlebihan. |
| `summary` | 1–2 kalimat, menjelaskan aktivitas dan tujuannya. |
| `steps` | 3–4 langkah berurutan, masing-masing satu kalimat perintah yang bisa langsung diikuti guru. |
| `materials` | 0–3 alat sederhana yang umum ada di kelas. Array kosong ditampilkan sebagai "Tanpa alat". |
| `tip` | 1 kalimat saran praktis untuk guru. |

**Aturan kualitas untuk ketiga ide**

- Selesai dalam durasi yang dipilih dan sesuai jenjang.
- Relevan dengan mata pelajaran, tanpa mengandaikan materi yang belum tentu sudah dipelajari siswa.
- Berbeda format satu sama lain (misalnya permainan singkat, diskusi berpasangan, menulis/refleksi).
- Bisa dijalankan di ruang kelas biasa, tanpa internet, perangkat pribadi siswa, atau ruang tambahan.
- Tanpa kontak fisik, gerakan berisiko, atau aktivitas yang membuat siswa malu.
- Netral dan inklusif: hindari politik, SARA, kekerasan, dan komentar tentang tubuh.
- Bahasa Indonesia yang jelas dan ringkas.

## 9. Aturan server dan data

Rincian skema dan kontrak ada di DESIGN.md. Ringkasan:

- **Normalisasi input:** trim, huruf kecil, spasi berurutan menjadi satu spasi.
- **Cache:** kunci `sha256(mapel_normal|jenjang|durasi)`. Set yang tersimpan dipakai ulang bila umurnya ≤ 7 hari. Refresh melewati cache dan mengirim judul ide sebelumnya agar model menghindarinya.
- **Batas permintaan:** 30 POST per IP hash per jam (fixed window). Permintaan ke-31 mendapat 429.
- **Privasi:** IP di-hash dengan HMAC dan salt server; tidak menyimpan IP mentah. Tidak ada cookie autentikasi.
- **Tabel:** `activity_sets` (hasil dan cache) dan `rate_limits` (penghitung permintaan). Tidak ada tabel pengguna.
- **Retensi:** set lebih dari 7 hari tidak dipakai lagi sebagai cache; penghapusan baris lama boleh dilakukan manual atau terjadwal di luar MVP.

## 10. API ringkas

`POST /api/ideas`

```json
{
  "subject": "Matematika",
  "level": "SD/MI",
  "duration": 10,
  "refresh": false
}
```

Respons sukses `200`:

```json
{
  "data": {
    "id": "uuid",
    "subject": "Matematika",
    "level": "SD/MI",
    "duration": 10,
    "cached": false,
    "ideas": [
      {
        "title": "Hitung Cepat Berpasangan",
        "summary": "Siswa berpasangan menjawab soal hitungan singkat secara bergantian.",
        "steps": ["Bagi kelas menjadi pasangan.", "Guru membacakan satu soal.", "Pasangan bergantian menjawab, lalu bertukar peran."],
        "materials": ["Papan tulis"],
        "tip": "Mulai dari soal yang mudah agar semua siswa ikut mencoba."
      }
    ]
  }
}
```

`ideas` selalu berisi 3 elemen. Kode error: `400 INVALID_INPUT`, `429 RATE_LIMITED`, `502 GENERATION_FAILED`.

## 11. Kebutuhan non-fungsional

- **Performa:** halaman awal ringan dan bisa dipakai di koneksi seluler; cache hit di bawah 1 detik; generasi baru timeout 20 detik.
- **Responsif:** rapi dari lebar 360px sampai desktop 1280px tanpa scroll horizontal.
- **Aksesibilitas:** target WCAG 2.1 AA, seluruh form bisa dioperasikan dengan keyboard, label eksplisit, kontras teks memadai, `prefers-reduced-motion` dihormati.
- **Kompatibilitas:** dua versi terbaru Chrome, Safari, Edge, dan Firefox (desktop dan Android/iOS).
- **Keamanan:** validasi server, query berparameter, keluaran AI ditampilkan sebagai teks (bukan HTML), secret hanya di server, prompt pengguna diperlakukan sebagai data.
- **Transparansi:** footer menyatakan ide dibuat dengan bantuan AI dan perlu disesuaikan guru.

## 12. Kriteria penerimaan

- [ ] Membuka `/` langsung menampilkan form tanpa layar login atau redirect.
- [ ] Submit dengan mapel kosong tidak memanggil API dan menampilkan error di field.
- [ ] Submit valid menampilkan loading, lalu tepat 3 kartu; tiap kartu punya judul, ringkasan, 3–4 langkah, alat atau "Tanpa alat", dan tips.
- [ ] Mengubah mapel/jenjang/durasi lalu submit mengganti heading dan ketiga kartu sesuai input baru.
- [ ] "Cari ide lain" memanggil generasi baru, bukan cache, dan tidak menampilkan judul yang sama dengan set sebelumnya (diminta lewat prompt; jika model tetap mengulang, hasil tetap ditampilkan).
- [ ] "Salin" menyalin teks lengkap satu ide; label berubah menjadi "Tersalin" lalu kembali setelah 2 detik.
- [ ] Saat API gagal, input tidak hilang dan "Coba lagi" mengulang permintaan.
- [ ] Permintaan ke-31 dari IP yang sama dalam satu jam mendapat 429 dan pesan berisi jam coba lagi.
- [ ] Dua permintaan identik dalam 7 hari mendapat set yang sama dengan `cached: true` (kecuali `refresh: true`).
- [ ] Respons 502 tidak menyimpan data rusak ke `activity_sets`.
- [ ] Di lebar 360px dan 1280px tidak ada scroll horizontal; form dan tombol bisa dipakai hanya dengan keyboard.
- [ ] `activity_sets` tidak pernah berisi array ide dengan panjang selain 3.

## 13. Di luar lingkup MVP

- Login, akun guru, dan sinkronisasi antarperangkat.
- Riwayat, favorit, dan koleksi ide.
- URL berbagi, ekspor PDF, atau integrasi WhatsApp/Google Classroom.
- Kurikulum, capaian pembelajaran, atau topik materi spesifik.
- Jumlah ide selain 3 dan durasi di luar 5/10/15 menit.
- Pilihan bahasa selain Indonesia, mode offline/PWA.
- Panel admin, dashboard analytics, dan moderasi manual.
- Bank aktivitas kurasi (kecuali dipilih sebagai pengganti AI).

## 14. Risiko dan mitigasi

| Risiko | Mitigasi |
| --- | --- |
| Ide AI tidak sesuai jenjang atau tidak bisa dijalankan | Prompt dengan aturan ketat, skema keluaran tervalidasi, tips dan disclaimer, tombol "Cari ide lain" dan "Salin". |
| Biaya AI dan penyalahgunaan tanpa login | Cache 7 hari untuk input sama, batas 30 POST/jam/IP, batas panjang input. |
| Latensi tinggi | Loading skeleton, timeout 20 detik, cache hit cepat, pesan error yang jelas. |
| Prompt injection lewat kolom mapel | Validasi karakter dan panjang, mapel ditempatkan sebagai data, instruksi mengabaikan perintah di dalamnya, keluaran dibatasi skema tetap. |
| Penyedia AI gangguan | Respons 502 yang ramah, input dipertahankan, tombol coba lagi. |
| Judul berulang saat "Cari ide lain" | Kirim daftar judul sebelumnya ke model untuk dihindari. |

## 15. Yang perlu dikonfirmasi sebelum implementasi

1. Sumber ide: LLM (asumsi dokumen ini) atau bank aktivitas kurasi tanpa AI?
2. Penyedia model dan batas biaya bulanan.
3. Platform deploy (asumsi: Vercel + Postgres terkelola seperti Neon/Supabase).
4. Nama produk "BukaKelas" atau nama lain.
5. Apakah batas 30 permintaan/jam dan cache 7 hari sudah sesuai.

## 16. Rujukan

- [DESIGN.md](./DESIGN.md): arah visual, komponen, copy, spesifikasi teknis, skema database, prompt, dan rencana pengujian.
