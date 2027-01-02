from __future__ import annotations

from typing import Any


def _pdf_escape(text: str) -> str:
    ascii_safe = text.encode("latin-1", "replace").decode("latin-1")
    return ascii_safe.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")


def build_receipt_pdf(
    *,
    receipt_number: str,
    amount_paise: int,
    payment_mode: str,
    status: str,
    issued_at: str,
    snapshot: dict[str, Any],
) -> bytes:
    """Generate a clean single-page PDF 1.4 Official Fee Receipt with zero external deps."""
    institute = str(snapshot.get("institute_name") or "Ashwin Coaching Center")
    student_name = str(snapshot.get("student_name") or "Student")
    adm_no = str(snapshot.get("admission_number") or "-")
    batch_name = str(snapshot.get("batch_name") or "-")
    invoice_no = str(snapshot.get("invoice_number") or "-")
    period_label = str(snapshot.get("period_label") or "-")
    payment_ref = str(snapshot.get("payment_reference") or receipt_number)
    amount_inr = f"INR {amount_paise / 100:,.2f}"

    lines: list[tuple[str, int, int, int]] = [
        ("F2", 18, 56, 758, ),
    ]
    cmds: list[str] = [
        # Header banner
        "0.05 0.12 0.25 rg 40 725 515 72 re f",
        "1 1 1 rg",
        f"BT /F2 18 Tf 56 766 Td ({_pdf_escape(institute)}) Tj ET",
        "BT /F1 10 Tf 56 745 Td (OFFICIAL DIGITAL FEE RECEIPT) Tj ET",
        f"BT /F2 11 Tf 395 766 Td ({_pdf_escape(receipt_number)}) Tj ET",
        f"BT /F1 9 Tf 395 745 Td (Status: {_pdf_escape(status.upper())}) Tj ET",
        # Amount highlight box
        "0.92 0.98 0.94 rg 40 645 515 62 re f",
        "0.09 0.55 0.28 rg",
        "BT /F1 10 Tf 56 686 Td (AMOUNT PAID) Tj ET",
        f"BT /F2 20 Tf 56 660 Td ({_pdf_escape(amount_inr)}) Tj ET",
        f"BT /F1 10 Tf 360 666 Td (Mode: {_pdf_escape(payment_mode.upper())}) Tj ET",
        # Details table
        "0.12 0.16 0.22 rg",
    ]
    rows = [
        ("Student Name", student_name),
        ("Admission Number", adm_no),
        ("Batch", batch_name),
        ("Invoice & Period", f"{invoice_no} ({period_label})"),
        ("Payment Reference", payment_ref),
        ("Issued At", issued_at),
    ]
    y = 610
    for label, value in rows:
        cmds.append("0.90 0.92 0.95 RG 0.8 w 40 " + str(y - 10) + " m 555 " + str(y - 10) + " l S")
        cmds.append(f"0.38 0.44 0.52 rg BT /F1 10 Tf 56 {y} Td ({_pdf_escape(label)}) Tj ET")
        cmds.append(f"0.08 0.12 0.18 rg BT /F2 11 Tf 220 {y} Td ({_pdf_escape(value[:62])}) Tj ET")
        y -= 34

    cmds.extend(
        [
            "0.42 0.48 0.56 rg",
            "BT /F1 9 Tf 56 360 Td (This is a computer-generated official receipt from Ashwin Coaching Center.) Tj ET",
            "BT /F1 9 Tf 56 344 Td (No physical signature is required.) Tj ET",
        ]
    )
    stream_bytes = "\n".join(cmds).encode("latin-1", "replace")

    objects: list[bytes] = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>\nendobj\n",
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
        b"5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n",
        f"6 0 obj\n<< /Length {len(stream_bytes)} >>\nstream\n".encode("ascii") + stream_bytes + b"\nendstream\nendobj\n",
    ]

    pdf = bytearray(b"%PDF-1.4\n")
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(len(pdf))
        pdf.extend(obj)

    xref_offset = len(pdf)
    pdf.extend(f"xref\n0 {len(offsets)}\n0000000000 65535 f \n".encode("ascii"))
    for off in offsets[1:]:
        pdf.extend(f"{off:010d} 00000 n \n".encode("ascii"))
    pdf.extend(
        f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\nstartxref\n{xref_offset}\n%%EOF\n".encode("ascii")
    )
    return bytes(pdf)
