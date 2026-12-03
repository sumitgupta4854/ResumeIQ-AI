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
        "agile", "scrum", "stakeholder management",
    ],
    "Tools": ["jira", "figma", "postman", "vs code", "notion", "slack"],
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


def keywords(text: str, top_n: int = 40):
    from sklearn.feature_extraction.text import TfidfVectorizer
    try:
        vec = TfidfVectorizer(stop_words="english", max_features=top_n, ngram_range=(1, 2))
        vec.fit_transform([text or ""])
        feats = [f for f in vec.get_feature_names_out() if f.lower() not in _STOPWORD_ADDITIONS]
        return list(feats)[:top_n]
    except Exception:
        toks = [t for t in tokenize(text) if len(t) > 3 and t not in _STOPWORD_ADDITIONS]
        freq = {}
        for t in toks:
            freq[t] = freq.get(t, 0) + 1
        return [w for w, _ in sorted(freq.items(), key=lambda x: -x[1])[:top_n]]
