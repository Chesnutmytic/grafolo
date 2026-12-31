"use client";

import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from "react";
import {
  DURATIONS,
  LEVELS,
  SUBJECT_PATTERN,
  type Duration,
  type Level,
} from "@/lib/constants";
import { formatIdeaForClipboard } from "@/lib/format-idea";
import type { Idea } from "@/lib/schema";
import { IdeaCard } from "./idea-card";
import { AlertIcon, ChevronDownIcon, RefreshIcon } from "./icons";

type IdeasResult = {
  id: string;
  subject: string;
  level: Level;
  duration: Duration;
  cached: boolean;
  ideas: Idea[];
};

type LoadMode = "generate" | "refresh";

type ViewError = {
  kind: LoadMode;
  message: string;
  retryable: boolean;
};

type FieldErrors = {
  subject?: string;
  level?: string;
};

type RequestPayload = {
  subject: string;
  level: Level;
  duration: Duration;
  refresh: boolean;
};

class ApiRequestError extends Error {
  status: number;
  retryAfter?: number;

  constructor(status: number, message: string, retryAfter?: number) {
    super(message);
    this.name = "ApiRequestError";
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

async function requestIdeas(payload: RequestPayload): Promise<IdeasResult> {
  let response: Response;

  try {
    response = await fetch("/api/ideas", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
  } catch {
    throw new ApiRequestError(0, "Jaringan tidak dapat dijangkau.");
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const error = (
      body as {
        error?: { code?: string; message?: string; retryAfter?: number };
      } | null
    )?.error;

    const headerRetry = Number(response.headers.get("Retry-After"));
    const retryAfter =
      typeof error?.retryAfter === "number" && error.retryAfter > 0
        ? error.retryAfter
        : Number.isFinite(headerRetry) && headerRetry > 0
          ? headerRetry
          : undefined;

    throw new ApiRequestError(
      response.status,
      error?.message ?? "Permintaan gagal.",
      retryAfter,
    );
  }

  const data = (body as { data?: IdeasResult } | null)?.data;
  if (
    !data ||
    typeof data.id !== "string" ||
    !Array.isArray(data.ideas) ||
    data.ideas.length !== 3
  ) {
    throw new ApiRequestError(0, "Respons server tidak lengkap.");
  }

  return data;
}

function formatRetryClock(retryAfterSeconds: number): string {
  const when = new Date(Date.now() + retryAfterSeconds * 1000);
  const hours = String(when.getHours()).padStart(2, "0");
  const minutes = String(when.getMinutes()).padStart(2, "0");
  return `${hours}.${minutes}`;
}

function toViewError(error: unknown, kind: LoadMode): ViewError {
  if (error instanceof ApiRequestError) {
    if (error.status === 429) {
      const message = error.retryAfter
        ? `Terlalu banyak permintaan dalam satu jam. Coba lagi setelah pukul ${formatRetryClock(error.retryAfter)}.`
        : "Terlalu banyak permintaan dalam satu jam. Coba lagi nanti.";
      return { kind, message, retryable: false };
    }

    if (error.status === 400) {
      return {
        kind,
        message:
          "Isian belum sesuai. Periksa kembali mata pelajaran, jenjang, dan durasi.",
        retryable: false,
      };
    }

    if (error.status === 403) {
      return {
        kind,
        message: "Permintaan tidak dapat diproses dari halaman ini.",
        retryable: false,
      };
    }
  }

  return {
    kind,
    message: "Ide belum berhasil dibuat. Coba lagi sebentar lagi.",
    retryable: true,
  };
}

function LoadingView() {
  return (
    <div className="loading-view" aria-hidden="true">
      <div className="skeleton-head">
        <div className="sk sk-heading" />
        <div className="sk sk-meta" />
      </div>
      <ol className="skeleton-list">
        {[0, 1, 2].map((item) => (
          <li className="skeleton-card" key={item}>
            <div className="sk-top">
              <div className="sk-id">
                <div className="sk sk-label" />
                <div className="sk sk-number" />
              </div>
              <div className="sk sk-copy" />
            </div>
            <div className="sk sk-rule" />
            <div className="sk sk-title" />
            <div className="sk sk-line" style={{ width: "96%" }} />
            <div className="sk sk-line" style={{ width: "82%" }} />
            <div className="sk sk-sublabel" />
            <div className="sk sk-line" style={{ width: "94%" }} />
            <div className="sk sk-line" style={{ width: "90%" }} />
            <div className="sk sk-line" style={{ width: "70%" }} />
            <div className="sk sk-tip" />
          </li>
        ))}
      </ol>
    </div>
  );
}

function EmptyState() {
  return (
    <div className="empty">
      <div className="empty-slots">
        {[0, 1, 2].map((item) => (
          <div className="empty-slot" key={item}>
            <div className="empty-slot-top">
              <span className="empty-slot-label">Ide {item + 1}</span>
              <span className="empty-slot-number" aria-hidden="true">
                {String(item + 1).padStart(2, "0")}
              </span>
            </div>
            {item === 0 ? (
              <p className="empty-hint">
                Isi form di atas, lalu tekan Buat 3 ide.
              </p>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

export function IdeaGenerator() {
  const [subject, setSubject] = useState("");
  const [level, setLevel] = useState<Level | "">("");
  const [duration, setDuration] = useState<Duration>(10);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [result, setResult] = useState<IdeasResult | null>(null);
  const [loadingMode, setLoadingMode] = useState<LoadMode | null>(null);
  const [viewError, setViewError] = useState<ViewError | null>(null);
  const [copiedIndex, setCopiedIndex] = useState<number | null>(null);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  const formRef = useRef<HTMLFormElement>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const levelRef = useRef<HTMLSelectElement>(null);
  const resultsTitleRef = useRef<HTMLHeadingElement>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingFocusRef = useRef(false);

  const loading = loadingMode !== null;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (pendingFocusRef.current && result && loadingMode === null) {
      pendingFocusRef.current = false;
      resultsTitleRef.current?.focus();
    }
  }, [result, loadingMode]);

  async function loadIdeas(payload: RequestPayload, mode: LoadMode) {
    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }

    setViewError(null);
    setCopyError(null);
    setCopiedIndex(null);
    setLoadingMode(mode);
    setAnnouncement(
      mode === "refresh" ? "Mencari ide lain." : "Menyiapkan ide.",
    );

    try {
      const data = await requestIdeas(payload);
      pendingFocusRef.current = true;
      setResult(data);
      setAnnouncement("3 ide berhasil dibuat.");
    } catch (error) {
      setAnnouncement("");
      setViewError(toViewError(error, mode));
    } finally {
      setLoadingMode(null);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (loading) return;

    const trimmed = subject.trim();
    const nextErrors: FieldErrors = {};

    if (trimmed.length < 2 || trimmed.length > 60) {
      nextErrors.subject = "Mata pelajaran wajib diisi (2–60 karakter).";
    } else if (!SUBJECT_PATTERN.test(trimmed)) {
      nextErrors.subject =
        "Gunakan huruf, angka, spasi, atau tanda . & + - / saja.";
    }

    if (!level) {
      nextErrors.level = "Pilih jenjang dulu.";
    }

    setFieldErrors(nextErrors);

    if (nextErrors.subject || nextErrors.level) {
      setViewError(null);
      if (nextErrors.subject) subjectRef.current?.focus();
      else levelRef.current?.focus();
      return;
    }

    if (!level) return;

    await loadIdeas(
      { subject: trimmed, level, duration, refresh: false },
      "generate",
    );
  }

  async function handleRefresh() {
    if (loading || !result) return;

    await loadIdeas(
      {
        subject: result.subject,
        level: result.level,
        duration: result.duration,
        refresh: true,
      },
      "refresh",
    );
  }

  function handleRetry() {
    if (!viewError || loading) return;

    if (viewError.kind === "refresh" && result) {
      void handleRefresh();
      return;
    }

    formRef.current?.requestSubmit();
  }

  async function handleCopy(index: number) {
    const idea = result?.ideas[index];
    if (!idea) return;

    if (copyTimerRef.current) {
      clearTimeout(copyTimerRef.current);
      copyTimerRef.current = null;
    }

    try {
      if (!navigator.clipboard?.writeText) {
        throw new Error("Clipboard tidak tersedia.");
      }

      await navigator.clipboard.writeText(formatIdeaForClipboard(idea));

      setCopyError(null);
      setCopiedIndex(index);
      setAnnouncement(`Ide ${index + 1} tersalin.`);

      copyTimerRef.current = setTimeout(() => {
        setCopiedIndex(null);
        copyTimerRef.current = null;
      }, 2000);
    } catch {
      setCopiedIndex(null);
      setCopyError(
        "Gagal menyalin. Pilih teks ide lalu salin manual.",
      );
    }
  }

  function handleSubjectChange(event: ChangeEvent<HTMLInputElement>) {
    setSubject(event.target.value);
    if (fieldErrors.subject) {
      setFieldErrors((current) => ({ ...current, subject: undefined }));
    }
  }

  function handleLevelChange(event: ChangeEvent<HTMLSelectElement>) {
    setLevel(event.target.value as Level | "");
    if (fieldErrors.level) {
      setFieldErrors((current) => ({ ...current, level: undefined }));
    }
  }

  const isRefreshing = loadingMode === "refresh";
  const showResultHeader =
    result !== null && loadingMode !== "generate" && viewError === null;
  const showCards =
    loadingMode === null && result !== null && viewError === null;
  const showSkeletons =
    loadingMode === "generate" || (isRefreshing && result !== null);
  const showEmpty = loadingMode === null && result === null && viewError === null;

  return (
    <div className="site">
      <header className="site-header">
        <div className="container header-inner">
          <a className="skip-link" href="#buat">
            Lewati ke form
          </a>
          <a className="wordmark" href="#atas">
            BukaKelas
          </a>
          <span className="header-note">Gratis, tanpa akun</span>
        </div>
      </header>

      <main id="atas">
        <div className="container">
          <section className="hero" aria-labelledby="hero-title">
            <div className="hero-grid">
              <div className="hero-copy">
                <p className="hero-kicker">Untuk guru SD–SMK</p>
                <h1 id="hero-title" className="hero-title">
                  <span className="hero-line">Tiga ide pembuka kelas,</span>{" "}
                  <span className="hero-mark">siap pakai.</span>
                </h1>
              </div>
              <p className="hero-lead">
                Isi mata pelajaran, jenjang, dan durasi. BukaKelas menyiapkan
                tiga aktivitas pembuka yang bisa langsung dicoba di kelas.
              </p>
            </div>
          </section>

          <section
            id="buat"
            className="creator"
            aria-label="Buat ide aktivitas pembuka"
          >
            <form
              ref={formRef}
              className="idea-form"
              onSubmit={handleSubmit}
              noValidate
            >
              <div
                className={`field${fieldErrors.subject ? " has-error" : ""}`}
              >
                <label className="field-label" htmlFor="subject">
                  Mata pelajaran
                </label>
                <input
                  ref={subjectRef}
                  id="subject"
                  name="subject"
                  type="text"
                  className="control"
                  placeholder="Contoh: Matematika"
                  value={subject}
                  onChange={handleSubjectChange}
                  maxLength={60}
                  autoComplete="off"
                  autoCapitalize="sentences"
                  spellCheck={false}
                  aria-required="true"
                  aria-invalid={fieldErrors.subject ? true : undefined}
                  aria-describedby={
                    fieldErrors.subject ? "subject-error" : undefined
                  }
                />
                {fieldErrors.subject ? (
                  <p id="subject-error" className="field-error">
                    <AlertIcon width={14} height={14} />
                    <span>{fieldErrors.subject}</span>
                  </p>
                ) : null}
              </div>

              <div className={`field${fieldErrors.level ? " has-error" : ""}`}>
                <label className="field-label" htmlFor="level">
                  Jenjang
                </label>
                <div className="select-wrap">
                  <select
                    ref={levelRef}
                    id="level"
                    name="level"
                    className={`control select-control${level ? "" : " is-placeholder"}`}
                    value={level}
                    onChange={handleLevelChange}
                    aria-required="true"
                    aria-invalid={fieldErrors.level ? true : undefined}
                    aria-describedby={
                      fieldErrors.level ? "level-error" : undefined
                    }
                  >
                    <option value="" disabled>
                      Pilih jenjang
                    </option>
                    {LEVELS.map((option) => (
                      <option key={option} value={option}>
                        {option}
                      </option>
                    ))}
                  </select>
                  <ChevronDownIcon
                    className="select-chevron"
                    width={18}
                    height={18}
                  />
                </div>
                {fieldErrors.level ? (
                  <p id="level-error" className="field-error">
                    <AlertIcon width={14} height={14} />
                    <span>{fieldErrors.level}</span>
                  </p>
                ) : null}
              </div>

              <fieldset
                className="field duration-field"
                aria-describedby="duration-help"
              >
                <legend className="field-label">Durasi pembuka</legend>
                <div className="segmented">
                  {DURATIONS.map((option) => (
                    <label className="segment" key={option}>
                      <input
                        className="segment-input"
                        type="radio"
                        name="duration"
                        value={option}
                        checked={duration === option}
                        onChange={() => setDuration(option)}
                      />
                      <span className="segment-text">{option} menit</span>
                    </label>
                  ))}
                </div>
                <p id="duration-help" className="field-help">
                  Setiap ide dirancang selesai dalam durasi ini.
                </p>
              </fieldset>

              <button
                type="submit"
                className="btn btn-primary form-submit"
                disabled={loading}
              >
                {loadingMode === "generate" ? (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    <span>Menyiapkan ide…</span>
                  </>
                ) : (
                  "Buat 3 ide"
                )}
              </button>
            </form>
          </section>

          <section
            id="hasil"
            className="results"
            aria-label="Hasil ide"
            aria-busy={loading || undefined}
          >
            <p
              className="visually-hidden"
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              {announcement}
            </p>

            {viewError ? (
              <div className="alert" role="alert">
                <AlertIcon className="alert-icon" width={20} height={20} />
                <div className="alert-content">
                  <p className="alert-message">{viewError.message}</p>
                  {viewError.retryable ? (
                    <button
                      type="button"
                      className="btn btn-secondary btn-small"
                      onClick={handleRetry}
                      disabled={loading}
                    >
                      Coba lagi
                    </button>
                  ) : null}
                </div>
              </div>
            ) : null}

            {copyError ? (
              <p className="copy-error" role="alert">
                {copyError}
              </p>
            ) : null}

            {showResultHeader && result ? (
              <div className="results-head">
                <div className="results-heading">
                  <h2
                    id="results-title"
                    className="results-title"
                    tabIndex={-1}
                    ref={resultsTitleRef}
                  >
                    3 ide untuk {result.subject}
                  </h2>
                  <p className="results-meta">
                    {result.level} <span aria-hidden="true">·</span>{" "}
                    {result.duration} menit
                  </p>
                </div>
                <button
                  type="button"
                  className="btn btn-secondary refresh-button"
                  onClick={handleRefresh}
                  disabled={loading}
                >
                  <RefreshIcon
                    className={`refresh-icon${isRefreshing ? " is-spinning" : ""}`}
                    width={17}
                    height={17}
                  />
                  <span>
                    {isRefreshing ? "Mencari ide lain…" : "Cari ide lain"}
                  </span>
                </button>
              </div>
            ) : null}

            {showSkeletons ? (
              <LoadingView />
            ) : showCards && result ? (
              <ol className="idea-list">
                {result.ideas.map((idea, index) => (
                  <IdeaCard
                    key={`${result.id}-${index}`}
                    idea={idea}
                    index={index}
                    copied={copiedIndex === index}
                    onCopy={handleCopy}
                  />
                ))}
              </ol>
            ) : showEmpty ? (
              <EmptyState />
            ) : null}
          </section>
        </div>
      </main>

      <footer className="site-footer">
        <div className="container footer-inner">
          <p className="footer-note">
            Ide dibuat dengan bantuan AI. Sesuaikan dengan kondisi kelasmu.
          </p>
        </div>
      </footer>
    </div>
  );
}
