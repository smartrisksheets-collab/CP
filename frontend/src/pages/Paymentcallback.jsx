import { useEffect, useState } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { Loader, CheckCircle, AlertTriangle, Mail, MessageCircle } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { errorMessage, verifyPayment } from "../api/client.js";


export default function PaymentCallback() {
  const [searchParams] = useSearchParams();
  const { refreshUser } = useAuth();
  const navigate        = useNavigate();
  const reference       = searchParams.get("reference") || searchParams.get("trxref");

  // Problems known before any request are shown from the first render
  const [precheck] = useState(() =>
    !reference                          ? "No payment reference found."
    : !localStorage.getItem("sr_token") ? "You must be logged in to verify payment."
    : ""
  );
  const [status, setStatus]   = useState(precheck ? "error" : "loading");
  const [message, setMessage] = useState(precheck);

  useEffect(() => {
    if (precheck) return;

    verifyPayment(reference)
      .then((res) => {
        if (res.data.ok) {
          setStatus("success");
          setMessage(`${res.data.credits_added} credits have been added to your account.`);
          refreshUser().catch(() => {});
          setTimeout(() => navigate("/"), 4000);
        } else {
          setStatus("error");
          setMessage(res.data.message || "Payment could not be confirmed.");
        }
      })
      .catch((e) => {
        setStatus("error");
        setMessage(errorMessage(e, "Payment verification failed. Contact support if you were debited."));
      });
  }, [reference]);

  return (
    <div style={{ minHeight:"100vh", background:"var(--primary)", display:"flex", alignItems:"center", justifyContent:"center", padding:24 }}>
      <div style={{ background:"var(--white)", borderRadius:12, padding:"40px 48px", maxWidth:440, width:"100%", textAlign:"center", boxShadow:"0 24px 80px rgba(0,0,0,0.2)" }}>

        {status === "loading" && (
          <>
            <Loader size={40} style={{ animation:"spin 0.8s linear infinite", color:"var(--accent)", display:"block", margin:"0 auto 16px" }} />
            <h2 style={{ fontSize:18, fontWeight:"bold", color:"var(--primary)", marginBottom:8 }}>Confirming payment...</h2>
            <p style={{ fontSize:13, color:"var(--muted)" }}>Please do not close this page.</p>
          </>
        )}

        {status === "success" && (
          <>
            <div style={{ display:"flex", justifyContent:"center", marginBottom:16 }}>
              <CheckCircle size={52} color="var(--accent)" strokeWidth={1.5} />
            </div>
            <h2 style={{ fontSize:20, fontWeight:"bold", color:"var(--accent-dark)", marginBottom:8 }}>Payment Successful!</h2>
            <p style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.65, marginBottom:8 }}>{message}</p>
            <p style={{ fontSize:12, color:"var(--muted)", marginBottom:20 }}>Redirecting to the app in 4 seconds...</p>
            <Link to="/" style={{ display:"inline-block", padding:"10px 24px", background:"var(--primary)", color:"var(--white)", borderRadius:8, fontSize:13, fontWeight:600, textDecoration:"none" }}>
              Start Assessing →
            </Link>
          </>
        )}

        {status === "error" && (
          <>
            <div style={{ display:"flex", justifyContent:"center", marginBottom:16 }}>
              <AlertTriangle size={52} color="var(--error)" strokeWidth={1.5} />
            </div>
            <h2 style={{ fontSize:20, fontWeight:"bold", color:"var(--error-text)", marginBottom:8 }}>Payment Issue</h2>
            <p style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.65, marginBottom:20 }}>{message}</p>
            <div style={{ display:"flex", gap:10, justifyContent:"center", flexWrap:"wrap" }}>
              <Link to="/pricing" style={{ padding:"10px 20px", background:"var(--primary)", color:"var(--white)", borderRadius:8, fontSize:13, fontWeight:600, textDecoration:"none" }}>
                Try Again
              </Link>
              <div style={{ width:"100%", marginTop:8, padding:"20px", borderRadius:10, border:"1px solid var(--line)", background:"var(--surface-soft)" }}>
                <div style={{ fontSize:12, color:"var(--muted)", marginBottom:14 }}>Choose how you'd like to reach us</div>
                <div style={{ display:"flex", gap:12, justifyContent:"center" }}>
                  <a href="mailto:info@smartrisksheets.com"
                    style={{ flex:1, maxWidth:160, display:"flex", flexDirection:"column", alignItems:"center", gap:8, padding:"16px 12px", border:"1px solid var(--line)", borderRadius:10, textDecoration:"none", background:"var(--white)", transition:"all 0.15s" }}
                    onMouseEnter={e => { e.currentTarget.style.borderColor="var(--accent)"; e.currentTarget.style.background="var(--accent-tint)"; }}
                    onMouseLeave={e => { e.currentTarget.style.borderColor="var(--line)"; e.currentTarget.style.background="var(--white)"; }}>
                    <Mail size={24} color="var(--primary)" strokeWidth={1.5} />
                    <div style={{ fontSize:12, fontWeight:"bold", color:"var(--primary)" }}>Email us</div>
                    <div style={{ fontSize:11, color:"var(--muted)" }}>info@smartrisksheets.com</div>
                  </a>
                  <a href="https://wa.me/2349052288923" target="_blank" rel="noreferrer"
                    style={{ flex:1, maxWidth:160, display:"flex", flexDirection:"column", alignItems:"center", gap:8, padding:"16px 12px", border:"1px solid var(--line)", borderRadius:10, textDecoration:"none", background:"var(--white)", transition:"all 0.15s" }}
                    onMouseEnter={e => { e.currentTarget.style.borderColor="var(--whatsapp)"; e.currentTarget.style.background="var(--accent-tint)"; }}
                    onMouseLeave={e => { e.currentTarget.style.borderColor="var(--line)"; e.currentTarget.style.background="var(--white)"; }}>
                    <MessageCircle size={24} color="var(--whatsapp)" strokeWidth={1.5} />
                    <div style={{ fontSize:12, fontWeight:"bold", color:"var(--primary)" }}>WhatsApp</div>
                    <div style={{ fontSize:11, color:"var(--muted)" }}>Eddu SmartRisk</div>
                  </a>
                </div>
                <div style={{ fontSize:11, color:"var(--grey-mid)", marginTop:12, lineHeight:1.6 }}>
                  WhatsApp for quick help · Email for billing queries
                </div>
              </div>
            </div>
          </>
        )}
      </div>
      <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}