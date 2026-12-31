import type { CSSProperties } from "react";
import type { Idea } from "@/lib/schema";
import { CheckIcon, CopyIcon } from "./icons";

type IdeaCardProps = {
  idea: Idea;
  index: number;
  copied: boolean;
  onCopy: (index: number) => void;
};

export function IdeaCard({ idea, index, copied, onCopy }: IdeaCardProps) {
  const number = index + 1;
  const label = String(number).padStart(2, "0");
  const titleId = `idea-title-${number}`;
  const style = {
    "--enter-delay": `${index * 60}ms`,
  } as CSSProperties;

  return (
    <li className="idea-item" style={style}>
      <article className="idea-card" aria-labelledby={titleId}>
        <div className="card-top">
          <div className="card-id">
            <span className="idea-label">Ide {number}</span>
            <span className="card-number" aria-hidden="true">
              {label}
            </span>
          </div>
          <button
            type="button"
            className="copy-button"
            data-copied={copied ? "true" : "false"}
            onClick={() => onCopy(index)}
            aria-label={
              copied
                ? `Ide ${number} tersalin`
                : `Salin ide ${number}: ${idea.title}`
            }
          >
            {copied ? (
              <CheckIcon width={16} height={16} />
            ) : (
              <CopyIcon width={16} height={16} />
            )}
            <span aria-hidden="true">{copied ? "Tersalin" : "Salin"}</span>
          </button>
        </div>

        <hr className="card-rule" />

        <h3 id={titleId} className="idea-title">
          {idea.title}
        </h3>
        <p className="idea-summary">{idea.summary}</p>

        <div className="idea-steps">
          <h4 className="mini-label">Cara main</h4>
          <ol className="steps">
            {idea.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>

        <p className="materials">
          {idea.materials.length > 0 ? (
            <>
              <span className="materials-label">Alat:</span>{" "}
              {idea.materials.join(", ")}
            </>
          ) : (
            "Tanpa alat."
          )}
        </p>

        <div className="tip">
          <h4 className="mini-label tip-label">Tips guru</h4>
          <p className="tip-text">{idea.tip}</p>
        </div>
      </article>
    </li>
  );
}
