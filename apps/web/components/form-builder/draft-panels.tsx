import { useState } from "react";
import { Button } from "@ui-sdk/react/button";
import { GitBranch, RotateCcw, Sparkles, Play, Plus } from "lucide-react";
import type { AiProposal, AiQuestion } from "@repo/trpc/shared/ai";
import { type Answer, type Replay, changes, choices, replayFor, revert } from "./draft-tools";
import styles from "./draft-tools.module.css";

type Props = {
  draft: AiProposal;
  disabled: boolean;
  canGenerate: boolean;
  add: (q: AiQuestion, answer: Answer, useAI: boolean) => void;
  play: (example: Replay) => void;
};
export function BranchTools({ draft, disabled, canGenerate, add, play }: Props) {
  const [parentId, choose] = useState("");
  const [selected, setSelected] = useState(0);
  const parents = draft.questions.filter((q) => choices(q).length);
  const parent = parents.find((q) => q.key === parentId) ?? parents[0];
  const options = parent ? choices(parent) : [];
  const answer = options[selected] ?? options[0];
  const targets = draft.questions.filter((q) => q.validation.logic);
  const full = draft.questions.length >= 40;
  return (
    <section className={styles.card} aria-label="Conditional follow-ups">
      <h3>
        <GitBranch size={16} />
        Follow-up builder
      </h3>
      {parent && answer ? (
        <>
          <label>
            When someone answers
            <select
              value={parent.key}
              onChange={(e) => {
                choose(e.target.value);
                setSelected(0);
              }}
            >
              {parents.map((q) => (
                <option value={q.key} key={q.key}>
                  {q.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            With this answer
            <select
              key={parent.key}
              value={options.indexOf(answer)}
              onChange={(e) => setSelected(Number(e.target.value))}
            >
              {options.map((item, i) => (
                <option key={i} value={i}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>
          <div className={styles.row}>
            <Button
              className="ai-primary"
              type="button"
              disabled={disabled || full || !canGenerate}
              onClick={() => add(parent, answer, true)}
            >
              <Sparkles size={14} />
              Suggest with AI
            </Button>
            <Button
              className="ai-secondary"
              type="button"
              disabled={disabled || full}
              onClick={() => add(parent, answer, false)}
            >
              <Plus size={14} />
              Add manually
            </Button>
          </div>
          <small>
            {full
              ? "This draft uses all 40 questions."
              : canGenerate
                ? "Adds one optional text question. AI uses one request."
                : "You can add a follow-up manually without using AI."}
          </small>
        </>
      ) : (
        <p>
          Add a choice, rating or checkbox question to make a follow-up appear for a specific
          answer.
        </p>
      )}
      {targets.length > 0 && (
        <details className={styles.paths} open>
          <summary>Test paths ({targets.length})</summary>
          <small>Replay sample answers in the preview. Nothing is submitted.</small>
          {targets.map((q) => {
            const example = replayFor(draft.questions, q.key);
            return (
              <div className={styles.entry} key={q.key}>
                <strong>{q.label}</strong>
                {example ? (
                  <>
                    <ol>
                      {example.steps.map((step, i) => (
                        <li key={i}>{step}</li>
                      ))}
                    </ol>
                    <div className={styles.row}>
                      <Button
                        className="ai-text-button"
                        type="button"
                        disabled={disabled}
                        onClick={() => play(example)}
                      >
                        <Play size={13} />
                        Replay path
                      </Button>
                      <small>
                        {example.visible} visible · ~{example.seconds}s
                      </small>
                    </div>
                  </>
                ) : (
                  <p>Check the condition. This question can’t be reached with its current rule.</p>
                )}
              </div>
            );
          })}
        </details>
      )}
    </section>
  );
}

export function ChangeReview({
  previous,
  draft,
  onEdit,
  disabled,
}: {
  previous: AiProposal;
  draft: AiProposal;
  onEdit: (draft: AiProposal) => void;
  disabled: boolean;
}) {
  const [notice, setNotice] = useState("");
  const items = changes(previous, draft);
  if (!items.length) return <p className={styles.card}>No differences from the previous draft.</p>;
  return (
    <details className={styles.card} open>
      <summary>Review changes ({items.length})</summary>
      <small>Revert individual edits before applying the draft. Undo brings them back.</small>
      {notice && <p role="alert">{notice}</p>}
      {items.map((item, i) => (
        <div key={i} className={styles.entry}>
          <div className={styles.row}>
            <strong>{item.title}</strong>
            <Button
              type="button"
              className="ai-text-button"
              aria-label={"Revert " + item.title.toLowerCase()}
              disabled={disabled}
              onClick={() => {
                try {
                  onEdit(revert(item));
                  setNotice("");
                } catch (err) {
                  setNotice(
                    err instanceof Error ? err.message : "This change could not be reverted.",
                  );
                }
              }}
            >
              <RotateCcw size={13} />
              Revert
            </Button>
          </div>
          {item.before && (
            <p>
              <b>Before</b> {item.before}
            </p>
          )}
          {item.after && (
            <p className={styles.after}>
              <b>Now</b> {item.after}
            </p>
          )}
        </div>
      ))}
    </details>
  );
}
