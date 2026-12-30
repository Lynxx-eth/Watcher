import { useEffect, useState } from "react";
import { Chip, Panel, TechButton } from "@watcher/ui";
import type { Profile } from "@watcher/shared/types";
import "./RemovalWorkflowPanel.css";

type Phase = "idle" | "processing" | "ready";
const CHECKPOINTS = [
  { at: 0, label: "Record reference validated" },
  { at: 26, label: "Associated entries reviewed" },
  { at: 54, label: "Removal packet assembled" },
  { at: 82, label: "Audit trail prepared" },
  { at: 100, label: "Supervisor sign-off required" },
];

export function RemovalWorkflowPanel({ profile }: { profile: Profile }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [reason, setReason] = useState("RECORD REVIEW");

  useEffect(() => {
    if (phase !== "processing") return;
    const started = Date.now();
    const timer = window.setInterval(() => {
      const next = Math.min(100, Math.round(((Date.now() - started) / 3900) * 100));
      setProgress(next);
      if (next >= 100) {
        window.clearInterval(timer);
        setPhase("ready");
      }
    }, 40);
    return () => window.clearInterval(timer);
  }, [phase]);

  const lastCheckpoint = CHECKPOINTS.length - 1;
  const completedCheckpoints = CHECKPOINTS.filter((item, index) => index < lastCheckpoint && phase !== "idle" && progress >= item.at).length;

  function begin() {
    setProgress(0);
    setPhase("processing");
  }

  function reset() {
    setProgress(0);
    setPhase("idle");
  }

  return (
    <Panel title="Record Removal Workflow" code="WL-RM" tools={<Chip tone={phase === "ready" ? "ok" : phase === "processing" ? "warn" : "muted"}>{phase === "ready" ? "READY FOR REVIEW" : phase === "processing" ? "PROCESSING" : "STAGED"}</Chip>}>
      <div className="remove-flow">
        <div className="remove-flow__record">
          <div className="remove-flow__record-mark"><span>RM</span></div>
          <div className="remove-flow__record-info">
            <span className="w-label">SELECTED RECORD</span>
            <strong>{profile.fullName}</strong>
            <span className="remove-flow__id">REF // {profile.projectId}</span>
          </div>
          <span className="remove-flow__classification">{profile.classification || "RESTRICTED"}</span>
        </div>

        <label className="remove-flow__reason">
          <span className="w-label">REQUEST REASON</span>
          <select value={reason} onChange={(event) => setReason(event.target.value)} disabled={phase !== "idle"}>
            <option>RECORD REVIEW</option>
            <option>DUPLICATE ENTRY</option>
            <option>OWNER REQUEST</option>
            <option>CLASSIFICATION UPDATE</option>
          </select>
        </label>

        <div className="remove-flow__progress-head">
          <span className="w-label">{phase === "ready" ? "REQUEST PACKAGE STATUS" : "WORKFLOW PROGRESS"}</span>
          <strong>{String(progress).padStart(2, "0")}%</strong>
        </div>
        <div className="remove-flow__track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress} aria-label="Removal request preparation progress">
          <span style={{ width: `${progress}%` }} />
        </div>

        <ol className="remove-flow__steps">
          {CHECKPOINTS.map((item, index) => {
            // The final checkpoint is an approval gate, never an automatically completed task.
            const approvalGate = index === lastCheckpoint;
            const complete = !approvalGate && phase !== "idle" && progress >= item.at;
            const current = phase === "ready"
              ? approvalGate
              : phase === "processing"
                ? index === completedCheckpoints
                : index === 0;
            const state = complete ? "DONE" : phase === "ready" && approvalGate ? "REVIEW REQUIRED" : current ? (phase === "idle" ? "QUEUED" : "IN PROGRESS") : "PENDING";
            return (
              <li key={item.label} className={complete ? "is-complete" : current ? "is-current" : ""}>
                <span className="remove-flow__step-icon">{complete ? "✓" : String(index + 1).padStart(2, "0")}</span>
                <span>{item.label}</span>
                <span className="remove-flow__step-state">{state}</span>
              </li>
            );
          })}
        </ol>

        {phase === "ready" ? (
          <div className="remove-flow__complete" role="status">
            <span className="remove-flow__complete-mark">✓</span>
            <div>
              <strong>REMOVAL REQUEST STAGED</strong>
              <p>Request packet prepared. Supervisor authorisation is required before any record can be changed.</p>
            </div>
          </div>
        ) : (
          <p className="remove-flow__note">Academic workflow preview · no stored profile or watchlist status is changed.</p>
        )}

        <TechButton block variant={phase === "ready" ? "ghost" : "danger"} disabled={phase === "processing"} onClick={phase === "ready" ? reset : begin}>
          {phase === "processing" ? "PREPARING REQUEST…" : phase === "ready" ? "RESET WORKFLOW" : "PREPARE REMOVAL REQUEST"}
        </TechButton>
      </div>
    </Panel>
  );
}
