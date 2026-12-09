import re
from .skills import find_skills, find_weak_phrases, keywords
from .candidate import detect_role, estimate_experience_years

VERBS = ["Engineered", "Built", "Developed", "Delivered", "Improved", "Automated", "Optimized", "Led", "Designed", "Drove", "Scaled", "Analyzed"]

_DISPLAY_SKILL_MAP = {
    "sql": "SQL", "aws": "AWS", "gcp": "GCP", "html": "HTML", "css": "CSS",
    "nlp": "NLP", "llm": "LLM", "ci/cd": "CI/CD", "rest api": "REST API",
    "node.js": "Node.js", "next.js": "Next.js", "postgresql": "PostgreSQL",
    "mongodb": "MongoDB", "fastapi": "FastAPI", "power bi": "Power BI",
    "javascript": "JavaScript", "typescript": "TypeScript", "c++": "C++", "c#": "C#",
}


def _display_skill(s: str) -> str:
    low = (s or "").strip().lower()
    if low in _DISPLAY_SKILL_MAP:
        return _DISPLAY_SKILL_MAP[low]
    return s.title() if s.islower() else s

_WEAK_PREFIX_RE = re.compile(
    r"^(?:i\s+(?:am\s+a|have|was)?\s*|responsible\s+for\s+|helped\s+(?:with|in|to)\s+|"
    r"worked\s+(?:on|with|as)\s+|assisted\s+(?:in|with)\s+|duties\s+included\s+|"
    r"tasked\s+with\s+|involved\s+in\s+|handling\s+|handled\s+|did\s+)+",
    re.I,
)
_LEADING_HEADER_RE = re.compile(r"^(?:professional\s+summary|career\s+objective|summary|objective|profile)\s*[:\-]\s*", re.I)
_LEADING_BULLET_RE = re.compile(r"^(?:[•\-*▪▸‣]+|\d+[.)])\s+")


def _strip_bullet_noise(text: str) -> str:
    clean = re.sub(r"\s+", " ", (text or "").strip())
    clean = _LEADING_BULLET_RE.sub("", clean).strip()
    clean = _WEAK_PREFIX_RE.sub("", clean).strip()
    # Convert gerund leftovers like "building Python APIs" -> "Python APIs" so a new strong verb flows cleanly
    clean = re.sub(r"^(?:building|creating|developing|managing|handling|implementing|making|doing)\s+", "", clean, flags=re.I)
    clean = re.sub(r",?\s*\betc\.?$", "", clean, flags=re.I).strip(" .;")
    return clean


def _strip_summary_noise(text: str) -> str:
    clean = re.sub(r"\s+", " ", (text or "").strip())
    clean = _LEADING_HEADER_RE.sub("", clean).strip()
    for phrase in ("hardworking", "ninja", "guru", "rockstar", "go-getter"):
        clean = re.sub(r"\b" + re.escape(phrase) + r"\b,?\s*", "", clean, flags=re.I)
    return re.sub(r"\s+", " ", clean).strip(" .")


def _select_verbs(text: str) -> list[str]:
    low = (text or "").lower()
    if any(k in low for k in ("latency", "speed", "performance", "query", "cost", "time", "cache")):
        return ["Optimized", "Accelerated", "Streamlined"]
    if any(k in low for k in ("automate", "pipeline", "ci/cd", "script", "deploy", "test")):
        return ["Automated", "Streamlined", "Delivered"]
    if any(k in low for k in ("team", "led", "manage", "mentor", "coordinate", "stakeholder")):
        return ["Led", "Drove", "Coordinated"]
    if any(k in low for k in ("design", "architect", "ui", "ux", "schema", "system")):
        return ["Designed", "Architected", "Engineered"]
    if any(k in low for k in ("data", "report", "model", "analytics", "dashboard", "sql")):
        return ["Analyzed", "Built", "Delivered"]
    return ["Engineered", "Developed", "Delivered"]


def _format_clause(core: str, verb: str) -> str:
    body = core.strip()
    if not body:
        return verb
    # Avoid doubling if the cleaned text already starts with a strong action verb
    first_word = body.split()[0].rstrip(",.")
    if first_word.lower() in {v.lower() for v in VERBS}:
        rest = body[len(first_word):].lstrip()
        return f"{verb} {rest}".strip()
    return f"{verb} {body[0].lower() + body[1:] if len(body) > 1 and not body[:2].isupper() else body}"


def _dedupe_preserve_order(items: list[str]) -> list[str]:
    seen = set()
    out = []
    for item in items:
        s = re.sub(r"\s+", " ", (item or "").strip())
        if s and s.lower() not in seen:
            seen.add(s.lower())
            out.append(s)
    return out


def improve(task: str, original: str, job_description=None):
    o = (original or "").strip()
    jd = (job_description or "").strip()[:2000]

    jd_skills, _ = find_skills(jd) if jd else ([], {})
    jd_role = detect_role(jd) if jd else ""
    jd_kws = keywords(jd, 12) if jd else []

    if task == "summary":
        cleaned = _strip_summary_noise(o)
        user_skills, _ = find_skills(o)
        user_role = detect_role(o)
        yrs = estimate_experience_years(o)
        weak_found = find_weak_phrases(o)
        has_metric = bool(re.search(r"\d", o))

        role_phrase = user_role or jd_role or "Professional"
        exp_phrase = f" with {yrs}+ years of experience" if yrs and yrs > 0 else ""
        skill_slice = ", ".join(_display_skill(s) for s in (user_skills[:5] or jd_skills[:3]))

        overlap = [_display_skill(s) for s in jd_skills if s.lower() in {u.lower() for u in user_skills}]
        missing_jd = [_display_skill(s) for s in jd_skills if s.lower() not in {u.lower() for u in user_skills}]

        # 1) Role + core value summary grounded in user's actual text
        s1_parts = [f"{role_phrase}{exp_phrase}"]
        if cleaned and role_phrase.lower() not in cleaned.lower():
            s1_parts.append(f"focused on {cleaned[0].lower() + cleaned[1:] if len(cleaned) > 1 and not cleaned[:2].isupper() else cleaned}.")
        elif cleaned:
            s1_parts = [f"{cleaned}."]
        else:
            s1_parts.append("delivering reliable, high-quality work.")
        if skill_slice:
            s1_parts.append(f"Core strengths include {skill_slice}.")
        if overlap:
            s1_parts.append(f"Aligned with role priorities in {', '.join(overlap[:4])}.")
        s1 = " ".join(s1_parts)

        # 2) ATS keyword-structured pitch
        if jd and (overlap or jd_kws):
            kw_terms = overlap[:4] or jd_kws[:4]
            s2 = (
                f"{cleaned}. Experienced in applying {', '.join(kw_terms)} to deliver clear, "
                f"maintainable outcomes aligned with {jd_role or 'the target role'}."
            )
        else:
            s2 = (
                f"{cleaned}. Recognized for structured problem-solving, clean execution"
                f"{f' across {skill_slice}' if skill_slice else ''}, and cross-functional collaboration."
            )

        # 3) Impact / metric-framed option
        if has_metric:
            s3 = f"{role_phrase}{exp_phrase}: {cleaned}, consistently driving measurable outcomes and dependable delivery."
        else:
            s3 = (
                f"{role_phrase}{exp_phrase}: {cleaned} — delivering measurable impact "
                f"[add real metric, e.g. improved efficiency by X% or served N users]."
            )

        suggestions = _dedupe_preserve_order([s1, s2, s3])
        why_bits = ["Strengthens opening positioning, trims weak filler, and keeps all facts grounded in your input."]
        if weak_found:
            why_bits.append(f"Removed weak phrasing ({', '.join(weak_found[:3])}).")
        if jd:
            if overlap:
                why_bits.append(f"Highlighted shared JD skills ({', '.join(overlap[:5])}).")
            if missing_jd:
                why_bits.append(f"Consider adding truthful evidence for missing JD skills: {', '.join(missing_jd[:4])}.")
        why = " ".join(why_bits)

    elif task == "bullet":
        # Handle either a single bullet or pasted multi-line bullet list
        raw_lines = [ln.strip() for ln in o.splitlines() if ln.strip()]
        target_line = raw_lines[0] if raw_lines else o
        core = _strip_bullet_noise(target_line)
        verbs = _select_verbs(core)
        has_metric = bool(re.search(r"\d", target_line))
        user_skills, _ = find_skills(core)
        overlap = [_display_skill(s) for s in jd_skills if s.lower() in {u.lower() for u in user_skills}]

        b1_base = _format_clause(core, verbs[0])
        if overlap and overlap[0].lower() not in b1_base.lower():
            b1 = f"{b1_base} utilizing {', '.join(overlap[:3])}."
        else:
            b1 = f"{b1_base}."

        if has_metric:
            b2 = f"{_format_clause(core, verbs[1])}, ensuring measurable quality and reliable delivery."
        else:
            b2 = f"{_format_clause(core, verbs[1])}, achieving [add metric: e.g. X% faster / N users]."

        if jd and jd_kws:
            b3 = (
                f"{_format_clause(core, verbs[2])}, supporting {jd_role or 'team'} objectives "
                f"across {', '.join((overlap or jd_kws)[:3])}."
            )
        else:
            b3 = f"{_format_clause(core, verbs[2])} to streamline team workflows and improve reliability."

        suggestions = _dedupe_preserve_order([b1, b2, b3])
        metric_note = (
            "Preserved your existing numbers."
            if has_metric
            else "No numbers detected — added an optional bracketed metric placeholder so you only insert real outcomes."
        )
        why = f"Rewrote into strong action-verb + outcome bullets without weak openers. {metric_note}"
        if jd and overlap:
            why += f" Tailored wording toward JD skills ({', '.join(overlap[:4])})."

    else:
        skills_found, _ = find_skills(o)
        has_metric = bool(re.search(r"\d", o))
        weak_found = find_weak_phrases(o)
        missing_jd = [_display_skill(s) for s in jd_skills if s.lower() not in {u.lower() for u in skills_found}]
        suggestions = [
            "Lead with a 2-3 line Summary tailored to your target role and backed by verified core skills.",
            "Rewrite duties into action-verb + outcome bullets (e.g., Engineered / Optimized / Automated + measurable result).",
            (
                f"Quantify key achievements (e.g. %, latency, users, revenue)."
                if not has_metric
                else "Keep your existing metrics prominent in the top third of Experience/Projects."
            ),
        ]
        if missing_jd:
            suggestions.append(f"Where truthful, add concrete project/work evidence for JD terms: {', '.join(missing_jd[:6])}.")
        why = "Prioritizes clear structure, active impact bullets, and truthful JD alignment."
        if weak_found:
            why += f" Watch weak phrasing: {', '.join(weak_found[:4])}."

    return {
        "task": task,
        "original": o[:4000],
        "suggestions": suggestions,
        "why": why,
        "action_verbs": VERBS[:8],
        "note": "Rule-based assistant. Never invents jobs, degrees, or metrics — fill bracketed placeholders with facts only.",
    }
