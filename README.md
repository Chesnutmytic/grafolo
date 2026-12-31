# BukaKelas

Alat satu halaman untuk guru: isi mata pelajaran, jenjang, dan durasi, lalu dapatkan tiga ide aktivitas pembuka kelas yang siap dipakai. Spesifikasi lengkap ada di [PRD.md](./PRD.md) dan [DESIGN.md](./DESIGN.md).

## Menjalankan

```bash
npm install
npm run dev
```

Buka `http://localhost:3000`. Tanpa env apa pun, aplikasi berjalan dalam mode lokal:

- Database memakai **PGlite** (Postgres tertanam) di `.data/pglite`, dengan migrasi `db/migrations/0001_init.sql` yang dijalankan otomatis.
- Ide dibuat oleh **bank aktivitas lokal** (`lib/local-ideas.ts`): deterministik, tiga format berbeda (permainan, diskusi, menulis), dan menghindari judul sebelumnya saat "Cari ide lain".

Untuk memakai LLM dan Postgres sungguhan, salin `.env.example` menjadi `.env` lalu isi:

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `DATABASE_URL` | Produksi | Connection string Postgres. Tanpa ini di produksi, API mengembalikan 500. |
| `LLM_API_KEY` | Bersamaan dengan `LLM_MODEL` | Kunci penyedia model. |
| `LLM_MODEL` | Bersamaan dengan `LLM_API_KEY` | Nama model. Bila keduanya kosong, bank lokal dipakai. |
| `LLM_BASE_URL` | Tidak | Default `https://api.openai.com/v1` (endpoint kompatibel OpenAI). |
| `IP_HASH_SALT` | Produksi | String acak ≥ 32 byte untuk HMAC IP. |
| `PGLITE_DIR` | Tidak | Lokasi data PGlite lokal, mis. `memory://` untuk in-memory. |

Jalankan migrasi pada Postgres produksi:

```bash
psql "$DATABASE_URL" -f db/migrations/0001_init.sql
```

## Perintah

```bash
npm run dev      # server pengembangan
npm run build    # build produksi
npm run start    # server produksi
npm test         # Vitest (56 tes)
```

## Arsitektur singkat

- `app/page.tsx` merender `components/idea-generator.tsx` (client component: form, state, fetch, salin).
- `app/api/ideas/route.ts` hanya meneruskan ke `handleIdeasRequest` di `lib/ideas-service.ts`: validasi Zod (400) → rate limit 30/jam/IP (429) → cache 7 hari di `activity_sets` → panggil generator → simpan → 200. Origin asing ditolak 403; body > 4 KB ditolak 400; semua respons `Cache-Control: no-store`.
- `lib/llm.ts` memanggil endpoint kompatibel OpenAI dengan JSON Schema + timeout 20 detik, satu retry hanya bila keluaran gagal skema. Tanpa `LLM_API_KEY`/`LLM_MODEL`, ia memakai `lib/local-ideas.ts`.
- `lib/db.ts` memakai `postgres` bila `DATABASE_URL` ada, else PGlite (khusus non-produksi atau `PGLITE_DIR`).

### Catatan mode lokal

- Rate limit, cache, dan pemilihan judul pengganti bekerja penuh di PGlite.
- PGlite hanya untuk satu proses; di produksi tetap sediakan `DATABASE_URL`.
- Tanpa kunci LLM, variasi ide terbatas pada bank lokal (3 template per format) dan kualitasnya tidak disesuaikan dengan materi spesifik.
