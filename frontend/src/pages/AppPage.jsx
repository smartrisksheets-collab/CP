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

  if (showGuide) return <UserGuidePage onBack={() => setShowGuide(false)} />;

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

// One guide section: a titled card with a bullet list (used for the module sections)
function GuideSection({ title, items, card, sectionTitle }) {
  return (
    <div style={card}>
      <div style={sectionTitle}>{title}</div>
      <ul style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.8, margin:"12px 0 0 18px" }}>
        {items.map((t, i) => <li key={i} style={{ marginBottom:4 }}>{t}</li>)}
      </ul>
    </div>
  );
}

function UserGuidePage({ onBack }) {
  const { tenant } = useTenant();
  const { user } = useAuth();
  const { multi } = useProductCopy();
  const historyOn = !!tenant?.historyMode && tenant.historyMode !== "off";
  const fiOn      = !!tenant?.fiMode && tenant.fiMode !== "off";
  const isAdmin   = ["admin", "superadmin"].includes(user?.role);
  const MODULES = [
    multi && ["Corporate Bonds and Notes", [
      "Upload the pricing supplement or term sheet and the terms (coupon, maturity, security, issue size and so on) are read into a form you can correct, or type them in. Where a document covers several series, the one on offer is picked.",
      "The same 12-ratio, 56-point model is used. It was calibrated on commercial paper issuers, so for a bond the report says the score is indicative.",
      "The narrative judges the issuer over the bond's full tenor, and the PDF adds a bond / note terms grid.",
    ]],
    multi && ["Loans and Facilities: Repayment Check", [
      "For companies with financial statements only, not individual borrowers.",
      "The repayment check adds the facility's first 12 months of principal and interest to the debt the company already services, and shows three readings today and with the facility: debt service cover (guide 1.5x), net debt / EBITDA (guide 2.0x) and interest cover (guide 5.0x).",
      "Each reading is within the guide, near it, or outside it. Overall: Comfortable (all within), Tight, or Stretched (any outside or not measurable). The 56-point score is shown as indicative.",
      "Equal instalments, equal principal, bullet and revolving facilities are handled; a moratorium is interest only. A bullet beyond 12 months has no principal in the year, and covenants are recorded but not tested.",
      "If the reported finance cost is far from what the loans at their stated rates imply (below half or above double), the check flags it and shows the cover at the stated rates.",
      "A foreign-currency facility is checked on its naira equivalent at the rate you enter. A weaker naira would raise the cost, which the check does not test.",
    ]],
    multi && ["General Review: Health Report", [
      "A financial health check of a customer or counterparty, with no instrument and no pass or fail.",
      "The health score is the share of the scored points achieved: Strong at 75% or more, Fair at 40% or more, Weak below that, overall and for each dimension.",
      "The report lists strengths (ratios at full marks) and watch points (weak ratios) and gives an Overall View instead of a recommendation.",
    ]],
    historyOn && ["Issuer History and 3-Year Trend", [
      "Add the RC number on Upload. With the most recent and the previous year's audited statements, you get three years, because each statement carries the year before as a comparative.",
      "After a finished assessment, each year's reviewed figures are saved for that RC number within your organisation, so the next assessment only needs the missing years. Deleted assessments no longer count.",
      "Where two documents give the same year, the scored statement wins its own year; otherwise audited beats unaudited, then the newer document. A difference over 2% is shown as a restatement note.",
      "The trend (Improving, Stable or Weakening) looks at direction, stability of the EBITDA margin and red flags such as loss years or negative operating cash flow. It is indicative: it is shown in the app and the report but never changes the 56-point score.",
      "A half-year interim is an early warning only. If a check is triggered (for example net income margin down more than 2 points on the same half last year), the Scores step asks for your comment, which is printed in the report.",
      "One-off items can be entered per year on Review Data with a required reason. They are removed from the trend only, not from the score.",
    ]],
    fiOn && ["Financial Institutions: FI Ratios", [
      "Pick the sector on Upload. For financial services (banks, finance companies, microfinance banks, leasing companies and lending fintechs), choose it before the statements are read so the extra figures (loans, Stage 3 loans, impairment, deposits, capital and liquidity ratios) are extracted. Payments fintechs keep the standard ratios only.",
      "Review Data shows a suggested sector from the company's principal activity when it differs from yours. Nothing changes until you click Use.",
      "If a company tagged as financial services shows no loan book or deposits, it is flagged as not looking like a lender and no FI ratios are shown.",
      "The 11 FI ratios appear on Scores, Result and the PDF as indicative. They never change the 56-point score. Peer medians appear only once they have been checked against filed statements.",
    ]],
    isAdmin && ["Admin Panel", [
      "Open it from the menu. Users lists everyone in your organisation with their credits, status and assessments.",
      "Adjust Credits needs a reason, is limited to 1,000 per change and cannot take a balance below zero. Every change is logged with who made it. Admins cannot add credits to themselves.",
      "Disable signs a user out and blocks sign-in until you Enable them again; their data is kept. You cannot disable yourself, and a disabled user cannot be made admin.",
      "Test emails: personal addresses (Gmail, Yahoo, Outlook and similar) can only register once added here. Revoke blocks that user until added again.",
    ]],
  ].filter(Boolean);
  const RATIOS = [
    ["Acid-Test Ratio",         2,  "(Current assets − inventory − prepayments) ÷ current liabilities. Can the company meet short-term obligations from liquid assets alone? A stricter test than the current ratio.",        "> 1.0x"],
    ["Current Ratio",           3,  "Current assets ÷ current liabilities. How many times short-term assets cover short-term obligations.", "≥ 1.5x"],
    ["Cash Ratio",              3,  "Cash and cash equivalents ÷ current liabilities. How much of short-term obligations cash alone could pay today.", "≥ 0.5x"],
    ["Net Income Margin",       4,  "How much of each naira of revenue becomes profit after all costs and tax. A proxy for pricing power and cost discipline.",                               "> 20%"],
    ["Revenue Growth Rate",     5,  "Year-on-year top-line growth. Signals whether the business is expanding or contracting, which matters for short-tenor debt repayment confidence.",           "> 30%"],
    ["Return on Assets",        5,  "How efficiently the company generates profit from its asset base. Higher ROA signals better capital deployment and earning quality.",                    "> 15%"],
    ["Debt to Asset Ratio",     5,  "What proportion of total assets is funded by debt. A low ratio means creditors have a large cushion if assets need to be liquidated.",                  "< 30%"],
    ["Debt to Capital Ratio",   5,  "The share of total capital (debt + equity) that is debt-funded. Measures structural leverage and the buffer available to absorb losses.",               "< 30%"],
    ["Interest Coverage Ratio", 6,  "How many times operating profit covers the reported finance cost. A ratio below 1.5x means most of operating profit is consumed by interest, a major red flag. A company with no debt scores full points.", "> 5.0x"],
    ["Debt Service Coverage",   5,  "EBITDA against the debt service due within 12 months (finance cost plus short-term debt, including commercial papers). Below 1.0x means earnings do not cover what falls due this year.",   "≥ 1.5x"],
    ["Net Debt / EBITDA",       5,  "How many years of operating cash flow would be needed to repay all net debt. The most widely used leverage metric by Nigerian rating agencies. Zero or negative EBITDA scores 0.",        "< 2.0x"],
    ["Altman Z'-Score",         8,  "Altman's private-firm bankruptcy predictor (0.717A + 0.847B + 3.107C + 0.420D + 0.998E) combining working capital, retained earnings, profitability, book leverage and asset turnover. Above 2.90 indicates low distress risk; below 1.23 indicates distress.", "> 2.90"],
  ];

  const STEPS = [
    ...(multi ? [["Choose a service", "After sign-in you land on the service chooser: commercial paper, corporate bond or note, loan or facility, or general review. Each service has its own steps, shown in the band above the page as Step X of Y. Change service keeps an assessment you have already paid for, so you can pick it up again under Continue where you left off."]] : []),
    ...(multi ? [["Loan: facility request", "For a loan or facility, enter the request first: amount, tenor in months and rate a year are required, along with the currency and repayment type; moratorium, collateral, guarantee, purpose and covenants are optional. A foreign-currency facility needs its exchange rate."]] : []),
    ["Upload statements", `Enter the company name${historyOn ? ", RC number" : ""} and, if you have it, the external credit rating. Upload the most recent audited financial statement as one PDF.${historyOn ? " For a 3-year trend, also add the previous year's audited statement and, optionally, the latest half-year interim. Years already stored for that RC number are reused, so upload only what is missing." : ""} You can also add the credit rating report. Each file is checked before anything is charged, and one credit is used when the statements are read (20 to 60 seconds). If reading fails, the credit is returned.`],
    ["Terms", multi ? "Commercial paper: upload the indicative terms email. Bond or note: upload the pricing supplement or term sheet. The terms are read into a form you can correct. A general review has no terms step." : "Upload the CP indicative terms email. The terms are read into a form you can correct."],
    ["Review Data",     "Check every field against the face of the statements, especially revenue, EBIT and debt. Blue fields were filled by AI; amber fields need your check or entry, such as Prior Year Revenue (read from the comparative column) and the interest rates."],
    ["Scores",          multi ? "Click \"Compute Scores\" to calculate the 12 ratios and review the score table. A loan shows the Repayment check instead: debt service cover, net debt / EBITDA and interest cover, today and with the facility. You can go back and edit any figure without using another credit." : "Click \"Compute Scores\" to calculate the 12 ratios and review the score table. You can go back and edit any figure without using another credit."],
    ["Result",          multi ? "Run the final assessment to get the verdict (Meets or Below Threshold; a general review gives a Strong, Fair or Weak health reading instead), the score breakdown and the AI risk narrative." : "Run the final assessment to get the verdict (Meets or Below Threshold), the score breakdown and the AI risk narrative."],
    ["Report",          "Use Preview & Edit to adjust the narrative, then download the PDF report. Every finished assessment is listed under Past Assessments, where you can view it, download the report again or delete it."],
  ];

  const card = { background:"var(--white)", border:"1px solid var(--border)", borderRadius:10, padding:"24px 28px", marginBottom:20 };
  const sectionTitle = { fontSize:15, fontWeight:"bold", color:"var(--primary)", marginBottom:4, paddingBottom:8, borderBottom:"2px solid var(--accent)" };

  return (
    <div style={{ minHeight:"100vh", background:"var(--surface-cool)", paddingBottom:60 }}>
      {/* Header */}
      <div style={{ background:"var(--primary)", padding:"18px 32px", display:"flex", alignItems:"center", justifyContent:"space-between" }}>
        <div>
          <div style={{ color:"var(--accent)", fontSize:17, fontWeight:"bold" }}>User Guide</div>
          <div style={{ color:"var(--grey)", fontSize:12, marginTop:2 }}>How SmartRisk Credit works and how scores are calculated</div>
        </div>
        <button onClick={onBack} style={{
          display:"flex", alignItems:"center", gap:6, background:"var(--primary)",
          border:"1px solid var(--header-border)", color:"var(--header-text)", padding:"8px 14px",
          borderRadius:6, cursor:"pointer", fontSize:12, fontFamily:"Arial,sans-serif",
        }}>
          ← Back to App
        </button>
      </div>

      <div style={{ maxWidth:860, margin:"0 auto", padding:"28px 24px 0" }}>

        {/* Overview */}
        <div style={card}>
          <div style={sectionTitle}>Overview</div>
          <p style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.8, marginTop:12, marginBottom:8 }}>
            SmartRisk Credit is an AI-assisted quantitative credit risk scoring tool for Nigerian capital markets professionals.
            {multi
              ? " It helps analysts assess companies for commercial paper, corporate bonds and notes, loans and facilities, or as a general financial health review."
              : " It helps analysts assess whether a corporate issuer meets the minimum credit quality threshold for investing in Commercial Papers (CPs) or Promissory Notes."}
          </p>
          <p style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.8 }}>
            The tool processes audited financial statements, extracts key financial figures using artificial intelligence (AI), computes 12 standardised financial ratios,
            and produces a total score out of <strong>56 points</strong>. A score of <strong>34 or above (60%)</strong> indicates the issuer meets the threshold for investment consideration.
          </p>
        </div>

        {/* Step-by-step */}
        <div style={card}>
          <div style={sectionTitle}>Step-by-Step Workflow</div>
          <div style={{ marginTop:14 }}>
            {STEPS.map(([title, body], i) => (
              <div key={i} style={{ display:"flex", gap:14, marginBottom:14 }}>
                <div style={{
                  width:26, height:26, borderRadius:"50%", background:"var(--primary)",
                  color:"var(--white)", display:"flex", alignItems:"center", justifyContent:"center",
                  fontSize:11, fontWeight:"bold", flexShrink:0, marginTop:1,
                }}>{i + 1}</div>
                <div style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.75 }}>
                  <strong style={{ color:"var(--primary)" }}>{title}:</strong> {body}
                </div>
              </div>
            ))}
          </div>
        </div>

        {MODULES.map(([title, items]) => (
          <GuideSection key={title} title={title} items={items} card={card} sectionTitle={sectionTitle} />
        ))}

        {/* Credits */}
        <div style={card}>
          <div style={sectionTitle}>Credits</div>
          <ul style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.8, margin:"12px 0 0 18px" }}>
            <li>One credit is used per assessment, when the financial statements are read. A failed read returns the credit automatically.</li>
            <li>Reading terms, editing figures, computing scores and downloading the report again are free once the credit is used.</li>
            <li>Buy credits from <strong>Buy Credits</strong> in the header. Packs are one-time payments through Paystack, with no subscription.</li>
            <li>Credits expire <strong>12 months after your last purchase</strong>. Each new purchase restarts the 12 months for your whole balance.</li>
          </ul>
        </div>

        {/* Uploads, data and sign-in */}
        <div style={card}>
          <div style={sectionTitle}>Uploads, Your Data and Sign-in</div>
          <ul style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.8, margin:"12px 0 0 18px" }}>
            <li>Every upload is one PDF. Scanned PDFs work; photos are refused. A PDF over 20MB is compressed in your browser first; if it is still too large, upload only the financial statements section.</li>
            <li>Your PDFs are read and not stored. The assessment (figures, scores, terms and narrative) is saved so it appears in Past Assessments{historyOn ? ", and each year's figures are kept by RC number for your organisation's trends" : ""}. Nothing is shared with other organisations.</li>
            <li>You sign in with a code sent to your email. A code lasts 10 minutes, and at most 3 can be requested in 15 minutes.</li>
            <li>You are signed out after 60 minutes without activity. Work already submitted is kept.</li>
          </ul>
        </div>

        {/* Scoring table */}
        <div style={card}>
          <div style={sectionTitle}>Scoring Model: 12 Ratios, 56 Points</div>
          <p style={{ fontSize:13, color:"var(--text-secondary)", marginTop:10, marginBottom:14 }}>
            Each ratio is scored against defined bands. The total score determines eligibility. The cut-off is 34 points (60% of 56).
          </p>
          <div style={{ overflowX:"auto" }}>
            <table style={{ width:"100%", borderCollapse:"collapse", fontSize:12 }}>
              <thead>
                <tr style={{ background:"var(--primary)" }}>
                  {["Ratio","What it measures","Max Score","Best Practice"].map(h => (
                    <th key={h} style={{ color:"var(--white)", padding:"9px 12px", textAlign:"left", fontSize:11, whiteSpace:"nowrap" }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {RATIOS.map(([name, max, desc, best], i) => (
                  <tr key={i} style={{ background: i % 2 === 0 ? "var(--white)" : "var(--surface-soft)" }}>
                    <td style={{ padding:"9px 12px", borderBottom:"1px solid var(--chip-bg)", fontWeight:600, color:"var(--primary)", whiteSpace:"nowrap", verticalAlign:"top" }}>{name}</td>
                    <td style={{ padding:"9px 12px", borderBottom:"1px solid var(--chip-bg)", color:"var(--text-secondary)", lineHeight:1.65, verticalAlign:"top" }}>{desc}</td>
                    <td style={{ padding:"9px 12px", borderBottom:"1px solid var(--chip-bg)", textAlign:"center", fontWeight:"bold", color:"var(--primary)", verticalAlign:"top" }}>{max || "Info only"}</td>
                    <td style={{ padding:"9px 12px", borderBottom:"1px solid var(--chip-bg)", textAlign:"center", color:"var(--text-secondary)", verticalAlign:"top", whiteSpace:"nowrap" }}>{best}</td>
                  </tr>
                ))}
                <tr style={{ background:"var(--primary)" }}>
                  <td style={{ padding:"9px 12px", color:"var(--white)", fontWeight:"bold" }}>Total</td>
                  <td style={{ padding:"9px 12px" }} />
                  <td style={{ padding:"9px 12px", color:"var(--accent)", fontWeight:"bold", textAlign:"center" }}>56</td>
                  <td style={{ padding:"9px 12px", color:"rgba(255,255,255,0.6)", fontSize:11 }}>Cut-off: 34 pts (60%)</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Meets Threshold vs Below Threshold */}
        <div style={card}>
          <div style={sectionTitle}>Understanding Meets Threshold vs Below Threshold</div>
          <p style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.8, marginTop:12, marginBottom:4 }}>
            The tool produces one of two results after computing the 12-ratio score.
            Knowing what each result means, and what it does <em>not</em> mean, is essential for using the output correctly.
          </p>
          {/* Meets Threshold */}
          <div style={{ background:"var(--success-bg)", border:"1px solid var(--success-border)", borderRadius:8, padding:"14px 18px", margin:"14px 0" }}>
            <div style={{ fontSize:14, fontWeight:"bold", color:"var(--success)", marginBottom:6 }}>✓ &nbsp;Meets Threshold</div>
            <p style={{ margin:0, color:"var(--text-dark)", fontSize:13, lineHeight:1.75 }}>
              The issuer's financial profile meets the minimum credit quality threshold of the 12-ratio scoring model, achieving <strong>34 or more out of 56 points (60%)</strong>.
              This indicates adequate financial strength, manageable leverage, and sufficient liquidity to warrant investment consideration in the Commercial Paper or Promissory Note.
            </p>
            <p style={{ margin:"8px 0 0", color:"var(--text-dark)", fontSize:13, lineHeight:1.75 }}>
              A Meets Threshold result should proceed to qualitative review and investment committee consideration. It is not an automatic approval. Qualitative factors, sector risks, and the external credit rating context must also be reviewed.
            </p>
          </div>
          {/* Below Threshold */}
          <div style={{ background:"var(--error-bg)", border:"1px solid var(--error-border)", borderRadius:8, padding:"14px 18px", margin:"14px 0" }}>
            <div style={{ fontSize:14, fontWeight:"bold", color:"var(--error-text)", marginBottom:6 }}>✗ &nbsp;Below Threshold</div>
            <p style={{ margin:0, color:"var(--text-dark)", fontSize:13, lineHeight:1.75 }}>
              The issuer scores below <strong>34 points</strong> across one or more critical dimensions: liquidity, profitability, leverage, or debt serviceability.
              This means the <strong>risk-adjusted case for new investment does not meet the model's minimum standard</strong> at the time of assessment.
            </p>
            <p style={{ margin:"8px 0 0", color:"var(--text-dark)", fontSize:13, lineHeight:1.75 }}>
              A Below Threshold result does <strong>not</strong> mean the issuer is at imminent risk of default. An issuer can have paper in the market and continue servicing it while not meeting this model's entry criteria for new investment.
              The result is a <strong>forward-looking investment quality signal</strong>, not a credit rating and not a default forecast.
            </p>
          </div>
          {/* Important Distinction */}
          <div style={{ background:"var(--amber-bg)", border:"1px solid var(--amber-bright)", borderRadius:8, padding:"14px 18px", margin:"14px 0" }}>
            <div style={{ fontSize:13, fontWeight:"bold", color:"var(--amber-text)", marginBottom:6 }}>⚠ &nbsp;Important Distinction</div>
            <p style={{ margin:0, color:"var(--text-dark)", fontSize:13, lineHeight:1.75 }}>
              If you or your fund hold <strong>existing paper</strong> from an issuer that scores Below Threshold, treat the result as a prompt for closer monitoring, not as a signal to panic or assume loss.
              Review the issuer's liquidity headroom, leverage trajectory, and upcoming debt maturities more carefully.
            </p>
          </div>
          {/* Reference table */}
          <div style={{ overflowX:"auto", marginTop:16 }}>
            <table style={{ width:"100%", borderCollapse:"collapse", fontSize:12 }}>
              <thead>
                <tr style={{ background:"var(--primary)" }}>
                  {["Result","Score","What it means","Recommended Action"].map(h => (
                    <th key={h} style={{ color:"var(--white)", padding:"7px 10px", textAlign:"left", fontSize:11 }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td style={{ padding:"8px 10px", borderBottom:"1px solid var(--chip-bg)", verticalAlign:"top" }}>
                    <span style={{ display:"inline-flex", alignItems:"center", gap:6 }}>
                      <span style={{ width:10, height:10, borderRadius:"50%", background:"var(--score-full)", display:"inline-block" }}></span>
                      <strong>Meets Threshold</strong>
                    </span>
                  </td>
                  <td style={{ padding:"8px 10px", borderBottom:"1px solid var(--chip-bg)", whiteSpace:"nowrap" }}>≥ 34 / 56</td>
                  <td style={{ padding:"8px 10px", borderBottom:"1px solid var(--chip-bg)", color:"var(--text-secondary)" }}>Financial profile meets the 12-ratio model threshold (60%)</td>
                  <td style={{ padding:"8px 10px", borderBottom:"1px solid var(--chip-bg)", color:"var(--text-secondary)" }}>Proceed to qualitative review and investment committee</td>
                </tr>
                <tr style={{ background:"var(--surface-soft)" }}>
                  <td style={{ padding:"8px 10px", verticalAlign:"top" }}>
                    <span style={{ display:"inline-flex", alignItems:"center", gap:6 }}>
                      <span style={{ width:10, height:10, borderRadius:"50%", background:"var(--danger)", display:"inline-block" }}></span>
                      <strong>Below Threshold</strong>
                    </span>
                  </td>
                  <td style={{ padding:"8px 10px", whiteSpace:"nowrap" }}>&lt; 34 / 56</td>
                  <td style={{ padding:"8px 10px", color:"var(--text-secondary)" }}>Financial profile does not meet the model threshold</td>
                  <td style={{ padding:"8px 10px", color:"var(--text-secondary)" }}>Decline new investment; monitor existing exposure if held</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p style={{ marginTop:16, fontSize:11, color:"var(--muted)", lineHeight:1.6 }}>
            Scores are computed using a standardised 12-ratio credit quality model (maximum 56 points) benchmarked against institutional investment frameworks used by Nigerian rating agencies and capital markets professionals.
            This model does not constitute a credit rating, financial advice, or a prediction of default. Always supplement quantitative scores with qualitative analysis and external credit rating context.
          </p>
        </div>

        {/* Colour guide */}
        <div style={card}>
          <div style={sectionTitle}>Score Colour Guide</div>
          <p style={{ fontSize:13, color:"var(--text-secondary)", marginTop:10, marginBottom:14 }}>
            On the Score Review and Result screens, each ratio score is colour-coded:
          </p>
          {[
            ["var(--success-bright)","var(--accent-tint)","Green",  "Score equals the maximum for that ratio: the best band was achieved."],
            ["var(--amber)","var(--score-part-bg)","Amber",  "Score is positive but below the maximum: within an acceptable range."],
            ["var(--error)","var(--error-bg)","Red",    "Score is zero or negative: a penalty band that pulls the total score down significantly."],
          ].map(([color, bg, label, desc]) => (
            <div key={label} style={{ display:"flex", alignItems:"flex-start", gap:12, marginBottom:10 }}>
              <span style={{ background:bg, color, border:`1px solid ${color}`, borderRadius:4, padding:"2px 10px", fontSize:12, fontWeight:600, flexShrink:0 }}>{label}</span>
              <span style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.7 }}>{desc}</span>
            </div>
          ))}
        </div>

        {/* Important notes */}
        <div style={card}>
          <div style={sectionTitle}>Important Notes</div>
          <div style={{ marginTop:12 }}>
            {[
              ["Standalone figures only.",              "For group companies, always use the standalone (Company) figures, not consolidated (Group) figures. The obligor is the legal entity, not the group. We extract standalone figures; verify this on the Review Data screen."],
              ["Interest rates are only a fallback for the Interest Coverage Ratio.", "Interest coverage uses the reported finance cost. Rates are used only when finance cost is missing. If the notes do not state a specific rate, use the CBN MPR plus the applicable spread, or the rate stated in the borrowing agreement. Always enter as a percentage (e.g. 21.5 for 21.5%, 0.8 for 0.8%)."],
              ["Prior Year Revenue drives the Revenue Growth Rate.", "It is read from the comparative column of the statement and shown in amber. Check it against the statement, and enter it if it is blank."],
              ["The score is not a credit rating.",     "It is a quantitative decision-support tool for internal use. Always supplement with qualitative analysis and consider the external credit rating in context."],
            ].map(([bold, text]) => (
              <p key={bold} style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.75, marginBottom:12 }}>
                <strong style={{ color:"var(--primary)" }}>{bold}</strong> {text}
              </p>
            ))}
          </div>
        </div>

        <div style={{ textAlign:"right", paddingBottom:20 }}>
          <button onClick={onBack} style={{
            display:"inline-flex", alignItems:"center", gap:6, background:"var(--primary)",
            border:"none", color:"var(--white)", padding:"10px 20px",
            borderRadius:6, cursor:"pointer", fontSize:13, fontFamily:"Arial,sans-serif", fontWeight:600,
          }}>
            ← Back to App
          </button>
        </div>
      </div>
    </div>
  );
}