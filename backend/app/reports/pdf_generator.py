from io import BytesIO
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer


def generate_case_pdf_reportlab(
    report_ref: str,
    case_ref: str,
    case_title: str,
    case_summary: str,
    observations: str,
    sources: str,
    limitations: str,
    entities: list[dict],
    timeline: list[dict],
    evidence: list[dict],
) -> bytes:
    buffer = BytesIO()
    doc = SimpleDocTemplate(buffer, pagesize=letter, title=f"NEXUS SENTINEL {report_ref}")
    styles = getSampleStyleSheet()
    story = [
        Paragraph("NEXUS SENTINEL — INTELLIGENCE ANALYSIS REPORT", styles["Title"]),
        Paragraph(f"Report Reference: {report_ref} | Case Reference: {case_ref}", styles["Normal"]),
        Spacer(1, 12),
        Paragraph("1. Case Summary", styles["Heading2"]),
        Paragraph(f"<b>{case_title}</b><br/>{case_summary}", styles["Normal"]),
        Spacer(1, 10),
        Paragraph("2. Relevant Entities", styles["Heading2"]),
    ]

    for ent in entities:
        story.append(Paragraph(f"- [{ent.get('entity_type')}] {ent.get('name')}: {ent.get('summary', '')}", styles["Normal"]))

    story.append(Spacer(1, 10))
    story.append(Paragraph("3. Chronological Timeline", styles["Heading2"]))
    for ev in timeline:
        story.append(Paragraph(f"- {ev.get('event_timestamp')} | {ev.get('title')}: {ev.get('description')}", styles["Normal"]))

    story.append(Spacer(1, 10))
    story.append(Paragraph("4. Digital Evidence Register", styles["Heading2"]))
    for item in evidence:
        story.append(
            Paragraph(
                f"- {item.get('title')} ({item.get('file_name')}) SHA-256: {item.get('sha256_hash')}",
                styles["Normal"],
            )
        )

    story.extend([
        Spacer(1, 10),
        Paragraph("5. Analyst Observations", styles["Heading2"]),
        Paragraph(observations, styles["Normal"]),
        Spacer(1, 10),
        Paragraph("6. Source References", styles["Heading2"]),
        Paragraph(sources, styles["Normal"]),
        Spacer(1, 10),
        Paragraph("7. Uncertainty & Limitations", styles["Heading2"]),
        Paragraph(limitations, styles["Normal"]),
    ])

    doc.build(story)
    return buffer.getvalue()
