import { useEffect, useMemo, useState } from "react";
import { FileText, Banknote, Landmark, Activity, Search, ArrowLeft, ArrowRight } from "lucide-react";
import { useAuth } from "../context/AuthContext.jsx";
import { useTenant } from "../context/TenantContext.jsx";
import { useProductCopy } from "../utils/instruments.js";

// ── Small building blocks (module scope) ──────────────────────────────────────

function Tips({ items }) {
  return (
    <div className="guide-tip">
      {items.map(([b, t]) => <div key={b}><strong>{b}</strong> {t}</div>)}
    </div>
  );
}

function Tone({ tone, title, sub, text }) {
  return (
    <div className={`guide-tone guide-tone--${tone}`}>
      <span className="guide-tone-title">{title}</span>
      {sub && <span className="guide-tone-sub">{sub}</span>}
      {text && <div className="guide-tone-text">{text}</div>}
    </div>
  );
}

function Bullets({ items }) {
  return (
    <ul className="guide-list">
      {items.map((it, i) => Array.isArray(it)
        ? <li key={i}><strong style={{ color:"var(--text)" }}>{it[0]}</strong> {it[1]}</li>
        : <li key={i}>{it}</li>)}
    </ul>
  );
}

function NeedSection({ need }) {
  return (
    <>
      <div style={{ display:"flex", flexWrap:"wrap", gap:24 }}>
        {[["Required", need.required, "var(--accent-hover)"], ["Optional", need.optional, "var(--navy-muted)"]].map(([label, list, color]) => (
          <div key={label} style={{ flex:"1 1 260px", display:"flex", flexDirection:"column", gap:10 }}>
            <div className="guide-eyebrow" style={{ color }}>{label}</div>
            <Bullets items={list} />
          </div>
        ))}
      </div>
      {need.note && <div className="guide-note"><strong>{need.note[0]}</strong> {need.note[1]}</div>}
    </>
  );
}

function StepsSection({ steps }) {
  return steps.map((s, i) => (
    <div key={s.t} style={{ display:"flex", gap:16 }}>
      <div className="guide-step-num">{i + 1}</div>
      <div style={{ display:"flex", flexDirection:"column", gap:10, minWidth:0 }}>
        <div style={{ fontSize:16, fontWeight:700 }}>{s.t}</div>
        <div className="guide-body">{s.b}</div>
        {s.chips && (
          <div style={{ display:"flex", flexWrap:"wrap", gap:8 }}>
            <span className="guide-chip guide-chip--ai">Blue: filled by AI</span>
            <span className="guide-chip guide-chip--check">Amber: needs your check</span>
          </div>
        )}
        {s.tips?.length > 0 && <Tips items={s.tips} />}
      </div>
    </div>
  ));
}

function Section({ s }) {
  return (
    <section id={`guide-${s.id}`} className="guide-panel">
      <h2 className="guide-h2">{s.title}</h2>
      {s.intro && <div className="guide-body">{s.intro}</div>}
      {s.need  && <NeedSection need={s.need} />}
      {s.steps && <StepsSection steps={s.steps} />}
      {s.items && <Bullets items={s.items} />}
      {s.node}
    </section>
  );
}

function PageCard({ page, onOpen, compact }) {
  const Icon = page.icon;
  return (
    <button type="button" className="guide-card" onClick={() => onOpen(page.key)} style={compact ? { gap:8, padding:"20px 22px" } : undefined}>
      {Icon && <div className="guide-icon"><Icon size={20} /></div>}
      <div style={{ fontSize: compact ? 16 : 17, fontWeight:700 }}>{page.title}</div>
      <div style={{ fontSize:14, lineHeight:1.5, color:"var(--navy-muted)", flex:1 }}>{page.summary}</div>
      {!compact && <span className="guide-more">Open guide <ArrowRight size={14} /></span>}
    </button>
  );
}

function Header({ onBack }) {
  return (
    <header className="guide-header">
      <div className="guide-header-inner">
        <div style={{ display:"flex", flexDirection:"column", gap:2 }}>
          <div style={{ fontSize:20, fontWeight:700, color:"var(--white)" }}>User Guide</div>
          <div style={{ fontSize:13, color:"var(--header-text)" }}>SmartRisk Credit</div>
        </div>
        <button type="button" className="guide-back" onClick={onBack}><ArrowLeft size={16} /> Back to App</button>
      </div>
    </header>
  );
}

// ── Content ───────────────────────────────────────────────────────────────────

const RATIOS = [
  ["Acid-Test Ratio",         2,  "(Current assets − inventory − prepayments) ÷ current liabilities. Can the company meet short-term obligations from liquid assets alone? A stricter test than the current ratio.", "> 1.0x"],
  ["Current Ratio",           3,  "Current assets ÷ current liabilities. How many times short-term assets cover short-term obligations.", "≥ 1.5x"],
  ["Cash Ratio",              3,  "Cash and cash equivalents ÷ current liabilities. How much of short-term obligations cash alone could pay today.", "≥ 0.5x"],
  ["Net Income Margin",       4,  "How much of each naira of revenue becomes profit after all costs and tax. A proxy for pricing power and cost discipline.", "> 20%"],
  ["Revenue Growth Rate",     5,  "Year-on-year top-line growth. Signals whether the business is expanding or contracting, which matters for short-tenor debt repayment confidence.", "> 30%"],
  ["Return on Assets",        5,  "How efficiently the company generates profit from its asset base. Higher ROA signals better capital deployment and earning quality.", "> 15%"],
  ["Debt to Asset Ratio",     5,  "What proportion of total assets is funded by debt. A low ratio means creditors have a large cushion if assets need to be liquidated.", "< 30%"],
  ["Debt to Capital Ratio",   5,  "The share of total capital (debt + equity) that is debt-funded. Measures structural leverage and the buffer available to absorb losses.", "< 30%"],
  ["Interest Coverage Ratio", 6,  "How many times operating profit covers the reported finance cost. A ratio below 1.5x means most of operating profit is consumed by interest, a major red flag. A company with no debt scores full points.", "> 5.0x"],
  ["Debt Service Coverage",   5,  "EBITDA against the debt service due within 12 months (finance cost plus short-term debt, including commercial papers). Below 1.0x means earnings do not cover what falls due this year.", "≥ 1.5x"],
  ["Net Debt / EBITDA",       5,  "How many years of operating cash flow would be needed to repay all net debt. The most widely used leverage metric by Nigerian rating agencies. Zero or negative EBITDA scores 0.", "< 2.0x"],
  ["Altman Z'-Score",         8,  "Altman's private-firm bankruptcy predictor (0.717A + 0.847B + 3.107C + 0.420D + 0.998E) combining working capital, retained earnings, profitability, book leverage and asset turnover. Above 2.90 indicates low distress risk; below 1.23 indicates distress.", "> 2.90"],
];

const NOT_A_RATING = "The score is not a credit rating. Always add qualitative analysis and read it alongside the external rating.";
const DISCLAIMER = "Scores are computed using a standardised 12-ratio credit quality model (maximum 56 points) benchmarked against institutional investment frameworks used by Nigerian rating agencies and capital markets professionals. This model does not constitute a credit rating, financial advice, or a prediction of default.";

const THRESHOLD_TEXT = "Meets Threshold 34+ / 56 Proceed to qualitative review and investment committee. It is not an automatic approval. Below Threshold under 34 / 56 Decline new investment. It does not mean the issuer is about to default.";

function thresholdNode(extra) {
  return (
    <>
      {extra}
      <div className="guide-tones">
        <Tone tone="good" title="Meets Threshold" sub="34+ / 56" text="Proceed to qualitative review and investment committee. It is not an automatic approval." />
        <Tone tone="bad"  title="Below Threshold" sub="under 34 / 56" text="Decline new investment. It does not mean the issuer is about to default." />
      </div>
    </>
  );
}

function buildPages({ multi, historyOn, fiOn, isAdmin }) {
  const rc = historyOn ? ", RC number" : "";
  const need = (req, opt, note) => ({
    required: [`Company name${historyOn ? " and RC number" : ""}`, "Most recent audited financial statement, as one PDF", ...req],
    optional: [...opt, ...(historyOn ? ["Previous year's audited statement, for the 3-year trend", "Latest half-year interim"] : []), "External credit rating and rating report"],
    note,
  });
  const choose = (name, extra = "") => multi
    ? [{ t:`Choose ${name}`, b:`After sign-in, pick ${name} on the service chooser. The band above the page shows Step X of Y.${extra}` }]
    : [];
  const upload = (who) => ({
    t:"Upload statements",
    b:`Enter the company name${rc} and the external rating if you have it. Upload the most recent audited financial statement as one PDF.${historyOn ? " For a 3-year trend, also add the previous year's audited statement and, optionally, the latest half-year interim. Years already stored for that RC number are reused, so upload only what is missing." : ""} Each file is checked before anything is charged. Reading takes 20 to 60 seconds and uses one credit. If reading fails, the credit is returned.`,
    tips:[
      ["Use standalone figures.", "For group companies, use the Company figures, not the Group figures. The obligor is the legal entity, not the group."],
      ...(fiOn ? [[`${who} is a bank or lender?`, "Pick the financial services sector before the statements are read, so the FI figures are extracted."]] : []),
    ],
  });
  const review = {
    t:"Review the data", chips:true,
    b:"Check every field against the face of the statements, especially revenue, EBIT and debt.",
    tips:[
      ["Prior Year Revenue", "drives the Revenue Growth Rate. It is read from the comparative column: check it, and enter it if blank."],
      ["Interest rates", "are only used when finance cost is missing. Enter as a percentage: 21.5 for 21.5%."],
    ],
  };
  const scores = { t:"Compute scores", b:"Click Compute Scores to see the 12 ratios and the score table. You can go back and edit any figure without using another credit." };
  const report = (extra = "") => ({ t:"Download the report", b:`Use Preview & Edit to adjust the narrative, then download the PDF.${extra} Every finished assessment is listed under Past Assessments, where you can view it, download the report again or delete it.` });
  const scoreFacts = [["Model", "12 ratios, 56 points"], ["Pass mark", "34 points (60%)"], ["Cost", "1 credit per assessment"]];

  const pages = [
    {
      key:"start", group:"start", title:"Start here",
      summary:`Sign in, buy credits and ${multi ? "choose a service" : "start an assessment"}. Read this before your first assessment.`,
      intro:`SmartRisk Credit is an AI-assisted credit risk scoring tool for Nigerian capital markets professionals. ${multi
        ? "It assesses companies for commercial paper, corporate bonds and notes, loans and facilities, or as a general financial health review."
        : "It assesses whether a corporate issuer meets the minimum credit quality threshold for investing in Commercial Papers (CPs) or Promissory Notes."}`,
      sections:[
        { id:"how", title:"How it works", intro:"The tool reads audited financial statements with AI, computes 12 standardised financial ratios and gives a total out of 56 points. A score of 34 or above (60%) meets the threshold for investment consideration." },
        { id:"steps", title:"Getting started", steps:[
          { t:"Sign in", b:"Enter your email and use the code we send you. A code lasts 10 minutes, and at most 3 can be requested in 15 minutes. You are signed out after 60 minutes without activity." },
          { t:"Buy credits", b:"Open Buy Credits in the header. Packs are one-time payments through Paystack, with no subscription. One credit is used per assessment." },
          multi
            ? { t:"Choose a service", b:"After sign-in you land on the service chooser: commercial paper, corporate bond or note, loan or facility, or general review. Each service has its own steps, shown in the band above the page as Step X of Y." }
            : { t:"Start an assessment", b:"Upload the statements, add the terms, review the data, compute scores and get the result." },
          { t:"Follow the module guide", b:"Open the guide for your service from the guide home. Each one lists what you need and every step." },
        ] },
        { id:"know", title:"Good to know", items:[
          ...(multi ? [["Change service", "keeps an assessment you have already paid for, so you can pick it up again under Continue where you left off."]] : []),
          ["Past Assessments", "lists every finished assessment, where you can view it, download the report again or delete it."],
          ["Not a rating:", NOT_A_RATING],
        ] },
      ],
    },
    {
      key:"cp", group:"module", icon:FileText, title:"Commercial Paper",
      summary:"Score a CP issuer against the 12-ratio, 56-point model.",
      intro:"Score a commercial paper issuer from its audited financial statements. The tool computes 12 ratios and gives a total out of 56 points.",
      facts:scoreFacts,
      sections:[
        { id:"need", title:"What you need", need:need([], ["The indicative terms email (you can also type the terms, or skip)"]) },
        { id:"steps", title:"Steps", steps:[
          ...choose("Commercial Paper"),
          upload("Issuer"),
          { t:"Add the terms", b:"Upload the indicative terms email. The terms are read into a form you can correct, or you can type them in. This step is optional: click Skip if it does not apply." },
          review, scores,
          { t:"Get the result", b:"Run the final assessment for the verdict (Meets or Below Threshold), the score breakdown and the AI risk narrative." },
          report(),
        ] },
        { id:"result", title:"What the result means", text:`${THRESHOLD_TEXT} Already hold paper from this issuer? ${NOT_A_RATING}`,
          node:<>
            {thresholdNode()}
            <div className="guide-note"><strong>Already hold paper from this issuer?</strong> Treat Below Threshold as a prompt for closer monitoring, not a signal of loss.</div>
            <div className="guide-body" style={{ fontSize:14 }}>{NOT_A_RATING}</div>
          </> },
      ],
    },
    multi && {
      key:"bonds", group:"module", icon:Banknote, title:"Bonds & Notes",
      summary:"Score a bond or note issuer, with terms read from the pricing supplement.",
      intro:"Score a corporate bond or note issuer. It uses the same 12-ratio, 56-point model as commercial paper, judged over the bond's full tenor.",
      facts:scoreFacts,
      sections:[
        { id:"need", title:"What you need", need:need([], ["The pricing supplement or term sheet (you can also type the terms, or skip)"]) },
        { id:"steps", title:"Steps", steps:[
          ...choose("Corporate Bond or Note"),
          upload("Issuer"),
          { t:"Add the terms", b:"Upload the pricing supplement or term sheet. The terms (coupon, maturity, security, issue size and so on) are read into a form you can correct, or you can type them in. This step is optional.",
            tips:[["One document, several series?", "The series on offer is picked."]] },
          review, scores,
          { t:"Get the result", b:"Run the final assessment for the verdict, the score breakdown and the AI risk narrative. The narrative judges the issuer over the bond's full tenor." },
          report(" The PDF adds a bond / note terms grid."),
        ] },
        { id:"result", title:"What the result means", text:`Indicative. The model was calibrated on commercial paper issuers. ${THRESHOLD_TEXT} ${NOT_A_RATING}`,
          node:<>
            {thresholdNode(<div className="guide-note"><strong>Indicative.</strong> The model was calibrated on commercial paper issuers, so for a bond the report says the score is indicative.</div>)}
            <div className="guide-body" style={{ fontSize:14 }}>{NOT_A_RATING}</div>
          </> },
      ],
    },
    multi && {
      key:"loans", group:"module", icon:Landmark, title:"Loans & Facilities",
      summary:"Run the repayment check: debt service cover, net debt / EBITDA and interest cover.",
      intro:"Check whether a company can service a new loan or facility. For companies with financial statements only, not individual borrowers.",
      facts:[["Check", "Repayment check"], ["Result", "Comfortable, Tight or Stretched"], ["Cost", "1 credit per assessment"]],
      sections:[
        { id:"need", title:"What you need", need:need(
          ["Facility amount, tenor in months and rate a year", "Currency and repayment type"],
          ["Moratorium, collateral, guarantee, purpose and covenants"],
          ["Foreign-currency facility?", "You also need the exchange rate."]) },
        { id:"steps", title:"Steps", steps:[
          ...choose("Loan or Facility"),
          { t:"Enter the facility request", b:"Enter the amount, tenor in months and rate a year, with the currency and repayment type. Moratorium, collateral, guarantee, purpose and covenants are optional. A foreign-currency facility needs its exchange rate." },
          upload("Borrower"),
          review,
          { t:"Run the repayment check", b:"Click Compute Scores. A loan shows the Repayment check: debt service cover, net debt / EBITDA and interest cover, today and with the facility. You can go back and edit any figure without using another credit." },
          { t:"Get the result", b:"Run the final assessment for the overall reading, the breakdown and the AI risk narrative." },
          report(),
        ] },
        { id:"result", title:"What the result means",
          intro:"The check adds the facility's first 12 months of principal and interest to the debt the company already services. Each reading is compared with its guide: within it, near it, or outside it.",
          text:"Debt service cover 1.5x Net debt / EBITDA 2.0x Interest cover 5.0x Comfortable all readings within the guide Tight Stretched any reading outside the guide or not measurable. The 56-point score is also shown, as indicative.",
          node:<>
            <div className="guide-grid-table">
              <div className="guide-grid-row guide-grid-head"><span>Reading</span><span>Guide</span></div>
              {[["Debt service cover", "1.5x"], ["Net debt / EBITDA", "2.0x"], ["Interest cover", "5.0x"]].map(([r, g]) => (
                <div key={r} className="guide-grid-row"><span>{r}</span><span style={{ fontWeight:600 }}>{g}</span></div>
              ))}
            </div>
            <div className="guide-tones">
              <Tone tone="good" title="Comfortable" text="All readings within the guide." />
              <Tone tone="mid"  title="Tight"       text="Between Comfortable and Stretched." />
              <Tone tone="bad"  title="Stretched"   text="Any reading outside the guide, or not measurable." />
            </div>
            <div className="guide-body" style={{ fontSize:14 }}>The 56-point score is also shown, as indicative.</div>
          </> },
        { id:"know", title:"Good to know", items:[
          ["Repayment types:", "equal instalments, equal principal, bullet and revolving facilities are handled. A moratorium is interest only."],
          ["Long bullets:", "a bullet beyond 12 months has no principal in the year."],
          ["Covenants", "are recorded but not tested."],
          ["Finance cost check:", "if the reported finance cost is below half or above double what the loans at their stated rates imply, it is flagged and cover is shown at the stated rates."],
          ["Foreign currency:", "the facility is checked on its naira equivalent at the rate you enter. A weaker naira would raise the cost, which the check does not test."],
        ] },
      ],
    },
    multi && {
      key:"review", group:"module", icon:Activity, title:"General Review",
      summary:"A health check with no instrument. Reads Strong, Fair or Weak.",
      intro:"A financial health check of a customer or counterparty. There is no instrument, and no pass or fail.",
      facts:[["Model", "12 ratios, 56 points"], ["Reading", "Strong, Fair or Weak"], ["Cost", "1 credit per assessment"]],
      sections:[
        { id:"need", title:"What you need", need:need([], []) },
        { id:"steps", title:"Steps", steps:[
          ...choose("General Review", " There is no terms step."),
          upload("Company"),
          review, scores,
          { t:"Get the reading", b:"Run the final assessment for the Strong, Fair or Weak reading, the score breakdown and the AI risk narrative." },
          report(),
        ] },
        { id:"result", title:"What the reading means",
          intro:"The health score is the share of scored points achieved, overall and for each dimension.",
          text:`Strong 75% or more Fair 40% or more Weak below 40% strengths watch points Overall View ${NOT_A_RATING}`,
          node:<>
            <div className="guide-tones">
              <Tone tone="good" title="Strong" sub="75% or more" />
              <Tone tone="mid"  title="Fair"   sub="40% or more" />
              <Tone tone="bad"  title="Weak"   sub="below 40%" />
            </div>
            <div className="guide-note">In the report: strengths (ratios at full marks), watch points (weak ratios), and an Overall View instead of a recommendation.</div>
            <div className="guide-body" style={{ fontSize:14 }}>{NOT_A_RATING}</div>
          </> },
      ],
    },
    {
      key:"scoring", group:"topic", title:"How Scoring Works",
      summary:"12 ratios, 56 points, the 34-point cut-off and the colour bands.",
      intro:"Each ratio is scored against defined bands. The total out of 56 decides the result. The cut-off is 34 points (60% of 56).",
      facts:scoreFacts.slice(0, 2),
      sections:[
        { id:"ratios", title:"The 12 ratios", text:RATIOS.map(r => `${r[0]} ${r[2]} ${r[3]}`).join(" "),
          node:
            <div style={{ overflowX:"auto" }}>
              <table className="guide-table">
                <thead><tr>{["Ratio", "What it measures", "Max", "Best practice"].map(h => <th key={h}>{h}</th>)}</tr></thead>
                <tbody>
                  {RATIOS.map(([name, max, desc, best]) => (
                    <tr key={name}>
                      <td style={{ fontWeight:600, whiteSpace:"nowrap" }}>{name}</td>
                      <td>{desc}</td>
                      <td style={{ textAlign:"center", fontWeight:700 }}>{max}</td>
                      <td style={{ textAlign:"center", whiteSpace:"nowrap" }}>{best}</td>
                    </tr>
                  ))}
                  <tr className="guide-table-total"><td>Total</td><td>Cut-off: 34 points (60%)</td><td style={{ textAlign:"center" }}>56</td><td /></tr>
                </tbody>
              </table>
            </div> },
        { id:"result", title:"Meets Threshold vs Below Threshold",
          text:"Meets Threshold 34 or more adequate financial strength qualitative review investment committee not an automatic approval. Below Threshold below 34 not imminent risk of default forward-looking investment quality signal. Existing paper closer monitoring liquidity headroom leverage trajectory debt maturities.",
          node:<div className="guide-tones" style={{ gridTemplateColumns:"1fr" }}>
            <Tone tone="good" title="Meets Threshold" sub="34 or more out of 56"
              text="The financial profile shows adequate strength, manageable leverage and enough liquidity to warrant investment consideration. Proceed to qualitative review and investment committee. It is not an automatic approval: qualitative factors, sector risks and the external rating must also be reviewed." />
            <Tone tone="bad" title="Below Threshold" sub="under 34 out of 56"
              text="The risk-adjusted case for new investment does not meet the model's minimum standard at the time of assessment. It does not mean the issuer is at imminent risk of default. An issuer can have paper in the market and keep servicing it while not meeting this model's entry criteria. It is a forward-looking investment quality signal, not a credit rating and not a default forecast." />
            <Tone tone="mid" title="Already hold paper from this issuer?"
              text="Treat Below Threshold as a prompt for closer monitoring, not a signal to panic or assume loss. Review liquidity headroom, leverage trajectory and upcoming debt maturities more carefully." />
          </div> },
        { id:"colours", title:"Score colours",
          text:"Green score equals the maximum. Amber positive but below the maximum. Red zero or negative penalty band.",
          node:<div className="guide-tones">
            <Tone tone="good" title="Green" text="Score equals the maximum for that ratio: the best band was achieved." />
            <Tone tone="mid"  title="Amber" text="Score is positive but below the maximum: within an acceptable range." />
            <Tone tone="bad"  title="Red"   text="Score is zero or negative: a penalty band that pulls the total down significantly." />
          </div> },
        { id:"know", title:"Good to know", items:[
          ["Standalone figures only.", "For group companies, use the standalone (Company) figures, not the consolidated (Group) figures. Verify this on Review Data."],
          ["Interest rates are a fallback.", "Interest coverage uses the reported finance cost. Rates are used only when finance cost is missing. If the notes state no rate, use the CBN MPR plus the applicable spread, or the rate in the borrowing agreement."],
          ["Prior Year Revenue", "drives the Revenue Growth Rate. Check it against the comparative column, and enter it if blank."],
          ["Not a rating:", `${NOT_A_RATING} ${DISCLAIMER}`],
        ] },
      ],
    },
    historyOn && {
      key:"trend", group:"topic", title:"3-Year Trend",
      summary:"Issuer history by RC number. Improving, Stable or Weakening.",
      intro:"Add the RC number on Upload to build a 3-year history for the company. The trend is indicative and never changes the 56-point score.",
      facts:[["Reading", "Improving, Stable or Weakening"], ["Effect on score", "None (indicative)"]],
      sections:[
        { id:"how", title:"How the history is built", items:[
          "With the most recent and the previous year's audited statements, you get three years, because each statement carries the year before as a comparative.",
          "After a finished assessment, each year's reviewed figures are saved for that RC number within your organisation, so the next assessment only needs the missing years. Deleted assessments no longer count.",
          "Where two documents give the same year, the scored statement wins its own year; otherwise audited beats unaudited, then the newer document. A difference over 2% is shown as a restatement note.",
        ] },
        { id:"reading", title:"What the trend means", items:[
          "The trend (Improving, Stable or Weakening) looks at direction, stability of the EBITDA margin and red flags such as loss years or negative operating cash flow.",
          "It is shown in the app and the report but never changes the 56-point score.",
        ] },
        { id:"know", title:"Good to know", items:[
          ["Half-year interim:", "an early warning only. If a check is triggered (for example net income margin down more than 2 points on the same half last year), the Scores step asks for your comment, which is printed in the report."],
          ["One-off items", "can be entered per year on Review Data with a required reason. They are removed from the trend only, not from the score."],
        ] },
      ],
    },
    fiOn && {
      key:"fi", group:"topic", title:"FI Ratios",
      summary:"11 extra ratios for banks, microfinance banks and other lenders.",
      intro:"For financial services companies, 11 FI ratios are shown alongside the standard model. They are indicative and never change the 56-point score.",
      facts:[["Ratios", "11, indicative"], ["Effect on score", "None"]],
      sections:[
        { id:"sector", title:"Choosing the sector", items:[
          "Pick the sector on Upload. For financial services (banks, finance companies, microfinance banks, leasing companies and lending fintechs), choose it before the statements are read so the extra figures (loans, Stage 3 loans, impairment, deposits, capital and liquidity ratios) are extracted.",
          "Payments fintechs keep the standard ratios only.",
          "Review Data shows a suggested sector from the company's principal activity when it differs from yours. Nothing changes until you click Use.",
        ] },
        { id:"know", title:"Good to know", items:[
          ["Not a lender?", "If a company tagged as financial services shows no loan book or deposits, it is flagged as not looking like a lender and no FI ratios are shown."],
          ["Where they appear:", "Scores, Result and the PDF, as indicative."],
          ["Peer medians", "appear only once they have been checked against filed statements."],
        ] },
      ],
    },
    {
      key:"account", group:"topic", title:"Account, Credits & Data",
      summary:"Sign-in codes, credits, uploads and what we store.",
      intro:"How credits are charged, what happens to your uploads and how sign-in works.",
      sections:[
        { id:"credits", title:"Credits", items:[
          "One credit is used per assessment, when the financial statements are read. A failed read returns the credit automatically.",
          "Reading terms, editing figures, computing scores and downloading the report again are free once the credit is used.",
          "Buy credits from Buy Credits in the header. Packs are one-time payments through Paystack, with no subscription.",
          "Credits expire 12 months after your last purchase. Each new purchase restarts the 12 months for your whole balance.",
        ] },
        { id:"data", title:"Uploads and your data", items:[
          "Every upload is one PDF. Scanned PDFs work; photos are refused. A PDF over 20MB is compressed in your browser first; if it is still too large, upload only the financial statements section.",
          `Your PDFs are read and not stored. The assessment (figures, scores, terms and narrative) is saved so it appears in Past Assessments${historyOn ? ", and each year's figures are kept by RC number for your organisation's trends" : ""}. Nothing is shared with other organisations.`,
        ] },
        { id:"signin", title:"Sign-in", items:[
          "You sign in with a code sent to your email. A code lasts 10 minutes, and at most 3 can be requested in 15 minutes.",
          "You are signed out after 60 minutes without activity. Work already submitted is kept.",
        ] },
      ],
    },
    isAdmin && {
      key:"admin", group:"admin", title:"Admin Panel",
      summary:"Users, credit changes, disabling users and test emails.",
      intro:"Open the Admin Panel from the menu. It is only shown to admins.",
      sections:[
        { id:"users", title:"Users and credits", items:[
          "Users lists everyone in your organisation with their credits, status and assessments.",
          "Adjust Credits needs a reason, is limited to 1,000 per change and cannot take a balance below zero. Every change is logged with who made it. Admins cannot add credits to themselves.",
        ] },
        { id:"access", title:"Access", items:[
          ["Disable", "signs a user out and blocks sign-in until you Enable them again; their data is kept. You cannot disable yourself, and a disabled user cannot be made admin."],
          ["Test emails:", "personal addresses (Gmail, Yahoo, Outlook and similar) can only register once added here. Revoke blocks that user until added again."],
        ] },
      ],
    },
  ].filter(Boolean);

  // Plain text of each page, for search
  const collect = (v) => {
    if (typeof v === "string") return v;
    if (Array.isArray(v)) return v.map(collect).join(" ");
    if (v && typeof v === "object" && !v.$$typeof) {
      return Object.entries(v).filter(([k]) => k !== "node" && k !== "icon").map(([, x]) => collect(x)).join(" ");
    }
    return "";
  };
  return pages.map(p => ({ ...p, search: collect(p).replace(/\s+/g, " ") }));
}

// ── Page views ────────────────────────────────────────────────────────────────

function snippet(text, q) {
  const i = text.toLowerCase().indexOf(q);
  const start = Math.max(0, i - 50);
  return `${start > 0 ? "…" : ""}${text.slice(start, i + q.length + 70)}…`;
}

function HomeView({ pages, open }) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const results = q.length >= 2 ? pages.filter(p => p.search.toLowerCase().includes(q)) : null;
  const start   = pages.find(p => p.group === "start");
  const modules = pages.filter(p => p.group === "module");
  const topics  = pages.filter(p => p.group === "topic");
  const admin   = pages.find(p => p.group === "admin");

  return (
    <main className="guide-wrap" style={{ paddingTop:40, gap:40 }}>
      <section style={{ display:"flex", flexDirection:"column", gap:16 }}>
        <h1 className="guide-h1">How can we help?</h1>
        <p className="guide-lead" style={{ maxWidth:640 }}>
          {modules.length > 1 ? "Pick the service you are working on. Each guide covers only the steps for that service." : "Open a guide below, or search every guide."}
        </p>
        <label htmlFor="guide-search" className="guide-sr-only">Search the guide</label>
        <div className="guide-search">
          <Search size={18} color="var(--navy-muted)" aria-hidden="true" />
          <input id="guide-search" type="search" value={query} onChange={e => setQuery(e.target.value)}
            placeholder='Search all guides, e.g. "Prior Year Revenue"' />
        </div>
      </section>

      {results ? (
        <section style={{ display:"flex", flexDirection:"column", gap:12 }}>
          <h2 className="guide-h2">{results.length} {results.length === 1 ? "result" : "results"}</h2>
          {results.length === 0 && <p className="guide-lead" style={{ fontSize:15 }}>No guide mentions “{query.trim()}”. Try a shorter word.</p>}
          {results.map(p => (
            <button key={p.key} type="button" className="guide-card" style={{ gap:6, padding:"16px 20px" }} onClick={() => open(p.key)}>
              <div style={{ fontSize:16, fontWeight:700 }}>{p.title}</div>
              <div style={{ fontSize:14, lineHeight:1.5, color:"var(--navy-muted)" }}>{snippet(p.search, q)}</div>
            </button>
          ))}
        </section>
      ) : (
        <>
          <button type="button" className="guide-card guide-start" onClick={() => open(start.key)}>
            <div style={{ display:"flex", flexDirection:"column", gap:6, maxWidth:680 }}>
              <div className="guide-eyebrow" style={{ color:"var(--accent)" }}>New to SmartRisk Credit?</div>
              <div style={{ fontSize:20, fontWeight:700 }}>Start here</div>
              <div style={{ fontSize:15, color:"var(--primary-line)" }}>{start.summary}</div>
            </div>
            <span className="guide-more" style={{ color:"var(--white)" }}>Read first <ArrowRight size={14} /></span>
          </button>

          <section style={{ display:"flex", flexDirection:"column", gap:16 }}>
            <div>
              <h2 className="guide-h2">Modules</h2>
              <p className="guide-lead" style={{ fontSize:14, marginTop:4 }}>Step-by-step guides for each service.</p>
            </div>
            <div className="guide-grid">{modules.map(p => <PageCard key={p.key} page={p} onOpen={open} />)}</div>
          </section>

          <section style={{ display:"flex", flexDirection:"column", gap:16 }}>
            <div>
              <h2 className="guide-h2">How it works</h2>
              <p className="guide-lead" style={{ fontSize:14, marginTop:4 }}>Topics shared by every module.</p>
            </div>
            <div className="guide-grid">{topics.map(p => <PageCard key={p.key} page={p} onOpen={open} compact />)}</div>
          </section>

          {admin && (
            <button type="button" className="guide-card guide-admin" onClick={() => open(admin.key)}>
              <div style={{ display:"flex", alignItems:"center", gap:12, flexWrap:"wrap" }}>
                <div style={{ fontSize:16, fontWeight:700 }}>{admin.title}</div>
                <span className="guide-badge">Admins only</span>
                <div style={{ fontSize:14, color:"var(--navy-muted)" }}>{admin.summary}</div>
              </div>
              <span className="guide-more">Open <ArrowRight size={14} /></span>
            </button>
          )}
        </>
      )}
    </main>
  );
}

function DetailView({ page, pages, open }) {
  const crumb = { start:"Getting started", module:"Modules", topic:"How it works", admin:"Admin" }[page.group];
  const siblings = pages.filter(p => p.group === page.group);
  const idx  = siblings.indexOf(page);
  const prev = siblings[idx - 1];
  const next = siblings[idx + 1];
  const alsoSee = pages.filter(p => p.group === "topic" && p.key !== page.key);
  const jump = (id) => document.getElementById(`guide-${id}`)?.scrollIntoView({ behavior:"smooth", block:"start" });

  return (
    <div className="guide-wrap">
      <nav aria-label="Breadcrumb" className="guide-crumb">
        <button type="button" className="guide-link" style={{ fontSize:14, fontWeight:600 }} onClick={() => open("home")}>User Guide</button>
        <span aria-hidden="true">/</span><span>{crumb}</span>
        <span aria-hidden="true">/</span><span style={{ color:"var(--text)", fontWeight:600 }}>{page.title}</span>
      </nav>

      <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
        <h1 className="guide-h1">{page.title}</h1>
        {page.intro && <p className="guide-lead">{page.intro}</p>}
      </div>

      {page.facts && (
        <div className="guide-facts">
          {page.facts.map(([label, value]) => (
            <div key={label} className="guide-fact">
              <div className="guide-eyebrow">{label}</div>
              <div style={{ fontSize:18, fontWeight:700 }}>{value}</div>
            </div>
          ))}
        </div>
      )}

      <div className="guide-layout">
        <main className="guide-main">
          {page.sections.map(s => <Section key={s.id} s={s} />)}
          <nav aria-label="Guide pages" style={{ display:"flex", flexWrap:"wrap", gap:12, justifyContent:"space-between" }}>
            <button type="button" className="guide-nav-btn" onClick={() => open(prev ? prev.key : "home")}>
              <ArrowLeft size={16} /> {prev ? prev.title : "Guide home"}
            </button>
            <button type="button" className="guide-nav-btn guide-nav-btn--primary" onClick={() => open(next ? next.key : "home")}>
              {next ? `Next: ${next.title}` : "Back to guide home"} <ArrowRight size={16} />
            </button>
          </nav>
        </main>

        <aside className="guide-aside">
          <div className="guide-side-card">
            <div className="guide-eyebrow">On this page</div>
            {page.sections.map(s => <button key={s.id} type="button" className="guide-link" onClick={() => jump(s.id)}>{s.title}</button>)}
          </div>
          {alsoSee.length > 0 && (
            <div className="guide-side-card">
              <div className="guide-eyebrow">Also see</div>
              {alsoSee.map(p => <button key={p.key} type="button" className="guide-link" onClick={() => open(p.key)}>{p.title}</button>)}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}

// ── Entry ─────────────────────────────────────────────────────────────────────

export default function UserGuide({ onBack }) {
  const { tenant } = useTenant();
  const { user } = useAuth();
  const { multi } = useProductCopy();
  const historyOn = !!tenant?.historyMode && tenant.historyMode !== "off";
  const fiOn      = !!tenant?.fiMode && tenant.fiMode !== "off";
  const isAdmin   = ["admin", "superadmin"].includes(user?.role);
  const pages = useMemo(() => buildPages({ multi, historyOn, fiOn, isAdmin }), [multi, historyOn, fiOn, isAdmin]);
  const [pageKey, setPageKey] = useState("home");
  const page = pages.find(p => p.key === pageKey);

  useEffect(() => { window.scrollTo(0, 0); }, [pageKey]);

  return (
    <div className="guide-page">
      <Header onBack={onBack} />
      {page
        ? <DetailView page={page} pages={pages} open={setPageKey} />
        : <HomeView pages={pages} open={setPageKey} />}
    </div>
  );
}
