import { describe, expect, it } from "vitest";
import { RequestSchema, OutputSchema } from "@/lib/schema";

function validIdea() {
  return {
    title: "Tebak Kata Kunci",
    summary:
      "Siswa menebak istilah matematika dari petunjuk singkat yang dibacakan guru.",
    steps: [
      "Tulis tiga istilah di kertas kecil.",
      "Bacakan satu petunjuk singkat.",
      "Minta siswa menebak dan memberi contoh.",
    ],
    materials: ["Kertas kecil", "Pena"],
    tip: "Pilih istilah yang sudah dikenal siswa agar permainan terasa ringan.",
  };
}

function validOutput() {
  return { ideas: [validIdea(), validIdea(), validIdea()] };
}

describe("RequestSchema", () => {
  it("accepts valid input and defaults refresh to false", () => {
    const parsed = RequestSchema.parse({
      subject: "  Matematika ",
      level: "SD/MI",
      duration: 10,
    });

    expect(parsed).toEqual({
      subject: "Matematika",
      level: "SD/MI",
      duration: 10,
      refresh: false,
    });
  });

  it("rejects subject shorter than 2 or longer than 60 characters", () => {
    expect(
      RequestSchema.safeParse({ subject: "M", level: "SD/MI", duration: 10 })
        .success,
    ).toBe(false);
    expect(
      RequestSchema.safeParse({
        subject: "a".repeat(61),
        level: "SD/MI",
        duration: 10,
      }).success,
    ).toBe(false);
  });

  it("rejects script characters and other unsupported characters", () => {
    for (const subject of ["<script>", "Matematika!", "Fisika;drop"]) {
      expect(
        RequestSchema.safeParse({ subject, level: "SD/MI", duration: 10 })
          .success,
      ).toBe(false);
    }
  });

  it("accepts letters, numbers, spaces, and . & + - /", () => {
    expect(
      RequestSchema.safeParse({
        subject: "Bahasa Indonesia .&+ -/2",
        level: "SMA/MA",
        duration: 15,
      }).success,
    ).toBe(true);
  });

  it("rejects levels and durations outside the list", () => {
    expect(
      RequestSchema.safeParse({
        subject: "Matematika",
        level: "SMA",
        duration: 10,
      }).success,
    ).toBe(false);
    expect(
      RequestSchema.safeParse({
        subject: "Matematika",
        level: "SD/MI",
        duration: 20,
      }).success,
    ).toBe(false);
    expect(
      RequestSchema.safeParse({
        subject: "Matematika",
        level: "SD/MI",
        duration: "10",
      }).success,
    ).toBe(false);
  });
});

describe("OutputSchema", () => {
  it("accepts exactly 3 valid ideas", () => {
    expect(OutputSchema.safeParse(validOutput()).success).toBe(true);
  });

  it("rejects 2 or 4 ideas", () => {
    const base = validOutput();
    expect(
      OutputSchema.safeParse({ ideas: [base.ideas[0], base.ideas[1]] }).success,
    ).toBe(false);
    expect(
      OutputSchema.safeParse({ ideas: [...base.ideas, validIdea()] }).success,
    ).toBe(false);
  });

  it("rejects steps with 2 or 5 items and empty step text", () => {
    const idea = validIdea();

    expect(
      OutputSchema.safeParse({
        ideas: [
          { ...idea, steps: idea.steps.slice(0, 2) },
          { ...idea },
          { ...idea },
        ],
      }).success,
    ).toBe(false);

    expect(
      OutputSchema.safeParse({
        ideas: [
          { ...idea, steps: [...idea.steps, "Langkah keempat.", "Langkah kelima."] },
          { ...idea },
          { ...idea },
        ],
      }).success,
    ).toBe(false);

    expect(
      OutputSchema.safeParse({
        ideas: [
          { ...idea, steps: ["", ...idea.steps.slice(1)] },
          { ...idea },
          { ...idea },
        ],
      }).success,
    ).toBe(false);
  });

  it("rejects 4 materials", () => {
    const idea = validIdea();
    expect(
      OutputSchema.safeParse({
        ideas: [
          { ...idea, materials: ["a1", "b2", "c3", "d4"] },
          { ...idea },
          { ...idea },
        ],
      }).success,
    ).toBe(false);
  });

  it("trims idea strings before checking length", () => {
    const idea = validIdea();
    const parsed = OutputSchema.parse({
      ideas: [
        { ...idea, title: "  Tebak Kata  " },
        { ...idea },
        { ...idea },
      ],
    });

    expect(parsed.ideas[0]?.title).toBe("Tebak Kata");
  });
});
