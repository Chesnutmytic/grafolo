export const LEVELS = ["SD/MI", "SMP/MTs", "SMA/MA", "SMK"] as const;
export const DURATIONS = [5, 10, 15] as const;

export const SUBJECT_PATTERN = /^[\p{L}\p{N} .&+\-/]+$/u;

export type Level = (typeof LEVELS)[number];
export type Duration = (typeof DURATIONS)[number];
