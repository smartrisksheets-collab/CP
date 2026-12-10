// Review Data: the issuer's sector and, for a financial issuer, the figures behind the FI ratios
// (backend/api/fi.py). The FI ratios are shown for context and are never part of the score.
import { SECTORS, FI_GROUPS, isFiSector, sectorLabel, looksLikeLender } from "../utils/fi.js";

const AI  = { background:"var(--info-bg)", borderColor:"var(--info-border)" };
const MAN = { background:"var(--accent-tint)", borderColor:"var(--accent)" };

export default function FiEditor({ figures, onChange }) {
  const fi    = figures.fi || {};
  const isFi  = isFiSector(figures.sector);
  const extracted = Object.values(fi).some((v) => v !== null && v !== undefined && v !== "");
  const suggested = figures.suggestedSector;
  const showHint  = !!suggested && suggested !== figures.sector;
  // Tagged financial services but the statement shows no lending: most likely the wrong sector
  const notLender = isFi && extracted && !looksLikeLender(fi);

  const css = {
    card : { background:"var(--white)", border:"1px solid var(--line)", borderRadius:8, padding:20, marginBottom:16 },
    title: { fontSize:13, fontWeight:"bold", color:"var(--text-secondary)", textTransform:"uppercase", letterSpacing:"0.05em", marginBottom:14, paddingBottom:8, borderBottom:"1px solid var(--chip-bg)" },
    grid : { display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))", gap:12, alignItems:"end" },
    label: { fontSize:12, color:"var(--text-secondary)" },
    sub  : { fontSize:12, fontWeight:"bold", color:"var(--text-secondary)", margin:"14px 0 8px" },
    input: { width:"100%", padding:"8px 10px", fontSize:13, border:"1px solid", borderRadius:6, fontFamily:"Arial,sans-serif", color:"var(--primary)", boxSizing:"border-box" },
  };

  function setSector(sector) {
    onChange({ ...figures, sector: sector || null });
  }

  function setField(id, value) {
    onChange({ ...figures, fi: { ...fi, [id]: value } });
  }

  return (
    <div style={css.card}>
      <div style={css.title}>Sector</div>
      {showHint && (
        <div role="status" style={{ marginBottom:12, padding:"10px 12px", borderRadius:6, background:"var(--info-bg)", border:"1px solid var(--info-border)", fontSize:12, color:"var(--info)", display:"flex", gap:12, alignItems:"center", justifyContent:"space-between", flexWrap:"wrap" }}>
          <div>
            <strong>Suggested sector: {sectorLabel(suggested)}.</strong>
            {figures.principalActivity && <> The statement gives the principal activity as: <em>{figures.principalActivity}</em></>}
            {figures.sector ? <> You picked {sectorLabel(figures.sector)}.</> : <> No sector is set yet.</>}
          </div>
          <button type="button" onClick={() => setSector(suggested)}
            style={{ padding:"6px 14px", fontSize:12, borderRadius:6, cursor:"pointer", border:"1px solid var(--primary)", background:"var(--primary)", color:"var(--white)", fontFamily:"Arial,sans-serif", whiteSpace:"nowrap" }}>
            Use {sectorLabel(suggested)}
          </button>
        </div>
      )}
      <div style={{ maxWidth:420 }}>
        <label style={css.label} htmlFor="sr-review-sector">Issuer sector</label>
        <select id="sr-review-sector" style={{ ...css.input, borderColor:"var(--border-strong)", background:"var(--white)", marginTop:4 }}
          value={figures.sector || ""} onChange={(e) => setSector(e.target.value)}>
          <option value="">Not set</option>
          {SECTORS.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select>
        <div style={{ fontSize:11, color:"var(--muted)", marginTop:4 }}>
          Financial services covers banks, finance companies, microfinance banks, leasing companies and lending fintechs.
          A payments fintech with no loan book is Fintech (payments) and keeps the standard ratios only.
        </div>
      </div>

      {isFi && (
        <>
          {notLender && (
            <div role="alert" style={{ marginTop:12, padding:"10px 12px", borderRadius:6, background:"var(--score-part-bg)", border:"1px solid var(--amber-border)", fontSize:12, color:"var(--amber-text)" }}>
              <strong>This issuer does not look like a lender.</strong> No loans, interest income or customer deposits were found in the statement, so the FI ratios will be left out. Check the sector above; if it is right, enter the figures from the loans and liquidity notes.
            </div>
          )}
          {figures.fiWarning && (
            <div style={{ marginTop:12, fontSize:12, color:"var(--warning)" }}>{figures.fiWarning}</div>
          )}
          <div style={{ fontSize:12, color:"var(--text-secondary)", marginTop:12 }}>
            Financial-institution figures, for the FI ratios shown on the Scores step. They are for context and do not change the score.
            {!extracted && " Nothing was read for these yet: enter them from the loans, liquidity and capital notes."}
          </div>
          {FI_GROUPS.map(([group, fields]) => (
            <div key={group}>
              <div style={css.sub}>{group}</div>
              <div style={css.grid}>
                {fields.map(([id, label, kind]) => {
                  const v = fi[id];
                  const empty = v === null || v === undefined || v === "";
                  return (
                    <div key={id} style={{ display:"flex", flexDirection:"column", gap:4 }}>
                      <label style={css.label} htmlFor={`sr-fi-${id}`}>{label}</label>
                      <input id={`sr-fi-${id}`} type="number" step={kind === "pct" ? "0.01" : "1"}
                        style={{ ...css.input, ...(empty ? MAN : AI) }}
                        placeholder={kind === "pct" ? "e.g. 18.2 (%)" : "Leave blank if not shown"}
                        value={empty ? "" : v}
                        onChange={(e) => setField(id, e.target.value === "" ? null : parseFloat(e.target.value))} />
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </>
      )}
    </div>
  );
}
