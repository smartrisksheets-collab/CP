import { useState, useEffect, useRef } from "react";
import { updateDraftFigures } from "../../api/client.js";
import HistoryEditor from "../HistoryEditor.jsx";
import { historyInputError } from "../../utils/history.js";
import FiEditor from "../FiEditor.jsx";
import { fiInputError } from "../../utils/fi.js";
import { useTenant } from "../../context/TenantContext.jsx";

const AI  = { background:"var(--info-bg)", borderColor:"var(--info-border)" };
const MAN = { background:"var(--accent-tint)", borderColor:"var(--accent)" };

function Field({ label, id, figures, onChange, manual, readonly, step, placeholder, required }) {
  const val = figures[id];
  const style = {
    width:"100%", padding:"8px 10px", fontSize:13, border:"1px solid",
    borderRadius:6, fontFamily:"Arial,sans-serif", color:"var(--primary)",
    boxSizing:"border-box",
    ...(readonly ? { cursor:"not-allowed", ...AI } : manual ? MAN : AI),
  };
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:4 }}>
      <label style={{ fontSize:12, color:"var(--text-secondary)" }}>
        {label}
        {required && <span style={{ color:"var(--error)", marginLeft:3 }}>*</span>}
      </label>
      <input
        style={style}
        type="number"
        step={step || "1"}
        placeholder={placeholder}
        readOnly={readonly}
        value={val ?? ""}
        onChange={(e) => !readonly && onChange(id, e.target.value === "" ? null : parseFloat(e.target.value))}
      />
    </div>
  );
}

const fmtK = (v) => Math.round(v).toLocaleString("en-NG");

// Current liabilities split into short-term debt, payables and the rest, so the analyst
// can see what the figure includes. Null when there is nothing to split.
function currentLiabilitiesBreakdown(f) {
  const cl = parseFloat(f.currentLiabilities);
  const tp = parseFloat(f.tradePayables);
  if (isNaN(cl) || isNaN(tp)) return null;
  const std   = parseFloat(f.shortTermDebt) || 0;
  const other = cl - std - tp;
  return { std, tp, other, short: other < 0 };
}

export default function ReviewData({ figures, onChange, onBack, onNext, draftId }) {
  const [error, setError]         = useState("");
  const [autoSaved, setAutoSaved] = useState(false);
  const debounceRef               = useRef(null);
  const { tenant }                = useTenant();
  const fiOn                      = !!tenant?.fiMode && tenant.fiMode !== "off";

  useEffect(() => {
    if (!draftId || !Object.keys(figures).length) return;
    clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      updateDraftFigures(draftId, figures)
        .then(() => { setAutoSaved(true); setTimeout(() => setAutoSaved(false), 2000); })
        .catch(() => {});
    }, 1500);
    return () => clearTimeout(debounceRef.current);
  }, [figures, draftId]);

  function set(id, val) {
    const next = { ...figures, [id]: val };
    // Auto-compute EBITDA
    const ebit = parseFloat(next.ebit) || 0;
    const da   = parseFloat(next.depreciationAndAmortisation) || 0;
    if (next.ebit !== null && next.ebit !== undefined) {
      next.ebitda = ebit + da;
    }
    // Auto-compute Total Debt
    const std = parseFloat(next.shortTermDebt);
    const ltd = parseFloat(next.longTermDebt);
    if (!isNaN(std) || !isNaN(ltd)) {
      next.totalDebt = (std || 0) + (ltd || 0);
    }
    onChange(next);
  }

  function handleNext() {
    if (!figures.revenue)          { setError("Revenue is required."); return; }
    if (!figures.totalAssets)      { setError("Total Assets is required."); return; }
    if (!figures.currentAssets)    { setError("Current Assets is required."); return; }
    if (!figures.currentLiabilities){ setError("Current Liabilities is required."); return; }
    for (const [id, label] of [["shortTermInterestRate","Short-term debt rate"],["longTermInterestRate","Long-term debt rate"]]) {
      const r = figures[id];
      if (r !== null && r !== undefined && (r < 0 || r > 100)) { setError(`${label} must be a percentage between 0 and 100.`); return; }
    }
    const histErr = historyInputError(figures.history);
    if (histErr) { setError(histErr); return; }
    const fiErr = fiOn ? fiInputError(figures) : "";
    if (fiErr) { setError(fiErr); return; }
    setError("");
    onNext();
  }

  const breakdown = currentLiabilitiesBreakdown(figures);

  const css = {
    card : { background:"var(--white)", border:"1px solid var(--line)", borderRadius:8, padding:20, marginBottom:16 },
    title: { fontSize:13, fontWeight:"bold", color:"var(--text-secondary)", textTransform:"uppercase", letterSpacing:"0.05em", marginBottom:14, paddingBottom:8, borderBottom:"1px solid var(--chip-bg)" },
    grid : { display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))", gap:12 },
  };

  return (
    <div>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:12, flexWrap:"wrap", gap:8 }}>
        <div style={{ fontSize:13, color:"var(--text-secondary)" }}>Review all figures carefully before computing scores.</div>
        <div style={{ display:"flex", gap:8, alignItems:"center" }}>
          <span style={{ fontSize:11, padding:"3px 10px", borderRadius:999, background:"var(--info-bg)", color:"var(--info)", border:"1px solid var(--info-border)" }}>Blue = AI extracted</span>
          <span style={{ fontSize:11, padding:"3px 10px", borderRadius:999, background:"var(--accent-tint)", color:"var(--accent-dark)", border:"1px solid var(--accent-border)" }}>Green = needs entry</span>
          {autoSaved && <span style={{ fontSize:11, color:"var(--accent)" }}>✓ Draft saved</span>}
        </div>
      </div>

      {error && (
        <div style={{ padding:"10px 14px", borderRadius:6, fontSize:13, background:"var(--error-bg)", color:"var(--error-text)", border:"1px solid var(--error-border)", marginBottom:12 }}>
          {error}
        </div>
      )}

      {figures.auditorName && (
        <div style={{ padding:"8px 14px", borderRadius:6, fontSize:12, background:"var(--info-bg)", color:"var(--info)", border:"1px solid var(--info-border)", marginBottom:12 }}>
          Auditor: <strong>{figures.auditorName}</strong>
          {figures.auditOpinion && <> &nbsp;·&nbsp; Opinion: <strong>{figures.auditOpinion}</strong></>}
          {figures.reportingPeriod && <> &nbsp;·&nbsp; Period: <strong>{figures.reportingPeriod}</strong></>}
        </div>
      )}

      <div style={css.card}>
        <div style={css.title}>Income Statement</div>
        <div style={css.grid}>
          <Field label="Revenue (₦'000)" id="revenue" figures={figures} onChange={set} required />
          <Field label="Prior Year Revenue (₦'000)" id="priorYearRevenue" figures={figures} onChange={set} manual placeholder="Enter for Revenue Growth Rate score" required />
          <Field label="Net Income (₦'000)" id="netIncome" figures={figures} onChange={set} />
          <Field label="EBIT (₦'000)" id="ebit" figures={figures} onChange={set} />
          <Field label="Depreciation & Amortisation (₦'000)" id="depreciationAndAmortisation" figures={figures} onChange={set} placeholder="From cash flow or notes" />
          <Field label="EBITDA (₦'000) — auto-computed" id="ebitda" figures={figures} onChange={set} readonly />
        </div>
      </div>

      <div style={css.card}>
        <div style={css.title}>Balance Sheet</div>
        <div style={css.grid}>
          <Field label="Cash & Equivalents (₦'000)" id="cash" figures={figures} onChange={set} />
          <Field label="Inventory (₦'000)" id="inventory" figures={figures} onChange={set} />
          <Field label="Prepaid Expenses (₦'000)" id="prepaidExpenses" figures={figures} onChange={set} />
          <Field label="Current Assets (₦'000)" id="currentAssets" figures={figures} onChange={set} required />
          <Field label="Total Assets (₦'000)" id="totalAssets" figures={figures} onChange={set} required />
          <Field label="Current Liabilities (₦'000)" id="currentLiabilities" figures={figures} onChange={set} required />
          <Field label="Trade & Other Payables (₦'000)" id="tradePayables" figures={figures} onChange={set} placeholder="Included in current liabilities" />
          <Field label="Total Liabilities (₦'000)" id="totalLiabilities" figures={figures} onChange={set} />
          <Field label="Short-term Debt (₦'000)" id="shortTermDebt" figures={figures} onChange={set} />
          <Field label="Long-term Debt (₦'000)" id="longTermDebt" figures={figures} onChange={set} />
          <Field label="Total Debt (₦'000) — auto-computed" id="totalDebt" figures={figures} onChange={set} readonly />
          <Field label="Shareholders' Equity (₦'000)" id="shareholdersEquity" figures={figures} onChange={set} />
          <Field label="Retained Earnings (₦'000)" id="retainedEarnings" figures={figures} onChange={set} />
        </div>
        {breakdown && (
          <div style={{ fontSize:11, marginTop:8, color: breakdown.short ? "var(--warning)" : "var(--muted)" }}>
            Current liabilities = short-term debt {fmtK(breakdown.std)} + payables {fmtK(breakdown.tp)} + other {fmtK(breakdown.other)}
            {breakdown.short && <> &nbsp;⚠ Current liabilities are less than short-term debt plus payables. Check the figure includes every current liability line.</>}
          </div>
        )}
      </div>

      <div style={css.card}>
        <div style={css.title}>Finance Cost &amp; Interest Rates</div>
        <div style={css.grid}>
          <Field label="Finance Cost (₦'000)" id="financeCost" figures={figures} onChange={set} />
          <Field label="Short-term debt rate (%)" id="shortTermInterestRate" figures={figures} onChange={set} step="0.1" placeholder="e.g. 13.5 (%)" manual />
          <Field label="Long-term debt rate (%)" id="longTermInterestRate" figures={figures} onChange={set} step="0.1" placeholder="e.g. 17.5 (%)" manual />
        </div>
        <div style={{ fontSize:11, color:"var(--muted)", marginTop:8 }}>Interest coverage uses the reported finance cost. Rates are only used when finance cost is empty; always enter them as a percentage, e.g. 13.5 for 13.5% or 0.8 for 0.8%.</div>
      </div>

      {fiOn && <FiEditor figures={figures} onChange={onChange} />}

      <HistoryEditor figures={figures} onChange={onChange} />

      <div style={{ display:"flex", gap:10, justifyContent:"flex-end", marginTop:20 }}>
        <button onClick={onBack} style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor:"pointer", border:"1px solid var(--border-strong)", background:"transparent", color:"var(--primary)", fontFamily:"Arial,sans-serif" }}>Back</button>
        <button onClick={handleNext} style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor:"pointer", border:"1px solid var(--primary)", background:"var(--primary)", color:"var(--white)", fontFamily:"Arial,sans-serif" }}>Compute Scores</button>
      </div>
    </div>
  );
}