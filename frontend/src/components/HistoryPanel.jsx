// The issuer history analysis from backend/api/history.py: 3-year trend, indicative
// adjustment (shadow mode, never added to the score) and the half-year early warning.

const TREND_ROWS = [
  ["net_income_margin", "Net Income Margin", "margin"],
  ["interest_coverage", "Interest Coverage", "cover"],
  ["debt_to_ebitda",    "Net Debt / EBITDA", null],
  ["quick_ratio",       "Acid-Test Ratio",   "acid"],
  ["dscr",              "Debt Service Coverage *", null],
  ["altman_z",          "Altman Z'-Score *",  null],
];

const DIR = {
  improving: { text: "↑ Improving", color: "var(--score-full)" },
  weakening: { text: "↓ Weakening", color: "var(--error)" },
  stable   : { text: "→ Stable",    color: "var(--text-warm)" },
  "n/a"    : { text: "n/a",         color: "var(--muted)" },
};

const pill = (bg, fg, border) => ({ fontSize:11, padding:"2px 10px", borderRadius:999, background:bg, color:fg, border:`1px solid ${border}`, fontWeight:600 });
const signed = (v) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(1)}`;

export default function HistoryPanel({ history, comment, onComment, commentError }) {
  if (!history) return null;

  const css = {
    card : { background:"var(--white)", border:"1px solid var(--line)", borderRadius:8, padding:20, marginBottom:16 },
    title: { fontSize:13, fontWeight:"bold", color:"var(--text-secondary)", textTransform:"uppercase", letterSpacing:"0.05em" },
    th   : { fontSize:11, fontWeight:"bold", color:"var(--muted)", padding:"8px 10px", borderBottom:"2px solid var(--border)", textAlign:"right", textTransform:"uppercase" },
    td   : { fontSize:13, padding:"8px 10px", borderBottom:"1px solid var(--chip-bg)", textAlign:"right", color:"var(--text-dark)" },
    box  : { background:"var(--bg)", borderRadius:6, padding:14, flex:"1 1 280px", minWidth:0 },
    lbl  : { fontSize:11, fontWeight:"bold", color:"var(--muted)", textTransform:"uppercase", letterSpacing:"0.05em", marginBottom:8 },
    row  : { display:"flex", justifyContent:"space-between", gap:12, fontSize:13, color:"var(--text-dark)", marginBottom:6 },
  };

  if (history.status !== "ok") {
    return (
      <div style={css.card}>
        <div style={{ ...css.title, marginBottom:8 }}>Historical Performance</div>
        <div style={{ fontSize:13, color:"var(--warning)" }}>{history.message || "History could not be analysed."}</div>
      </div>
    );
  }

  const years    = history.years || [];
  const interim  = history.interim || {};
  const hasInt   = interim.status === "ok";
  const checks   = Object.fromEntries((interim.checks || []).map((c) => [c.id, c]));
  const dirById  = Object.fromEntries((history.direction || []).map((d) => [d.id, d]));
  const enough   = (history.yearsAvailable || 0) >= 2;
  const overallStyle = history.overall === "Weakening" ? pill("var(--error-bg)", "var(--error-text)", "var(--error-border)")
                     : history.overall === "Improving" ? pill("var(--success-bg)", "var(--success)", "var(--success-border)")
                     : pill("var(--warm-bg)", "var(--text-warm)", "var(--input-border)");
  const confStyle = history.confidence === "full" ? pill("var(--accent-tint)", "var(--accent-dark)", "var(--accent-border)")
                  : history.confidence === "partial" ? pill("var(--score-part-bg)", "var(--amber-text)", "var(--amber-border)")
                  : pill("var(--warm-bg)", "var(--text-warm)", "var(--input-border)");

  return (
    <div style={css.card}>
      <div style={{ display:"flex", flexWrap:"wrap", gap:8, alignItems:"center", justifyContent:"space-between", marginBottom:12, paddingBottom:8, borderBottom:"1px solid var(--chip-bg)" }}>
        <div style={css.title}>Historical Performance</div>
        <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
          <span style={overallStyle}>{history.overall}</span>
          <span style={confStyle}>Confidence: {history.confidence[0].toUpperCase() + history.confidence.slice(1)}</span>
        </div>
      </div>

      {!enough ? (
        <div style={{ fontSize:13, color:"var(--text-secondary)", marginBottom:12 }}>
          Only one financial year is available, so there is no trend and no adjustment. Upload an older audited statement to compare years.
        </div>
      ) : (
        <div style={{ overflowX:"auto", marginBottom:6 }}>
          <table style={{ borderCollapse:"collapse", width:"100%", minWidth: hasInt ? 720 : 560 }}>
            <thead>
              <tr>
                <th style={{ ...css.th, textAlign:"left" }}>Ratio</th>
                {years.map((y) => (
                  <th key={y.label} style={css.th}>{y.label}{y.audited === false ? " (unaudited)" : ""}</th>
                ))}
                <th style={{ ...css.th, textAlign:"left" }}>Trend</th>
                {hasInt && <th style={{ ...css.th, background:"var(--amber-bg)" }}>{interim.prior}</th>}
                {hasInt && <th style={{ ...css.th, background:"var(--amber-bg)" }}>{interim.current}</th>}
              </tr>
            </thead>
            <tbody>
              {TREND_ROWS.map(([id, label, checkId]) => {
                const dir = DIR[dirById[id]?.direction];
                const c   = checkId ? checks[checkId] : null;
                return (
                  <tr key={id}>
                    <td style={{ ...css.td, textAlign:"left", color:"var(--primary)" }}>{label}</td>
                    {years.map((y) => <td key={y.label} style={css.td}>{y.ratios?.[id]?.display ?? "—"}</td>)}
                    <td style={{ ...css.td, textAlign:"left", fontWeight:600, color: dir?.color }}>{dir?.text || ""}</td>
                    {hasInt && <td style={{ ...css.td, background:"var(--amber-tint)" }}>{c ? c.prior : "—"}</td>}
                    {hasInt && (
                      <td style={{ ...css.td, background:"var(--amber-tint)", fontWeight: c?.triggered ? 700 : 400, color: c?.triggered ? "var(--warning)" : "var(--text-dark)" }}>
                        {c ? `${c.current}${c.triggered ? " !" : ""}` : "—"}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div style={{ fontSize:11, color:"var(--muted)", marginTop:6 }}>
            * Context only, not part of the trend. Weakening or improving = a change of more than 10% from the oldest to the latest year.
          </div>
        </div>
      )}

      <div style={{ display:"flex", flexWrap:"wrap", gap:12, marginTop:12 }}>
        {enough && (
          <div style={css.box}>
            <div style={css.lbl}>Indicative history adjustment</div>
            <div style={css.row}><span>A. Direction</span><strong>{signed(history.components.direction)}</strong></div>
            <div style={css.row}><span>B. Stability <span style={{ color:"var(--muted)" }}>· {history.stability.detail}</span></span><strong>{signed(history.components.stability)}</strong></div>
            <div style={css.row}><span>C. Red flags <span style={{ color:"var(--muted)" }}>· {(history.redFlags || []).map((f) => f.label).join("; ") || "none"}</span></span><strong>{signed(history.components.redFlags)}</strong></div>
            <div style={{ ...css.row, borderTop:"1px solid var(--line)", paddingTop:8, marginTop:8, fontSize:14 }}>
              <span>Subtotal {signed(history.subtotal)} × confidence {history.factor.toFixed(1)}</span>
              <strong>{signed(history.adjustment)} pts</strong>
            </div>
            <div style={{ fontSize:11, color:"var(--warning)" }}>Not applied to the score while the model is validated.</div>
          </div>
        )}

        <div style={{ ...css.box, background: hasInt && interim.triggered ? "var(--amber-bg)" : "var(--bg)" }}>
          <div style={css.lbl}>Interim early warning{hasInt ? ` · ${interim.triggered} of ${interim.available} triggered` : ""}</div>
          {hasInt ? (
            <>
              {(interim.checks || []).map((c) => (
                <div key={c.id} style={css.row}>
                  <span>{c.label} <span style={{ color:"var(--muted)" }}>· {c.rule}</span></span>
                  <strong style={{ color: c.triggered ? "var(--warning)" : c.triggered === false ? "var(--score-full)" : "var(--muted)" }}>
                    {c.triggered ? "Triggered" : c.triggered === false ? "Passed" : "Not available"}
                  </strong>
                </div>
              ))}
              <div style={{ fontSize:11, color:"var(--muted)", marginTop:4 }}>{interim.current} against {interim.prior}, unaudited. The score is not changed.</div>
            </>
          ) : (
            <div style={{ fontSize:13, color:"var(--text-secondary)" }}>{interim.message || "No half-year interim report was provided."}</div>
          )}
          {onComment ? (
            hasInt && interim.triggered > 0 && (
              <div style={{ marginTop:10 }}>
                <label htmlFor="sr-analyst-comment" style={{ fontSize:12, fontWeight:600, color:"var(--text-secondary)", display:"block", marginBottom:4 }}>
                  Analyst comment on the triggered warnings (required)
                </label>
                <textarea id="sr-analyst-comment" rows={3} value={comment || ""} onChange={(e) => onComment(e.target.value)}
                  placeholder="e.g. what management or the arranger said about the half-year results"
                  style={{ width:"100%", boxSizing:"border-box", padding:"8px 10px", fontSize:13, borderRadius:6, fontFamily:"Arial,sans-serif",
                           border:`1px solid ${commentError ? "var(--error)" : "var(--input-border)"}`, resize:"vertical" }} />
                {commentError && <div style={{ fontSize:12, color:"var(--error)", marginTop:4 }}>{commentError}</div>}
              </div>
            )
          ) : history.analystComment ? (
            <div style={{ fontSize:13, color:"var(--text-dark)", marginTop:8 }}><strong>Analyst comment:</strong> {history.analystComment}</div>
          ) : null}
        </div>
      </div>

      {(history.notes?.length > 0 || history.confidenceReasons?.length > 0) && (
        <ul style={{ margin:"12px 0 0", paddingLeft:18, fontSize:12, color:"var(--text-secondary)", lineHeight:1.6 }}>
          {(history.notes || []).map((n, i) => (
            <li key={i}>
              {n.type === "restatement"
                ? `${n.period} figures differ between documents (${n.differences.map((d) => `${d.field} ${d.pct > 0 ? "+" : ""}${d.pct}%`).join(", ")}); the newer audited figures are used.`
                : n.message}
            </li>
          ))}
          {(history.confidenceReasons || []).map((r) => <li key={r}>{r}</li>)}
        </ul>
      )}
    </div>
  );
}
