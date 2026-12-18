import { useState, useEffect } from "react";
import { useAuth } from "../context/AuthContext.jsx";
import { useTenant } from "../context/TenantContext.jsx";
import { useProductCopy, serviceOf, flowIndex } from "../utils/instruments.js";
import ServiceChooser, { ServiceBand, ServiceChip } from "../components/ServiceChooser.jsx";
import Upload from "../components/steps/Upload.jsx";
import ReviewData from "../components/steps/ReviewData.jsx";
import Scores from "../components/steps/Scores.jsx";
import Result from "../components/steps/Result.jsx";
import Dashboard from "../components/Dashboard.jsx";
import { LogOut, BookOpen, LayoutDashboard, X, Zap, Shield, MessageCircle, ChevronDown, User, Mail, Plus, AlertTriangle } from "lucide-react";
import LegalModal from "../components/LegalModal.jsx";
import { getQuotaStatus } from "../api/client.js";
import Onboarding, { isOnboardingDone } from "../components/Onboarding.jsx";
import UserGuide from "./UserGuide.jsx";
import { useNavigate } from "react-router-dom";

const STEPS = ["Upload", "Review Data", "Scores", "Result"];

export default function AppPage() {
  const { user, logout }  = useAuth();
  const { tenant }        = useTenant();
  const copy              = useProductCopy();

  function ss(key, fallback) {
    try { const s = sessionStorage.getItem(key); return s ? JSON.parse(s) : fallback; } catch { return fallback; }
  }

  const [step, setStepRaw]                     = useState(() => ss("sr_step", 0));
  const [figures, setFigures]                   = useState(() => ss("sr_figures", {}));
  const [clientInfo, setClientInfo]             = useState(() => ss("sr_clientInfo", {}));
  const [scoreResult, setScoreResult]           = useState(() => ss("sr_scoreResult", null));
  const [assessmentId, setAssessmentId]         = useState(() => ss("sr_assessmentId", null));
  const [narrative, setNarrative]               = useState(() => ss("sr_narrative", null));
  const [extractedFigures, setExtractedFigures] = useState(() => ss("sr_extractedFigures", null));
  const [scoredFiguresKey, setScoredFiguresKey] = useState(() => ss("sr_scoredFiguresKey", null));
  const [draftId,   setDraftId]   = useState(() => { try { const d = sessionStorage.getItem("sr_draftId"); return d ? parseInt(d) : null; } catch { return null; } });
  const [draftOffer, setDraftOffer] = useState(null);
  const [uploadSubStep, setUploadSubStep] = useState(() => { try { return parseInt(sessionStorage.getItem("sr_uploadSubStep") || "0"); } catch { return 0; } });
  const navigate = useNavigate();

  // D053: a tenant with instruments on picks a service first, then follows that service's steps
  const service      = copy.multi ? (clientInfo.instrument || figures.instrument || null) : "cp";
  const showChooser  = copy.multi && !service;
  const flowSteps    = copy.multi && service ? serviceOf(service).steps : STEPS;
  const flowAt       = copy.multi && service ? flowIndex(service, step, uploadSubStep) : step;

  function chooseService(code) {
    setClientInfo({ instrument: code });
    setDraftOffer(null);  // the chooser offered it; starting a service sets it aside
    setUploadSubStep(0);
    try { sessionStorage.setItem("sr_uploadSubStep", "0"); } catch { /* storage blocked */ }
    setStep(0);
  }

  function setStep(n) {
    setStepRaw(n);
    try { sessionStorage.setItem("sr_step", JSON.stringify(n)); } catch { /* storage blocked; in-memory state still works */ }
  }

  // Unsaved-changes guard
  useEffect(() => {
    const handler = (e) => {
      if (step > 0 && step < 3) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [step]);
  const [showDash, setShowDash]       = useState(false);
  const [showGuide, setShowGuide]     = useState(false);
  const [showFaq, setShowFaq]         = useState(false);
  const [legalModal, setLegalModal]   = useState(null);
  const [quotaMsg, setQuotaMsg]       = useState(null);
  const [mobileMenu, setMobileMenu]   = useState(false);
  const [showUserMenu,    setShowUserMenu]    = useState(false);
  const [showContact,     setShowContact]     = useState(false);
  const [quota, setQuota]             = useState(null);
  const [showOnboarding, setShowOnboarding] = useState(() => !isOnboardingDone());
  const [confirmNewTop,   setConfirmNewTop]   = useState(false);
  const [showAssessMenu,  setShowAssessMenu]  = useState(false);

  useEffect(() => {
    getQuotaStatus().then((res) => setQuota(res.data)).catch(() => {});
  }, []);

  useEffect(() => {
    if (draftId || Object.keys(figures).length > 0) return;
    import("../api/client.js").then(({ getDraft }) => {
      getDraft()
        .then((res) => { if (res.data) setDraftOffer(res.data); })
        .catch(() => {});
    });
  }, []);

  useEffect(() => {
    try { sessionStorage.setItem("sr_figures",    JSON.stringify(figures));    } catch { /* storage blocked; in-memory state still works */ }
  }, [figures]);
  useEffect(() => {
    try { sessionStorage.setItem("sr_clientInfo", JSON.stringify(clientInfo)); } catch { /* storage blocked; in-memory state still works */ }
  }, [clientInfo]);
  useEffect(() => {
    try { sessionStorage.setItem("sr_scoreResult",    JSON.stringify(scoreResult));    } catch { /* storage blocked; in-memory state still works */ }
  }, [scoreResult]);
  useEffect(() => {
    try { sessionStorage.setItem("sr_assessmentId",   JSON.stringify(assessmentId));   } catch { /* storage blocked; in-memory state still works */ }
  }, [assessmentId]);
  useEffect(() => {
    try { sessionStorage.setItem("sr_narrative",      JSON.stringify(narrative));      } catch { /* storage blocked; in-memory state still works */ }
  }, [narrative]);
  useEffect(() => {
    try { sessionStorage.setItem("sr_extractedFigures", JSON.stringify(extractedFigures)); } catch { /* storage blocked; in-memory state still works */ }
  }, [extractedFigures]);
  useEffect(() => {
    try { sessionStorage.setItem("sr_scoredFiguresKey", JSON.stringify(scoredFiguresKey)); } catch { /* storage blocked; in-memory state still works */ }
  }, [scoredFiguresKey]);

  function handleNewAssessment() {
    if (draftId) {
      import("../api/client.js").then(({ deleteDraft }) => {
        deleteDraft(draftId).catch(() => {});
      });
    }
    setFigures({});
    setScoreResult(null);
    setAssessmentId(null);
    setNarrative(null);
    setExtractedFigures(null);
    setScoredFiguresKey(null);
    setDraftId(null);
    try {
      ["sr_figures","sr_scoreResult","sr_assessmentId","sr_narrative",
       "sr_extractedFigures","sr_scoredFiguresKey","sr_draftId",
       "sr_extractionCount","sr_extractedFileKey",
      ].forEach(k => sessionStorage.removeItem(k));
    } catch { /* storage blocked; in-memory state still works */ }
  }

  // keepDraft: "Change service" leaves the paid draft in place and offers it again (D059)
  function startNew(keepDraft = false) {
    const kept = keepDraft && draftId && !assessmentId
      ? { id: draftId, clientName: clientInfo.clientName, figures, createdAt: new Date().toISOString() }
      : null;
    if (draftId && !kept) {
      // Only a draft is deleted; once run, the same id is the finished assessment (D059)
      import("../api/client.js").then(({ deleteDraft }) => {
        deleteDraft(draftId).catch(() => {});
      });
    }
    setStepRaw(0);
    setFigures({});
    setClientInfo({});
    setScoreResult(null);
    setAssessmentId(null);
    setNarrative(null);
    setExtractedFigures(null);
    setScoredFiguresKey(null);
    setDraftId(null);
    setDraftOffer(kept);
    setUploadSubStep(0);
    try {
      [
        "sr_step","sr_figures","sr_clientInfo","sr_scoreResult",
        "sr_assessmentId","sr_narrative","sr_extractedFigures",
        "sr_scoredFiguresKey","sr_draftId","sr_uploadSubStep",
        "sr_extractionCount","sr_extractedFileKey",
      ].forEach(k => sessionStorage.removeItem(k));
    } catch { /* storage blocked; in-memory state still works */ }
  }

  function handleDraftResume(draft) {
    const info = copy.multi
      ? { clientName: draft.clientName, instrument: draft.figures?.instrument || "cp" }  // older drafts are CP
      : { clientName: draft.clientName };
    setFigures(draft.figures || {});
    setClientInfo(info);
    setDraftId(draft.id);
    setUploadSubStep(1);
    try {
      sessionStorage.setItem("sr_figures",    JSON.stringify(draft.figures || {}));
      sessionStorage.setItem("sr_clientInfo", JSON.stringify(info));
      sessionStorage.setItem("sr_draftId",    String(draft.id));
      sessionStorage.setItem("sr_uploadSubStep",    "1");
      sessionStorage.setItem("sr_extractionCount",  "1");
    } catch { /* storage blocked; in-memory state still works */ }
    setDraftOffer(null);
    setStep(1);
  }

  function handleDraftDiscard(draft) {
    import("../api/client.js").then(({ deleteDraft }) => {
      deleteDraft(draft.id).catch(() => {});
    });
    setDraftOffer(null);
  }

  // ── Header ───────────────────────────────────────────────
  const header = (
    <div style={{
      background:"var(--primary)", padding:"12px 24px",
      display:"flex", alignItems:"center", justifyContent:"space-between",
      position:"sticky", top:0, zIndex:100,
    }}>
      <div style={{ display:"flex", alignItems:"center", gap:12 }}>
        {tenant?.logoUrl && (
          <img src={tenant.logoUrl} alt={tenant.clientName}
               style={{ width:36, height:36, borderRadius:6, objectFit:"contain", flexShrink:0 }} />
        )}
        <div>
          <div style={{ color:"var(--accent)", fontSize:16, fontWeight:"bold", letterSpacing:"0.03em" }}>SmartRisk Credit</div>
          <div style={{ color:"var(--grey)", fontSize:12 }}>{copy.subtitle}</div>
        </div>
      </div>
       <div style={{ display:"flex", alignItems:"center", gap:8 }}>
        {quota && (
          <div className="sr-hdr-credits" style={{
            fontSize:11, padding:"4px 10px", borderRadius:5,
            background: quota.allowed ? "rgba(1,184,142,0.15)" : "rgba(162,45,45,0.2)",
            border: `1px solid ${quota.allowed ? "rgba(1,184,142,0.4)" : "rgba(162,45,45,0.4)"}`,
            color: quota.allowed ? "var(--accent)" : "var(--error-border)",
            fontWeight:"bold", whiteSpace:"nowrap",
          }}>
            {quota.credits} credit{quota.credits !== 1 ? "s" : ""} remaining · {quota.plan}
          </div>
        )}
        <span className="sr-hdr-btn">
          <HdrBtn icon={<Zap size={13}/>} label="Buy Credits" onClick={() => navigate("/pricing")} />
        </span>
        <span className="sr-hdr-btn" style={{ position:"relative" }}>
          <button
            onClick={() => setShowAssessMenu(v => !v)}
            style={{ background:"none", border:"1px solid var(--header-border)", color:"var(--header-text)", fontSize:11, padding:"5px 10px", borderRadius:5, cursor:"pointer", display:"flex", alignItems:"center", gap:5, fontFamily:"Arial,sans-serif" }}
          >
            <LayoutDashboard size={13}/> Assessment <ChevronDown size={11} style={{ opacity:0.6 }} />
          </button>
          {showAssessMenu && (
            <>
              <div onClick={() => setShowAssessMenu(false)} style={{ position:"fixed", inset:0, zIndex:199 }} />
              <div style={{ position:"absolute", top:"calc(100% + 6px)", right:0, background:"var(--primary-dark)", border:"1px solid var(--primary-soft)", borderRadius:8, minWidth:170, zIndex:200, boxShadow:"0 8px 24px rgba(0,0,0,0.4)", overflow:"hidden" }}>
                <button onClick={() => { setShowAssessMenu(false); setShowDash(true); }}
                  style={{ display:"flex", alignItems:"center", gap:8, width:"100%", padding:"10px 14px", background:"none", border:"none", color:"var(--header-text)", fontSize:12, cursor:"pointer", fontFamily:"Arial,sans-serif" }}
                  onMouseEnter={e => e.currentTarget.style.background="rgba(255,255,255,0.06)"}
                  onMouseLeave={e => e.currentTarget.style.background="none"}>
                  <LayoutDashboard size={13}/> Past Assessments
                </button>
                {(step > 0 || (copy.multi && service)) && (
                  <button onClick={() => { setShowAssessMenu(false); setConfirmNewTop("new"); }}
                    style={{ display:"flex", alignItems:"center", gap:8, width:"100%", padding:"10px 14px", background:"none", border:"none", color:"var(--header-text)", fontSize:12, cursor:"pointer", fontFamily:"Arial,sans-serif" }}
                    onMouseEnter={e => e.currentTarget.style.background="rgba(255,255,255,0.06)"}
                    onMouseLeave={e => e.currentTarget.style.background="none"}>
                    <Plus size={13}/> New Assessment
                  </button>
                )}
              </div>
            </>
          )}
        </span>
        <button onClick={() => setMobileMenu(v => !v)}
          className="sr-hamburger"
          aria-label="Menu"
          style={{ display:"none", flexDirection:"column", justifyContent:"center", gap:5, cursor:"pointer", padding:4, background:"none", border:"none" }}>
          <span style={{ display:"block", width:22, height:2, background:"var(--white)", borderRadius:2, transition:"all 0.25s", transform: mobileMenu ? "translateY(7px) rotate(45deg)" : "none" }} />
          <span style={{ display:"block", width:22, height:2, background:"var(--white)", borderRadius:2, transition:"all 0.25s", opacity: mobileMenu ? 0 : 1 }} />
          <span style={{ display:"block", width:22, height:2, background:"var(--white)", borderRadius:2, transition:"all 0.25s", transform: mobileMenu ? "translateY(-7px) rotate(-45deg)" : "none" }} />
        </button>

        {/* User dropdown */}
        <div style={{ position:"relative" }}>
          <button
            onClick={() => setShowUserMenu(v => !v)}
            style={{
              background:"none", border:"1px solid var(--header-border)", color:"var(--header-text)",
              fontSize:11, padding:"5px 10px", borderRadius:5, cursor:"pointer",
              display:"flex", alignItems:"center", gap:5, fontFamily:"Arial,sans-serif",
            }}
          >
            <User size={13} />
            {user?.email?.split("@")[0]}
            <ChevronDown size={11} style={{ opacity:0.6 }} />
          </button>

          {showUserMenu && (
            <>
              {/* backdrop */}
              <div onClick={() => setShowUserMenu(false)}
                   style={{ position:"fixed", inset:0, zIndex:199 }} />
              <div style={{
                position:"absolute", top:"calc(100% + 6px)", right:0,
                background:"var(--primary-dark)", border:"1px solid var(--primary-soft)",
                borderRadius:8, minWidth:160, zIndex:200,
                boxShadow:"0 8px 24px rgba(0,0,0,0.4)",
                overflow:"hidden",
              }}>
                <div style={{ padding:"10px 12px", borderBottom:"1px solid var(--primary-soft)" }}>
                  <div style={{ fontSize:11, color:"var(--grey-mid)" }}>{user?.email}</div>
                </div>
                <DropItem icon={<BookOpen size={13}/>}      label="User Guide" onClick={() => { setShowUserMenu(false); setShowGuide(true); }} />
                <DropItem icon={<MessageCircle size={13}/>} label="FAQ"        onClick={() => { setShowUserMenu(false); setShowFaq(true); }} />
                <div style={{ borderTop:"1px solid var(--primary-soft)", margin:"4px 0" }} />
                {["admin","superadmin"].includes(user?.role) && (
                  <DropItem icon={<Shield size={13}/>}  label="Admin Panel" onClick={() => { setShowUserMenu(false); navigate("/admin"); }} />
                )}
                <div style={{ borderTop:"1px solid var(--primary-soft)", margin:"4px 0" }} />
                <DropItem icon={<LogOut size={13}/>}    label="Sign Out"    onClick={logout} danger />
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );

  // ── Stepper ──────────────────────────────────────────────
  const mobileMenuEl = mobileMenu && (
    <>
      <div onClick={() => setMobileMenu(false)}
        style={{ position:"fixed", inset:0, zIndex:98 }} />
      <div style={{ position:"fixed", top:60, left:0, right:0, background:"var(--primary)", borderTop:"1px solid var(--primary-hover)", zIndex:99, boxShadow:"0 8px 24px rgba(0,0,0,0.3)" }}>
      <div onClick={() => { setShowDash(true); setMobileMenu(false); }}
        style={{ display:"flex", alignItems:"center", gap:12, padding:"14px 24px", fontSize:14, color:"var(--accent)", borderBottom:"1px solid var(--primary-hover)", cursor:"pointer" }}>
        <LayoutDashboard size={16} /> Past Assessments
      </div>
      {!showChooser && flowSteps.map((label, i) => {
        const active = i === flowAt;
        const done   = i < flowAt;
        return (
          <div key={i} style={{
            display:"flex", alignItems:"center", gap:12,
            padding:"14px 24px", fontSize:14,
            color: active ? "var(--accent)" : done ? "var(--score-full)" : "var(--muted)",
            fontWeight: active ? "bold" : "normal",
            borderBottom:"1px solid var(--primary-hover)",
          }}>
            <span style={{
              width:24, height:24, borderRadius:"50%", flexShrink:0,
              display:"flex", alignItems:"center", justifyContent:"center",
              fontSize:11, fontWeight:"bold",
              background: active ? "var(--accent)" : done ? "var(--score-full)" : "var(--primary-hover)",
              color: active || done ? "var(--white)" : "var(--muted)",
            }}>
              {done ? "✓" : i + 1}
            </span>
            {label}
          </div>
        );
      })}
      </div>
    </>
  );

  const stepper = (
    <div style={{
      display:"flex", background:"var(--white)",
      borderBottom:"1px solid var(--line)",
    }}>
      {flowSteps.map((label, i) => {
        const active = i === flowAt;
        const done   = i < flowAt;
        return (
          <div key={i} style={{
            flex:1, padding:"12px 16px", fontSize:13,
            color: done ? "var(--score-full)" : active ? "var(--primary)" : "var(--muted)",
            fontWeight: active ? "bold" : "normal",
            background: active ? "var(--surface-soft)" : "transparent",
            borderBottom: active ? "3px solid var(--accent)" : "3px solid transparent",
            borderRight:"1px solid var(--border)",
            display:"flex", alignItems:"center", gap:8,
          }}>
            <span style={{
              width:22, height:22, borderRadius:"50%", flexShrink:0,
              background: done ? "var(--score-full)" : active ? "var(--primary)" : "var(--border)",
              color: done || active ? "var(--white)" : "var(--text-secondary)",
              display:"flex", alignItems:"center", justifyContent:"center",
              fontSize: done ? 13 : 11, fontWeight:"bold",
            }}>
              {done ? "✓" : i + 1}
            </span>
            {label}
          </div>
        );
      })}
    </div>
  );

  // ── Main content ─────────────────────────────────────────
  let content;
  if (showChooser) {
    content = (
      <ServiceChooser
        onChoose={chooseService}
        draft={draftOffer}
        onResume={handleDraftResume}
        onDiscard={handleDraftDiscard}
        onPastAssessments={() => setShowDash(true)}
      />
    );
  } else if (step === 0) {
    content = (
      <Upload
        clientInfo={clientInfo}
        onClientInfoChange={setClientInfo}
        figures={figures}
        onFiguresChange={setFigures}
        onContinue={() => setStep(1)}
         onExtracted={(figs, updatedInfo, newDraftId) => {
          setFigures(figs);
          setExtractedFigures(figs);
          if (updatedInfo) setClientInfo(updatedInfo);
          if (newDraftId) {
            setDraftId(newDraftId);
            try { sessionStorage.setItem("sr_draftId", String(newDraftId)); } catch { /* storage blocked; in-memory state still works */ }
          }
          getQuotaStatus().then((res) => setQuota(res.data)).catch(() => {});
        }}
        draftId={draftId}
        onQuotaError={(msg) => setQuotaMsg(msg)}
        hasDownstreamData={!!(scoreResult || narrative)}
        onNewAssessment={handleNewAssessment}
        onSubStepChange={setUploadSubStep}
      />
    );
  } else if (step === 1) {
    content = (
      <ReviewData
        figures={figures}
        onChange={setFigures}
        onBack={() => setStep(0)}
        onNext={() => setStep(2)}
        draftId={draftId}
      />
    );
  } else if (step === 2) {
    content = (
      <Scores
        figures={figures}
        extractedFigures={extractedFigures}
        scoreResult={scoreResult}
        scoredFiguresKey={scoredFiguresKey}
        onScored={setScoreResult}
        onFiguresChange={setFigures}
        onQuotaExceeded={(msg) => setQuotaMsg(msg)}
        onBack={() => setStep(1)}
        draftId={draftId}
        instrument={service || "cp"}
        onEditRequest={() => {
          setUploadSubStep(0);
          try { sessionStorage.setItem("sr_uploadSubStep", "0"); } catch { /* storage blocked */ }
          setStep(0);
        }}
        onNext={(result, id, narr, figuresKey) => {
          setScoreResult(result);
          if (id !== null) setAssessmentId(id);
          if (narr !== null) setNarrative(narr);
          setScoredFiguresKey(figuresKey);
          setStep(3);
        }}
        clientInfo={clientInfo}
      />
    );
  } else if (step === 3) {
    content = (
      <Result
        scoreResult={scoreResult}
        assessmentId={assessmentId}
        narrative={narrative}
        clientInfo={clientInfo}
        instrument={service || "cp"}
        onBack={() => setStep(2)}
        onNew={() => startNew()}
      />
    );
  }

  if (showGuide) return <UserGuide onBack={() => setShowGuide(false)} />;

  if (showOnboarding) return <Onboarding onDone={() => setShowOnboarding(false)} />;

  return (
    <div style={{ minHeight:"100vh", display:"flex", flexDirection:"column", paddingBottom:40 }}>
      <style>{`
        @media (max-width: 768px) {
          .sr-hamburger  { display: flex !important; }
          .sr-hdr-btn    { display: none !important; }
          .sr-hdr-credits{ display: none !important; }
          .sr-footer     { padding: 4px 10px !important; }
          .sr-footer > div:first-child { display: none !important; }
          .sr-footer > div:last-child  { gap: 8px !important; flex-wrap: wrap; justify-content: center; width: 100%; }
        }
        @media (max-width: 640px) {
          .sr-stepper    { display: none !important; }
        }
        @media (min-width: 769px) {
          .sr-content-pad { padding: 24px 24px 0 !important; }
        }
        @media (min-width: 641px) and (max-width: 768px) {
          .sr-stepper-scroll { overflow-x: auto; scrollbar-width: none; }
          .sr-stepper-scroll::-webkit-scrollbar { display: none; }
          .sr-stepper-scroll > div { min-width: 130px; }
        }
      `}</style>
      {header}
      {mobileMenuEl}
      {!showChooser && <div className="sr-stepper sr-stepper-scroll">{stepper}</div>}
      <div style={{ maxWidth:960, margin:"0 auto", width:"100%", padding:"16px 12px 0" }} className="sr-content-pad">
        {quota && quota.credits < 2 && (
          <div style={{ marginBottom:12, padding:"10px 16px", borderRadius:8, background:"var(--amber-bg)", border:"1px solid var(--amber-bright)", display:"flex", alignItems:"center", justifyContent:"space-between", gap:12, flexWrap:"wrap" }}>
            <div style={{ display:"flex", alignItems:"center", gap:8 }}>
              <Zap size={15} color="var(--amber)" />
              <span style={{ fontSize:13, color:"var(--amber-text)", fontWeight:600 }}>
                {quota.credits === 0 ? "You have no credits remaining." : "You have 1 credit remaining."}
              </span>
              <span style={{ fontSize:12, color:"var(--amber-text)" }}>Top up to continue running assessments.</span>
            </div>
            <button onClick={() => navigate("/pricing")}
              style={{ padding:"6px 16px", fontSize:12, borderRadius:6, cursor:"pointer", border:"none", background:"var(--amber)", color:"var(--white)", fontFamily:"Arial,sans-serif", fontWeight:600, whiteSpace:"nowrap" }}>
              Buy Credits
            </button>
          </div>
        )}
        {copy.multi && service && (
          <ServiceBand code={service} index={flowAt}
            onChange={() => (step > 0 || Object.keys(figures).length || clientInfo.clientName ? setConfirmNewTop("service") : setClientInfo({}))} />
        )}
        {draftOffer && !showChooser && (
          <div style={{ marginBottom:16, padding:"14px 18px", borderRadius:8, background:"var(--score-part-bg)", border:"1px solid var(--amber-border)", display:"flex", alignItems:"center", justifyContent:"space-between", gap:12, flexWrap:"wrap" }}>
            <div>
              <div style={{ fontSize:13, fontWeight:"bold", color:"var(--amber-text)", marginBottom:2 }}>Unfinished assessment found</div>
              <div style={{ fontSize:12, color:"var(--amber-text)" }}>
                {copy.multi && <><ServiceChip code={draftOffer.figures?.instrument || "cp"} />{" "}</>}
                {draftOffer.clientName || "Unnamed client"} — started {new Date(draftOffer.createdAt).toLocaleDateString("en-NG", { day:"2-digit", month:"short", year:"numeric" })}
              </div>
            </div>
            <div style={{ display:"flex", gap:8 }}>
              <button onClick={() => handleDraftDiscard(draftOffer)}
                style={{ padding:"7px 16px", fontSize:12, borderRadius:6, cursor:"pointer", border:"1px solid var(--border-strong)", background:"transparent", color:"var(--amber-text)", fontFamily:"Arial,sans-serif" }}>
                Discard
              </button>
              <button onClick={() => handleDraftResume(draftOffer)}
                style={{ padding:"7px 16px", fontSize:12, borderRadius:6, cursor:"pointer", border:"none", background:"var(--amber-text)", color:"var(--white)", fontFamily:"Arial,sans-serif", fontWeight:600 }}>
                Resume
              </button>
            </div>
          </div>
        )}
        {content}
      </div>

      {/* Footer */}
      <div className="sr-footer" style={{
        background:"var(--primary)", color:"var(--grey)", fontSize:11,
        padding:"10px 24px", position:"fixed", bottom:0, left:0, right:0,
        display:"flex", alignItems:"center", justifyContent:"space-between", flexWrap:"wrap", gap:6,
      }}>
        <div style={{ display:"flex", alignItems:"center", gap:16 }}>
          <span>Powered by <span style={{ color:"var(--accent)" }}>SmartRisk Sheets Technologies Limited</span></span>
        </div>
        <div style={{ display:"flex", alignItems:"center", gap:16 }}>
          {[["Privacy","lm-privacy"],["Terms","lm-terms"],["Disclaimer","lm-disclaimer"],["Legal Notice","lm-legal"]].map(([label, id]) => (
            <button key={id} onClick={() => setLegalModal(id)}
              style={{ background:"none", border:"none", color:"var(--grey)", fontSize:11, cursor:"pointer", padding:0, textDecoration:"none" }}
              onMouseEnter={e => e.target.style.color="var(--header-text)"} onMouseLeave={e => e.target.style.color="var(--grey)"}>
              {label}
            </button>
          ))}
          <button onClick={() => setShowContact(true)}
            style={{ background:"none", border:"none", color:"var(--grey)", fontSize:11, cursor:"pointer", padding:0 }}
            onMouseEnter={e => e.target.style.color="var(--header-text)"} onMouseLeave={e => e.target.style.color="var(--grey)"}>
            Contact
          </button>
        </div>
      </div>

      {/* Legal modals */}
      {legalModal && <LegalModal id={legalModal} onClose={() => setLegalModal(null)} />}

      {/* Quota modal */}
      {quotaMsg && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.45)", zIndex:9999, display:"flex", alignItems:"center", justifyContent:"center" }}>
          <div style={{ background:"var(--white)", borderRadius:10, padding:"28px 28px 22px", maxWidth:420, width:"90%", boxShadow:"0 8px 32px rgba(0,0,0,0.2)" }}>
            <div style={{ marginBottom:12 }}>
              <Zap size={28} color="var(--accent)" strokeWidth={1.75} />
            </div>
            <div style={{ fontSize:15, fontWeight:"bold", color:"var(--primary)", marginBottom:8 }}>No Credits Left</div>
            <div style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.65, marginBottom:20 }}>{quotaMsg}</div>
            <div style={{ display:"flex", gap:10, justifyContent:"flex-end" }}>
              <button onClick={() => setQuotaMsg(null)}
                style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor:"pointer", border:"1px solid var(--border-strong)", background:"transparent", color:"var(--primary)", fontFamily:"Arial,sans-serif" }}>
                Close
              </button>
              <button onClick={() => { setQuotaMsg(null); navigate("/pricing"); }}
                style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor:"pointer", border:"none", background:"var(--accent)", color:"var(--white)", fontFamily:"Arial,sans-serif", fontWeight:600 }}>
                Buy Credits
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dashboard modal */}
      {showDash && (
        <Modal onClose={() => setShowDash(false)} title="Past Assessments" maxWidth={1100}>
          <Dashboard />
        </Modal>
      )}

      {/* Header New Assessment confirm */}
      {confirmNewTop && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.45)", zIndex:99999, display:"flex", alignItems:"center", justifyContent:"center", padding:24 }}>
          <div style={{ background:"var(--white)", borderRadius:10, padding:"28px 32px", maxWidth:420, width:"100%", boxShadow:"0 16px 60px rgba(0,0,0,0.2)" }}>
            <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:14 }}>
              <AlertTriangle size={22} color="var(--amber)" />
              <div style={{ fontSize:15, fontWeight:"bold", color:"var(--primary)" }}>{confirmNewTop === "service" ? "Change service?" : "Start New Assessment?"}</div>
            </div>
            <p style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.75, marginBottom:20 }}>
              {confirmNewTop === "service"
                ? "This clears the screen so you can pick another service. Statements already read stay saved as an unfinished assessment you can resume. Make sure you have downloaded any report you need."
                : "This will clear all current data. Make sure you have downloaded your report before proceeding."}
            </p>
            <div style={{ display:"flex", gap:10, justifyContent:"flex-end" }}>
              <button onClick={() => setConfirmNewTop(false)} style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor:"pointer", border:"1px solid var(--border-strong)", background:"transparent", color:"var(--text-secondary)", fontFamily:"Arial,sans-serif" }}>Cancel</button>
              <button onClick={() => { setConfirmNewTop(false); startNew(confirmNewTop === "service"); }} style={{ padding:"9px 20px", fontSize:13, borderRadius:6, cursor:"pointer", border:"none", background:"var(--primary)", color:"var(--white)", fontFamily:"Arial,sans-serif", fontWeight:600 }}>{confirmNewTop === "service" ? "Yes, change service" : "Yes, start new"}</button>
            </div>
          </div>
        </div>
      )}

      {/* Contact modal */}
      {showContact && (
        <div style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.5)", zIndex:9999, display:"flex", alignItems:"center", justifyContent:"center", padding:24 }}
             onClick={(e) => e.target === e.currentTarget && setShowContact(false)}>
          <div style={{ background:"var(--white)", borderRadius:12, width:"100%", maxWidth:420, padding:"32px 28px", position:"relative", boxShadow:"0 24px 80px rgba(0,0,0,0.25)", textAlign:"center" }}>
            <button onClick={() => setShowContact(false)} style={{ position:"absolute", top:14, right:18, background:"none", border:"none", cursor:"pointer", color:"var(--muted)" }}>
              <X size={18} />
            </button>
            <div style={{ fontSize:17, fontWeight:"bold", color:"var(--primary)", marginBottom:6 }}>Get in touch</div>
            <div style={{ fontSize:13, color:"var(--muted)", marginBottom:28 }}>Choose how you'd like to reach us.</div>
            <div style={{ display:"flex", gap:16, justifyContent:"center", marginBottom:20 }}>
              <a href="mailto:info@smartrisksheets.com"
                style={{ flex:1, maxWidth:160, display:"flex", flexDirection:"column", alignItems:"center", gap:10, padding:"20px 16px", border:"1px solid var(--line)", borderRadius:10, textDecoration:"none", background:"var(--white)", transition:"all 0.15s" }}
                onMouseEnter={e => { e.currentTarget.style.borderColor="var(--accent)"; e.currentTarget.style.background="var(--accent-tint)"; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor="var(--line)"; e.currentTarget.style.background="var(--white)"; }}>
                <Mail size={28} color="var(--primary)" strokeWidth={1.5} />
                <div style={{ fontSize:13, fontWeight:"bold", color:"var(--primary)" }}>Email us</div>
                <div style={{ fontSize:11, color:"var(--muted)" }}>info@smartrisksheets.com</div>
              </a>
              <a href="https://wa.me/2349052288923" target="_blank" rel="noreferrer"
                style={{ flex:1, maxWidth:160, display:"flex", flexDirection:"column", alignItems:"center", gap:10, padding:"20px 16px", border:"1px solid var(--line)", borderRadius:10, textDecoration:"none", background:"var(--white)", transition:"all 0.15s" }}
                onMouseEnter={e => { e.currentTarget.style.borderColor="var(--whatsapp)"; e.currentTarget.style.background="var(--accent-tint)"; }}
                onMouseLeave={e => { e.currentTarget.style.borderColor="var(--line)"; e.currentTarget.style.background="var(--white)"; }}>
                <MessageCircle size={28} color="var(--whatsapp)" strokeWidth={1.5} />
                <div style={{ fontSize:13, fontWeight:"bold", color:"var(--primary)" }}>WhatsApp</div>
                <div style={{ fontSize:11, color:"var(--muted)" }}>SmartRisk</div>
              </a>
            </div>
            <div style={{ fontSize:11, color:"var(--grey-mid)", lineHeight:1.7 }}>
              WhatsApp for quick help during assessments · Email for account and billing queries<br />
              We typically respond within a few hours on business days.
            </div>
          </div>
        </div>
      )}

      {/* FAQ modal */}
      {showFaq && (
        <Modal onClose={() => setShowFaq(false)} title="Frequently Asked Questions">
          <FaqContent />
        </Modal>
      )}
    </div>
  );
}

function DropItem({ icon, label, onClick, danger }) {
  return (
    <button onClick={onClick} style={{
      display:"flex", alignItems:"center", gap:8, width:"100%",
      padding:"9px 14px", background:"none", border:"none",
      color: danger ? "var(--danger-light)" : "var(--header-text)", fontSize:12,
      cursor:"pointer", textAlign:"left", fontFamily:"Arial,sans-serif",
    }}
    onMouseEnter={e => e.currentTarget.style.background = "rgba(255,255,255,0.06)"}
    onMouseLeave={e => e.currentTarget.style.background = "none"}
    >
      {icon}{label}
    </button>
  );
}

function HdrBtn({ icon, label, onClick }) {
  return (
    <button onClick={onClick} style={{
      background:"none", border:"1px solid var(--header-border)", color:"var(--header-text)",
      fontSize:11, padding:"5px 10px", borderRadius:5, cursor:"pointer",
      display:"flex", alignItems:"center", gap:5, fontFamily:"Arial,sans-serif",
    }}>
      {icon}{label}
    </button>
  );
}

function Modal({ onClose, title, children, maxWidth = 760 }) {
  return (
    <div style={{
      position:"fixed", inset:0, background:"rgba(0,0,0,0.5)",
      zIndex:9999, display:"flex", alignItems:"center", justifyContent:"center", padding:24,
    }}>
      <div style={{
        background:"var(--white)", borderRadius:12, width:"100%", maxWidth,
        maxHeight:"85vh", overflow:"auto", padding:"32px 36px", position:"relative",
        boxShadow:"0 24px 80px rgba(0,0,0,0.25)",
      }}>
        <button onClick={onClose} style={{
          position:"absolute", top:14, right:18, background:"none",
          border:"none", cursor:"pointer", color:"var(--muted)",
        }}>
          <X size={20} />
        </button>
        <h2 style={{ fontSize:18, fontWeight:"bold", color:"var(--primary)", marginBottom:20 }}>{title}</h2>
        {children}
      </div>
    </div>
  );
}



function FaqContent() {
  const { multi } = useProductCopy();
  const faqs = [
    ["What does SmartRisk Credit actually do?", "SmartRisk Credit is an AI-assisted credit risk scoring tool for Nigerian capital markets professionals. You upload a company's audited financial statements, the AI extracts the key figures, and the tool computes 12 standardised ratios to produce a total score out of 56. A score of 34 or above (60%) indicates the issuer meets the threshold for investing in Commercial Papers (CPs)."],
    ["Is the score a formal credit rating?", "No. The SmartRisk Credit score is a quantitative decision-support tool for internal use only. It is not a regulated credit rating and does not replace the opinion of a licensed credit rating agency such as Agusto & Co., GCR Ratings, or DataPro."],
    ["Does 'Below Threshold' mean the issuer will default on their existing paper?", (
      <div>
        <p style={{ marginBottom:8 }}>No, and this is an important distinction. "Below Threshold" means the issuer does not meet the minimum credit quality threshold of the 12-ratio scoring model at the time of assessment. It is a <strong>new investment caution signal</strong>, not a default prediction.</p>
        <p style={{ marginBottom:8 }}>An issuer can have Commercial Paper or Promissory Notes in the market and continue servicing them while not meeting this model's entry criteria. The scoring model assesses whether a company's current financial profile is strong enough to warrant <em>new</em> investment. It does not predict whether an issuer will honour <em>existing</em> obligations.</p>
        <p style={{ marginBottom:8 }}>If you or your fund hold existing paper from a "Below Threshold" issuer, the result should be treated as a prompt to monitor more closely, specifically reviewing:</p>
        <ul style={{ margin:"0 0 8px 18px", lineHeight:1.8 }}>
          <li>Liquidity headroom (cash vs short-term debt obligations)</li>
          <li>Leverage trajectory (is debt growing faster than EBITDA?)</li>
          <li>Upcoming maturities and refinancing capacity</li>
          <li>Any changes to the external credit rating</li>
        </ul>
        <p style={{ margin:0, color:"var(--muted)", fontSize:12 }}>The score is a quantitative decision-support tool only. It does not constitute a credit rating or financial advice.</p>
      </div>
    )],
    ["What is the difference between 'Meets Threshold' and an investment being approved?", (
      <div>
        <p style={{ marginBottom:8 }}>"Meets Threshold" means the issuer passes the quantitative screening threshold. It is the first gate, not the final decision. A Meets Threshold result means the financial metrics are strong enough to warrant further consideration, but it does not automatically mean the investment is approved.</p>
        <p style={{ marginBottom:8 }}>Before a final investment decision, the analyst and investment committee should also review:</p>
        <ul style={{ margin:"0 0 8px 18px", lineHeight:1.8 }}>
          <li>The AI-generated risk narrative and qualitative factors</li>
          <li>The external credit rating and agency commentary</li>
          <li>The issuer's sector outlook and macroeconomic exposure</li>
          <li>The instrument terms: tenor, discount rate or coupon, security, use of proceeds</li>
          <li>Concentration limits and portfolio-level risk considerations</li>
        </ul>
        <p style={{ margin:0 }}>The quantitative score is one input into the investment decision. It should always be read alongside the full risk narrative and the analyst's qualitative assessment.</p>
      </div>
    )],
    ["What financial statements should I upload?", "Upload the most recent audited annual financial statements of the company itself, not the group, as one PDF. It should include the Statement of Comprehensive Income, Statement of Financial Position, Statement of Cash Flows and the Notes. Scanned PDFs work. Photos (JPG, PNG, HEIC) are not accepted. A PDF over 20MB is compressed in your browser before it is sent; if it is still too large, upload only the financial statements section."],
    ["Why standalone figures and not group figures?", "The obligor on the CP is the legal entity itself, not the group. Group consolidated figures include subsidiary revenues and assets not available to service the CP. The AI is specifically instructed to extract standalone figures."],
    ["What if the AI extracts the wrong figures?", "Every extracted figure is shown on the Review Data screen before scores are computed, and you can edit any field. Blue fields were filled by AI. Amber fields need your check or your entry, for example Prior Year Revenue and the interest rates. Going back to edit does not use another credit."],
    ["How is the cut-off score of 34 determined?", "The cut-off is set at 60% of the maximum possible score of 56 points. This threshold was calibrated against the financial profiles of investment-grade issuers in the Nigerian capital market."],
    ["Is my uploaded data stored or shared?", "Your PDFs are read to extract the figures and are not stored. What is saved is the assessment itself (company name, figures, scores, terms and narrative) so it appears in Past Assessments and the report can be downloaded again. Where issuer history is on, each year's figures are also kept by RC number for your organisation's 3-year trends. Nothing is shared with other organisations. Your email is used only for sign-in and account messages."],
    ["How do credits work?", "One credit is used per assessment, when the financial statements are read. If reading fails, the credit is returned automatically. Reading CP or bond terms, editing figures, computing scores and downloading the report again use no extra credit. Credits expire 12 months after your last purchase; each new purchase restarts the 12 months for your whole balance."],
    ["How do I buy more credits?", "Click 'Buy Credits' in the header and pay through Paystack. Credit packs are one-time purchases with no subscription. If a payment goes through but the credits do not appear, email info@smartrisksheets.com with the payment reference."],
    ["Why was I signed out?", "For security you are signed out after 60 minutes without activity, and when your session expires. Sign in again with a new email code. Codes last 10 minutes, and at most 3 can be requested in 15 minutes."],
    ["Can I use this tool for bonds or other fixed income instruments?", multi
      ? "Yes. After sign-in, choose what you are assessing: commercial paper, a corporate bond or note, a loan or facility, or a general review of a company with no instrument. Bond terms can be read from a pricing supplement or term sheet; loan terms are typed in. The same 56-point model scores every choice. It was calibrated on commercial paper issuers, so for bonds, loans and reviews the report says the score is indicative."
      : "This workspace is set up for Commercial Paper assessment. Assessments of bonds and notes, loans and facilities, and general company reviews can be switched on for your organisation on request."],
    ["How can my firm partner with SmartRisk Credit?", "We welcome partnerships with asset managers, issuing houses, pension fund administrators, and capital markets infrastructure providers. If you are interested in a white-label deployment, data integration, or referral arrangement, email info@smartrisksheets.com with the subject line \"Partnership Enquiry.\" We typically respond within 2 working days."],
    ["I need quick help. How do I reach the team?", "For step-by-step guidance, open the User Guide from the menu first; most questions are answered there. For quick support during an active assessment, WhatsApp us on 0905 228 8923; we typically respond within a few hours on business days. For account, billing, or access issues email info@smartrisksheets.com."],
  ];
  const [open, setOpen] = useState(null);
  return (
    <div>
      {faqs.map(([q, a], i) => (
        <div key={i} style={{ borderBottom:"1px solid var(--chip-bg)", padding:"12px 0" }}>
          <div onClick={() => setOpen(open === i ? null : i)}
               style={{ display:"flex", justifyContent:"space-between", alignItems:"center", cursor:"pointer", fontSize:14, fontWeight:500, color:"var(--primary)" }}>
            {q}
            <span style={{ fontSize:16, color:"var(--muted)", marginLeft:12, flexShrink:0, transform: open === i ? "rotate(180deg)" : "none", transition:"transform 0.2s" }}>⌄</span>
          </div>
          {open === i && (
            typeof a === "string"
              ? <p style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.7, marginTop:8 }}>{a}</p>
              : <div style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.7, marginTop:8 }}>{a}</div>
          )}
        </div>
      ))}
    </div>
  );
}