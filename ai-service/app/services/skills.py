import re

SKILL_TAXONOMY = {
    "Programming": [
        "python", "javascript", "typescript", "java", "c++", "c#", "go", "rust",
        "ruby", "php", "kotlin", "swift", "scala", "r",
    ],
    "Frontend": [
        "react", "angular", "vue", "html", "css", "next.js", "redux", "tailwind",
        "sass", "webpack", "vite",
    ],
    "Backend": [
        "node.js", "express", "django", "flask", "fastapi", "spring", "spring boot",
        ".net", "laravel", "graphql", "rest api", "microservices",
    ],
    "Data & AI": [
        "sql", "pandas", "numpy", "scikit-learn", "tensorflow", "pytorch",
        "machine learning", "deep learning", "nlp", "data analysis", "tableau",
        "power bi", "excel", "llm", "generative ai",
    ],
    "Cloud & DevOps": [
        "aws", "azure", "gcp", "docker", "kubernetes", "jenkins", "ci/cd",
        "terraform", "linux", "git", "github actions", "nginx",
    ],
    "Databases": [
        "mongodb", "postgresql", "mysql", "redis", "elasticsearch", "sqlite",
        "oracle", "dynamodb",
    ],
    "Mobile": ["flutter", "react native", "android", "ios"],
    "Testing": ["jest", "pytest", "selenium", "cypress", "junit", "playwright"],
    "Soft Skills": [
        "communication", "leadership", "teamwork", "problem solving",
        "time management", "adaptability", "collaboration", "mentoring",
        "agile", "scrum", "stakeholder management", "public speaking",
    ],
    "Tools": [
        "jira", "figma", "postman", "vs code", "notion", "slack",
        "ms office", "ms word", "powerpoint", "google sheets", "google docs",
        "google workspace", "photoshop", "autocad", "solidworks", "matlab",
    ],
    "Education & Teaching": [
        "teaching", "english", "lesson planning", "classroom management",
        "curriculum development", "tutoring", "grading", "grammar",
        "student assessment", "educational technology",
    ],
    "Business & Finance": [
        "accounting", "tally", "gst", "auditing", "bookkeeping",
        "financial modeling", "taxation", "budgeting", "sap", "quickbooks",
        "recruitment", "onboarding", "payroll", "crm", "seo",
        "project management", "supply chain", "logistics", "customer service",
        "data entry", "report writing", "sales", "marketing",
    ],
    "Healthcare": [
        "patient care", "clinical", "nursing", "pharmacy", "diagnosis",
    ],
}

# Maps variant spellings/shorthand to canonical lowercase taxonomy entries.
SKILL_ALIASES = {
    "reactjs": "react",
    "react.js": "react",
    "nodejs": "node.js",
    "node js": "node.js",
    "nextjs": "next.js",
    "next js": "next.js",
    "vuejs": "vue",
    "vue.js": "vue",
    "angularjs": "angular",
    "tailwindcss": "tailwind",
    "tailwind css": "tailwind",
    "postgres": "postgresql",
    "psql": "postgresql",
    "mongo": "mongodb",
    "k8s": "kubernetes",
    "springboot": "spring boot",
    "scikit learn": "scikit-learn",
    "sklearn": "scikit-learn",
    "rest apis": "rest api",
    "restful api": "rest api",
    "restful apis": "rest api",
    "ci cd": "ci/cd",
    "ci-cd": "ci/cd",
    "powerbi": "power bi",
    "ms excel": "excel",
    "microsoft excel": "excel",
    "microsoft word": "ms word",
    "microsoft office": "ms office",
    "ms powerpoint": "powerpoint",
    "lesson plan": "lesson planning",
    "teacher": "teaching",
    "teachers": "teaching",
    "educator": "teaching",
    "instructor": "teaching",
    "tutor": "tutoring",
    "teaching english": "teaching",
    "english teaching": "teaching",
    "class management": "classroom management",
    "curriculum design": "curriculum development",
    "troubleshooting": "problem solving",
    "basic troubleshooting": "problem solving",
    "js": "javascript",
    "ts": "typescript",
    "golang": "go",
    "ml": "machine learning",
    "dl": "deep learning",
    "genai": "generative ai",
    "gen ai": "generative ai",
    "llms": "llm",
    "html5": "html",
    "css3": "css",
    "expressjs": "express",
    "express.js": "express",
    "fastapi": "fastapi",
}

ACTION_VERBS = [
    "led", "built", "developed", "designed", "implemented", "launched", "improved",
    "increased", "reduced", "automated", "optimized", "created", "delivered", "drove",
    "owned", "migrated", "scaled", "mentored", "collaborated", "architected", "shipped",
    "engineered", "spearheaded", "streamlined", "resolved", "established", "integrated",
    "analyzed", "authored", "orchestrated", "deployed", "refactored", "accelerated",
]

WEAK_WORDS = [
    "responsible for", "helped with", "worked on", "various", "etc",
    "hardworking", "ninja", "guru", "rockstar", "team player", "go-getter",
    "duties included", "assisted in",
]

_REVERSE_CATEGORY = {
    skill.lower(): cat
    for cat, items in SKILL_TAXONOMY.items()
    for skill in items
}

_ALL_PATTERNS = {}
for _cat, _items in SKILL_TAXONOMY.items():
    for _skill in _items:
        _low = _skill.lower()
        _ALL_PATTERNS[_low] = _low
for _alias, _canon in SKILL_ALIASES.items():
    if _canon in _REVERSE_CATEGORY:
        _ALL_PATTERNS[_alias.lower()] = _canon

# Precompile token-boundary regexes so 'go' never matches inside 'Django' or 'google',
# 'ios' never matches inside 'previous', and 'java' never matches inside 'javascript'.
_SKILL_REGEXES = [
    (
        pattern,
        canon,
        re.compile(r"(?<![a-z0-9+#.])" + re.escape(pattern) + r"(?![a-z0-9+#])", re.I),
    )
    for pattern, canon in sorted(_ALL_PATTERNS.items(), key=lambda kv: len(kv[0]), reverse=True)
]

_STOPWORD_ADDITIONS = {"using", "including", "skills", "experience", "resume", "candidate"}


def tokenize(text: str):
    return re.findall(r"[a-zA-Z][a-zA-Z0-9+#.\-]*", (text or "").lower())


def canonicalize_skill(term: str) -> str:
    low = re.sub(r"\s+", " ", (term or "").strip().lower())
    return SKILL_ALIASES.get(low, low)


def find_skills(text: str):
    """Detect canonical skills using strict token boundaries + normalized aliases."""
    normalized = " " + re.sub(r"\s+", " ", (text or "").replace("\n", " ")) + " "
    found = {}
    matched_canon = set()
    for _pattern, canon, rx in _SKILL_REGEXES:
        if canon in matched_canon:
            continue
        # Guard single-letter 'r' so common initials like 'R. Sharma' or 'R & D' aren't falsely tagged
        # unless surrounded by programming context or exact standalone R language mention.
        if canon == "r":
            if not re.search(r"(?<![a-z0-9.])\bR\b(?=\s*[,/|)&]|\s+(?:programming|studio|shiny|language|python|sql|ggplot))", normalized):
                continue
        if rx.search(normalized):
            matched_canon.add(canon)
            cat = _REVERSE_CATEGORY.get(canon, "Tools")
            found.setdefault(cat, []).append(canon)
    for cat in list(found.keys()):
        found[cat] = sorted(set(found[cat]))
    flat = sorted(matched_canon)
    return flat, found


def count_action_verbs(text: str) -> int:
    low = (text or "").lower()
    hits = 0
    for verb in ACTION_VERBS:
        stem = verb[:-1] if verb.endswith("ed") else verb
        # Match inflections cleanly (build/built, optimize/optimized/optimizing, etc.)
        if re.search(r"\b" + re.escape(verb) + r"\b", low) or (
            verb.endswith("ed") and re.search(r"\b" + re.escape(stem) + r"(?:s|ing|es)?\b", low)
        ):
            hits += 1
    return hits


def find_weak_phrases(text: str):
    low = (text or "").lower()
    return [w for w in WEAK_WORDS if re.search(r"(?<![a-z])" + re.escape(w) + r"(?![a-z])", low)]


def format_skill_label(skill: str) -> str:
    """Return consistent display label for a normalized/canonical skill."""
    canon = canonicalize_skill(skill)
    special = {
        "sql": "SQL", "aws": "AWS", "gcp": "GCP", "html": "HTML", "css": "CSS",
        "nlp": "NLP", "llm": "LLM", "ci/cd": "CI/CD", "rest api": "REST API",
        "node.js": "Node.js", "next.js": "Next.js", "postgresql": "PostgreSQL",
        "mongodb": "MongoDB", "fastapi": "FastAPI", "power bi": "Power BI",
        "javascript": "JavaScript", "typescript": "TypeScript", "c++": "C++", "c#": "C#",
        "ms office": "MS Office", "ms word": "MS Word", "google sheets": "Google Sheets",
        "google docs": "Google Docs", "google workspace": "Google Workspace",
        "gst": "GST", "sap": "SAP",
        "crm": "CRM", "seo": "SEO", "autocad": "AutoCAD", "matlab": "MATLAB",
    }
    if canon in special:
        return special[canon]
    return " ".join(w.capitalize() for w in canon.split())


def deduplicate_keywords(terms: list[str], limit: int = 20) -> list[str]:
    """Deduplicate multi-word and single-word keywords cleanly without redundant subsets."""
    cleaned = []
    seen_exact = set()
    for raw in terms or []:
        norm = re.sub(r"\s+", " ", (raw or "").strip().lower())
        if len(norm) < 3 or norm in _STOPWORD_ADDITIONS or norm in seen_exact:
            continue
        seen_exact.add(norm)
        cleaned.append(norm)

    out = []
    for term in cleaned:
        if " " not in term:
            # Drop single unigram if already covered by an existing multi-word keyword
            if any(term in existing.split() for existing in out if " " in existing):
                continue
        else:
            toks = tuple(sorted(term.split()))
            if any(tuple(sorted(existing.split())) == toks for existing in out if " " in existing):
                continue
            # Remove earlier subset unigrams now covered by this multi-word phrase
            out = [
                existing for existing in out
                if (" " in existing) or (existing not in term.split())
            ]
        out.append(term)
        if len(out) >= limit:
            break
    return out


def keywords(text: str, top_n: int = 40):
    from sklearn.feature_extraction.text import TfidfVectorizer
    norm_text = re.sub(r"\s+", " ", (text or "").strip().lower())
    if not norm_text:
        return []
    try:
        vec = TfidfVectorizer(stop_words="english", max_features=top_n * 2, ngram_range=(1, 2))
        mat = vec.fit_transform([norm_text])
        names = vec.get_feature_names_out()
        scores = mat.toarray()[0]
        ranked = [
            names[i]
            for i in scores.argsort()[::-1]
            if names[i].lower() not in _STOPWORD_ADDITIONS
        ]
        return deduplicate_keywords(ranked, limit=top_n)
    except Exception:
        toks = [t for t in tokenize(norm_text) if len(t) > 3 and t not in _STOPWORD_ADDITIONS]
        freq = {}
        for t in toks:
            freq[t] = freq.get(t, 0) + 1
        ranked = [w for w, _ in sorted(freq.items(), key=lambda x: -x[1])]
        return deduplicate_keywords(ranked, limit=top_n)
