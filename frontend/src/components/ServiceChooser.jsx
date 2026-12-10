// Home after login when a tenant can assess more than commercial paper (D053): pick a service,
// then follow that service's own steps.
import { useState } from "react";
import { FileText, Landmark, HandCoins, Activity, ChevronRight, LayoutDashboard, ArrowLeftRight } from "lucide-react";
import { SERVICES, SERVICE_ORDER, serviceOf } from "../utils/instruments.js";
import { useIsMobile } from "../hooks/useBreakpoint.js";

const SERVICE_ICONS = { cp: FileText, bond: Landmark, loan: HandCoins, review: Activity };

export function ServiceIcon({ code, size = 20, box = 40 }) {
  const Icon = SERVICE_ICONS[code] || FileText;
  return (
    <span style={{ width:box, height:box, borderRadius:8, background:"var(--primary-tint)", display:"inline-flex", alignItems:"center", justifyContent:"center", flexShrink:0 }}>
      <Icon size={size} color="var(--primary)" strokeWidth={1.75} />
    </span>
  );
}

export function ServiceChip({ code }) {
  if (!code) return null;
  return (
    <span style={{ fontSize:11, padding:"2px 8px", borderRadius:999, background:"var(--surface-cool)", color:"var(--text-secondary)", border:"1px solid var(--line)", whiteSpace:"nowrap" }}>
      {serviceOf(code).name}
    </span>
  );
}

const btn = { padding:"9px 18px", fontSize:13, borderRadius:6, cursor:"pointer", fontFamily:"Arial,sans-serif", display:"inline-flex", alignItems:"center", gap:6 };

export default function ServiceChooser({ onChoose, draft, onResume, onDiscard, onPastAssessments }) {
  const isMobile = useIsMobile();
  return (
    <div>
      <div style={{ marginBottom:18 }}>
        <h1 style={{ fontSize:20, fontWeight:"bold", color:"var(--primary)", margin:"4px 0 6px" }}>What are you assessing?</h1>
        <div style={{ fontSize:13, color:"var(--text-secondary)" }}>Choose a service. Each one has its own steps; the statements are read the same way.</div>
      </div>

      <div style={{ display:"grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(2,minmax(0,1fr))", gap:14, marginBottom:22 }}>
        {SERVICE_ORDER.map((code) => {
          const s = SERVICES[code];
          return (
            <div key={code} data-service={code}
              style={{ background:"var(--white)", border:"1px solid var(--line)", borderRadius:10, padding:18, display:"flex", flexDirection:"column", gap:12 }}>
              <div style={{ display:"flex", gap:12, alignItems:"flex-start" }}>
                <ServiceIcon code={code} />
                <div style={{ minWidth:0 }}>
                  <div style={{ fontSize:15, fontWeight:"bold", color:"var(--primary)" }}>{s.name}</div>
                  <div style={{ fontSize:12, color:"var(--text-secondary)", lineHeight:1.6, marginTop:3 }}>{s.blurb}</div>
                  {s.audience && <div style={{ fontSize:12, color:"var(--primary)", fontWeight:"bold", marginTop:4 }}>{s.audience}</div>}
                </div>
              </div>
              <div style={{ fontSize:11, color:"var(--muted)", lineHeight:1.7 }}>
                <span style={{ fontWeight:"bold", color:"var(--text-secondary)" }}>{s.steps.length} steps:</span> {s.steps.join(" → ")}
              </div>
              <div style={{ marginTop:"auto" }}>
                <button onClick={() => onChoose(code)} aria-label={`Start ${s.name}`}
                  style={{ ...btn, border:"none", background:"var(--accent)", color:"var(--white)", fontWeight:600 }}>
                  Start <ChevronRight size={14} />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ background:"var(--white)", border:"1px solid var(--line)", borderRadius:10, padding:18 }}>
        <div style={{ fontSize:13, fontWeight:"bold", color:"var(--text-secondary)", textTransform:"uppercase", letterSpacing:"0.05em", marginBottom:12 }}>
          Continue where you left off
        </div>
        {draft ? (
          <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:12, flexWrap:"wrap" }}>
            <div style={{ display:"flex", alignItems:"center", gap:10, flexWrap:"wrap" }}>
              <span style={{ fontSize:13, fontWeight:"bold", color:"var(--primary)" }}>{draft.clientName || "Unnamed client"}</span>
              <ServiceChip code={draft.figures?.instrument || "cp"} />
              <span style={{ fontSize:12, color:"var(--muted)" }}>
                Unfinished · started {new Date(draft.createdAt).toLocaleDateString("en-NG", { day:"2-digit", month:"short", year:"numeric" })}
              </span>
            </div>
            <div style={{ display:"flex", gap:8 }}>
              <button onClick={() => onDiscard(draft)} style={{ ...btn, border:"1px solid var(--border-strong)", background:"transparent", color:"var(--text-secondary)" }}>Discard</button>
              <button onClick={() => onResume(draft)} style={{ ...btn, border:"none", background:"var(--accent)", color:"var(--white)", fontWeight:600 }}>Resume</button>
            </div>
          </div>
        ) : (
          <div style={{ fontSize:13, color:"var(--muted)" }}>No unfinished assessment.</div>
        )}
        <button onClick={onPastAssessments}
          style={{ ...btn, marginTop:14, padding:0, border:"none", background:"none", color:"var(--primary)", fontSize:12 }}>
          <LayoutDashboard size={13} /> Past assessments
        </button>
      </div>
    </div>
  );
}

export function ServiceBand({ code, index, onChange }) {
  const s = serviceOf(code);
  const isMobile = useIsMobile();
  const [hover, setHover] = useState(false);
  const i = Math.min(index, s.steps.length - 1);
  return (
    <div data-testid="service-band"
      style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:12, flexWrap:"wrap", background:"var(--white)", border:"1px solid var(--line)", borderRadius:8, padding:"10px 14px", marginBottom:14 }}>
      <div style={{ display:"flex", alignItems:"center", gap:10 }}>
        <ServiceIcon code={code} size={16} box={32} />
        <div>
          <div style={{ fontSize:14, fontWeight:"bold", color:"var(--primary)" }}>{s.name}</div>
          <div style={{ fontSize:12, color:"var(--muted)" }}>Step {i + 1} of {s.steps.length}: {s.steps[i]}</div>
        </div>
      </div>
      {/* Navy outline: a secondary action, distinct from the emerald next-step buttons (D056) */}
      <button onClick={onChange} onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
        onFocus={() => setHover(true)} onBlur={() => setHover(false)}
        style={{ ...btn, padding:"7px 14px", fontSize:13, fontWeight:600, border:"1.5px solid var(--primary)",
                 background: hover ? "var(--primary-tint)" : "var(--white)", color:"var(--primary)", justifyContent:"center",
                 width: isMobile ? "100%" : "auto", transition:"background 0.15s" }}>
        <ArrowLeftRight size={14} strokeWidth={2} /> Change service
      </button>
    </div>
  );
}
