import { X } from "lucide-react";

const LEGAL = {
  "lm-privacy": {
    title: "Privacy Policy", date: "20 May 2026 · Version 1.1",
    body: [
      ["1. Who we are", "SmartRisk Sheets Technologies Limited ('SmartRisk', 'we', 'our') operates the SmartRisk Credit platform at assess.smartrisksheets.com."],
      ["2. What we collect", "We collect your email address at login to verify authorised access. We do not collect payment card details (handled by Paystack). We do not collect the contents of uploaded financial documents beyond the active session."],
      ["3. How we use it", "Your email is used solely to manage access to the platform. Assessment results (client name, scores) are logged to a secure record for your organisation. We do not sell, rent, or share your data with third parties."],
      ["4. AI processing and data transfers", "Uploaded documents are sent to OpenAI and Anthropic for AI extraction. Both providers operate under signed Data Processing Agreements. Data is not used for model training. Uploaded documents are deleted after each session. Data is processed in the United States under documented safeguards in accordance with the Nigeria Data Protection Act 2023."],
      ["5. Data retention", "Uploaded financial documents are not stored beyond your active session. Email addresses are retained for as long as your account is active. You may request deletion at any time."],
      ["6. Security", "Data in transit is encrypted via HTTPS/TLS. Access to backend systems is restricted to authorised personnel only."],
      ["7. Your rights", "You have the right to access, correct, or request deletion of your personal data at any time. Email support@smartrisksheets.com with the subject line \"Data Request.\" We will respond within 10 working days."],
      ["8. Cookies", "We use essential session cookies only — no tracking, no advertising, no third-party cookies."],
      ["9. Contact", "General enquiries: info@smartrisksheets.com\nData deletion or complaints: support@smartrisksheets.com"],
    ]
  },
  "lm-terms": {
    title: "Terms of Use", date: "20 May 2026 · Version 2.0",
    body: [
      ["1. Acceptance", "By using SmartRisk Credit you agree to these terms. If you do not agree, discontinue use immediately."],
      ["2. Nature of the service", "SmartRisk Credit is an AI-assisted quantitative credit risk scoring tool designed for Nigerian capital markets professionals. It is intended to support — not replace — professional credit analysis and judgment."],
      ["3. Scores and results", "All scores, narratives, and reports are for decision-support purposes only. They do not constitute a credit rating, financial advice, or an investment recommendation.\n\n\"Meets Threshold\" indicates the issuer's financial profile meets the minimum standard of the quantitative scoring model. It does not constitute investment approval or a guarantee of repayment. Analysts should proceed to qualitative review before making any investment decision.\n\n\"Below Threshold\" indicates the issuer does not meet the model's minimum standard at the time of assessment. It is not a credit rating and does not predict default or mean existing obligations will not be honoured. Analysts are advised to apply caution and supplement this assessment with thorough qualitative review before making any investment decision.\n\nBoth results are decision-support signals only and must be read alongside qualitative analysis, external credit rating context, and independent professional judgement."],
      ["4. Intellectual property", "The SmartRisk Credit scoring model, benchmarks, weighting methodology, and report templates are proprietary to SmartRisk Sheets Technologies Limited. You may not reproduce, reverse-engineer, or redistribute any part of the scoring engine."],
      ["5. Dispute resolution", "Contact support@smartrisksheets.com with subject \"Formal Complaint.\" We acknowledge within 5 working days and aim to resolve within 30 days."],
      ["6. Governing law", "These terms are governed by the laws of the Federal Republic of Nigeria. The full Terms of Use (Version 2.0, effective 20 May 2026) are available on request. SmartRisk Sheets Technologies Limited · RC: 9170218 · Lagos, Nigeria."],
    ]
  },
  "lm-disclaimer": {
    title: "Disclaimer", date: "20 May 2026 · Version 2.0",
    body: [
      ["", "SmartRisk Credit generates quantitative credit risk scores based on financial data extracted from uploaded documents. The outputs of this tool — including scores, ratio analyses, narratives, and PDF reports — are for decision-support purposes only."],
      ["", "These outputs do not constitute a credit rating, financial advice, or an investment recommendation. They should not be relied upon as the sole basis for any investment, lending, or credit decision."],
      ["", "A \"Meets Threshold\" result indicates the issuer's financial profile meets the minimum standard of a standardised quantitative scoring model — it does not constitute investment approval, a credit rating, or a guarantee of repayment. Analysts should proceed to qualitative review before finalising any investment decision."],
      ["", "A \"Below Threshold\" result indicates the issuer does not meet the model's minimum standard for new investment consideration at the time of assessment — it is not a prediction of default and should not be interpreted as a statement that existing obligations will not be honoured. Analysts are advised to apply caution and supplement this quantitative assessment with thorough qualitative review before making any investment decision. Both results are decision-support signals only and must be read alongside qualitative analysis, external credit rating context, and independent professional judgement."],
      ["", "SmartRisk Sheets Technologies Limited makes no representation or warranty, express or implied, as to the accuracy, completeness, or fitness for purpose of any output generated by this tool. The company shall not be liable for any loss or damage — direct, indirect, or consequential — arising from reliance on any output produced by SmartRisk Credit."],
      ["", "Users are responsible for independently verifying all extracted figures against source financial statements before relying on any assessment output."],
    ]
  },
  "lm-legal": {
    title: "Legal Notice", date: "April 2026",
    body: [
      ["1. Company identity", "SmartRisk Sheets Technologies Limited is the legal entity responsible for operating the SmartRisk Credit platform at score.smartrisksheets.com."],
      ["2. Registered details", "SmartRisk Sheets Technologies Limited is incorporated in the Federal Republic of Nigeria under the Companies and Allied Matters Act (CAMA). RC Number: 9170218."],
      ["3. Platform ownership", "All content on this platform — including scoring methodology, report templates, ratio benchmarks, and software — is owned by or licensed to SmartRisk Sheets Technologies Limited. Unauthorised reproduction or distribution is prohibited."],
      ["4. Regulatory status", "SmartRisk Credit is a technology tool providing quantitative financial analysis for internal use by capital markets professionals. It is not a licensed credit rating agency and does not provide regulated financial advice under Nigerian law."],
      ["5. Governing law", "This Legal Notice and all matters relating to this platform are governed by the laws of the Federal Republic of Nigeria."],
      ["6. Contact", "General enquiries: info@smartrisksheets.com\nComplaints & data requests: support@smartrisksheets.com"],
    ]
  },
};

export default function LegalModal({ id, onClose }) {
  const doc = LEGAL[id];
  if (!doc) return null;
  return (
    <div onClick={(e) => e.target === e.currentTarget && onClose()}
         style={{ position:"fixed", inset:0, background:"rgba(0,0,0,0.5)", zIndex:99999, display:"flex", alignItems:"center", justifyContent:"center", padding:24 }}>
      <div style={{ background:"var(--white)", borderRadius:12, maxWidth:640, width:"100%", maxHeight:"80vh", overflowY:"auto", padding:"36px 40px", position:"relative", boxShadow:"0 24px 80px rgba(0,0,0,0.25)" }}>
        <button onClick={onClose} style={{ position:"absolute", top:14, right:18, background:"none", border:"none", fontSize:22, cursor:"pointer", color:"var(--muted)", lineHeight:1 }}>
          <X size={18} />
        </button>
        <h2 style={{ fontSize:20, fontWeight:"bold", color:"var(--primary)", marginBottom:6 }}>{doc.title}</h2>
        <div style={{ fontSize:12, color:"var(--muted)", marginBottom:22 }}>Last updated: {doc.date}</div>
        {doc.body.map(([heading, text], i) => (
          <div key={i}>
            {heading && <h3 style={{ fontSize:14, fontWeight:"bold", color:"var(--primary)", margin:"18px 0 6px" }}>{heading}</h3>}
            <p style={{ fontSize:13, color:"var(--text-secondary)", lineHeight:1.75, marginBottom:10, whiteSpace:"pre-line" }}>{text}</p>
          </div>
        ))}
      </div>
    </div>
  );
}