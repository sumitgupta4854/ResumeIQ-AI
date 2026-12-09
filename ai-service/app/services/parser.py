import base64
import io


def warmup_pdf_engine() -> dict:
    """Pre-import PDF/DOCX extraction and TF-IDF modules so the first upload pays zero lazy-import delay."""
    import fitz  # noqa: F401
    import pdfplumber  # noqa: F401
    import docx  # noqa: F401
    from sklearn.feature_extraction.text import TfidfVectorizer  # noqa: F401
    return {"warm": True}


def extract_text_with_progress(filename: str, file_base64: str):
    """Yield real stage & page-by-page extraction progress events, ending with extracted text."""
    try:
        raw = base64.b64decode(file_base64)
    except Exception:
        raise ValueError("Invalid file encoding. Could not decode uploaded file.")
    if len(raw) > 8 * 1024 * 1024:
        raise ValueError("File too large (max ~8MB for AI service).")

    name = (filename or "").lower()
    if name.endswith(".pdf"):
        yield from _from_pdf_stream(raw)
        return
    if name.endswith(".docx"):
        yield from _from_docx_stream(raw)
        return
    raise ValueError("Unsupported file type. Only PDF and DOCX are allowed.")


def extract_text(filename: str, file_base64: str):
    """Synchronous extraction helper consuming the shared progress generator."""
    for evt in extract_text_with_progress(filename, file_base64):
        if evt.get("stage") == "extracted":
            return evt["text"], evt["method"]
    raise ValueError("No readable text found. PDF may be scanned images, encrypted, corrupt, or empty.")


def _from_pdf_stream(raw: bytes):
    yield {"stage": "loading_engine"}

    fitz_error = None
    has_images = False
    has_pages = False

    # Try PyMuPDF first, reporting real page-by-page extraction progress
    try:
        import fitz
        doc = fitz.open(stream=raw, filetype="pdf")
        try:
            if getattr(doc, "is_encrypted", False) or doc.needs_pass:
                raise ValueError("PDF is encrypted/password-protected. Please remove the password and re-upload.")
            total_pages = len(doc)
            if total_pages == 0:
                raise ValueError("Empty or corrupt PDF: no pages found.")
            has_pages = True
            parts = []
            for idx, page in enumerate(doc, start=1):
                if not has_images and len(page.get_images(full=True)) > 0:
                    has_images = True
                parts.append(page.get_text("text") or "")
                yield {"stage": "extracting", "pagesDone": idx, "totalPages": total_pages}
            text = "\n".join(parts).strip()
            if len("".join(text.split())) >= 20:
                yield {"stage": "extracted", "text": text, "chars": len(text), "method": "pymupdf"}
                return
        finally:
            doc.close()
    except ValueError:
        raise
    except Exception as e:
        fitz_error = e

    # Fallback to pdfplumber for tricky layouts, also reporting per-page progress
    try:
        import pdfplumber
        with pdfplumber.open(io.BytesIO(raw)) as pdf:
            total_pages = len(pdf.pages)
            if total_pages == 0:
                raise ValueError("Empty or corrupt PDF: no pages found.")
            has_pages = True
            parts = []
            for idx, page in enumerate(pdf.pages, start=1):
                if not has_images and getattr(page, "images", None):
                    has_images = True
                parts.append(page.extract_text() or "")
                yield {"stage": "extracting", "pagesDone": idx, "totalPages": total_pages}
        text = "\n".join(parts).strip()
        if len("".join(text.split())) >= 20:
            yield {"stage": "extracted", "text": text, "chars": len(text), "method": "pdfplumber"}
            return
    except ValueError:
        raise
    except Exception as plumber_err:
        if fitz_error is not None:
            raise ValueError("Corrupt or unreadable PDF file. Please verify the file and try again.")
        raise ValueError(f"PDF parsing failed: {plumber_err}")

    if has_pages and has_images:
        raise ValueError("Scanned PDF detected (no selectable text layer found). Please upload a text-based PDF or DOCX.")
    if has_pages:
        raise ValueError("Empty PDF: no readable text found in this document.")
    raise ValueError("Corrupt or unreadable PDF file. No readable text could be extracted.")


def _from_docx_stream(raw: bytes):
    yield {"stage": "loading_engine"}
    try:
        import docx
        d = docx.Document(io.BytesIO(raw))
        yield {"stage": "extracting", "pagesDone": 1, "totalPages": 1}
        text = "\n".join([p.text for p in d.paragraphs]).strip()
        for t in d.tables:
            for row in t.rows:
                text += "\n" + " | ".join([c.text for c in row.cells])
        if len("".join(text.split())) < 20:
            raise ValueError("No readable text found. DOCX appears empty or corrupt.")
        final_text = text.strip()
        yield {"stage": "extracted", "text": final_text, "chars": len(final_text), "method": "python-docx"}
    except ValueError:
        raise
    except Exception as e:
        raise ValueError(f"DOCX parsing failed: {e}")
