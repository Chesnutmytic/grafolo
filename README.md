# BukaKelas

Alat satu halaman untuk guru: isi mata pelajaran, jenjang, dan durasi, lalu dapatkan tiga ide aktivitas pembuka kelas yang siap dipakai. Spesifikasi lengkap ada di [PRD.md](./PRD.md) dan [DESIGN.md](./DESIGN.md).

## Menjalankan

```bash
npm install
npm run dev
```

Buka `http://localhost:3000`. Tanpa env apa pun, aplikasi berjalan penuh tanpa database:

- Ide dibuat oleh **bank aktivitas lokal** (`lib/local-ideas.ts`): deterministik, tiga format berbeda (permainan, diskusi, menulis), dan menghindari judul sebelumnya saat "Cari ide lain".
- Cache 7 hari dan rate limit 30/jam/IP disimpan di memori proses (`lib/memory-store.ts`). Tidak ada database sama sekali.

Untuk memakai LLM, salin `.env.example` menjadi `.env` lalu isi:

| Variabel | Wajib | Keterangan |
| --- | --- | --- |
| `LLM_API_KEY` | Bersamaan dengan `LLM_MODEL` | Kunci penyedia model. |
| `LLM_MODEL` | Bersamaan dengan `LLM_API_KEY` | Nama model. Bila keduanya kosong, bank lokal dipakai. |
| `LLM_BASE_URL` | Tidak | Default `https://api.openai.com/v1` (endpoint kompatibel OpenAI). |
| `IP_HASH_SALT` | Tidak | Salt HMAC untuk hash IP. Jika kosong, dipakai salt acak per proses. |

## Perintah

```bash
npm run dev      # server pengembangan
npm run build    # build produksi
npm run start    # server produksi
npm test         # Vitest
```

## Arsitektur singkat

- `app/page.tsx` merender `components/idea-generator.tsx` (client component: form, state, fetch, salin).
- `app/api/ideas/route.ts` hanya meneruskan ke `handleIdeasRequest` di `lib/ideas-service.ts`: validasi Zod (400) → rate limit 30/jam/IP (429) → cache 7 hari → panggil generator → simpan → 200. Origin asing ditolak 403; body > 4 KB ditolak 400; semua respons `Cache-Control: no-store`.
- `lib/llm.ts` memanggil endpoint kompatibel OpenAI dengan JSON Schema + timeout 20 detik, satu retry hanya bila keluaran gagal skema. Tanpa `LLM_API_KEY`/`LLM_MODEL`, ia memakai `lib/local-ideas.ts`.
- `lib/memory-store.ts` menyimpan cache, rate limit, dan judul sebelumnya di memori proses.

### Catatan mode tanpa database

- Rate limit dan cache bekerja penuh di satu proses. Saat deploy serverless (mis. Vercel), tiap instans punya memori sendiri dan bisa reset saat cold start, jadi batas 30/jam tidak dijamin lintas instans.
- `.data/` hanya sisa mode PGlite lama dan boleh dihapus.
