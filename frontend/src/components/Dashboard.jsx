import { useEffect, useState } from "react";
import { useIsMobile } from "../hooks/useBreakpoint.js";
import { getHistory, generateReport, getAssessment, updateNarrative, deleteAssessment, errorMessage } from "../api/client.js";
import { Loader, Download, Eye, X, Save, Trash2, Search } from "lucide-react";
import RatioTable from "./RatioTable.jsx";
import { ServiceChip } from "./ServiceChooser.jsx";
import { RepaymentPanel, HealthPanel } from "./ServicePanels.jsx";
import { ratingTone, overallTone } from "../utils/instruments.js";

// D053: a general review shows its health rating, not a pass or fail
const HEALTH_BANDS = [[75, "Strong"], [40, "Fair"], [0, "Weak"]];
function rowVerdict(r) {
  if (r.instrument === "review") {
    const pct = r.maxScore ? Math.round((r.totalScore / r.maxScore) * 100) : 0;
    const rating = HEALTH_BANDS.find(([min]) => pct >= min)[1];
    return { text: `Health ${pct}% · ${rating}`, tone: ratingTone(rating) };
  }
  const ok = r.eligible;
  return { text: ok ? "Meets Threshold" : "Below Threshold",
           tone: ok ? { bg:"var(--success-bg)", fg:"var(--success)", bd:"var(--success-border)" } : { bg:"var(--error-bg)", fg:"var(--error-text)", bd:"var(--error-border)" } };
}

export default function Dashboard() {
  const [rows, setRows]               = useState([]);
  const [loading, setLoading]         = useState(true);
  const [error, setError]             = useState("");
  const [downloading, setDownloading] = useState(null);
  const [viewing, setViewing]         = useState(null);
  const [loadingView, setLoadingView] = useState(null);
  const [errModal, setErrModal]       = useState("");
  const [deleting, setDeleting]       = useState(null);
  const [search, setSearch]           = useState("");
  const [page, setPage]               = useState(1);
  const [hasMore, setHasMore]         = useState(true);

  const th = { textAlign:"left", fontSize:11, fontWeight:"bold", color:"var(--muted)", padding:"8px 10px", borderBottom:"2px solid var(--border)", textTransform:"uppercase" };
  const td = { padding:"10px", borderBottom:"1px solid var(--chip-bg)", fontSize:13 };

  useEffect(() => {
    getHistory(page, 20)
      .then((res) => {
        setRows((prev) => page === 1 ? res.data : [...prev, ...res.data]);
        setHasMore(res.data.length === 20);
      })
      .catch((e) => setError(errorMessage(e, "Failed to load history.")))
      .finally(() => setLoading(false));
  }, [page]);

  async function handleDelete(r) {
    if (!window.confirm(`Delete assessment for "${r.clientName}"? This cannot be undone.`)) return;
    setDeleting(r.id);
    try {
      await deleteAssessment(r.id);
      setRows((prev) => prev.filter((x) => x.id !== r.id));
    } catch (e) {
      setErrModal(errorMessage(e, "Failed to delete assessment. Please try again."));
    } finally {
      setDeleting(null);
    }
  }

  const filtered = rows.filter((r) =>
    !search || (r.clientName || "").toLowerCase().includes(search.toLowerCase())
  );

  if (loading) return (
    <div style={{ textAlign:"center", padding:40 }}>
      <Loader size={24} style={{ animation:"spin 0.8s linear infinite", color:"var(--accent)" }} />
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );

  if (error) return <div style={{ color:"var(--error-text)", fontSize:13 }}>{error}</div>;

  if (!rows.length && !loading) return (
    <div style={{ textAlign:"center", padding:"40px 24px" }}>
      <div style={{ width:48, height:48, borderRadius:"50%", background:"var(--bg)", border:"1px solid var(--line)", display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 14px" }}>
        <Search size={20} color="var(--grey-mid)" />
      </div>
      <div style={{ fontSize:14, fontWeight:"bold", color:"var(--primary)", marginBottom:6 }}>No assessments yet</div>
      <div style={{ fontSize:13, color:"var(--muted)" }}>Complete your first assessment and it will appear here.</div>
    </div>
  );

  async function handleView(r) {
    setLoadingView(r.id);
    try {
      const res = await getAssessment(r.id);
      setViewing(res.data);
    } catch (e) {
      setErrModal(errorMessage(e, "Failed to load assessment. Please try again."));
    } finally {
      setLoadingView(null);
    }
  }

  async function handleDownload(r) {
    setDownloading(r.id);
    try {
      const res = await generateReport(r.id);
      const url = URL.createObjectURL(new Blob([res.data], { type:"application/pdf" }));
      const a   = document.createElement("a");
      a.href    = url;
      a.download = `SmartRisk_${(r.clientName || "Report").replace(/\s+/g, "_")}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setErrModal(errorMessage(e, "Failed to generate report. Please try again."));
    } finally {
      setDownloading(null);
    }
  }

  return (
    <div>
      {/* Search */}
      <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:14, padding:"0 2px" }}>
        <div style={{ position:"relative", flex:1 }}>
          <Search size={13} style={{ position:"absolute", left:10, top:"50%", transform:"translateY(-50%)", color:"var(--grey-mid)" }} />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by client name…"
            style={{ width:"100%", padding:"8px 10px 8px 30px", fontSize:13, border:"1px solid var(--input-border)", borderRadius:6, fontFamily:"Arial,sans-serif", color:"var(--primary)", boxSizing:"border-box" }}
          />
        </div>
      </div>
      <div style={{ overflowX:"auto" }}>
      <table style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
        <thead>
          <tr>
            <th style={th}>Date</th>
            <th style={th}>Client</th>
            <th style={th}>Rating</th>
            <th style={{ ...th, textAlign:"right" }}>Score</th>
            <th style={th}>Verdict</th>
            <th style={{ ...th, textAlign:"center" }}>Actions</th>
          </tr>
        </thead>
        <tbody>
          {filtered.map((r) => {
            const verdict = rowVerdict(r);
            return (
              <tr key={r.id}>
                <td style={td}>{new Date(r.createdAt).toLocaleDateString("en-NG", { day:"2-digit", month:"short", year:"numeric" })}</td>
                <td style={{ ...td, fontWeight:"bold", color:"var(--primary)" }}>
                  {r.clientName || "—"}
                  {r.instrument && <div style={{ marginTop:4, fontWeight:"normal" }}><ServiceChip code={r.instrument} /></div>}
                </td>
                <td style={td}>{r.creditRating || "—"}</td>
                <td style={{ ...td, textAlign:"right", fontWeight:"bold" }}>{r.totalScore} / 56</td>
                <td style={td}>
                  <span style={{
                    fontSize:11, padding:"2px 10px", borderRadius:999, fontWeight:"bold",
                    background: verdict.tone.bg, color: verdict.tone.fg, border: `1px solid ${verdict.tone.bd}`, whiteSpace:"nowrap",
                  }}>
                    {verdict.text}
                  </span>
                </td>
                <td style={{ ...td, textAlign:"center" }}>
                  <div style={{ display:"flex", gap:6, justifyContent:"center" }}>
                    <button onClick={() => handleView(r)} disabled={!!loadingView}
                      style={{ background:"none", border:"1px solid var(--border-strong)", borderRadius:5, padding:"4px 8px", cursor:"pointer", color:"var(--primary)", display:"inline-flex", alignItems:"center", gap:4, fontSize:11 }}>
                      {loadingView === r.id ? <Loader size={12} style={{ animation:"spin 0.8s linear infinite" }} /> : <Eye size={12} />}
                      View
                    </button>
                    <button onClick={() => handleDownload(r)} disabled={!!downloading}
                      style={{ background:"none", border:"1px solid var(--border-strong)", borderRadius:5, padding:"4px 8px", cursor:"pointer", color:"var(--primary)", display:"inline-flex", alignItems:"center", gap:4, fontSize:11, opacity: downloading && downloading !== r.id ? 0.4 : 1 }}>
                      {downloading === r.id ? <Loader size={12} style={{ animation:"spin 0.8s linear infinite" }} /> : <Download size={12} />}
                      PDF
                    </button>
                    <button onClick={() => handleDelete(r)} disabled={!!deleting}
                      style={{ background:"none", border:"1px solid var(--error-border)", borderRadius:5, padding:"4px 8px", cursor:"pointer", color:"var(--error)", display:"inline-flex", alignItems:"center", gap:4, fontSize:11, opacity: deleting && deleting !== r.id ? 0.4 : 1 }}>
                      {deleting === r.id ? <Loader size={12} style={{ animation:"spin 0.8s linear infinite" }} /> : <Trash2 size={12} />}
                    </button>
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      </div>
      {hasMore && !search && (
        <div style={{ textAlign:"center", marginTop:14 }}>
          <button onClick={() => setPage(p => p + 1)} disabled={loading}
            style={{ padding:"7px 20px", fontSize:12, borderRadius:6, cursor:"pointer", border:"1px solid var(--border-strong)", background:"transparent", color:"var(--primary)", fontFamily:"Arial,sans-serif" }}>
            {loading ? "Loading…" : "Load more"}
          </button>
        </div>
      )}
      {viewing && <AssessmentModal data={viewing} onClose={() => setViewing(null)} onSaved={(updated) => setViewing(updated)} onError={setErrModal} />}
      {errModal && <ErrModal msg={errModal} onClose={() => setErrModal("")} />}
    </div>
  );
}
function ErrModal({ msg, onClose }) {
  return (
    <div onClick={onClose} style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.45)", zIndex:99999, display:"flex", alignItems:"center", justifyContent:"center", padding:24 }}>
      <div onClick={e => e.stopPropagation()} style={{ background:"var(--white)", borderRadius:10, padding:"28px 32px", maxWidth:380, width:"100%", boxShadow:"0 16px 60px rgba(0,0,0,0.2)", textAlign:"center" }}>
        <div style={{ width:44, height:44, borderRadius:"50%", background:"var(--error-bg)", border:"1px solid var(--error-border)", display:"flex", alignItems:"center", justifyContent:"center", margin:"0 auto 14px" }}>
          <X size={20} color="var(--error-text)" />
        </div>
        <div style={{ fontSize:15, fontWeight:"bold", color:"var(--error-text)", marginBottom:8 }}>Error</div>
        <div style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.65, marginBottom:20 }}>{msg}</div>
        <button onClick={onClose} style={{ padding:"9px 24px", background:"var(--primary)", color:"var(--white)", border:"none", borderRadius:6, fontSize:13, fontWeight:600, cursor:"pointer" }}>
          OK
        </button>
      </div>
    </div>
  );
}

const NARR_LABELS = [
  ["financialStandingReview", "Financial Standing"],
  ["cashFlowReview",          "Cash Flow"],
  ["creditRiskReview",        "Credit Risk"],
  ["futureRisksReview",       "Future Risks"],
  ["creditRatingReview",      "Credit Rating"],
  ["recommendation",          "Recommendation"],
];

function AssessmentModal({ data, onClose, onSaved, onError }) {
  const isMobile = useIsMobile();
  const [narr, setNarr]         = useState(data.narrative || {});
  const [saving, setSaving]     = useState(false);
  const [showFigures, setShowFigures] = useState(false);
  const [saved, setSaved]   = useState(false);
  const [dlBusy, setDlBusy] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      await updateNarrative(data.id, narr);
      setSaved(true);
      onSaved({ ...data, narrative: narr });
      setTimeout(() => setSaved(false), 2000);
    } catch (e) {
      onError(errorMessage(e, "Failed to save narrative. Please try again."));
    } finally {
      setSaving(false);
    }
  }

  async function handleDownload() {
    setDlBusy(true);
    try {
      const res = await generateReport(data.id, narr);
      const url = URL.createObjectURL(new Blob([res.data], { type:"application/pdf" }));
      const a   = document.createElement("a");
      a.href    = url;
      a.download = `SmartRisk_${(data.clientName || "Report").replace(/\s+/g,"_")}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      onError(errorMessage(e, "Failed to generate PDF. Please try again."));
    } finally {
      setDlBusy(false);
    }
  }


  return (
    <div onClick={e => e.target === e.currentTarget && onClose()}
         style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.5)", zIndex:9999, display:"flex", alignItems:"center", justifyContent:"center", padding:24 }}>
      <div style={{ background:"var(--white)", borderRadius:12, width:"100%", maxWidth:1060, maxHeight:"90vh", overflowY:"auto", overflowX:"hidden", padding: isMobile ? "20px 14px" : "32px 36px", boxSizing:"border-box", position:"relative", boxShadow:"0 24px 80px rgba(0,0,0,0.25)" }}>
        <button onClick={onClose} style={{ position:"absolute", top:14, right:18, background:"none", border:"none", cursor:"pointer", color:"var(--muted)" }}><X size={18} /></button>

        <h2 style={{ fontSize:18, fontWeight:"bold", color:"var(--primary)", marginBottom:4 }}>{data.clientName}</h2>
        <div style={{ fontSize:12, color:"var(--muted)", marginBottom:20 }}>{new Date(data.createdAt).toLocaleDateString("en-NG", { day:"2-digit", month:"short", year:"numeric" })} · {data.creditRating || "No external rating"}</div>

        {/* Verdict */}
        {data.health ? (
          <div style={{ borderRadius:8, padding:"16px 20px", textAlign:"center", marginBottom:20, background: ratingTone(data.health.rating).bg, border:`1px solid ${ratingTone(data.health.rating).bd}` }}>
            <div style={{ fontSize:20, fontWeight:"bold", color: ratingTone(data.health.rating).fg }}>FINANCIAL HEALTH: {data.health.rating.toUpperCase()}</div>
            <div style={{ fontSize:13, color:"var(--text-secondary)", marginTop:4 }}>Health score {data.health.pct}% · no pass mark for a general review</div>
          </div>
        ) : data.repayment?.status === "ok" ? (
          <div style={{ borderRadius:8, padding:"16px 20px", textAlign:"center", marginBottom:20, background: overallTone(data.repayment.overall).bg, border:`1px solid ${overallTone(data.repayment.overall).bd}` }}>
            <div style={{ fontSize:20, fontWeight:"bold", color: overallTone(data.repayment.overall).fg }}>REPAYMENT CHECK: {data.repayment.overall.toUpperCase()}</div>
            <div style={{ fontSize:13, color:"var(--text-secondary)", marginTop:4 }}>Indicative score: {data.totalScore} / {data.maxScore} — {data.eligible ? "Meets" : "Below"} the 34-point threshold</div>
          </div>
        ) : (
        <div style={{ borderRadius:8, padding:"16px 20px", textAlign:"center", marginBottom:20, background: data.eligible ? "var(--success-bg)" : "var(--error-bg)", border:`1px solid ${data.eligible ? "var(--success-border)" : "var(--error-border)"}` }}>
          <div style={{ fontSize:20, fontWeight:"bold", color: data.eligible ? "var(--success)" : "var(--error-text)" }}>{data.eligible ? "ELIGIBLE" : "NOT ELIGIBLE"}</div>
          <div style={{ fontSize:13, color:"var(--text-secondary)", marginTop:4 }}>Score: {data.totalScore} / {data.maxScore} — {data.eligible ? "Meets" : "Below"} the 34-point threshold</div>
        </div>
        )}
        {data.repayment?.status === "ok" && <RepaymentPanel check={data.repayment} />}
        {data.health && <HealthPanel health={data.health} />}

        {/* Scores */}
        {data.ratios?.length > 0 && (
          <div style={{ marginBottom:24 }}>
            <div style={{ fontSize:13, fontWeight:"bold", color:"var(--text-secondary)", textTransform:"uppercase", letterSpacing:"0.05em", marginBottom:10, paddingBottom:6, borderBottom:"1px solid var(--chip-bg)" }}>Score Breakdown</div>
            <div style={{ overflowX:"auto", width:"100%" }}>
              <RatioTable ratios={data.ratios || []} maxScore={data.maxScore ?? 56} />
            </div>
          </div>
        )}

        {/* Figures toggle */}
        {data.figures && (
          <div style={{ marginBottom:20 }}>
            <button onClick={() => setShowFigures(v => !v)}
              style={{ fontSize:12, color:"var(--primary)", background:"none", border:"1px solid var(--border-strong)", borderRadius:5, padding:"5px 12px", cursor:"pointer", fontFamily:"Arial,sans-serif" }}>
              {showFigures ? "Hide" : "View"} Extracted Figures
            </button>
            {showFigures && (
              <div style={{ marginTop:10, display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(180px,1fr))", gap:8 }}>
                {Object.entries(data.figures)
                  .filter(([, v]) => v !== null && v !== undefined && typeof v === "number")
                  .map(([k, v]) => (
                    <div key={k} style={{ padding:"8px 10px", borderRadius:6, background:"var(--bg)", border:"1px solid var(--border)" }}>
                      <div style={{ fontSize:10, color:"var(--muted)", textTransform:"uppercase", letterSpacing:"0.04em", marginBottom:2 }}>{k.replace(/([A-Z])/g," $1").trim()}</div>
                      <div style={{ fontSize:13, fontWeight:"bold", color:"var(--primary)" }}>{Number(v).toLocaleString()}</div>
                    </div>
                  ))}
              </div>
            )}
          </div>
        )}

        {/* Narrative edit */}
        <div style={{ fontSize:13, fontWeight:"bold", color:"var(--text-secondary)", textTransform:"uppercase", letterSpacing:"0.05em", marginBottom:12, paddingBottom:6, borderBottom:"1px solid var(--chip-bg)" }}>Risk Narrative — Edit &amp; Save</div>
        {NARR_LABELS.map(([key, label]) => (
          <div key={key} style={{ marginBottom:14 }}>
            <label style={{ fontSize:11, fontWeight:"bold", color:"var(--muted)", textTransform:"uppercase", letterSpacing:"0.05em", display:"block", marginBottom:5 }}>{label}</label>
            <textarea
              value={narr[key] || ""}
              onChange={e => setNarr(p => ({ ...p, [key]: e.target.value }))}
              rows={3}
              style={{ width:"100%", padding:"8px 10px", fontSize:13, border:"1px solid var(--input-border)", borderRadius:6, fontFamily:"Arial,sans-serif", color:"var(--primary)", resize:"vertical", lineHeight:1.5, boxSizing:"border-box" }}
            />
          </div>
        ))}

        {/* Actions */}
        <div style={{ display:"flex", flexDirection: isMobile ? "column" : "row", gap:10, justifyContent:"flex-end", marginTop:8 }}>
          <button onClick={handleSave} disabled={saving}
            style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor: saving ? "not-allowed" : "pointer", border:"1px solid var(--primary)", background:"transparent", color:"var(--primary)", fontFamily:"Arial,sans-serif", display:"flex", alignItems:"center", justifyContent:"center", gap:6 }}>
            {saving ? <Loader size={13} style={{ animation:"spin 0.8s linear infinite" }} /> : <Save size={13} />}
            {saved ? "Saved ✓" : saving ? "Saving…" : "Save Narrative"}
          </button>
          <button onClick={handleDownload} disabled={dlBusy}
            style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor: dlBusy ? "not-allowed" : "pointer", border:"none", background:"var(--accent)", color:"var(--white)", fontFamily:"Arial,sans-serif", fontWeight:600, display:"flex", alignItems:"center", justifyContent:"center", gap:6 }}>
            {dlBusy ? <Loader size={13} style={{ animation:"spin 0.8s linear infinite" }} /> : <Download size={13} />}
            {dlBusy ? "Generating…" : "Download PDF"}
          </button>
        </div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
      </div>
    </div>
  );
}