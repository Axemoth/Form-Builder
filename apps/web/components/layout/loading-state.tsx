import { Layers2, LoaderCircle } from "lucide-react";
import { Progress, ProgressTrack, ProgressIndicator } from "@ui-sdk/react/progress";
import { cn } from "~/lib/utils";

export function LoadingState({
  label,
  fullPage = false,
  compact = false,
  respondent = false,
}: {
  label: string;
  fullPage?: boolean;
  compact?: boolean;
  respondent?: boolean;
}) {
  return (
    <div
      className={cn(
        "professional-ui console-loading",
        fullPage && "console-loading-page",
        compact && "console-loading-compact",
        respondent && "console-loading-respondent",
      )}
      role="status"
      aria-live="polite"
    >
      <span className="console-loader-mark" aria-hidden="true">
        {compact ? <LoaderCircle size={18} className="console-spinner" /> : <Layers2 size={23} />}
      </span>
      <span>{label}</span>
      {!compact && (
        <Progress className="console-loading-progress" aria-label={label}>
          <ProgressTrack className="console-loading-track">
            <ProgressIndicator className="console-loading-indicator" />
          </ProgressTrack>
        </Progress>
      )}
    </div>
  );
}
