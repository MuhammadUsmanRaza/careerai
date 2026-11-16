"""PDF generation for the Resume Builder (ReportLab platypus).

Why platypus: content is laid out as flowing paragraphs, so long text wraps
instead of overflowing, very long words are split, and resumes automatically
continue onto additional pages. Each template defines fonts, colours and
heading/header styles; the ATS template avoids tables, colours and graphics.

The standard PDF fonts used here support Latin text (Windows-1252). Characters
outside that range (e.g. emoji or non-Latin scripts) are replaced with "?" and
reported back to the user.
"""
import os
import uuid
from xml.sax.saxutils import escape

from flask import current_app
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER, TA_LEFT, TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import (HRFlowable, KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table,
                                TableStyle)

from app.services.resume_builder_service import bullet_lines, date_range, format_month

FONTS = {
    "Helvetica": ("Helvetica", "Helvetica-Bold", "Helvetica-Oblique"),
    "Times-Roman": ("Times-Roman", "Times-Bold", "Times-Italic"),
}

STYLE_CONFIG = {
    #               accent      text       muted      header       heading_rule  name_size  align
    "modern":       ("#4f46e5", "#111827", "#4b5563", "plain",     "accent",     22, TA_LEFT),
    "professional": ("#1f2a44", "#111111", "#444444", "plain",     "full",       22, TA_CENTER),
    "minimal":      ("#374151", "#1f2937", "#6b7280", "plain",     None,         20, TA_LEFT),
    "creative":     ("#7c3aed", "#1f1f2e", "#55556a", "band",      "short",      24, TA_LEFT),
    "ats":          ("#000000", "#000000", "#000000", "plain",     None,         16, TA_LEFT),
}
SKILL_GROUPS = (("technical", "Technical skills"), ("soft", "Soft skills"), ("language", "Languages"))


class _Text:
    """Escapes text for ReportLab markup and records characters the PDF fonts cannot show."""

    def __init__(self):
        self.unsupported = set()

    def __call__(self, value):
        value = value or ""
        out = []
        for ch in value:
            try:
                ch.encode("cp1252")
                out.append(ch)
            except UnicodeEncodeError:
                self.unsupported.add(ch)
                out.append("?")
        return escape("".join(out))


def _styles(template):
    accent, text, muted, _header, _rule, name_size, align = STYLE_CONFIG.get(template.slug, STYLE_CONFIG["modern"])
    regular, bold, italic = FONTS.get(template.font_family, FONTS["Helvetica"])
    accent_c, text_c, muted_c = colors.HexColor(accent), colors.HexColor(text), colors.HexColor(muted)
    base = dict(fontName=regular, fontSize=10, leading=13.2, textColor=text_c, splitLongWords=1)
    is_ats = template.slug == "ats"
    s = {
        "name": ParagraphStyle("name", **{**base, "fontName": bold, "fontSize": name_size,
                                          "leading": name_size * 1.2,
                                          "textColor": text_c if template.slug in ("minimal", "ats") else accent_c,
                                          "alignment": align}),
        "headline": ParagraphStyle("headline", **{**base, "fontSize": 11.5, "leading": 15, "textColor": muted_c,
                                                  "alignment": align}),
        "contact": ParagraphStyle("contact", **{**base, "fontSize": 9, "leading": 12, "textColor": muted_c,
                                                "alignment": align}),
        "heading": ParagraphStyle("heading", **{**base, "fontName": bold,
                                                "fontSize": 10 if template.slug == "minimal" else 11.5,
                                                "leading": 15,
                                                "textColor": muted_c if template.slug == "minimal" else accent_c,
                                                "spaceBefore": 10, "spaceAfter": 2, "keepWithNext": 1}),
        "title": ParagraphStyle("title", **{**base, "fontName": bold, "fontSize": 10.5, "leading": 13.5,
                                            "keepWithNext": 1}),
        "date": ParagraphStyle("date", **{**base, "fontSize": 9, "textColor": muted_c,
                                          "alignment": TA_LEFT if is_ats else TA_RIGHT}),
        "sub": ParagraphStyle("sub", **{**base, "fontName": italic if not is_ats else regular, "fontSize": 9.5,
                                        "textColor": muted_c, "keepWithNext": 1}),
        "body": ParagraphStyle("body", **base),
        "bullet": ParagraphStyle("bullet", **{**base, "leftIndent": 12, "bulletIndent": 2, "spaceBefore": 1}),
        "band_name": ParagraphStyle("band_name", **{**base, "fontName": bold, "fontSize": name_size,
                                                    "leading": name_size * 1.2, "textColor": colors.white}),
        "band_text": ParagraphStyle("band_text", **{**base, "fontSize": 9.5, "leading": 13,
                                                    "textColor": colors.HexColor("#ede9fe")}),
    }
    return s, accent_c


def _heading(story, label, template, styles, accent, t):
    text = label.upper()
    story.append(Paragraph(t(text), styles["heading"]))
    rule = STYLE_CONFIG.get(template.slug, STYLE_CONFIG["modern"])[4]
    if rule == "accent":
        story.append(HRFlowable(width="100%", thickness=1.2, color=accent, spaceBefore=1, spaceAfter=5))
    elif rule == "full":
        story.append(HRFlowable(width="100%", thickness=0.8, color=colors.black, spaceBefore=1, spaceAfter=5))
    elif rule == "short":
        story.append(HRFlowable(width="12%", thickness=2.5, color=accent, hAlign="LEFT", spaceBefore=1,
                                spaceAfter=6))
    else:
        story.append(Spacer(1, 3))


def _title_row(title_markup, dates, styles, template, t, width):
    """Entry title with dates right-aligned (or on their own line for ATS)."""
    if template.slug == "ats" or not dates:
        items = [Paragraph(title_markup, styles["title"])]
        if dates:
            items.append(Paragraph(t(dates), styles["date"]))
        return items
    table = Table([[Paragraph(title_markup, styles["title"]), Paragraph(t(dates), styles["date"])]],
                  colWidths=[width * 0.72, width * 0.28])
    table.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0),
                               ("RIGHTPADDING", (0, 0), (-1, -1), 0), ("TOPPADDING", (0, 0), (-1, -1), 0),
                               ("BOTTOMPADDING", (0, 0), (-1, -1), 0)]))
    return [table]


def _bullets(lines, styles, template, t):
    symbol = "-" if template.slug == "ats" else "•"
    return [Paragraph(t(line), styles["bullet"], bulletText=symbol) for line in lines]


def build_story(data, template, width):
    t = _Text()
    styles, accent = _styles(template)
    p = data["personal"]
    story = []

    contact = [v for v in (p["email"], p["phone"], p["address"], p["linkedin_url"], p["portfolio_url"]) if v]
    contact_markup = "  |  ".join(t(c) for c in contact)
    header_type = STYLE_CONFIG.get(template.slug, STYLE_CONFIG["modern"])[3]
    if header_type == "band":
        cell = [Paragraph(t(p["full_name"]), styles["band_name"])]
        if data.get("target_role"):
            cell.append(Paragraph(t(data["target_role"]), styles["band_text"]))
        if contact_markup:
            cell.append(Spacer(1, 3))
            cell.append(Paragraph(contact_markup, styles["band_text"]))
        band = Table([[cell]], colWidths=[width])
        band.setStyle(TableStyle([("BACKGROUND", (0, 0), (-1, -1), accent),
                                  ("LEFTPADDING", (0, 0), (-1, -1), 14), ("RIGHTPADDING", (0, 0), (-1, -1), 14),
                                  ("TOPPADDING", (0, 0), (-1, -1), 12), ("BOTTOMPADDING", (0, 0), (-1, -1), 12)]))
        story += [band, Spacer(1, 6)]
    else:
        story.append(Paragraph(t(p["full_name"]), styles["name"]))
        if data.get("target_role"):
            story.append(Paragraph(t(data["target_role"]), styles["headline"]))
        if contact_markup:
            story.append(Spacer(1, 2))
            story.append(Paragraph(contact_markup, styles["contact"]))
        story.append(Spacer(1, 4))

    if p["summary"]:
        _heading(story, "Professional Summary", template, styles, accent, t)
        for para in p["summary"].split("\n"):
            if para.strip():
                story.append(Paragraph(t(para), styles["body"]))

    if data["experience"]:
        _heading(story, "Experience", template, styles, accent, t)
        for e in data["experience"]:
            title = f"<b>{t(e['job_title'])}</b>" + (f" — {t(e['company'])}" if e.get("company") else "")
            block = _title_row(title, date_range(e), styles, template, t, width)
            if e.get("location"):
                block.append(Paragraph(t(e["location"]), styles["sub"]))
            block += _bullets(bullet_lines(e.get("responsibilities")), styles, template, t)
            achievements = bullet_lines(e.get("achievements"))
            if achievements:
                block.append(Paragraph("<b>Key achievements</b>", styles["body"]))
                block += _bullets(achievements, styles, template, t)
            story.append(KeepTogether(block[:3]))   # keep the title with its first lines
            story += block[3:]
            story.append(Spacer(1, 5))

    if data["education"]:
        _heading(story, "Education", template, styles, accent, t)
        for e in data["education"]:
            degree = t(e["degree"]) + (f" in {t(e['field'])}" if e.get("field") else "")
            block = _title_row(f"<b>{degree}</b>", date_range(e), styles, template, t, width)
            sub = t(e["institution"]) + (f"  ·  Grade: {t(e['grade'])}" if e.get("grade") else "")
            block.append(Paragraph(sub, styles["sub"]))
            story.append(KeepTogether(block))
            story.append(Spacer(1, 5))

    if data["projects"]:
        _heading(story, "Projects", template, styles, accent, t)
        for pr in data["projects"]:
            block = [Paragraph(f"<b>{t(pr['title'])}</b>", styles["title"])]
            if pr.get("technologies"):
                block.append(Paragraph(f"Technologies: {t(pr['technologies'])}", styles["sub"]))
            if pr.get("description"):
                for line in pr["description"].split("\n"):
                    if line.strip():
                        block.append(Paragraph(t(line), styles["body"]))
            if pr.get("url"):
                block.append(Paragraph(t(pr["url"]), styles["sub"]))
            story.append(KeepTogether(block[:3]))
            story += block[3:]
            story.append(Spacer(1, 5))

    if data["skills"]:
        _heading(story, "Skills", template, styles, accent, t)
        for category, label in SKILL_GROUPS:
            items = [s for s in data["skills"] if s.get("category") == category]
            if items:
                text = ", ".join(t(s["name"]) + (f" ({t(s['level'])})" if s.get("level") else "") for s in items)
                story.append(Paragraph(f"<b>{label}:</b> {text}", styles["body"]))
                story.append(Spacer(1, 2))

    if data["certifications"]:
        _heading(story, "Certifications", template, styles, accent, t)
        for c in data["certifications"]:
            text = f"<b>{t(c['name'])}</b>"
            if c.get("issuer"):
                text += f" — {t(c['issuer'])}"
            if c.get("issue_date"):
                text += f" ({t(format_month(c['issue_date']))})"
            story.append(Paragraph(text, styles["body"]))
            if c.get("url"):
                story.append(Paragraph(f"Credential: {t(c['url'])}", styles["sub"]))
            story.append(Spacer(1, 3))
    return story, t.unsupported


def _page_number(canvas, doc):
    """Page numbers on continuation pages (page 2 onwards)."""
    if doc.page > 1:
        canvas.saveState()
        canvas.setFont("Helvetica", 8)
        canvas.setFillColor(colors.HexColor("#6b7280"))
        canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, f"Page {doc.page}")
        canvas.restoreState()


def render_pdf(data, template, path):
    """Write the PDF to ``path``. Returns the set of characters that could not be rendered."""
    margin = 18 * mm
    doc = SimpleDocTemplate(path, pagesize=A4, leftMargin=margin, rightMargin=margin, topMargin=16 * mm,
                            bottomMargin=16 * mm, title=f"{data['personal']['full_name']} — Resume",
                            author=data["personal"]["full_name"], creator="CareerAI Resume Builder")
    # Frames have 6pt padding on each side, so the usable width is doc.width - 12
    story, unsupported = build_story(data, template, doc.width - 12)
    doc.build(story, onFirstPage=_page_number, onLaterPages=_page_number)
    return unsupported


def generate_for(resume, data):
    """Render a GeneratedResume to a new private file. Returns (stored_filename, unsupported_chars)."""
    folder = current_app.config["GENERATED_FOLDER"]
    os.makedirs(folder, exist_ok=True)
    stored = f"{uuid.uuid4().hex}.pdf"
    unsupported = render_pdf(data, resume.template, os.path.join(folder, stored))
    return stored, unsupported


def generated_path(stored_filename):
    return os.path.join(current_app.config["GENERATED_FOLDER"], stored_filename)


def delete_generated(stored_filename):
    if not stored_filename:
        return
    try:
        os.remove(generated_path(stored_filename))
    except FileNotFoundError:
        pass
    except OSError as exc:  # e.g. Windows: the old PDF is still open in a download; never fail the request
        current_app.logger.warning("Could not delete generated PDF %s: %s", stored_filename, exc)
