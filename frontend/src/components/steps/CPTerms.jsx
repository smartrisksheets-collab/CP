import { useState, useRef } from "react";
import { useIsMobile } from "../../hooks/useBreakpoint.js";
import { Upload as UploadIcon, CheckCircle, Loader, AlertTriangle, AlertCircle, X, ChevronRight, SkipForward } from "lucide-react";
import { extractCpTerms, errorMessage } from "../../api/client.js";
import { ACCEPT, inspectPdf, prepareDocument, checkWarnings, appendDocument, countKw } from "../../utils/documentInput.js";

// ── Reuse validation helpers inline ──────────────────────────
const CP_REQUIRED_KW = [
  "commercial paper","tenor","discount rate","offer",
  "maturity","issuer","programme","implied yield",
  "offer open","offer close","funding date","subscription",
];
const CP_PROSPECTUS_KW = [
  "programme memorandum","information memorandum",
  "securities exchange commission","trust deed",
  "listing particulars","guarantee",
];

async function validateCpDocument(doc) {

  let info;
  try { info = await inspectPdf(doc.source, 10); }
  catch { return { ok: true, warnings: ["PDF could not be checked in the browser. Accepted — verify extracted fields manually."] }; }
  if (info.error) return { ok: false, hard: info.error };

  const { text, numPages, imagePages } = info;
  if (text.replace(/\s/g, "").length < 300)
    return { ok: true, warnings: ["Scanned or image-based PDF. Accepted — verify all fields carefully."] };

  const problems = [];
  if (countKw(text, CP_REQUIRED_KW) < 4)
    problems.push("This does not appear to be an indicative terms email. Key CP terms were not found. Please upload the forwarded CP email PDF.");
  if (countKw(text, CP_PROSPECTUS_KW) >= 3)
    problems.push("This looks like a full Programme Memorandum, not an indicative terms email. Please upload the short forwarded email (typically 3–6 pages).");

  const warnings = checkWarnings(problems, imagePages);
  if (numPages > 6) warnings.push(`This document is ${numPages} pages — indicative terms emails are usually 3–6 pages. Verify all extracted fields.`);
  return { ok: true, warnings };
}

// ── Field definitions ─────────────────────────────────────────
const SHARED_FIELDS = [
  { key:"issuer",          label:"Issuer" },
  { key:"programmeSize",   label:"Programme Size" },
  { key:"targetSize",      label:"Target Size" },
  { key:"offerOpen",       label:"Offer Open Date" },
  { key:"offerClose",      label:"Offer Close Date" },
  { key:"fundingDate",     label:"Funding Date" },
  { key:"minSubscription", label:"Minimum Subscription" },
  { key:"issuerRating",    label:"Issuer Rating" },
  { key:"useOfProceeds",   label:"Use of Proceeds", wide: true },
  { key:"taxation",        label:"Taxation", wide: true },
];
const TRANCHE_FIELDS = [
  { keyA:"seriesA",       keyB:"seriesB",       label:"Series" },
  { keyA:"tenorA",        keyB:"tenorB",        label:"Tenor" },
  { keyA:"discountRateA", keyB:"discountRateB", label:"Discount Rate" },
  { keyA:"impliedYieldA", keyB:"impliedYieldB", label:"Implied Yield" },
];

const BLANK_CP = {
  issuer:"", programmeSize:"", targetSize:"", offerOpen:"", offerClose:"",
  fundingDate:"", minSubscription:"", issuerRating:"", useOfProceeds:"", taxation:"",
  seriesA:"", seriesB:"", tenorA:"", tenorB:"",
  discountRateA:"", discountRateB:"", impliedYieldA:"", impliedYieldB:"",
};

// ── Styles (match existing step styles) ─────────────────────
const css = {
  card   : { background:"var(--white)", border:"1px solid var(--line)", borderRadius:8, padding:20, marginBottom:16 },
  title  : { fontSize:13, fontWeight:"bold", color:"var(--text-secondary)", textTransform:"uppercase", letterSpacing:"0.05em", marginBottom:14, paddingBottom:8, borderBottom:"1px solid var(--chip-bg)" },
  label  : { fontSize:12, color:"var(--text-secondary)", display:"block", marginBottom:4 },
  input  : { width:"100%", padding:"8px 10px", fontSize:13, border:"1px solid var(--input-border)", borderRadius:6, background:"var(--white)", color:"var(--primary)", fontFamily:"Arial,sans-serif", boxSizing:"border-box" },
  zone   : (hover) => ({ border:`2px dashed ${hover ? "var(--accent)" : "var(--border-strong)"}`, borderRadius:8, padding:"28px 16px", textAlign:"center", cursor:"pointer", background: hover ? "var(--surface-soft)" : "transparent", transition:"all 0.15s" }),
  done   : { padding:"10px 14px", borderRadius:6, fontSize:13, background:"var(--success-bg)", color:"var(--success)", border:"1px solid var(--success-border)", display:"flex", alignItems:"center", justifyContent:"space-between" },
  grid2  : { display:"grid", gridTemplateColumns:"1fr 1fr", gap:12 },
  grid3  : { display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:12 },
};

export default function CPTerms({ figures, onFiguresChange, onBack, onNext, clientName }) {
  const isMobile = useIsMobile();
  const g2 = { ...css.grid2, gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr" };
  const g3 = { ...css.grid3, gridTemplateColumns: isMobile ? "1fr" : "1fr 1fr 1fr" };
  const [file,       setFile]       = useState(null);
  const [validating, setValidating] = useState(false);
  const [fileError,  setFileError]  = useState("");
  const [fileWarns,  setFileWarns]  = useState([]);
  const [extracting, setExtracting] = useState(false);
  const [extractErr, setExtractErr] = useState("");
  const [fields,     setFields]     = useState(() => {
    const existing = figures?.cpTerms;
    return existing ? { ...BLANK_CP, ...existing } : { ...BLANK_CP };
  });
  const [hover, setHover] = useState(false);
  const ref = useRef();

  const set = (k, v) => setFields((p) => ({ ...p, [k]: v }));

  const hasAnyField = Object.values(fields).some((v) => v?.trim());

  async function handleFile(fileList) {
    setFile(null);
    setFileError("");
    setFileWarns([]);
    setValidating(true);
    const { doc, error } = await prepareDocument(fileList);
    const result = doc ? await validateCpDocument(doc) : { ok: false, hard: error };
    setValidating(false);

    if (result.ok === false) {
      setFileError(result.hard);
      return;
    }
    setFile(doc);
    setFileWarns(result.warnings || []);
    // User must now click "Extract Fields" manually
  }

  async function handleExtract() {
    if (!file) return;
    setExtracting(true);
    setExtractErr("");
    try {
      const fd = new FormData();
      appendDocument(fd, "cp_terms_pdf", file);
      const res  = await extractCpTerms(fd);
      const data = res.data?.cpTerms || {};
      setFields((prev) => {
        const merged = { ...prev };
        Object.keys(BLANK_CP).forEach((k) => {
          if (data[k] != null && data[k] !== "") merged[k] = String(data[k]);
        });
        return merged;
      });
    } catch (e) {
      setExtractErr(errorMessage(e, "Extraction failed — please try again after a few seconds or fill manually."));
    } finally {
      setExtracting(false);
    }
  }

  function handleContinue() {
    const cpTerms = hasAnyField
      ? Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, v?.trim() || null]))
      : null;
    onFiguresChange({ ...figures, cpTerms });
    onNext();
  }

  function handleSkip() {
    onFiguresChange({ ...figures, cpTerms: null });
    onNext();
  }

  return (
    <div>
      {clientName && (
        <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:14 }}>
          <span style={{ fontSize:13, color:"var(--text-secondary)" }}>Client: <strong style={{ color:"var(--primary)" }}>{clientName.replace(/\b\w/g, c => c.toUpperCase())}</strong></span>
          <span style={{ fontSize:12, color:"var(--muted)", border:"1px solid var(--line)", borderRadius:20, padding:"3px 12px" }}>Optional — skip if not applicable</span>
        </div>
      )}
      <div style={{ fontSize:13, color:"var(--text-secondary)", marginBottom:14 }}>
        Upload the indicative terms email (PDF) to auto-fill the fields below, or enter them manually. This section is <strong>optional</strong> — click Skip if not applicable.
      </div>

      {/* Upload zone */}
      <div style={css.card}>
        <div style={css.title}>CP Indicative Terms <span style={{ fontWeight:"normal", fontSize:11, color:"var(--muted)" }}>(optional)</span></div>

        {validating ? (
          <div style={{ padding:"12px 14px", borderRadius:6, fontSize:13, background:"var(--info-bg)", color:"var(--info)", border:"1px solid var(--info-border)", display:"flex", alignItems:"center", gap:8 }}>
            <Loader size={14} style={{ animation:"spin 0.8s linear infinite", flexShrink:0 }} />
            Validating document…
          </div>
        ) : file ? (
          <div style={css.done}>
            <span><CheckCircle size={14} style={{ marginRight:6, verticalAlign:"middle" }} />{file.name}</span>
            <button onClick={() => { setFile(null); setFileError(""); setFileWarns([]); }}
              style={{ background:"none", border:"none", cursor:"pointer", color:"var(--success)", fontSize:18, lineHeight:1 }}>&times;</button>
          </div>
        ) : (
          <>
            <input ref={ref} type="file" accept={ACCEPT} style={{ display:"none" }}
              onChange={(e) => e.target.files.length && handleFile(e.target.files)} />
            <div style={css.zone(hover)}
              onClick={() => ref.current.click()}
              onDragOver={(e) => { e.preventDefault(); setHover(true); }}
              onDragLeave={() => setHover(false)}
              onDrop={(e) => { e.preventDefault(); setHover(false); if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files); }}
              onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
            >
              <UploadIcon size={32} style={{ margin:"0 auto 10px", opacity:0.35, display:"block" }} />
              <div style={{ fontSize:14, fontWeight:"bold", color:"var(--primary)", marginBottom:4 }}>Click to upload indicative terms email</div>
              <div style={{ fontSize:12, color:"var(--muted)" }}>Forwarded CP email as a PDF. CP terms will be extracted into the fields below.</div>
            </div>
          </>
        )}

        {fileError && (
          <div style={{ marginTop:8, padding:"10px 12px", borderRadius:6, background:"var(--error-bg)", border:"1px solid var(--error-border)", fontSize:12, color:"var(--error-text)", display:"flex", gap:8, alignItems:"flex-start" }}>
            <AlertCircle size={14} style={{ flexShrink:0, marginTop:1 }} />
            <span style={{ flex:1 }}>{fileError}</span>
            <button onClick={() => setFileError("")} style={{ background:"none", border:"none", cursor:"pointer", color:"var(--error-text)", padding:0 }}><X size={13} /></button>
          </div>
        )}
        {fileWarns.map((w, i) => (
          <div key={i} style={{ marginTop:8, padding:"8px 12px", borderRadius:6, background:"var(--score-part-bg)", border:"1px solid var(--amber-border)", fontSize:12, color:"var(--amber-text)", display:"flex", gap:8 }}>
            <AlertTriangle size={13} style={{ flexShrink:0, marginTop:1 }} />
            <span>{w}</span>
          </div>
        ))}
        {file && !extracting && (
          <button onClick={handleExtract}
            style={{ marginTop:8, padding:"8px 14px", fontSize:12, borderRadius:6, cursor:"pointer", border:"1px solid var(--primary)", background:"var(--primary)", color:"var(--white)", fontFamily:"Arial,sans-serif", display:"flex", alignItems:"center", gap:6 }}>
            <Loader size={12} style={{ opacity:0 }} /> Extract Fields
          </button>
        )}
        {extracting && (
          <div style={{ marginTop:8, padding:"8px 12px", borderRadius:6, background:"var(--info-bg)", border:"1px solid var(--info-border)", fontSize:12, color:"var(--info)", display:"flex", gap:8, alignItems:"center" }}>
            <Loader size={13} style={{ animation:"spin 0.8s linear infinite", flexShrink:0 }} />
            Extracting fields…
          </div>
        )}
        {extractErr && (
          <div style={{ marginTop:8, padding:"8px 12px", borderRadius:6, background:"var(--score-part-bg)", border:"1px solid var(--amber-border)", fontSize:12, color:"var(--amber-text)", display:"flex", gap:8 }}>
            <AlertTriangle size={13} style={{ flexShrink:0, marginTop:1 }} />{extractErr}
          </div>
        )}
      </div>

      {/* Manual fields */}
      <div style={css.card}>
        <div style={css.title}>Indicative Terms</div>

        {/* Tranche table */}
        <div style={{ marginBottom:16 }}>
          <div style={g3}>
            <div style={{ fontSize:12, fontWeight:"bold", color:"var(--text-secondary)", paddingBottom:6, borderBottom:"2px solid var(--line)" }}></div>
            <div style={{ fontSize:12, fontWeight:"bold", color:"var(--text-secondary)", paddingBottom:6, borderBottom:"2px solid var(--line)", textAlign:"center" }}>Tranche A</div>
            <div style={{ fontSize:12, fontWeight:"bold", color:"var(--text-secondary)", paddingBottom:6, borderBottom:"2px solid var(--line)", textAlign:"center" }}>Tranche B</div>
          </div>
          {TRANCHE_FIELDS.map(({ keyA, keyB, label }) => (
            <div key={keyA} style={{ ...g3, marginTop:10 }}>
              <label style={{ ...css.label, marginBottom:0, alignSelf:"center" }}>{label}</label>
              <input style={css.input} value={fields[keyA] || ""} onChange={(e) => set(keyA, e.target.value)} placeholder="—" />
              <input style={css.input} value={fields[keyB] || ""} onChange={(e) => set(keyB, e.target.value)} placeholder="— (if 2nd tranche)" />
            </div>
          ))}
        </div>

        {/* Shared fields */}
        <div style={g2}>
          {SHARED_FIELDS.filter((f) => !f.wide).map(({ key, label }) => (
            <div key={key}>
              <label style={css.label}>{label}</label>
              <input style={css.input} value={fields[key] || ""} onChange={(e) => set(key, e.target.value)} placeholder="—" />
            </div>
          ))}
        </div>
        {SHARED_FIELDS.filter((f) => f.wide).map(({ key, label }) => (
          <div key={key} style={{ marginTop:12 }}>
            <label style={css.label}>{label}</label>
            <input style={css.input} value={fields[key] || ""} onChange={(e) => set(key, e.target.value)} placeholder="—" />
          </div>
        ))}
      </div>

      <div style={{ display:"flex", flexDirection: isMobile ? "column-reverse" : "row", gap:10, justifyContent:"flex-end", marginTop:20 }}>
        <button onClick={onBack}
          style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor:"pointer", border:"1px solid var(--border-strong)", background:"transparent", color:"var(--primary)", fontFamily:"Arial,sans-serif", textAlign:"center" }}>
          Back
        </button>
        <button onClick={handleSkip}
          style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor:"pointer", border:"1px solid var(--border-strong)", background:"transparent", color:"var(--muted)", fontFamily:"Arial,sans-serif", display:"flex", alignItems:"center", justifyContent:"center", gap:6 }}>
          <SkipForward size={14} /> Skip
        </button>
        <button onClick={handleContinue}
          style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor:"pointer", border:"1px solid var(--primary)", background:"var(--primary)", color:"var(--white)", fontFamily:"Arial,sans-serif", display:"flex", alignItems:"center", justifyContent:"center", gap:6 }}>
          Continue <ChevronRight size={14} />
        </button>
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}
