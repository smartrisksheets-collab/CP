import { useState } from "react";
import { generateReport, errorMessage } from "../api/client.js";
import { X, Download, Loader } from "lucide-react";

const SECTIONS = [
  { key:"financialStandingReview", label:"Earnings Quality",              ratingKey:"financialStanding" },
  { key:"cashFlowReview",          label:"Liquidity & Debt Service",      ratingKey:"cashFlowRating" },
  { key:"creditRiskReview",        label:"Capital Structure",             ratingKey:"creditRiskLevel" },
  { key:"futureRisksReview",       label:"Forward Risk Outlook",          ratingKey:"futureRiskLevel" },
  { key:"creditRatingReview",      label:"Rating Context",                ratingKey:null },
  { key:"recommendation",          label:"Investment Committee Recommendation", ratingKey:null },
];

const RATING_OPTIONS = {
  financialStanding: ["Strong", "Fair", "Weak"],
  cashFlowRating   : ["Strong", "Moderate", "Weak"],
  creditRiskLevel  : ["Low", "Moderate", "High"],
  futureRiskLevel  : ["Low", "Moderate", "High"],
};

export default function ReportPreview({ assessmentId, narrative, clientInfo, scoreResult, onClose, onSave }) {
  const [edited, setEdited]       = useState({ ...narrative });
  const [downloading, setDownloading] = useState(false);
  const [error, setError]         = useState("");

  function setField(key, val) {
    setEdited((prev) => ({ ...prev, [key]: val }));
  }

  async function handleDownload() {
    setDownloading(true);
    setError("");
    try {
      const res = await generateReport(assessmentId, edited);
      const url = URL.createObjectURL(new Blob([res.data], { type:"application/pdf" }));
      const a   = document.createElement("a");
      a.href    = url;
      a.download = `SmartRisk_${(clientInfo.clientName || "Report").replace(/\s+/g,"_")}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(errorMessage(e, "Failed to generate PDF. Please try again."));
    } finally {
      setDownloading(false);
    }
  }

  const css = {
    overlay : { position:"fixed", inset:0, background:"rgba(0,0,0,0.55)", zIndex:99999, display:"flex", alignItems:"center", justifyContent:"center", padding:24 },
    box     : { background:"var(--white)", borderRadius:12, width:"100%", maxWidth:720, maxHeight:"90vh", display:"flex", flexDirection:"column", boxShadow:"0 24px 80px rgba(0,0,0,0.3)" },
    header  : { padding:"20px 24px", borderBottom:"1px solid var(--line)", display:"flex", alignItems:"center", justifyContent:"space-between", flexShrink:0 },
    body    : { overflowY:"auto", padding:"20px 24px", flex:1 },
    footer  : { padding:"16px 24px", borderTop:"1px solid var(--line)", display:"flex", gap:10, justifyContent:"flex-end", flexShrink:0 },
    section : { marginBottom:20 },
    label   : { fontSize:12, fontWeight:"bold", color:"var(--text-secondary)", textTransform:"uppercase", letterSpacing:"0.05em", marginBottom:6, display:"flex", alignItems:"center", gap:8 },
    select  : { fontSize:12, padding:"4px 8px", border:"1px solid var(--border-strong)", borderRadius:5, color:"var(--primary)", background:"var(--white)", cursor:"pointer" },
    textarea: { width:"100%", padding:"10px 12px", fontSize:13, border:"1px solid var(--input-border)", borderRadius:6, color:"var(--primary)", fontFamily:"Arial,sans-serif", lineHeight:1.65, resize:"vertical", minHeight:90, boxSizing:"border-box" },
    btnGhost: { padding:"9px 18px", fontSize:13, borderRadius:6, cursor:"pointer", border:"1px solid var(--border-strong)", background:"transparent", color:"var(--primary)", fontFamily:"Arial,sans-serif" },
    btnAccent:{ padding:"9px 18px", fontSize:13, borderRadius:6, cursor:"pointer", border:"1px solid var(--accent)", background:"var(--accent)", color:"var(--white)", fontFamily:"Arial,sans-serif", display:"flex", alignItems:"center", gap:6 },
  };

  const eligible = scoreResult?.eligible;
  const score    = scoreResult?.total_score ?? 0;

  return (
    <div style={css.overlay} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div style={css.box}>

        {/* Header */}
        <div style={css.header}>
          <div>
            <div style={{ fontSize:16, fontWeight:"bold", color:"var(--primary)" }}>Preview & Edit Report</div>
            <div style={{ fontSize:12, color:"var(--muted)", marginTop:2 }}>
              {clientInfo.clientName} &nbsp;·&nbsp; Score: {score}/56 &nbsp;·&nbsp;
              {scoreResult?.health
                ? <span style={{ color:"var(--primary)", fontWeight:"bold" }}>Health {scoreResult.health.pct}% · {scoreResult.health.rating}</span>
                : <span style={{ color: eligible ? "var(--score-full)" : "var(--error)", fontWeight:"bold" }}>
                    {eligible ? "Meets Threshold" : "Below Threshold"}
                  </span>}
            </div>
          </div>
          <button onClick={onClose} style={{ background:"none", border:"none", cursor:"pointer", color:"var(--muted)" }}>
            <X size={20} />
          </button>
        </div>

        {/* Body — editable sections */}
        <div style={css.body}>
          <div style={{ fontSize:12, color:"var(--muted)", marginBottom:16, padding:"8px 12px", background:"var(--bg)", borderRadius:6 }}>
            Edit the narrative sections below before exporting. Changes are for this export only — they do not update the saved assessment.
          </div>

          {SECTIONS.map(({ key, label, ratingKey }) => (
            <div key={key} style={css.section}>
              <div style={css.label}>
                {label}
                {ratingKey && RATING_OPTIONS[ratingKey] && (
                  <select
                    style={css.select}
                    value={edited[ratingKey] || ""}
                    onChange={(e) => setField(ratingKey, e.target.value)}
                  >
                    {RATING_OPTIONS[ratingKey].map((o) => (
                      <option key={o} value={o}>{o}</option>
                    ))}
                  </select>
                )}
              </div>
              <textarea
                style={css.textarea}
                value={edited[key] || ""}
                onChange={(e) => setField(key, e.target.value)}
                placeholder={`Enter ${label.toLowerCase()} narrative...`}
              />
            </div>
          ))}
        </div>

        {/* Footer */}
        <div style={css.footer}>
          {error && (
            <div style={{ fontSize:12, color:"var(--error-text)", alignSelf:"center", flex:1 }}>{error}</div>
          )}
          <button style={css.btnGhost} onClick={onClose}>Cancel</button>
          <button style={css.btnGhost} onClick={() => { onSave?.(edited); onClose(); }}
            style={{ ...css.btnGhost, borderColor:"var(--primary)", color:"var(--primary)" }}>
            Save
          </button>
          <button style={css.btnAccent} onClick={handleDownload} disabled={downloading}>
            {downloading
              ? <><Loader size={14} style={{ animation:"spin 0.8s linear infinite" }} /> Generating...</>
              : <><Download size={14} /> Export PDF</>
            }
          </button>
        </div>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}