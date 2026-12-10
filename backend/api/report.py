from io import BytesIO

try:
    from reportlab.platypus import SimpleDocTemplate, Table, TableStyle, Paragraph, Spacer
    from reportlab.lib.pagesizes import A4
    from reportlab.lib import colors
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.lib.enums import TA_LEFT, TA_RIGHT, TA_CENTER
    from reportlab.graphics.shapes import Drawing, Rect
    REPORTLAB_AVAILABLE = True
except ImportError:
    REPORTLAB_AVAILABLE = False

from api.models import Assessment
from api.scoring import CUTOFF_SCORE, MAX_SCORE, compute_all_ratios
from api.instruments import TERM_FIELDS, instrument_line, instrument_of, report_title
from api.health import STRONG as HEALTH_STRONG, FAIR as HEALTH_FAIR, health_report
from api.repayment import repayment_check

# ── Unicode font (for ₦ and other non-Latin-1 chars) ──────────
import os as _os
import re
from xml.sax.saxutils import escape as xml_escape
from reportlab.pdfbase import pdfmetrics as _pm
from reportlab.pdfbase.ttfonts import TTFont as _TTF

def _register_unicode_font():
    candidates = [
        # Windows
        "C:/Windows/Fonts/arial.ttf",
        "C:/Windows/Fonts/calibri.ttf",
        # Linux (Render)
        "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSans-Regular.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
    ]
    for path in candidates:
        if _os.path.exists(path):
            _pm.registerFont(_TTF("UniFont", path))
            _pm.registerFont(_TTF("UniFont-Bold", path.replace("Sans.ttf","Sans-Bold.ttf").replace("Regular","Bold")))
            return True
    return False

_HAS_UNIFONT = _register_unicode_font()
_CURRENCY_FONT      = "UniFont"      if _HAS_UNIFONT else "Helvetica"
_CURRENCY_FONT_BOLD = "UniFont-Bold" if _HAS_UNIFONT else "Helvetica-Bold"

# ── Brand colors ───────────────────────────────────────────────
C_NAVY     = colors.HexColor("#1F2854")
C_EMERALD  = colors.HexColor("#01b88e")
C_AMBER    = colors.HexColor("#EF9F27")
C_BLUE     = colors.HexColor("#378ADD")
C_CREAM    = colors.HexColor("#F5F5F2")
C_BORDER   = colors.HexColor("#E8E8E8")
C_BODY     = colors.HexColor("#2C2C2C")
C_GREY     = colors.HexColor("#888888")
C_MUTED    = colors.HexColor("#9aaed4")
C_RED      = colors.HexColor("#E24B4A")
C_GRN_BG   = colors.HexColor("#EAF3DE")
C_GRN_FG   = colors.HexColor("#27500A")
C_AMB_BG   = colors.HexColor("#FFF8E1")
C_AMB_FG   = colors.HexColor("#7B4F00")
C_SGBG     = colors.HexColor("#d1fae5")
C_SGFG     = colors.HexColor("#064e3b")
C_GREY_BG  = colors.HexColor("#F1EFE8")
C_GREY_FG  = colors.HexColor("#5F5E5A")
C_RED_BG   = colors.HexColor("#FCEBEB")
C_RED_FG   = colors.HexColor("#791F1F")

# ── Layout constants ───────────────────────────────────────────
PAGE_W, PAGE_H = A4
MARGIN  = 10 * mm
CW      = PAGE_W - 2 * MARGIN   # full content width ≈ 538 pt
HALF    = CW / 2
QUAR    = CW / 4

# Scoring row col widths (must sum to CW)
_SC_NAME  = 148
_SC_VAL   = 50
_SC_BAND  = 84
_SC_SCR   = 52
_SC_BAR   = CW - _SC_NAME - _SC_VAL - _SC_BAND - _SC_SCR

# Verdict bar col widths
_VD_L   = 115
_VD_R   = 135
_VD_M   = CW - _VD_L - _VD_R

DIMS = [
    ("Liquidity Ratios",     "Liquidity"),
    ("Profitability Ratios", "Profitability"),
    ("Return Ratios",        "Returns"),
    ("Leverage Ratios",      "Leverage"),
    ("Coverage Ratios",      "Coverage"),
    ("Distress Indicator",   "Bankruptcy"),
]


# ── Number helpers ─────────────────────────────────────────────
def _n(v):
    try:    return float(v) if v is not None else 0.0
    except: return 0.0

def _fmt_bn(val):
    try:
        amount = f"{float(val)/1_000_000:.1f}bn"
        return f"\u20a6{amount}" if _HAS_UNIFONT else f"NGN {amount}"
    except:
        return "N/A"

# ── Style factory ──────────────────────────────────────────────
def _ST():
    def ps(name, **kw):
        base = dict(fontName=_CURRENCY_FONT, fontSize=8, leading=10,
                    textColor=C_NAVY, spaceBefore=0, spaceAfter=0)
        base.update(kw)
        return ParagraphStyle(name, **base)
    return {
        "eyebrow"  : ps("eyebrow",  fontSize=7,  textColor=C_EMERALD, fontName="Helvetica-Bold", leading=9),
        "hd_name"  : ps("hd_name",  fontSize=15, textColor=colors.white, fontName="Helvetica-Bold", leading=18),
        "hd_sub"   : ps("hd_sub",   fontSize=7,  textColor=C_MUTED, leading=9),
        "hd_verd"  : ps("hd_verd",  fontSize=17, textColor=colors.HexColor("#6ee7b7"),
                         fontName="Helvetica-Bold", leading=20, alignment=TA_RIGHT),
        "hd_score" : ps("hd_score", fontSize=7,  textColor=C_MUTED, leading=9, alignment=TA_RIGHT),
        "met_lbl"  : ps("met_lbl",  fontSize=7,  textColor=C_GREY, leading=9),
        "met_val"  : ps("met_val",  fontSize=13, textColor=C_NAVY, fontName=_CURRENCY_FONT, leading=16),
        "sec_hdr"  : ps("sec_hdr",  fontSize=9,  textColor=colors.white, fontName="Helvetica-Bold", leading=11),
        "cp_lbl"   : ps("cp_lbl",   fontSize=7,  textColor=C_GREY, leading=9),
        "cp_val"   : ps("cp_val",   fontSize=9,  textColor=C_NAVY, fontName=_CURRENCY_FONT_BOLD, leading=11),
        "tile_lbl" : ps("tile_lbl", fontSize=7,  textColor=C_GREY, fontName="Helvetica-Bold", leading=9),
        "tile_body": ps("tile_body",fontSize=8,  textColor=C_BODY, leading=11),
        "sw_hdr_g" : ps("sw_hdr_g", fontSize=7,  textColor=C_GRN_FG, fontName="Helvetica-Bold", leading=9),
        "sw_hdr_r" : ps("sw_hdr_r", fontSize=7,  textColor=C_RED_FG, fontName="Helvetica-Bold", leading=9),
        "sw_body"  : ps("sw_body",  fontSize=8,  textColor=C_BODY, leading=11),
        "sw_tck_g" : ps("sw_tck_g", fontSize=9,  textColor=C_EMERALD, fontName="Helvetica-Bold", leading=11),
        "sw_tck_r" : ps("sw_tck_r", fontSize=9,  textColor=C_RED, fontName="Helvetica-Bold", leading=11),
        "dim_name" : ps("dim_name", fontSize=7,  textColor=C_GREY, fontName="Helvetica-Bold", leading=9),
        "dim_tot"  : ps("dim_tot",  fontSize=9,  textColor=C_NAVY, fontName="Helvetica-Bold", leading=11, alignment=TA_RIGHT),
        "r_name"   : ps("r_name",   fontSize=8,  textColor=C_NAVY, leading=10),
        "r_val"    : ps("r_val",    fontSize=8,  textColor=C_GREY, leading=10),
        "vd_lbl"   : ps("vd_lbl",   fontSize=7,  textColor=C_GREY, fontName="Helvetica-Bold", leading=9),
        "vd_score" : ps("vd_score", fontSize=16, textColor=C_EMERALD, fontName="Helvetica-Bold", leading=19),
        "vd_thr"   : ps("vd_thr",   fontSize=7,  textColor=C_GREY, leading=9),
        "vd_sub"   : ps("vd_sub",   fontSize=7,  textColor=C_GREY, leading=9, alignment=TA_RIGHT),
        "rec_lbl"  : ps("rec_lbl",  fontSize=7,  textColor=C_EMERALD, fontName="Helvetica-Bold", leading=9),
        "rec_body" : ps("rec_body", fontSize=8,  textColor=C_BODY, leading=12),
        "footer"   : ps("footer",   fontSize=7,  textColor=colors.HexColor("#aaaaaa"),
                         alignment=TA_CENTER, leading=9),
    }


# ── Drawing helpers ────────────────────────────────────────────
def _bar(width, pct, bar_color, height=5):
    pct = max(0.0, min(100.0, float(pct)))
    d   = Drawing(width, height)
    d.add(Rect(0, 0, width, height, fillColor=C_BORDER, strokeColor=None))
    if pct > 0:
        d.add(Rect(0, 0, width * pct / 100, height, fillColor=bar_color, strokeColor=None))
    return d

def _accent(hex_color, w=22, h=3):
    d = Drawing(w, h)
    d.add(Rect(0, 0, w, h, fillColor=colors.HexColor(hex_color), strokeColor=None))
    return d

def _bar_color(sc, mx):
    if sc == mx: return C_EMERALD
    if sc <= 0:  return C_RED
    return C_AMBER

def _score_fg(sc, mx):
    if sc == mx: return C_GRN_FG
    if sc <= 0:  return C_RED_FG
    return C_AMB_FG

def _band_colors(sc, mx):
    if sc == mx: return C_GRN_BG, C_GRN_FG
    if sc <= 0:  return C_RED_BG, C_RED_FG
    return C_SGBG, C_SGFG

def _badge_colors(rating):
    r = (rating or "").lower()
    if r in ("strong", "low"):    return C_GRN_BG, C_GRN_FG
    if r in ("moderate", "high"): return C_AMB_BG, C_AMB_FG
    return C_GREY_BG, C_GREY_FG

def _badge(text, bg, fg):
    p = ParagraphStyle("bdg", fontName="Helvetica-Bold", fontSize=7,
                       textColor=fg, leading=9, alignment=TA_CENTER)
    t = Table([[Paragraph(text or "\u2014", p)]])
    t.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,-1), bg),
        ("LEFTPADDING",   (0,0), (-1,-1), 5),
        ("RIGHTPADDING",  (0,0), (-1,-1), 5),
        ("TOPPADDING",    (0,0), (-1,-1), 2),
        ("BOTTOMPADDING", (0,0), (-1,-1), 2),
    ]))
    return t


# ── Reusable block builders ────────────────────────────────────
def _sec_hdr(title, ST):
    t = Table([[Paragraph(title, ST["sec_hdr"])]], colWidths=[CW])
    t.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,-1), C_NAVY),
        ("LEFTPADDING",   (0,0), (-1,-1), 12),
        ("TOPPADDING",    (0,0), (-1,-1), 7),
        ("BOTTOMPADDING", (0,0), (-1,-1), 7),
    ]))
    return t

def _cp_cell(label, value, ST):
    return [Paragraph(label, ST["cp_lbl"]),
            Spacer(1, 2),
            Paragraph(value or "\u2014", ST["cp_val"])]

def _tile(label, accent_hex, badge_text, badge_bg, badge_fg, body, ST):
    inner_w = HALF - 20
    badge_w = 78
    label_w = inner_w - badge_w
    lr = Table(
        [[Paragraph(label, ST["tile_lbl"]), _badge(badge_text, badge_bg, badge_fg)]],
        colWidths=[label_w, badge_w],
    )
    lr.setStyle(TableStyle([
        ("LEFTPADDING",   (0,0), (-1,-1), 0),
        ("RIGHTPADDING",  (0,0), (-1,-1), 0),
        ("TOPPADDING",    (0,0), (-1,-1), 0),
        ("BOTTOMPADDING", (0,0), (-1,-1), 0),
        ("VALIGN",        (0,0), (-1,-1), "MIDDLE"),
    ]))
    return [_accent(accent_hex), Spacer(1, 5), lr, Spacer(1, 5),
            Paragraph(body or "", ST["tile_body"])]

def _sw_item(text, tick_style, ST):
    inner_w = HALF - 20
    t = Table([[Paragraph(tick_style[0], ST[tick_style[1]]),
                Paragraph(text, ST["sw_body"])]],
              colWidths=[14, inner_w - 14])
    t.setStyle(TableStyle([
        ("LEFTPADDING",   (0,0), (-1,-1), 0),
        ("RIGHTPADDING",  (0,0), (-1,-1), 0),
        ("TOPPADDING",    (0,0), (-1,-1), 0),
        ("BOTTOMPADDING", (0,0), (-1,-1), 4),
        ("VALIGN",        (0,0), (-1,-1), "TOP"),
    ]))
    return t


# ── Issuer history (api/history.py) ────────────────────────────
_DIR_TXT = {"improving": ("\u2191 Improving", C_GRN_FG), "weakening": ("\u2193 Weakening", C_RED_FG),
            "stable": ("\u2192 Stable", C_GREY_FG), "n/a": ("n/a", C_GREY_FG)}


def _history_ok(h) -> bool:
    return bool(h) and h.get("status") == "ok" and h.get("yearsAvailable", 0) >= 2


def _history_span(h) -> str:
    years = h.get("years") or []
    return f"{years[0]['label']}\u2013{years[-1]['label']}" if years else ""


def _history_tiles(h, n):
    """The two extra scorecard tiles, or [] when there is no usable history."""
    if not _history_ok(h):
        return []
    overall = h.get("overall") or "Stable"
    o_bg, o_fg = ((C_RED_BG, C_RED_FG) if overall == "Weakening" else
                  (C_GRN_BG, C_GRN_FG) if overall == "Improving" else (C_GREY_BG, C_GREY_FG))
    body = n.get("historicalReview") or "; ".join(
        f"{d['label']} {d['from']} to {d['to']} ({d['direction']})" for d in h.get("direction", [])) + "."
    body += (f" Indicative history adjustment {h['adjustment']:+.1f} points, not applied to the score "
             f"({h['confidence']} confidence).")

    w = h.get("interim") or {}
    if w.get("status") == "ok":
        trig = [c for c in w["checks"] if c["triggered"]]
        badge = f"{w['triggered']} of {w['available']} triggered"
        i_bg, i_fg = (C_AMB_BG, C_AMB_FG) if trig else (C_GRN_BG, C_GRN_FG)
        ibody = (f"{w['current']} against {w['prior']} (unaudited): "
                 + ("; ".join(f"{c['label']} {c['prior']} to {c['current']}" for c in trig) if trig
                    else "no early-warning check triggered")
                 + ". The score is not changed.")
        if h.get("analystComment"):
            ibody += f" Analyst comment: {h['analystComment']}"
    else:
        badge, i_bg, i_fg = "None", C_GREY_BG, C_GREY_FG
        ibody = w.get("message") or "No half-year interim report was provided."
    return [
        ("HISTORICAL PERFORMANCE", "#1F2854", overall, o_bg, o_fg, body),
        ("INTERIM EARLY WARNING", "#1F2854", badge, i_bg, i_fg, ibody),
    ]


def _history_section(h, ST):
    if not _history_ok(h):
        return []
    E = [_sec_hdr("HISTORICAL PERFORMANCE", ST), Spacer(1, 4)]
    years = h["years"]
    w = h.get("interim") or {}
    has_interim = w.get("status") == "ok"
    sub = ParagraphStyle("hsub", fontName=_CURRENCY_FONT, fontSize=7, textColor=C_GREY, leading=9)
    E.append(Paragraph(
        f"{_history_span(h)} audited" + (f" \u00b7 {w['prior']} and {w['current']} unaudited" if has_interim else "")
        + f" \u00b7 ratios, not naira growth \u00b7 confidence: {h['confidence'].title()}", sub))
    E.append(Spacer(1, 4))

    hd  = ParagraphStyle("hhd", fontName="Helvetica-Bold", fontSize=7, textColor=C_GREY, leading=9, alignment=TA_RIGHT)
    hdl = ParagraphStyle("hhdl", parent=hd, alignment=TA_LEFT)
    cel = ParagraphStyle("hcel", fontName=_CURRENCY_FONT, fontSize=8, textColor=C_BODY, leading=10, alignment=TA_RIGHT)
    nam = ParagraphStyle("hnam", fontName=_CURRENCY_FONT, fontSize=8, textColor=C_NAVY, leading=10)

    rows = [[Paragraph("RATIO", hdl), *[Paragraph(y["label"], hd) for y in years], Paragraph("TREND", hdl)]]
    if has_interim:
        rows[0] += [Paragraph(w["prior"], hd), Paragraph(w["current"], hd)]
    direction = {d["id"]: d for d in h.get("direction", [])}
    interim_by = {"net_income_margin": "margin", "interest_coverage": "cover", "quick_ratio": "acid"}
    checks = {c["id"]: c for c in (w.get("checks") or [])}
    for rid, label in (("net_income_margin", "Net Income Margin"), ("interest_coverage", "Interest Coverage"),
                       ("debt_to_ebitda", "Net Debt / EBITDA"), ("quick_ratio", "Acid-Test Ratio"),
                       ("dscr", "Debt Service Coverage *"), ("altman_z", "Altman Z'-Score *")):
        txt, fg = _DIR_TXT.get((direction.get(rid) or {}).get("direction"), ("", C_GREY_FG))
        row = [Paragraph(label, nam), *[Paragraph(y["ratios"][rid]["display"], cel) for y in years],
               Paragraph(txt, ParagraphStyle("htr", fontName="Helvetica-Bold", fontSize=7, textColor=fg, leading=10))]
        if has_interim:
            c = checks.get(interim_by.get(rid))
            if c:
                flag = ParagraphStyle("hfl", parent=cel, textColor=C_AMB_FG if c["triggered"] else C_BODY,
                                      fontName=_CURRENCY_FONT_BOLD if c["triggered"] else _CURRENCY_FONT)
                row += [Paragraph(c["prior"], cel), Paragraph(c["current"] + (" !" if c["triggered"] else ""), flag)]
            else:
                row += [Paragraph("\u2014", cel), Paragraph("\u2014", cel)]
        rows.append(row)

    name_w, trend_w = 120, 70
    rest = CW - name_w - trend_w
    n_num = len(years) + (2 if has_interim else 0)
    widths = [name_w, *[rest / n_num] * len(years), trend_w] + ([rest / n_num] * 2 if has_interim else [])
    t = Table(rows, colWidths=widths)
    style = [
        ("LINEBELOW",     (0,0), (-1,0),  0.75, C_NAVY),
        ("LINEBELOW",     (0,1), (-1,-1), 0.5, C_BORDER),
        ("TOPPADDING",    (0,0), (-1,-1), 4),
        ("BOTTOMPADDING", (0,0), (-1,-1), 4),
        ("LEFTPADDING",   (0,0), (-1,-1), 6),
        ("RIGHTPADDING",  (0,0), (-1,-1), 6),
        ("VALIGN",        (0,0), (-1,-1), "MIDDLE"),
    ]
    if has_interim:
        style.append(("BACKGROUND", (len(years) + 2, 0), (-1, -1), C_AMB_BG))
    t.setStyle(TableStyle(style))
    E.append(t)
    E.append(Spacer(1, 3))
    E.append(Paragraph("* Shown for context, not part of the trend. Weakening or improving = a change of more than 10% "
                       "from the oldest to the latest year. ! = interim early-warning check triggered. "
                       "Half-years are never annualised.", sub))
    E.append(Spacer(1, 6))

    comp = h["components"]
    flags = "; ".join(f["label"] for f in h.get("redFlags", [])) or "none"
    adj_lines = [
        f"A. Direction: <b>{comp['direction']:+.1f}</b>",
        f"B. Stability: <b>{comp['stability']:+.1f}</b> \u2014 {h['stability']['detail']}",
        f"C. Red flags: <b>{comp['redFlags']:+.1f}</b> \u2014 {flags}",
        f"Subtotal {h['subtotal']:+.1f} \u00d7 confidence {h['factor']:.1f} = <b>{h['adjustment']:+.1f} points</b> "
        "(indicative; not applied to the score while the model is validated)",
    ]
    notes = []
    for note in h.get("notes", []):
        if note["type"] == "restatement":
            diffs = ", ".join(f"{d['field']} {d['pct']:+.1f}%" for d in note["differences"])
            notes.append(f"{note['period']} figures differ between documents ({diffs}); the newer audited figures are used.")
        elif note.get("message"):
            notes.append(note["message"])
    for y in years:
        if y.get("oneOff"):
            notes.append(f"{y['label']}: {_fmt_bn(y['oneOff'].get('amount'))} excluded from the trend as a one-off "
                         f"({y['oneOff'].get('reason') or 'no reason given'}).")
    sources = ", ".join(f"{y['label']} {_SOURCE_TXT.get(y.get('source'), y.get('source') or '')}" for y in years)
    notes.append(f"Sources: {sources}.")
    notes += h.get("confidenceReasons", [])

    body = ParagraphStyle("hbody", fontName=_CURRENCY_FONT, fontSize=7.5, textColor=C_BODY, leading=10)
    lbl = ParagraphStyle("hlbl", fontName="Helvetica-Bold", fontSize=7, textColor=C_GREY, leading=9)
    box = Table([[
        [Paragraph("HISTORY ADJUSTMENT", lbl), Spacer(1, 3), *[Paragraph(x, body) for x in adj_lines]],
        [Paragraph("NOTES ON THE DATA", lbl), Spacer(1, 3), *[Paragraph(x, body) for x in notes]],
    ]], colWidths=[HALF, HALF])
    box.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,-1), C_CREAM),
        ("LINEAFTER",     (0,0), (0,-1),  0.5, C_BORDER),
        ("LEFTPADDING",   (0,0), (-1,-1), 10),
        ("RIGHTPADDING",  (0,0), (-1,-1), 10),
        ("TOPPADDING",    (0,0), (-1,-1), 8),
        ("BOTTOMPADDING", (0,0), (-1,-1), 8),
        ("VALIGN",        (0,0), (-1,-1), "TOP"),
    ]))
    E.append(box)
    E.append(Spacer(1, 8))
    return E


def _cp_terms_section(cp, ST):
    E = [_sec_hdr("COMMERCIAL PAPER TERMS", ST)]
    cp_tbl = Table([
        [_cp_cell("Programme Size (\u20a6)", cp.get("programmeSize"),  ST),
         _cp_cell("Target Size (\u20a6)",    cp.get("targetSize"),     ST),
         _cp_cell("Discount Rate A",   cp.get("discountRateA"),  ST),
         _cp_cell("Discount Rate B",   cp.get("discountRateB"),  ST)],
        [_cp_cell("Offer Opens",       cp.get("offerOpen"),      ST),
         _cp_cell("Offer Closes",      cp.get("offerClose"),     ST),
         _cp_cell("Min. Subscription (\u20a6)", cp.get("minSubscription"),ST),
         _cp_cell("Taxation",          cp.get("taxation"),       ST)],
        [_cp_cell("Use of Proceeds",   cp.get("useOfProceeds"),  ST),
         "", _cp_cell("Instrument Type", "Senior Unsecured Commercial Paper", ST), ""],
    ], colWidths=[QUAR] * 4)
    cp_tbl.setStyle(TableStyle([
        ("SPAN",          (0,2), (1,2)),
        ("SPAN",          (2,2), (3,2)),
        ("LEFTPADDING",   (0,0), (-1,-1), 10),
        ("RIGHTPADDING",  (0,0), (-1,-1), 6),
        ("TOPPADDING",    (0,0), (-1,-1), 7),
        ("BOTTOMPADDING", (0,0), (-1,-1), 7),
        ("LINEAFTER",     (0,0), (2,-1),  0.5, C_BORDER),
        ("LINEBELOW",     (0,0), (-1,1),  0.5, C_BORDER),
        ("LINEBELOW",     (0,2), (-1,2),  0.5, C_BORDER),
        ("VALIGN",        (0,0), (-1,-1), "TOP"),
    ]))
    E.append(cp_tbl)
    return E


def _terms_section(instr, terms, ST):
    """Bond or loan terms in a 4-column grid; a general review has no instrument section."""
    fields = [(label, terms.get(key)) for key, label in TERM_FIELDS.get(instr, ())]
    if not fields:
        return []
    title = {"bond": "BOND / NOTE TERMS", "loan": "LOAN / FACILITY TERMS"}[instr]
    E = [_sec_hdr(title, ST)]
    filled = [(lbl, v) for lbl, v in fields if v]
    if not filled:
        E.append(Paragraph("No terms were entered for this assessment.", ST["r_val"]))
        E.append(Spacer(1, 6))
        return E
    rows = []
    for i in range(0, len(filled), 4):
        chunk = filled[i:i + 4]
        rows.append([_cp_cell(lbl, v, ST) for lbl, v in chunk] + [""] * (4 - len(chunk)))
    t = Table(rows, colWidths=[QUAR] * 4)
    t.setStyle(TableStyle([
        ("LEFTPADDING",   (0,0), (-1,-1), 10),
        ("RIGHTPADDING",  (0,0), (-1,-1), 6),
        ("TOPPADDING",    (0,0), (-1,-1), 7),
        ("BOTTOMPADDING", (0,0), (-1,-1), 7),
        ("LINEBELOW",     (0,0), (-1,-1), 0.5, C_BORDER),
        ("VALIGN",        (0,0), (-1,-1), "TOP"),
    ]))
    E.append(t)
    return E


# ── Financial-institution ratios (api/fi.py, D050) ────────────
def _fi_ok(fi) -> bool:
    return bool(fi) and fi.get("status") == "ok" and bool(fi.get("ratios"))


def _fi_pct(v):
    return "\u2014" if v is None else f"{v:.1f}%"


def _fi_section(fi, ST):
    """Indicative FI ratios with peer medians where verified ones exist. Never part of the score."""
    if not _fi_ok(fi):
        return []
    ratios = fi["ratios"]
    has_peer = any(r.get("peer") for r in ratios)
    E = [_sec_hdr("FINANCIAL INSTITUTION RATIOS", ST), Spacer(1, 4)]
    sub = ParagraphStyle("fsub", fontName=_CURRENCY_FONT, fontSize=7, textColor=C_GREY, leading=9)
    E.append(Paragraph("Indicative: shown for context and not part of the score. "
                       "Financial issuers do not split current and non-current items, so these ratios read "
                       "liquidity, asset quality and capital the way a lender's statements present them.", sub))
    E.append(Spacer(1, 4))

    hd  = ParagraphStyle("fhd", fontName="Helvetica-Bold", fontSize=7, textColor=C_GREY, leading=9, alignment=TA_RIGHT)
    hdl = ParagraphStyle("fhdl", parent=hd, alignment=TA_LEFT)
    cel = ParagraphStyle("fcel", fontName=_CURRENCY_FONT, fontSize=8, textColor=C_BODY, leading=10, alignment=TA_RIGHT)
    nam = ParagraphStyle("fnam", fontName=_CURRENCY_FONT, fontSize=8, textColor=C_NAVY, leading=10)
    frm = ParagraphStyle("ffrm", fontName=_CURRENCY_FONT, fontSize=6.5, textColor=C_GREY, leading=8)

    head = [Paragraph("RATIO", hdl), Paragraph("ISSUER", hd)]
    if has_peer:
        head += [Paragraph("PEER MEDIAN", hd), Paragraph("PEER RANGE (25\u201375%)", hd), Paragraph("PEERS", hd)]
    rows = [head]
    for r in ratios:
        row = [[Paragraph(r["name"], nam), Paragraph(r["formula"], frm)], Paragraph(r["display"], cel)]
        if has_peer:
            p = r.get("peer")
            row += ([Paragraph(_fi_pct(p["median"]), cel),
                     Paragraph(f"{_fi_pct(p.get('p25'))} \u2013 {_fi_pct(p.get('p75'))}", cel),
                     Paragraph(str(p["n"]), cel)] if p else
                    [Paragraph("\u2014", cel), Paragraph("\u2014", cel), Paragraph("\u2014", cel)])
        rows.append(row)
    widths = [CW * 0.46, CW * 0.12] + ([CW * 0.13, CW * 0.19, CW * 0.10] if has_peer else [])
    if not has_peer:
        widths[0] = CW - widths[1]
    t = Table(rows, colWidths=widths)
    t.setStyle(TableStyle([
        ("LINEBELOW",     (0,0), (-1,0),  0.75, C_NAVY),
        ("LINEBELOW",     (0,1), (-1,-1), 0.5, C_BORDER),
        ("TOPPADDING",    (0,0), (-1,-1), 3),
        ("BOTTOMPADDING", (0,0), (-1,-1), 3),
        ("LEFTPADDING",   (0,0), (-1,-1), 6),
        ("RIGHTPADDING",  (0,0), (-1,-1), 6),
        ("VALIGN",        (0,0), (-1,-1), "MIDDLE"),
    ]))
    E.append(t)
    E.append(Spacer(1, 3))
    notes = [f"{r['name']}: {r['note']}." for r in ratios if r.get("note")]
    if has_peer:
        groups = sorted({(r["peer"]["peerGroup"], r["peer"]["fiscalYear"]) for r in ratios if r.get("peer")})
        notes.append("Peer group: " + "; ".join(f"{g}, FY{y}" for g, y in groups)
                     + ". Peers report their own definitions (for example NPL or Stage 3, group or bank, with or "
                       "without regulatory risk reserves), so read the comparison as a guide. A median is shown only "
                       "when at least 5 peers report the ratio.")
    else:
        notes.append("No verified peer medians are available for this sector yet.")
    for x in notes:
        E.append(Paragraph(x, sub))
    E.append(Spacer(1, 8))
    return E


# ── Repayment check for a loan (api/repayment.py, D053) ───────
def _x(v):
    return "N/M" if v is None else f"{v:.2f}x"


def _repayment_section(check, ST):
    if not check:
        return []
    E = [_sec_hdr("REPAYMENT CHECK", ST), Spacer(1, 4)]
    sub = ParagraphStyle("rsub", fontName=_CURRENCY_FONT, fontSize=7, textColor=C_GREY, leading=9)
    if check.get("status") != "ok":
        E += [Paragraph(check.get("message", "Not enough facility terms to run the check."), ST["r_val"]), Spacer(1, 6)]
        return E
    fy = check["firstYear"]
    cur = "\u20a6" if _HAS_UNIFONT else "NGN "
    E.append(Paragraph(
        f"Overall: <b>{check['overall']}</b>. The facility's payments in its first 12 months "
        f"({cur}{fy['total'] * 1000:,.0f}: principal {cur}{fy['principal'] * 1000:,.0f}, interest "
        f"{cur}{fy['interest'] * 1000:,.0f}) are added to the debt service the company already carries.", ST["rec_body"]))
    E.append(Spacer(1, 4))
    hd  = ParagraphStyle("rhd", fontName="Helvetica-Bold", fontSize=7, textColor=C_GREY, leading=9, alignment=TA_RIGHT)
    hdl = ParagraphStyle("rhdl", parent=hd, alignment=TA_LEFT)
    cel = ParagraphStyle("rcel", fontName=_CURRENCY_FONT, fontSize=8, textColor=C_BODY, leading=10, alignment=TA_RIGHT)
    nam = ParagraphStyle("rnam", fontName=_CURRENCY_FONT, fontSize=8, textColor=C_NAVY, leading=10)
    rows = [[Paragraph("MEASURE", hdl), Paragraph("TODAY", hd), Paragraph("WITH FACILITY", hd),
             Paragraph("GUIDE", hd), Paragraph("READING", hd)]]
    for m in check["measures"]:
        fmt = (lambda v: f"{cur}{v * 1000:,.0f}") if m["unit"] == "amount" else _x
        rd = m.get("reading") or ""
        colour = "#1E7E34" if rd == "Within guide" else "#B45309" if rd == "Near guide" else "#B91C1C"
        rows.append([Paragraph(m["label"].replace(" (N'000)", ""), nam), Paragraph(fmt(m["today"]), cel),
                     Paragraph(f"<b>{fmt(m['withFacility'])}</b>", cel), Paragraph(m.get("guide") or "", cel),
                     Paragraph(f'<font color="{colour}"><b>{rd}</b></font>' if rd else "", cel)])
    t = Table(rows, colWidths=[CW * 0.40, CW * 0.15, CW * 0.17, CW * 0.12, CW * 0.16])
    t.setStyle(TableStyle([
        ("LINEBELOW",     (0,0), (-1,0),  0.75, C_NAVY),
        ("LINEBELOW",     (0,1), (-1,-1), 0.5, C_BORDER),
        ("TOPPADDING",    (0,0), (-1,-1), 3),
        ("BOTTOMPADDING", (0,0), (-1,-1), 3),
        ("LEFTPADDING",   (0,0), (-1,-1), 6),
        ("RIGHTPADDING",  (0,0), (-1,-1), 6),
        ("VALIGN",        (0,0), (-1,-1), "MIDDLE"),
    ]))
    E += [t, Spacer(1, 3)]
    warn = ParagraphStyle("rwarn", parent=sub, fontSize=7.5, leading=10, textColor=colors.HexColor("#92400E"),
                          backColor=colors.HexColor("#FEF6E7"), borderPadding=4, spaceBefore=4, spaceAfter=6)
    for x in check.get("notes") or []:
        x = re.sub(r"\bN(?=\d)", cur, x)
        E.append(Paragraph(f"<b>{x}</b>" if x.startswith("Check the interest") else x,
                           warn if x.startswith("Check the interest") else sub))
    E.append(Paragraph("Debt service is the year's finance cost plus short-term debt, as in the DSCR. "
                       "Guides are the full-marks benchmarks of the scoring model.", sub))
    E.append(Spacer(1, 8))
    return E


_SOURCE_TXT = {"current": "from the scored statement", "upload": "from an uploaded statement",
               "comparative": "from a comparative column", "stored": "from stored issuer history"}


# ── Main element builder ───────────────────────────────────────
def _build_elements(assessment: Assessment):
    ST     = _ST()
    f      = assessment.figures   or {}
    n      = assessment.narrative or {}
    cp     = f.get("cpTerms")    or {}
    instr  = instrument_of(f)                 # D052: cp unless the tenant has instruments on
    terms  = f.get("terms")      or {}
    ratios = assessment.ratios   or []
    hist   = getattr(assessment, "history", None)
    fi     = getattr(assessment, "fi", None)

    # Header metrics come from the saved ratios. Assessments saved before a ratio
    # existed fall back to the engine on the saved figures, never to a local formula.
    saved_by_id  = {r.get("id"): r for r in ratios}
    engine_by_id = None
    def metric(ratio_id):
        nonlocal engine_by_id
        r = saved_by_id.get(ratio_id)
        if r is None:
            if engine_by_id is None:
                engine_by_id = {e["id"]: e for e in compute_all_ratios(f)["ratios"]}
            r = engine_by_id.get(ratio_id, {})
        return r.get("display_value") or "N/A"

    revenue         = _fmt_bn(f.get("revenue"))
    net_margin      = metric("net_income_margin")
    net_debt_ebitda = metric("debt_to_ebitda")
    icr             = metric("interest_coverage")
    current_ratio   = metric("current_ratio")

    score      = assessment.total_score or 0
    max_score  = assessment.max_score   or MAX_SCORE
    cutoff     = CUTOFF_SCORE
    score_pct  = round(score / max_score * 100) if max_score else 0
    eligible   = assessment.eligible
    margin_pts = abs(score - cutoff)
    verdict    = "MEETS THRESHOLD" if eligible else "BELOW THRESHOLD"
    vd_color   = C_EMERALD  if eligible else C_RED
    vd_margin  = "Meets"    if eligible else "Below"
    health     = health_report(ratios) if instr == "review" else None   # D053: no pass or fail
    repayment  = repayment_check(f) if instr == "loan" else None
    if health:
        score_pct = health["pct"]
        verdict   = f"HEALTH: {health['rating'].upper()}"
        vd_color  = {"Strong": C_EMERALD, "Fair": colors.HexColor("#B45309")}.get(health["rating"], C_RED)
    hd_score_line = (f"Health score {score_pct}% &nbsp;&middot;&nbsp; {score} / {max_score} pts" if health else
                     f"{score} / {max_score} pts &nbsp;&middot;&nbsp; {score_pct}% &nbsp;&middot;&nbsp; Threshold: 60%")
    hd_verd_colour = None
    if health:
        hd_verd_colour = {"Strong": "#6ee7b7", "Fair": "#FCD34D"}.get(health["rating"], "#FCA5A5")
    if repayment and repayment.get("status") == "ok":
        # The repayment check leads a loan; the score is indicative (D053)
        verdict        = f"REPAYMENT: {repayment['overall'].upper()}"
        hd_verd_colour = {"Comfortable": "#6ee7b7", "Tight": "#FCD34D"}.get(repayment["overall"], "#FCA5A5")
        hd_score_line  = (f"Indicative score {score} / {max_score} pts &nbsp;&middot;&nbsp; {score_pct}%"
                          f" &nbsp;&middot;&nbsp; Threshold: 60%")

    try:
        review_date = f.get("reviewDate") or assessment.created_at.strftime("%d %b %Y")
    except Exception:
        review_date = "\u2014"

    eq = n.get("financialStanding", "Fair")
    lq = n.get("cashFlowRating",    "Moderate")
    cs = n.get("creditRiskLevel",   "Moderate")
    fr = n.get("futureRiskLevel",   "Moderate")

    # Altman Z body
    altman = next((r for r in ratios if r.get("id") == "altman_z"), None)
    if altman:
        z_sc   = altman.get("score", 0)
        z_mx   = altman.get("max_score", 10)
        zone   = (f"safe zone ({altman.get('band')})" if z_sc == z_mx
                  else f"distress zone ({altman.get('band')})" if z_sc <= 0
                  else f"grey zone ({altman.get('band')})")
        distress = (f"{altman.get('name', 'Altman Z-Score')} of {altman.get('display_value','N/A')} places the company "
                    f"in the {zone}, earning {z_sc} out of {z_mx} points. Ongoing monitoring "
                    f"is warranted throughout the tenor of the instrument.")
    else:
        distress = n.get("futureRisksReview", "")

    # Prefer AI-generated explanatory strengths/weaknesses; fall back to mechanical
    strengths  = list(n.get("strengths")  or [])
    weaknesses = list(n.get("weaknesses") or [])
    if not strengths or not weaknesses:
        for r in ratios:
            if r.get("display_only"):
                continue
            sc = r.get("score", 0); mx = r.get("max_score", 0)
            nm = r.get("name","");   dv = r.get("display_value",""); bd = r.get("band","")
            if sc == mx and mx > 0 and len(strengths) < 4:
                strengths.append(f"{nm} of {dv} ({bd}) earns the maximum {sc} out of {mx} points.")
            elif sc <= 0 and len(weaknesses) < 4:
                weaknesses.append(f"{nm} of {dv} ({bd}) scores {sc} out of {mx}, dragging the total score.")
    if not strengths and n.get("financialStandingReview"):
        strengths.append(n["financialStandingReview"].split(".")[0] + ".")
    if not weaknesses and n.get("futureRisksReview"):
        weaknesses.append(n["futureRisksReview"].split(".")[0] + ".")

    E = []  # elements list

    # ── 1. HEADER ─────────────────────────────────────────────
    hdr = Table([[
        [Paragraph(report_title(instr), ST["eyebrow"]),
         Spacer(1, 4),
         Paragraph(assessment.client_name or "Client", ST["hd_name"]),
         Spacer(1, 3),
         Paragraph(f"Review date: {review_date} &nbsp;|&nbsp; "
                   f"Rating: {assessment.credit_rating or 'N/A'} &nbsp;|&nbsp; "
                   f"{instrument_line(instr, terms)}", ST["hd_sub"])],
        [Paragraph(verdict, ParagraphStyle("hdv2", parent=ST["hd_verd"], textColor=colors.HexColor(hd_verd_colour))
                   if hd_verd_colour else ST["hd_verd"]),
         Spacer(1, 4),
         Paragraph(hd_score_line, ST["hd_score"]),
         *([Spacer(1, 3), Paragraph(
             f"{hist['yearsAvailable']}-year history: {hist['overall']}",
             ST["hd_score"])] if _history_ok(hist) else [])],
    ]], colWidths=[CW * 0.68, CW * 0.32])
    hdr.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,-1), C_NAVY),
        ("LEFTPADDING",   (0,0), (-1,-1), 16),
        ("RIGHTPADDING",  (0,0), (-1,-1), 16),
        ("TOPPADDING",    (0,0), (-1,-1), 14),
        ("BOTTOMPADDING", (0,0), (-1,-1), 14),
        ("VALIGN",        (0,0), (-1,-1), "TOP"),
    ]))
    E.append(hdr)

    # ── 2. METRICS STRIP ──────────────────────────────────────
    def mcell(lbl, val):
        return [Paragraph(lbl, ST["met_lbl"]), Spacer(1, 2), Paragraph(val, ST["met_val"])]

    metrics = Table([[mcell("REVENUE", revenue), mcell("NET MARGIN", net_margin),
                      mcell("NET DEBT / EBITDA", net_debt_ebitda), mcell("INTEREST COVER", icr),
                      mcell("CURRENT RATIO", current_ratio)]],
                    colWidths=[CW / 5] * 5)
    metrics.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,-1), C_CREAM),
        ("LEFTPADDING",   (0,0), (-1,-1), 12),
        ("RIGHTPADDING",  (0,0), (-1,-1), 6),
        ("TOPPADDING",    (0,0), (-1,-1), 8),
        ("BOTTOMPADDING", (0,0), (-1,-1), 8),
        ("LINEAFTER",     (0,0), (3, 0),  0.5, C_BORDER),
        ("LINEBELOW",     (0,0), (-1,-1), 0.5, C_BORDER),
        ("VALIGN",        (0,0), (-1,-1), "TOP"),
    ]))
    E.append(metrics)

    # ── 3. CP TERMS (other instruments: their own terms, D052) ─
    if instr != "cp":
        E += _terms_section(instr, terms, ST)
        E += _repayment_section(repayment, ST)
    else:
        E += _cp_terms_section(cp, ST)

    # ── 4. CREDIT RISK SCORECARD ──────────────────────────────
    E.append(_sec_hdr("CREDIT RISK SCORECARD", ST))
    tiles = [
        ("EARNINGS QUALITY",            "#01b88e", eq,  *_badge_colors(eq),  n.get("financialStandingReview","")),
        ("LIQUIDITY &amp; DEBT SERVICE","#EF9F27", lq,  *_badge_colors(lq),  n.get("cashFlowReview","")),
        ("CAPITAL STRUCTURE",           "#378ADD", cs,  *_badge_colors(cs),  n.get("creditRiskReview","")),
        ("RATING CONTEXT",              "#378ADD", assessment.credit_rating or "N/A",
         C_GREY_BG, C_GREY_FG,                                               n.get("creditRatingReview","")),
        ("FORWARD RISK OUTLOOK",        "#EF9F27", fr,  *_badge_colors(fr),  n.get("futureRisksReview","")),
        ("DISTRESS INDICATOR",          "#EF9F27", "See Z-score", C_GREY_BG, C_GREY_FG, distress),
    ]
    tiles  += _history_tiles(hist, n)
    sc_rows = [[_tile(*tiles[i], ST), _tile(*tiles[i+1], ST)] for i in range(0, len(tiles), 2)]
    sc_tbl  = Table(sc_rows, colWidths=[HALF, HALF])
    sc_tbl.setStyle(TableStyle([
        ("LEFTPADDING",   (0,0), (-1,-1), 10),
        ("RIGHTPADDING",  (0,0), (-1,-1), 10),
        ("TOPPADDING",    (0,0), (-1,-1), 10),
        ("BOTTOMPADDING", (0,0), (-1,-1), 10),
        ("VALIGN",        (0,0), (-1,-1), "TOP"),
        ("LINEAFTER",     (0,0), (0,-1),  0.5, C_BORDER),
        ("LINEBELOW",     (0,0), (-1,-1), 0.5, C_BORDER),
    ]))
    E.append(sc_tbl)

    # ── 5. KEY STRENGTHS & WEAKNESSES ─────────────────────────
    E.append(_sec_hdr("KEY STRENGTHS &amp; WEAKNESSES", ST))

    def sw_col(items, hdr_sty, hdr_txt, hdr_bg, tick):
        inner_w = HALF - 20
        hdr = Table([[Paragraph(hdr_txt, ST[hdr_sty])]], colWidths=[inner_w])
        hdr.setStyle(TableStyle([
            ("BACKGROUND",    (0,0), (-1,-1), hdr_bg),
            ("LEFTPADDING",   (0,0), (-1,-1), 6),
            ("RIGHTPADDING",  (0,0), (-1,-1), 6),
            ("TOPPADDING",    (0,0), (-1,-1), 3),
            ("BOTTOMPADDING", (0,0), (-1,-1), 3),
        ]))
        col = [hdr, Spacer(1, 6)]
        col += [_sw_item(i, tick, ST) for i in items[:4]]
        return col

    sw = Table([[
        sw_col(strengths, "sw_hdr_g", "Key Strengths",  C_GRN_BG, ("\u2713","sw_tck_g")),
        sw_col(weaknesses,"sw_hdr_r", "Key Weaknesses", C_RED_BG, ("\u2717","sw_tck_r")),
    ]], colWidths=[HALF, HALF])
    sw.setStyle(TableStyle([
        ("LEFTPADDING",   (0,0), (-1,-1), 10),
        ("RIGHTPADDING",  (0,0), (-1,-1), 10),
        ("TOPPADDING",    (0,0), (-1,-1), 10),
        ("BOTTOMPADDING", (0,0), (-1,-1), 10),
        ("VALIGN",        (0,0), (-1,-1), "TOP"),
        ("LINEAFTER",     (0,0), (0,-1),  0.5, C_BORDER),
        ("LINEBELOW",     (0,0), (-1,-1), 0.5, C_BORDER),
    ]))
    E.append(sw)

    # ── 6. SCORING BREAKDOWN ──────────────────────────────────
    E.append(_sec_hdr("SCORING BREAKDOWN BY DIMENSION", ST))
    E.append(Spacer(1, 4))

    _ch = lambda t, align=TA_LEFT: Paragraph(t, ParagraphStyle(
        "colhdr", fontName="Helvetica-Bold", fontSize=7,
        textColor=C_GREY, leading=9, alignment=align))
    col_hdr = Table([[
        _ch("RATIO"), _ch("RESULT"), _ch("BENCHMARK", TA_CENTER),
        _ch(""), _ch("SCORE", TA_RIGHT),
    ]], colWidths=[_SC_NAME, _SC_VAL, _SC_BAND, _SC_BAR, _SC_SCR])
    col_hdr.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,-1), C_CREAM),
        ("LEFTPADDING",   (0,0), (-1,-1), 10),
        ("RIGHTPADDING",  (0,0), (-1,-1), 6),
        ("TOPPADDING",    (0,0), (-1,-1), 4),
        ("BOTTOMPADDING", (0,0), (-1,-1), 4),
        ("LINEBELOW",     (0,0), (-1,-1), 0.5, C_BORDER),
    ]))
    E.append(col_hdr)
    E.append(Spacer(1, 4))

    for dim_name, cat in DIMS:
        dim_ratios = [r for r in ratios if r.get("category") == cat]
        if not dim_ratios:
            continue
        scored  = [r for r in dim_ratios if not r.get("display_only")]
        dim_tot = sum(r.get("score", 0) for r in scored)
        dim_mx  = sum(r.get("max_score", 0) for r in scored)

        dim_hdr = Table([[Paragraph(dim_name, ST["dim_name"]),
                          Paragraph(f"{dim_tot} / {dim_mx}", ST["dim_tot"])]],
                        colWidths=[CW * 0.7, CW * 0.3])
        dim_hdr.setStyle(TableStyle([
            ("BACKGROUND",    (0,0), (-1,-1), C_CREAM),
            ("LEFTPADDING",   (0,0), (-1,-1), 10),
            ("RIGHTPADDING",  (0,0), (-1,-1), 10),
            ("TOPPADDING",    (0,0), (-1,-1), 5),
            ("BOTTOMPADDING", (0,0), (-1,-1), 5),
            ("BOX",           (0,0), (-1,-1), 0.5, C_BORDER),
        ]))
        E.append(dim_hdr)

        for r in dim_ratios:
            sc = r.get("score", 0)
            mx = r.get("max_score", 1) or 1
            bc       = _bar_color(sc, mx)
            bnd_bg, bnd_fg = _band_colors(sc, mx)

            bm_p = ParagraphStyle("bm2", fontName="Helvetica", fontSize=7,
                                   textColor=colors.HexColor("#666666"), leading=9, alignment=TA_CENTER)
            band_tbl = Table([[Paragraph(r.get("benchmark",""), bm_p)]],
                             colWidths=[_SC_BAND - 10])
            band_tbl.setStyle(TableStyle([
                ("BACKGROUND",    (0,0), (-1,-1), colors.HexColor("#F0F0F0")),
                ("LEFTPADDING",   (0,0), (-1,-1), 4),
                ("RIGHTPADDING",  (0,0), (-1,-1), 4),
                ("TOPPADDING",    (0,0), (-1,-1), 2),
                ("BOTTOMPADDING", (0,0), (-1,-1), 2),
            ]))

            info_only = bool(r.get("display_only"))
            scr_p = ParagraphStyle("scr2", fontName="Helvetica-Bold", fontSize=8,
                                   textColor=C_GREY if info_only else _score_fg(sc, mx),
                                   leading=10, alignment=TA_RIGHT)
            row = Table([[
                Paragraph(r.get("name",""),            ST["r_name"]),
                Paragraph(r.get("display_value","N/A"),ST["r_val"]),
                band_tbl,
                "" if info_only else _bar(_SC_BAR - 8, max(0, min(100, sc / mx * 100)), bc),
                Paragraph("Info only" if info_only else f"{sc} / {mx}", scr_p),
            ]], colWidths=[_SC_NAME, _SC_VAL, _SC_BAND, _SC_BAR, _SC_SCR])
            row.setStyle(TableStyle([
                ("LEFTPADDING",   (0,0), (-1,-1), 10),
                ("RIGHTPADDING",  (0,0), (-1,-1), 6),
                ("TOPPADDING",    (0,0), (-1,-1), 5),
                ("BOTTOMPADDING", (0,0), (-1,-1), 5),
                ("LINEBELOW",     (0,0), (-1,-1), 0.5, C_BORDER),
                ("BOX",           (0,0), (-1,-1), 0.5, C_BORDER),
                ("VALIGN",        (0,0), (-1,-1), "MIDDLE"),
            ]))
            E.append(row)

        if len(scored) < len(dim_ratios):
            E.append(Spacer(1, 3))
            E.append(Paragraph(
                f"{' and '.join(r.get('name','') for r in dim_ratios if r.get('display_only'))} "
                f"are shown for information and are not part of the {max_score}-point score.",
                ST["r_val"]))
        E.append(Spacer(1, 6))

    # ── 6b. HISTORICAL PERFORMANCE ────────────────────────────
    E += _history_section(hist, ST)
    E += _fi_section(fi, ST)

    # ── 7. VERDICT BAR ────────────────────────────────────────
    vd_word_ps = ParagraphStyle("vdw2", fontName="Helvetica-Bold", fontSize=12,
                                textColor=vd_color, leading=15, alignment=TA_RIGHT)
    if health:
        vd_mid = Paragraph(f"Strong \u2265 {HEALTH_STRONG}% &nbsp;&middot;&nbsp; Fair \u2265 {HEALTH_FAIR}% "
                           "&nbsp;&middot;&nbsp; no pass mark for a general review", ST["vd_thr"])
        vd_sub = Paragraph(f"Health score {score_pct}%", ST["vd_sub"])
    else:
        vd_mid = Paragraph(f"60% eligibility threshold at {cutoff} pts", ST["vd_thr"])
        vd_sub = Paragraph(f"{vd_margin} threshold by {margin_pts} pt{'s' if margin_pts!=1 else ''}", ST["vd_sub"])
    if repayment and repayment.get("status") == "ok":
        verdict = "MEETS THRESHOLD" if eligible else "BELOW THRESHOLD"   # the bar below is the indicative score
    vd = Table([[
        [Paragraph("Health Score" if health else "Indicative Score" if repayment else "Total Score", ST["vd_lbl"]),
         Spacer(1, 3),
         Paragraph(f"{score} / {max_score}", ST["vd_score"])],
        [_bar(_VD_M - 16, score_pct, C_EMERALD, height=7),
         Spacer(1, 3),
         vd_mid],
        [Paragraph(verdict, vd_word_ps),
         Spacer(1, 3),
         vd_sub],
    ]], colWidths=[_VD_L, _VD_M, _VD_R])
    vd.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,-1), C_CREAM),
        ("LEFTPADDING",   (0,0), (-1,-1), 12),
        ("RIGHTPADDING",  (0,0), (-1,-1), 12),
        ("TOPPADDING",    (0,0), (-1,-1), 10),
        ("BOTTOMPADDING", (0,0), (-1,-1), 10),
        ("VALIGN",        (0,0), (-1,-1), "MIDDLE"),
        ("BOX",           (0,0), (-1,-1), 0.5, C_BORDER),
    ]))
    E.append(vd)
    E.append(Spacer(1, 8))

    # ── 8. RECOMMENDATION ─────────────────────────────────────
    rec = Table([[
        "",
        [Paragraph({"review": "Overall View", "loan": "Credit Committee Recommendation"}.get(
             instr, "Investment Committee Recommendation"), ST["rec_lbl"]),
         Spacer(1, 4),
         Paragraph(n.get("recommendation",""), ST["rec_body"])],
    ]], colWidths=[4, CW - 4])
    rec.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (0,-1),  C_EMERALD),
        ("BACKGROUND",    (1,0), (1,-1),  C_CREAM),
        ("LEFTPADDING",   (0,0), (0,-1),  0),
        ("RIGHTPADDING",  (0,0), (0,-1),  0),
        ("TOPPADDING",    (0,0), (0,-1),  0),
        ("BOTTOMPADDING", (0,0), (0,-1),  0),
        ("LEFTPADDING",   (1,0), (1,-1),  12),
        ("RIGHTPADDING",  (1,0), (1,-1),  12),
        ("TOPPADDING",    (1,0), (1,-1),  10),
        ("BOTTOMPADDING", (1,0), (1,-1),  10),
        ("VALIGN",        (0,0), (-1,-1), "TOP"),
    ]))
    E.append(rec)
    E.append(Spacer(1, 10))

    # ── 9. FOOTER ─────────────────────────────────────────────
    DISCLAIMER = (
        'IMPORTANT NOTICE: A "Meets Threshold" result indicates the issuer meets the minimum credit quality threshold of a '
        "standardised 12-ratio scoring model (maximum 56 points; cut-off 34 points), benchmarked against institutional "
        'investment frameworks. A "Below Threshold" result indicates the issuer does not meet the model\'s minimum standard '
        "for new investment consideration; it is not a credit rating and does not constitute a prediction of default. "
        "Investors holding existing paper from a Below Threshold issuer should treat this as a monitoring signal, not a loss "
        "forecast. This report is prepared for decision-support purposes only and does not constitute financial advice. "
        "Confidential — for authorised personnel only."
    )

    if health:
        DISCLAIMER = (
            "IMPORTANT NOTICE: This general credit review rates financial health from a standardised 12-ratio model "
            f"(maximum {max_score} points). The health score is the share of points earned; Strong is {HEALTH_STRONG}% "
            f"or more, Fair {HEALTH_FAIR}% or more, Weak below. There is no pass mark. It is not a credit rating and "
            "does not constitute a prediction of default. This report is prepared for decision-support purposes only "
            "and does not constitute financial advice. Confidential — for authorised personnel only."
        )

    disc_style = ParagraphStyle("disc", fontName=_CURRENCY_FONT, fontSize=6.5, leading=9,
                                textColor=C_GREY, alignment=TA_LEFT)

    if _history_ok(hist):
        DISCLAIMER += (f" History {_history_span(hist)} (version {hist.get('version')}) compares audited years"
                       " and unaudited half-years supplied by the analyst; the history adjustment shown is indicative"
                       " and is not part of the score.")

    if instr != "cp":
        DISCLAIMER += ((" The scoring model was calibrated on commercial paper issuers; for a general credit review"
                        " the health score is indicative until bands calibrated for it are available.") if health else
                       " The scoring model and its 60% cut-off were calibrated on commercial paper issuers; for "
                       + {"bond": "a corporate bond or note", "loan": "a loan or facility",
                          "review": "a general credit review"}[instr]
                       + " the score is indicative until bands calibrated for it are available.")
    if _fi_ok(fi):
        DISCLAIMER += (" Financial-institution ratios and any peer medians are shown for context; they are not part"
                       " of the score. Peer medians come from the published accounts of listed companies.")

    ft = Table([[
        Paragraph(
            f"Generated by SmartRisk Credit \u00b7 Scoring model {assessment.model_version or 'v1.0'} \u00b7 "
            "SmartRisk Sheets Technologies Limited (RC: 9170218) \u00b7 "
            "Confidential \u2014 for authorised personnel only",
            ST["footer"],
        )
    ], [
        Paragraph(DISCLAIMER, disc_style)
    ]], colWidths=[CW])
    ft.setStyle(TableStyle([
        ("BACKGROUND",    (0,0), (-1,-1), C_CREAM),
        ("LINEABOVE",     (0,0), (-1,0),  0.5, C_BORDER),
        ("TOPPADDING",    (0,0), (-1,-1), 5),
        ("BOTTOMPADDING", (0,0), (-1,-1), 5),
        ("LEFTPADDING",   (0,0), (-1,-1), 8),
        ("RIGHTPADDING",  (0,0), (-1,-1), 8),
    ]))
    E.append(ft)

    return E


# ── Public entry point ─────────────────────────────────────────
# ── Text safety (D062) ────────────────────────────────────────
# ReportLab Paragraph text is markup: a stray "<" in a client name or AI sentence breaks
# the PDF, and tags such as <img> or <a> would be obeyed. Every string that comes from a
# user or the AI is escaped once here; the layout code adds its own markup around it.
_USER_FIELDS = ("client_name", "credit_rating", "review_date", "figures", "narrative", "history")


def _escape_all(value):
    if isinstance(value, str):
        return xml_escape(value)
    if isinstance(value, dict):
        return {k: _escape_all(v) for k, v in value.items()}
    if isinstance(value, list):
        return [_escape_all(v) for v in value]
    return value


class _SafeAssessment:
    """Read-only view of an assessment with user and AI text escaped for ReportLab."""
    def __init__(self, assessment):
        self._a = assessment
        for name in _USER_FIELDS:
            setattr(self, name, _escape_all(getattr(assessment, name, None)))

    def __getattr__(self, name):
        return getattr(self._a, name)


def build_pdf(assessment: Assessment) -> bytes:
    assessment = _SafeAssessment(assessment)
    if not REPORTLAB_AVAILABLE:
        raise RuntimeError(
            "PDF generation unavailable: reportlab is not installed. "
            "Run: pip install reportlab"
        )
    output = BytesIO()
    doc    = SimpleDocTemplate(
        output, pagesize=A4,
        leftMargin=MARGIN, rightMargin=MARGIN,
        topMargin=MARGIN,  bottomMargin=MARGIN,
    )
    doc.build(_build_elements(assessment))
    return output.getvalue()
