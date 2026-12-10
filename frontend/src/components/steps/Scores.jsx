import { useState, useEffect } from "react";
import { useIsMobile } from "../../hooks/useBreakpoint.js";
import { runAssessment, previewScores, errorMessage } from "../../api/client.js";
import RatioTable from "../RatioTable.jsx";
import HistoryPanel from "../HistoryPanel.jsx";
import FiPanel from "../FiPanel.jsx";
import { RepaymentPanel, HealthPanel } from "../ServicePanels.jsx";
import { serviceOf } from "../../utils/instruments.js";
import { Loader, Zap, ChevronRight } from "lucide-react";

const RUN_MESSAGES = [
  "Validating figures…",
  "Computing ratios…",
  "Running scoring model…",
  "Generating risk narrative…",
  "Finalising assessment…",
];

// Rates are always typed as a percentage (13.5 = 13.5%, 0.8 = 0.8%); the engine divides by 100
function toEngineFigures(figures) {
  return { ...figures, rateUnit:"percent" };
}

function makeFiguresKey(figures) {
  return JSON.stringify(Object.entries(figures).sort());
}

// The analyst comment rides in figures.history, so the saved figures and the result agree
function withComment(figures, comment) {
  if (!figures.history) return figures;
  return { ...figures, history: { ...figures.history, analystComment: comment.trim() || null } };
}

export default function Scores({ figures, extractedFigures, scoreResult, scoredFiguresKey, onBack, onNext, onQuotaExceeded, onFiguresChange, clientInfo, draftId, instrument = "cp", onEditRequest }) {
  const isReview = instrument === "review";
  const isMobile  = useIsMobile(640);
  const [preview, setPreview]     = useState(null);
  const [previewErr, setPreviewErr] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState("");
  const [msgIdx, setMsgIdx]   = useState(0);
  const [comment, setComment] = useState(() => figures.history?.analystComment || "");
  const [commentError, setCommentError] = useState("");

  const previewKey   = makeFiguresKey(figures);            // the comment never changes the preview
  const currentKey   = makeFiguresKey(withComment(figures, comment));
  const hasResult    = !!scoreResult;
  const figuresMatch = scoredFiguresKey === currentKey;
  const canProceed   = hasResult && figuresMatch;

  // Preview comes from the server engine, so it always matches the saved result
  useEffect(() => {
    let active = true;
    previewScores(toEngineFigures(figures))
      .then(res => { if (active) setPreview(res.data); })
      .catch(() => { if (active) setPreviewErr("Could not load the score preview. You can still run the assessment."); });
    return () => { active = false; };
  }, [previewKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!loading) return; // handleViewResult resets msgIdx before each run
    const t = setInterval(() => setMsgIdx(i => Math.min(i + 1, RUN_MESSAGES.length - 1)), 7000);
    return () => clearInterval(t);
  }, [loading]);

  async function handleViewResult() {
    setLoading(true);
    setError("");
    setMsgIdx(0);

    const interim = preview?.history?.interim;
    if (interim?.status === "ok" && interim.triggered > 0 && !comment.trim()) {
      setCommentError("Add a comment on the triggered interim warnings before running the assessment.");
      setLoading(false);
      return;
    }
    setCommentError("");
    const merged = withComment(figures, comment);
    if (merged !== figures) onFiguresChange?.(merged);
    const f = toEngineFigures(merged);

    try {
      const res = await runAssessment(f, clientInfo, extractedFigures, draftId);
      const d   = res.data;
      onNext(
        { ratios: d.ratios, total_score: d.totalScore, eligible: d.eligible, max_score: d.maxScore, cutoff: d.cutoff, model_version: d.modelVersion, history: d.history || null, fi: d.fi || null,
          repayment: d.repayment || null, health: d.health || null },
        d.assessmentId,
        d.narrative,
        currentKey,
      );
    } catch (e) {
      const detail = e.response?.data?.detail;
      if (detail?.quotaExceeded) {
        onQuotaExceeded?.(errorMessage(e, "You have 0 credits remaining."));
      } else {
        setError(errorMessage(e, "Failed to run assessment. Please try again."));
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div>
      <div style={{ fontSize:13, color:"var(--text-secondary)", marginBottom:14 }}>
        {serviceOf(instrument).entity}: <strong>{clientInfo.clientName}</strong> &nbsp;·&nbsp; {isReview
          ? <>Preview the health report below. Click <em>Build Health Report</em> to run the full AI review.</>
          : instrument === "loan"
            ? <>The repayment check leads; the score is indicative. Click <em>View Result</em> to run the full AI assessment.</>
            : <>Preview scores below. Click <em>View Result</em> to run the full AI assessment.</>}
      </div>

      {error && (
        <div style={{ padding:"10px 14px", borderRadius:6, fontSize:13, background:"var(--error-bg)", color:"var(--error-text)", border:"1px solid var(--error-border)", marginBottom:12 }}>
          {error}
        </div>
      )}

      {instrument === "loan" && preview?.repayment && <RepaymentPanel check={preview.repayment} onEditRequest={onEditRequest} />}
      {isReview && preview?.health && <HealthPanel health={preview.health} />}

      <div style={{ background:"var(--white)", border:"1px solid var(--border)", borderRadius:8, padding:20, marginBottom:16, overflowX:"auto" }}>
        {previewErr && <div style={{ fontSize:13, color:"var(--muted)" }}>{previewErr}</div>}
        {!preview && !previewErr && <div style={{ fontSize:13, color:"var(--muted)" }}>Loading preview…</div>}
        {preview && (
          <RatioTable
            ratios={preview.ratios}
            totalScore={preview.total_score}
            maxScore={preview.max_score}
            totalLabel={isReview ? "POINTS (preview)" : instrument === "loan" ? "TOTAL (indicative)" : "TOTAL (preview)"}
            modelVersion={preview.model_version}
            totalColor={isReview ? "var(--primary)" : preview.eligible ? "var(--score-full)" : "var(--error)"}
          />
        )}
      </div>

      {preview?.history && (
        <HistoryPanel history={preview.history} comment={comment}
          onComment={(v) => { setComment(v); if (v.trim()) setCommentError(""); }} commentError={commentError} />
      )}

      {preview?.fi && <FiPanel fi={preview.fi} />}

      <div style={{ display:"flex", flexDirection: isMobile ? "column-reverse" : "row", gap:10, justifyContent:"flex-end", marginTop:20, alignItems: isMobile ? "stretch" : "center" }}>
        <button onClick={onBack} style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor:"pointer", border:"1px solid var(--border-strong)", background:"transparent", color:"var(--primary)", fontFamily:"Arial,sans-serif", textAlign:"center" }}>Back</button>

        {canProceed && !loading && (
          <button
            onClick={() => onNext(scoreResult, null, null, currentKey)}
            style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor:"pointer", border:"1px solid var(--primary)", background:"transparent", color:"var(--primary)", fontFamily:"Arial,sans-serif", display:"flex", alignItems:"center", gap:6 }}>
            Continue to {isReview ? "Health Report" : "Result"} <ChevronRight size={14} />
          </button>
        )}

        {!canProceed && (
          <div style={{ display:"flex", flexDirection:"column", alignItems:"stretch" }}>
             <button onClick={handleViewResult} disabled={loading}
              style={{ padding:"9px 20px", fontSize:13, borderRadius: loading ? "6px 6px 0 0" : 6, cursor: loading ? "not-allowed" : "pointer", border:"1px solid var(--primary)", background: loading ? "var(--primary-hover)" : "var(--primary)", color:"var(--white)", fontFamily:"Arial,sans-serif", display:"flex", alignItems:"center", gap:8 }}>
              {loading
                ? <><Loader size={14} style={{ animation:"spin 0.8s linear infinite", flexShrink:0 }} />{RUN_MESSAGES[msgIdx]}</>
                : <><Zap size={14} /> {isReview ? "Build Health Report" : "View Result"}</>
              }
            </button>
            {loading && (
              <div style={{ height:3, background:"rgba(31,40,84,0.15)", borderRadius:"0 0 6px 6px", overflow:"hidden" }}>
                <div style={{ height:"100%", background:"var(--accent)", width:`${Math.min(88, (msgIdx / (RUN_MESSAGES.length - 1)) * 88)}%`, transition:"width 0.9s ease" }} />
              </div>
            )}
            {hasResult && !figuresMatch && (
              <div style={{ fontSize:11, color:"var(--warning)", marginTop:4, textAlign:"right" }}>
                ⚠ Figures changed — re-run to get updated result
              </div>
            )}
          </div>
        )}
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
