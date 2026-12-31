import { createHash } from "node:crypto";
import { IdeasSchema, type Duration, type Idea, type Level } from "./schema";
import { normalizeSubject } from "./cache-key";

export type LocalGenerateInput = {
  subject: string;
  level: Level;
  duration: Duration;
  avoidTitles?: string[];
};

type Format = "permainan" | "diskusi" | "menulis";

type Ctx = {
  subject: string;
  primary: boolean;
  /** "satu" | "dua" | "tiga" untuk durasi 5 / 10 / 15 menit */
  timeWord: "satu" | "dua" | "tiga";
};

type Template = {
  format: Format;
  title: string;
  summary: (c: Ctx) => string;
  steps: (c: Ctx) => string[];
  materials: string[];
  tip: (c: Ctx) => string;
};

const FORMAT_ORDER: Format[] = ["permainan", "diskusi", "menulis"];

const POOLS: Record<Format, Template[]> = {
  permainan: [
    {
      format: "permainan",
      title: "Tebak Kata Kunci",
      summary: (c) =>
        `Siswa menebak istilah dari mata pelajaran ${c.subject} lewat petunjuk singkat yang dibacakan guru, lalu menyebut satu contohnya.`,
      steps: (c) => [
        `Tulis dua atau tiga istilah ${c.subject} di kertas kecil, lipat, lalu letakkan di meja guru.`,
        "Bacakan satu petunjuk tanpa menyebut istilahnya, lalu beri waktu 10 detik untuk berpikir.",
        "Panggil satu siswa untuk menebak; jika benar, minta ia menyebut satu contoh yang berkaitan.",
        "Ulangi dengan dua istilah lain, lalu bahas singkat istilah yang paling sulit ditebak.",
      ],
      materials: ["Kertas kecil", "Pena"],
      tip: (c) =>
        c.primary
          ? "Pilih istilah yang sudah dikenal siswa agar permainan pembuka terasa ringan."
          : "Minta siswa menjelaskan alasan tebakan mereka, bukan hanya menyebut jawabannya.",
    },
    {
      format: "permainan",
      title: "Benar atau Salah",
      summary: (c) =>
        `Guru membacakan tiga pernyataan singkat seputar ${c.subject}; siswa menilai benar atau salah dan memberi alasan.`,
      steps: (c) => [
        `Siapkan tiga pernyataan singkat seputar ${c.subject}, dua benar dan satu salah.`,
        "Bacakan satu pernyataan; siswa mengangkat jempol untuk benar dan jempol ke bawah untuk salah.",
        "Pilih satu siswa untuk menjelaskan alasannya, lalu tegaskan jawaban yang tepat bersama kelas.",
        "Minta siswa berpasangan membuat satu pernyataan baru, lalu uji ke pasangan lain.",
      ],
      materials: [],
      tip: (c) =>
        c.primary
          ? "Gunakan kalimat pendek dan pilihan yang jelas agar siswa mudah mengikuti."
          : "Sertakan satu pernyataan keliru yang umum agar miskonsepsi mudah dibahas.",
    },
    {
      format: "permainan",
      title: "Rantai Kata Mapel",
      summary: (c) =>
        `Siswa bergiliran menyebut kata atau istilah dari mata pelajaran ${c.subject} tanpa mengulang untuk membangun kosakata bersama.`,
      steps: (c) => [
        "Tentukan urutan siswa, misalnya per baris atau per bangku.",
        `Minta setiap siswa menyebut satu istilah ${c.subject} dalam lima detik; kata tidak boleh diulang.`,
        "Catat istilah di papan tulis, lalu minta kelas memilih dua atau tiga istilah yang paling berkaitan.",
        "Tantang kelas menghubungkan semua istilah yang tercatat dalam satu kalimat rangkuman.",
      ],
      materials: ["Papan tulis", "Spidol"],
      tip: (c) =>
        c.primary
          ? "Beri petunjuk awal bila siswa tersendat agar permainan tetap mengalir."
          : "Minta siswa menyebut alasan singkat saat mengelompokkan istilah.",
    },
  ],
  diskusi: [
    {
      format: "diskusi",
      title: "Wawancara 60 Detik",
      summary: (c) =>
        `Siswa berpasangan bertanya jawab tentang pengalaman atau pengetahuan awal mereka seputar ${c.subject}.`,
      steps: (c) => [
        "Minta siswa duduk berpasangan dan menentukan siapa yang bertanya lebih dulu.",
        `Selama 60 detik, satu siswa bertanya tentang hal yang sudah diketahui atau dialami seputar ${c.subject}.`,
        "Bertukar peran, lalu pilih dua pasangan untuk membagikan satu temuan menarik.",
        `Minta setiap pasangan menuliskan satu pertanyaan yang masih ingin mereka ketahui tentang ${c.subject}.`,
      ],
      materials: [],
      tip: () =>
        "Siapkan satu contoh pertanyaan pembuka agar diskusi tidak macet.",
    },
    {
      format: "diskusi",
      title: "Setuju atau Tidak Setuju",
      summary: (c) =>
        `Siswa menilai satu pernyataan tentang ${c.subject}, lalu berdiskusi dengan teman yang berbeda pendapat dan menjelaskan alasannya.`,
      steps: (c) => [
        `Tulis satu pernyataan yang bisa diperdebatkan seputar ${c.subject} di papan tulis.`,
        "Minta siswa memilih setuju atau tidak setuju, lalu berpasangan dengan teman yang berbeda pendapat.",
        `Beri ${c.timeWord} menit untuk saling menjelaskan alasan, lalu panggil dua siswa untuk berbagi ke kelas.`,
        "Tutup dengan menanyakan bukti atau contoh apa yang bisa mengubah pendapat mereka.",
      ],
      materials: ["Papan tulis"],
      tip: () =>
        "Tekankan bahwa yang dinilai adalah alasan, bukan menang atau kalah.",
    },
    {
      format: "diskusi",
      title: "Juru Bicara Kelompok",
      summary: (c) =>
        `Kelompok kecil mendiskusikan satu pertanyaan pembuka tentang ${c.subject}, lalu satu juru bicara menyampaikan hasilnya.`,
      steps: (c) => [
        `Bagi kelas menjadi kelompok berisi empat siswa dan beri satu pertanyaan pembuka seputar ${c.subject}.`,
        `Beri ${c.timeWord} menit agar setiap anggota menyebut satu ide; kelompok memilih dua ide terkuat.`,
        "Tunjuk satu juru bicara untuk menyampaikan hasil selama 30 detik, lalu lanjut ke kelompok lain.",
        "Minta setiap kelompok mencatat satu kesamaan dari ide yang muncul di kelas.",
      ],
      materials: ["Kertas catatan"],
      tip: () =>
        "Putar peran juru bicara agar semua siswa terbiasa berbicara.",
    },
  ],
  menulis: [
    {
      format: "menulis",
      title: "Tiga Hal yang Sudah Tahu",
      summary: (c) =>
        `Siswa menuliskan tiga hal yang sudah mereka ketahui tentang ${c.subject} sebagai titik awal pembelajaran.`,
      steps: (c) => [
        `Minta setiap siswa menulis tiga hal yang sudah diketahui tentang ${c.subject} di buku catatan.`,
        "Minta mereka memberi tanda bintang pada satu hal yang paling mereka yakini.",
        "Pilih tiga siswa untuk membacakan satu hal, lalu catat kata kuncinya di papan tulis.",
        "Minta siswa menambahkan satu pertanyaan tentang hal yang belum mereka pahami.",
      ],
      materials: ["Buku catatan", "Pena"],
      tip: () =>
        "Hargai semua jawaban; gunakan hasilnya untuk menyesuaikan penjelasan berikutnya.",
    },
    {
      format: "menulis",
      title: "Peta Kata di Papan",
      summary: (c) =>
        `Siswa menyumbang kata atau contoh seputar ${c.subject} untuk membentuk peta kata bersama di papan tulis.`,
      steps: (c) => [
        `Tulis nama mata pelajaran ${c.subject} di tengah papan tulis.`,
        "Minta setiap siswa menyebut satu kata atau contoh yang berhubungan; guru menuliskannya sebagai cabang.",
        "Minta dua siswa menghubungkan dua cabang dan menjelaskan alasannya dalam satu kalimat.",
        "Beri tanda pada tiga cabang yang paling ingin dipelajari lebih lanjut.",
      ],
      materials: ["Papan tulis", "Spidol"],
      tip: () =>
        "Terima jawaban yang belum tepat sebagai bahan diskusi, lalu arahkan bersama.",
    },
    {
      format: "menulis",
      title: "Tiket Keluar Singkat",
      summary: (c) =>
        `Siswa menulis satu hal yang sudah dipahami dan satu pertanyaan tentang ${c.subject} sebagai tiket keluar singkat.`,
      steps: (c) => [
        "Minta siswa menyiapkan kertas kecil atau membuka halaman kosong di buku catatan.",
        `Minta setiap siswa menulis satu hal yang sudah dipahami dan satu pertanyaan tentang ${c.subject}.`,
        "Kumpulkan kertas di meja guru atau minta beberapa siswa membacakan pertanyaannya.",
        "Pilih dua pertanyaan untuk dijadikan fokus saat menjelaskan materi berikutnya.",
      ],
      materials: ["Kertas kecil", "Pena"],
      tip: () =>
        "Jangan menilai tulisan; gunakan pertanyaan siswa sebagai petunjuk kesiapan belajar.",
    },
  ],
};

function startOffset(subject: string, level: Level, duration: Duration): number {
  return createHash("sha256")
    .update(`${normalizeSubject(subject)}|${level}|${duration}`)
    .digest()
    .readUInt32BE(0);
}

/**
 * Mode lokal tanpa LLM: memilih satu template dari tiap format (permainan,
 * diskusi, menulis) secara deterministik, lalu melewati judul yang sudah dipakai.
 */
export function generateLocalIdeas(input: LocalGenerateInput): {
  ideas: Idea[];
  model: string;
} {
  const avoid = new Set(
    (input.avoidTitles ?? []).map((title) => title.trim().toLowerCase()),
  );
  const offset = startOffset(input.subject, input.level, input.duration);
  const ctx: Ctx = {
    subject: input.subject,
    primary: input.level === "SD/MI",
    timeWord: input.duration === 5 ? "satu" : input.duration === 10 ? "dua" : "tiga",
  };

  const ideas = FORMAT_ORDER.map((format) => {
    const pool = POOLS[format];
    const start = offset % pool.length;
    let chosen = pool[start];

    for (let i = 0; i < pool.length; i += 1) {
      const candidate = pool[(start + i) % pool.length];
      if (!avoid.has(candidate.title.toLowerCase())) {
        chosen = candidate;
        break;
      }
    }

    const allSteps = chosen.steps(ctx);
    const steps = input.duration >= 15 ? allSteps : allSteps.slice(0, 3);

    return {
      title: chosen.title,
      summary: chosen.summary(ctx),
      steps,
      materials: chosen.materials,
      tip: chosen.tip(ctx),
    };
  });

  return { ideas: IdeasSchema.parse(ideas), model: "lokal" };
}
