import { useState } from "react";
import { useIsMobile } from "../../hooks/useBreakpoint.js";
import { generateReport, errorMessage } from "../../api/client.js";
import { Download, Loader, Plus, Eye, AlertTriangle } from "lucide-react";
import ReportPreview from "../ReportPreview.jsx";
import RatioTable from "../RatioTable.jsx";
import HistoryPanel from "../HistoryPanel.jsx";
import FiPanel from "../FiPanel.jsx";
import { RepaymentPanel, HealthPanel } from "../ServicePanels.jsx";
import { overallTone, ratingTone } from "../../utils/instruments.js";

// Declared at module scope so React keeps the same component between renders
function NarrSection({ label, rating, review, ratingColor }) {
  if (!review) return null;
  const col = ratingColor || "var(--text-secondary)";
  return (
    <div style={{ marginBottom:16 }}>
      <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:6 }}>
        <span style={{ fontSize:11, fontWeight:"bold", color:"var(--muted)", textTransform:"uppercase", letterSpacing:"0.05em" }}>{label}</span>
        {rating && <span style={{ fontSize:11, padding:"2px 8px", borderRadius:999, background:"var(--info-bg)", color:col, border:"1px solid var(--info-border)" }}>{rating}</span>}
      </div>
      <p style={{ fontSize:13, lineHeight:1.7, color:"var(--text-dark)", wordBreak:"break-word", overflowWrap:"anywhere" }}>{review}</p>
    </div>
  );
}

export default function Result({ scoreResult, assessmentId, narrative: initialNarrative, clientInfo, onBack, onNew, instrument = "cp" }) {
  const isMobile = useIsMobile();
  const [narrative, setNarrative] = useState(initialNarrative);
  const [downloading, setDownloading] = useState(false);
  const [dlError, setDlError]         = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [confirmNew,  setConfirmNew]  = useState(false);

  const eligible = scoreResult?.eligible;
  const score    = scoreResult?.total_score ?? 0;
  const maxScore = scoreResult?.max_score ?? 56;
  const cutoff   = scoreResult?.cutoff ?? 34;
  const ratios   = scoreResult?.ratios ?? [];
  const n        = narrative || {};
  // D053: a general review has no pass or fail; a loan leads with its repayment check
  const health    = instrument === "review" ? scoreResult?.health : null;
  const repayment = instrument === "loan" && scoreResult?.repayment?.status === "ok" ? scoreResult.repayment : null;
  const lead      = health ? { ...ratingTone(health.rating), text:`FINANCIAL HEALTH: ${health.rating.toUpperCase()}`,
                               sub:`Health score ${health.pct}% (${score} of ${maxScore} points) · no pass mark for a general review` }
                  : repayment ? { ...overallTone(repayment.overall), text:`REPAYMENT CHECK: ${repayment.overall.toUpperCase()}`,
                                  sub:`Indicative score ${score} / ${maxScore}: ${eligible ? "meets" : "below"} the ${cutoff}-point (60%) threshold` }
                  : null;

  async function handleDownload() {
    setDownloading(true);
    setDlError("");
    try {
      const res = await generateReport(assessmentId);
      const url = URL.createObjectURL(new Blob([res.data], { type:"application/pdf" }));
      const a   = document.createElement("a");
      a.href    = url;
      a.download = `SmartRisk_${(clientInfo.clientName || "Report").replace(/\s+/g,"_")}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setDlError(errorMessage(e, "Failed to generate PDF. Please try again."));
    } finally {
      setDownloading(false);
    }
  }

  const css = {
    card  : { background:"var(--white)", border:"1px solid var(--line)", borderRadius:8, padding:20, marginBottom:16 },
    title : { fontSize:13, fontWeight:"bold", color:"var(--text-secondary)", textTransform:"uppercase", letterSpacing:"0.05em", marginBottom:14, paddingBottom:8, borderBottom:"1px solid var(--chip-bg)" },
    th    : { textAlign:"left", fontSize:11, fontWeight:"bold", color:"var(--muted)", padding:"8px 10px", borderBottom:"2px solid var(--border)", textTransform:"uppercase" },
    td    : { padding:"10px", borderBottom:"1px solid var(--chip-bg)", verticalAlign:"middle" },
    cat   : { background:"var(--primary)", color:"var(--white)", fontSize:11, fontWeight:"bold", padding:"5px 10px", textTransform:"uppercase", letterSpacing:"0.04em" },
    metric: { background:"var(--bg)", borderRadius:6, padding:14, flex:1 },
  };

  const ratingCol = (r) => {
    if (!r) return "var(--text-secondary)";
    if (["Strong","Low"].includes(r))    return "var(--score-full)";
    if (["Fair","Moderate"].includes(r)) return "var(--warning)";
    return "var(--error)";
  };

  return (
    <div>
      {/* Verdict */}
      {lead ? (
        <div data-testid="lead-verdict" style={{ borderRadius:8, padding:20, textAlign:"center", marginBottom:16, background:lead.bg, border:`1px solid ${lead.bd}` }}>
          <div style={{ fontSize:22, fontWeight:"bold", color:lead.fg }}>{lead.text}</div>
          <div style={{ fontSize:13, marginTop:6, color:"var(--text-secondary)" }}>
            {lead.sub}{scoreResult?.model_version && <> · Scoring model {scoreResult.model_version}</>}
          </div>
        </div>
      ) : (
      <div style={{
        borderRadius:8, padding:20, textAlign:"center", marginBottom:16,
        background: eligible ? "var(--success-bg)" : "var(--error-bg)",
        border: `1px solid ${eligible ? "var(--success-border)" : "var(--error-border)"}`,
      }}>
        <div style={{ fontSize:22, fontWeight:"bold", color: eligible ? "var(--success)" : "var(--error-text)" }}>
          {eligible ? "MEETS THRESHOLD" : "BELOW THRESHOLD"}
        </div>
        <div style={{ fontSize:13, marginTop:6, color:"var(--text-secondary)" }}>
          Score: {score} / {maxScore} — {eligible ? "Meets" : "Below"} the {cutoff}-point (60%) threshold
          {scoreResult?.model_version && <> · Scoring model {scoreResult.model_version}</>}
        </div>
      </div>
      )}

      {repayment && <RepaymentPanel check={repayment} />}
      {health && <HealthPanel health={health} />}

      {/* Metrics */}
      {!health && <div style={{ display:"flex", gap:10, marginBottom:16, flexWrap:"wrap" }}>
        <div style={css.metric}><div style={{ fontSize:11, color:"var(--muted)", marginBottom:6, textTransform:"uppercase" }}>Total Score</div><div style={{ fontSize:22, fontWeight:"bold", color:"var(--primary)" }}>{score}</div></div>
        <div style={css.metric}><div style={{ fontSize:11, color:"var(--muted)", marginBottom:6, textTransform:"uppercase" }}>Max Score</div><div style={{ fontSize:22, fontWeight:"bold", color:"var(--primary)" }}>{maxScore}</div></div>
        <div style={css.metric}><div style={{ fontSize:11, color:"var(--muted)", marginBottom:6, textTransform:"uppercase" }}>Cut-off</div><div style={{ fontSize:22, fontWeight:"bold", color:"var(--primary)" }}>{cutoff}</div></div>
      </div>}

      {/* Score breakdown */}
      <div style={{ ...css.card, overflowX:"auto" }}>
        <div style={css.title}>Score Breakdown</div>
        <RatioTable ratios={ratios} maxScore={maxScore} modelVersion={scoreResult?.model_version} />
      </div>

      {scoreResult?.history && <HistoryPanel history={scoreResult.history} />}

      {scoreResult?.fi && <FiPanel fi={scoreResult.fi} />}

      {/* Narrative */}
      {(n.financialStandingReview || n.cashFlowReview) && (
        <div style={css.card}>
          <div style={css.title}>Risk Analysis Narrative</div>
          <NarrSection label="Financial Standing" rating={n.financialStanding} review={n.financialStandingReview} ratingColor={ratingCol(n.financialStanding)} />
          <NarrSection label="Cash Flow"          rating={n.cashFlowRating}    review={n.cashFlowReview}          ratingColor={ratingCol(n.cashFlowRating)} />
          <NarrSection label="Credit Risk"        rating={n.creditRiskLevel}   review={n.creditRiskReview}        ratingColor={ratingCol(n.creditRiskLevel)} />
          <NarrSection label="Future Risks"       rating={n.futureRiskLevel}   review={n.futureRisksReview}       ratingColor={ratingCol(n.futureRiskLevel)} />
          <NarrSection label="Historical Performance" rating={scoreResult?.history?.overall} review={n.historicalReview} ratingColor={ratingCol(scoreResult?.history?.overall === "Weakening" ? "Weak" : "Strong")} />
          <NarrSection label="Credit Rating"      rating={null}                review={n.creditRatingReview} />
        </div>
      )}

      {/* Recommendation */}
      {n.recommendation && (
        <div style={css.card}>
          <div style={css.title}>{health ? "Overall View" : "Recommendation"}</div>
          <p style={{ fontSize:13, lineHeight:1.7, color:"var(--text-dark)" }}>{n.recommendation}</p>
        </div>
      )}

      {dlError && (
        <div style={{ padding:"10px 14px", borderRadius:6, fontSize:13, background:"var(--error-bg)", color:"var(--error-text)", border:"1px solid var(--error-border)", marginBottom:12 }}>
          {dlError}
        </div>
      )}

      <div style={{ display:"flex", flexDirection: isMobile ? "column-reverse" : "row", gap:10, justifyContent:"flex-end", marginTop:20, flexWrap: isMobile ? "nowrap" : "wrap" }}>
        <button onClick={onBack} style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor:"pointer", border:"1px solid var(--border-strong)", background:"transparent", color:"var(--primary)", fontFamily:"Arial,sans-serif", textAlign:"center" }}>
          Back to {health ? "Preview" : instrument === "loan" ? "Repayment Check" : "Scores"}
        </button>
        <button onClick={() => setShowPreview(true)} style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor:"pointer", border:"1px solid var(--primary)", background:"transparent", color:"var(--primary)", fontFamily:"Arial,sans-serif", display:"flex", alignItems:"center", gap:6 }}>
          <Eye size={14} /> Preview & Edit
        </button>
        <button onClick={handleDownload} disabled={downloading} style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor: downloading ? "not-allowed" : "pointer", border:"1px solid var(--accent)", background:"var(--accent)", color:"var(--white)", fontFamily:"Arial,sans-serif", display:"flex", alignItems:"center", gap:6 }}>
          {downloading ? <Loader size={14} style={{ animation:"spin 0.8s linear infinite" }} /> : <Download size={14} />}
          {downloading ? "Generating PDF..." : "Export Report"}
        </button>
        <button onClick={() => setConfirmNew(true)} style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor:"pointer", border:"1px solid var(--primary)", background:"var(--primary)", color:"var(--white)", fontFamily:"Arial,sans-serif", display:"flex", alignItems:"center", gap:6 }}>
          <Plus size={14} /> New Assessment
        </button>
      </div>
      {showPreview && (
        <ReportPreview
          assessmentId={assessmentId}
          narrative={narrative}
          clientInfo={clientInfo}
          scoreResult={scoreResult}
          onClose={() => setShowPreview(false)}
          onSave={(edited) => setNarrative(edited)}
        />
      )}
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      {confirmNew && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.45)", zIndex:99999, display:"flex", alignItems:"center", justifyContent:"center", padding:24 }}>
          <div style={{ background:"var(--white)", borderRadius:10, padding:"28px 32px", maxWidth:420, width:"100%", boxShadow:"0 16px 60px rgba(0,0,0,0.2)" }}>
            <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:14 }}>
              <AlertTriangle size={22} color="var(--amber)" />
              <div style={{ fontSize:15, fontWeight:"bold", color:"var(--primary)" }}>Start New Assessment?</div>
            </div>
            <p style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.75, marginBottom:20 }}>
              This will clear all current data including the score, narrative, and client details. Make sure you have downloaded your report before proceeding.
            </p>
            <div style={{ display:"flex", flexDirection: isMobile ? "column-reverse" : "row", gap:10, justifyContent:"flex-end" }}>
              <button onClick={() => setConfirmNew(false)} style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor:"pointer", border:"1px solid var(--border-strong)", background:"transparent", color:"var(--text-secondary)", fontFamily:"Arial,sans-serif", textAlign:"center" }}>Cancel</button>
              <button onClick={onNew} style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor:"pointer", border:"none", background:"var(--primary)", color:"var(--white)", fontFamily:"Arial,sans-serif", fontWeight:600, textAlign:"center" }}>Yes, start new</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
