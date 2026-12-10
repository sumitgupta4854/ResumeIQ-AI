from fastapi.testclient import TestClient
from app.main import app

client = TestClient(app)
SAMPLE = "John Doe\njohn@example.com\n+1 555-0100\nSUMMARY\nPython developer with 3 years building APIs.\nEXPERIENCE\n• Built REST API serving 10k users, reduced latency 30%.\nEDUCATION\nB.Tech Computer Science.\nSKILLS\nPython, React, SQL, Docker, AWS, communication"

def test_health():
    assert client.get("/health").json()["status"] == "ok"

def test_analyze_ok():
    r = client.post("/analyze-resume", json={"text": SAMPLE * 3})
    assert r.status_code == 200
    assert 0 <= r.json()["overall_score"] <= 100

def test_analyze_invalid():
    r = client.post("/analyze-resume", json={"text": "short"})
    assert r.status_code == 422

def test_match():
    r = client.post("/match-job", json={"resume_text": SAMPLE * 3, "job_description": "We need Python, React, SQL and AWS developer with APIs " * 5})
    assert r.status_code == 200
    assert "match_score" in r.json()

def test_improve():
    r = client.post("/improve-resume", json={"task": "bullet", "original": "worked on api stuff"})
    assert r.status_code == 200

def test_screen_candidates():
    resumes = [
        {
            "id": "r1",
            "filename": "alice_python.pdf",
            "text": "Alice Smith\nalice@example.com\n+1 555-222-3333\nPython Developer with 4 years of experience.\nSkills: Python, Django, SQL, PostgreSQL, Docker.\nEducation: B.Tech Computer Science.\nLocation: Bangalore",
        },
        {
            "id": "r2",
            "filename": "bob_frontend.pdf",
            "text": "Bob Jones\nbob@example.com\nFrontend Developer with 2 years of experience.\nSkills: React, CSS, HTML.\nEducation: B.Sc.",
        },
    ]
    r = client.post("/screen-candidates", json={
        "job_title": "Python Developer",
        "required_skills": ["Python", "Django", "SQL"],
        "required_experience": "2-5 years",
        "education": "Bachelor's",
        "preferred_location": "Bangalore",
        "additional_requirements": "",
        "candidates_required": 1,
        "resumes": resumes,
    })
    assert r.status_code == 200
    data = r.json()
    assert data["total_analyzed"] == 2
    assert data["returned_count"] == 1
    assert data["candidates"][0]["name"] == "Alice Smith"
    assert data["candidates"][0]["rank"] == 1
    assert "Python" in data["candidates"][0]["matched_skills"]
    assert data["candidates"][0]["contact"]["email"] == "alice@example.com"

def test_analyze_rejects_non_resume():
    invoice = (
        "TAX INVOICE\nInvoice No: INV-2026-001\nBill To: Acme Corp\n"
        "Qty 2 | Unit Price: $500 | Subtotal: $1000 | Grand Total: $1180 | Amount Due: $1180"
    )
    r = client.post("/analyze-resume", json={"text": invoice})
    assert r.status_code == 422
    assert r.json()["detail"] == "This document does not appear to be a valid resume. Please upload your Resume/CV."


def test_deterministic_scoring_across_endpoints():
    r1 = client.post("/analyze-resume", json={"text": SAMPLE * 2}).json()
    r2 = client.post("/analyze-resume", json={"text": SAMPLE * 2}).json()
    assert r1["overall_score"] == r2["overall_score"]
    assert r1["category_scores"] == r2["category_scores"]

    jd = "Looking for Python Backend Developer with Python, SQL, REST API, Docker. Must have 2+ years experience."
    m1 = client.post("/match-job", json={"resume_text": SAMPLE * 2, "job_description": jd}).json()
    m2 = client.post("/match-job", json={"resume_text": SAMPLE * 2, "job_description": jd}).json()
    assert m1["match_score"] == m2["match_score"]
    assert m1["eligibility_score"] == m2["eligibility_score"]
    assert "not a guaranteed" in m1["disclaimer"].lower()


def test_full_score_range_no_hardcoded_education():
    sparse_resume = (
        "Summary\nHardworking motivated person looking for opportunity in general office tasks and basic work.\n"
        "Skills\nCommunication\nProjects\nSmall assignment report completed during term.\n"
        "Education\nCompleted school."
    )
    rich_resume = (
        "Priya Nair\npriya.nair@example.com | +91 9876543210 | linkedin.com/in/priyanair | github.com/priyanair\n"
        "PROFESSIONAL SUMMARY\n"
        "Backend Software Engineer with 5 years of experience architecting scalable Python, FastAPI, and cloud microservices.\n"
        "EXPERIENCE\n"
        "Senior Backend Engineer | FinStack | Jan 2022 - Present\n"
        "• Architected FastAPI microservices serving 120k users, reducing p95 latency by 42%.\n"
        "• Automated CI/CD deployment with Docker, Kubernetes, and PostgreSQL, saving 12 hrs/week.\n"
        "• Migrated legacy REST APIs to Redis-cached endpoints improving throughput 3x.\n"
        "• Led cross-functional migration to Terraform and AWS, cutting cloud costs by 28%.\n"
        "Software Engineer | CloudWave | Jun 2019 - Dec 2021\n"
        "• Built Django and React analytics pipelines processing 2M events/day with 99.9% uptime.\n"
        "• Implemented automated Pytest integration suites covering 90% of critical payment paths.\n"
        "PROJECTS\n"
        "OpenMetrics Collector | Go, Docker, Redis\n"
        "• Authored open-source exporter adopted by 50+ engineering teams across production clusters.\n"
        "EDUCATION\n"
        "M.Tech in Computer Science, IIT Madras, 2021, CGPA 9.1 (Honors)\n"
        "SKILLS\n"
        "Python, FastAPI, Django, Go, React, PostgreSQL, Redis, Docker, Kubernetes, AWS, Terraform, Git, Pytest, Leadership\n"
        "CERTIFICATIONS\n"
        "AWS Certified Developer\n"
    )
    sparse = client.post("/analyze-resume", json={"text": sparse_resume}).json()
    rich = client.post("/analyze-resume", json={"text": rich_resume}).json()
    assert sparse["overall_score"] < 40
    assert rich["overall_score"] >= 80
    assert sparse["category_scores"]["education"] != rich["category_scores"]["education"]
    assert rich["category_scores"]["education"] > 80
    assert sparse["category_scores"]["skills"] <= 30
    assert rich["category_scores"]["skills"] > 80
    assert rich["ats_findings"]["breakdown"]["contactability"] == 100
    assert sparse["ats_findings"]["breakdown"]["contactability"] == 0

    zero_skill_text = (
        "Summary\nHardworking individual seeking entry level administrative work in office operations.\n"
        "Experience\nWorked at front desk helping visitors and sorting daily paperwork.\n"
        "Education\nHigh School Diploma, 2022"
    )
    zero_res = client.post("/analyze-resume", json={"text": zero_skill_text}).json()
    assert zero_res["category_scores"]["skills"] == 0


def test_fresher_fair_evaluation_and_college_date_exclusion():
    fresher_resume = (
        "Rohan Verma\nrohan.verma@example.com | +91 9811122334 | github.com/rohanv | linkedin.com/in/rohanv\n"
        "CAREER OBJECTIVE\n"
        "Entry-level Python Developer seeking backend internship or fresher role to build reliable APIs.\n"
        "EDUCATION\n"
        "B.Tech Computer Science, NIT Trichy (2022 - 2026) CGPA 8.7\n"
        "PROJECTS\n"
        "• Built Campus Connect REST API with Python, FastAPI, and PostgreSQL serving 1,500 students.\n"
        "• Implemented automated test suite with Pytest and Docker reducing deployment errors by 40%.\n"
        "INTERNSHIPS\n"
        "Software Engineering Intern | CloudLabs | May 2025 - Jul 2025\n"
        "• Developed React and Node.js dashboards improving internal reporting speed by 25%.\n"
        "SKILLS\n"
        "Python, FastAPI, ReactJS, NodeJS, PostgreSQL, Docker, Git, Pytest, Problem Solving\n"
    )
    from app.services.candidate import estimate_experience_years
    est_yrs = estimate_experience_years(fresher_resume)
    # College dates 2022-2026 must NOT inflate work experience to 4 years
    assert est_yrs is None or est_yrs < 1.5

    analysis = client.post("/analyze-resume", json={"text": fresher_resume}).json()
    assert analysis["career_stage"] == "entry_level"
    assert analysis["overall_score"] >= 65
    assert analysis["category_scores"]["experience"] >= 60

    entry_jd = (
        "Hiring Fresher / Entry Level Python Backend Developer (0-1 years). "
        "Required skills: Python, PostgreSQL, Docker, React. Bachelor's degree in CS."
    )
    match = client.post("/match-job", json={"resume_text": fresher_resume, "job_description": entry_jd}).json()
    assert match["match_score"] >= 70
    assert match["eligibility_score"] >= 75
    assert "React" in match["matched_skills"] or "react" in [s.lower() for s in match["matched_skills"]]
    assert match["experience_match"]["score"] >= 80


def test_job_match_unrelated_low_without_inflation():
    chef_resume = (
        "Marco Rossi\nmarco@example.com | +1 555-333-4444\n"
        "SUMMARY\nPastry Chef with 6 years managing commercial bakery kitchens and seasonal menus.\n"
        "EXPERIENCE\n• Led kitchen team of 8 cooks and managed inventory cost budgets by 15%.\n"
        "EDUCATION\nCulinary Arts Diploma, 2018\n"
        "SKILLS\nMenu Planning, Baking, Inventory Management, Food Safety\n"
    )
    backend_jd = (
        "Senior Kubernetes & Python Cloud Architect. Required: Python, Django, Kubernetes, Terraform, AWS. "
        "Minimum 5+ years of production cloud engineering experience and Master's degree."
    )
    res = client.post("/match-job", json={"resume_text": chef_resume, "job_description": backend_jd}).json()
    assert res["match_score"] < 25
    assert res["eligibility_score"] < 25
    assert res["verdict"] == "Not Eligible"


def test_screen_candidates_dynamic_weights_and_token_boundaries():
    resumes = [
        {
            "id": "c_go",
            "filename": "go_dev.pdf",
            "text": (
                "Ananya Rao\nananya@example.com\nGo Backend Developer\n"
                "EXPERIENCE\n3 years building Go microservices with Docker and PostgreSQL.\n"
                "SKILLS\nGo, Docker, PostgreSQL, Linux"
            ),
        },
        {
            "id": "c_django_not_go",
            "filename": "chef.pdf",
            "text": (
                "Karan Mehta\nkaran@example.com\nGraphic Designer\n"
                "SUMMARY\nGood creative designer using Photoshop, Illustrator, and logo branding for digital marketing campaigns.\n"
                "SKILLS\nFigma, Photoshop"
            ),
        },
    ]
    # Leave experience, education, and location blank to verify no free +40 inflation occurs
    r = client.post("/screen-candidates", json={
        "job_title": "Go Developer",
        "required_skills": ["Go", "Docker", "PostgreSQL"],
        "required_experience": "",
        "education": "",
        "preferred_location": "",
        "additional_requirements": "",
        "candidates_required": 2,
        "resumes": resumes,
    })
    assert r.status_code == 200
    cands = r.json()["candidates"]
    assert cands[0]["id"] == "c_go"
    assert cands[0]["match_score"] >= 75
    # 'Good' and 'logo' and 'digital' must NOT match 'Go' or 'Git'; unspecified criteria must not inflate score to 40+
    assert cands[1]["id"] == "c_django_not_go"
    assert cands[1]["matched_skills"] == []
    assert cands[1]["match_score"] < 20
    assert cands[1]["breakdown"]["experience"] is None
    assert cands[1]["breakdown"]["education"] is None
    assert cands[1]["breakdown"]["location"] is None


def test_warmup_and_stream_extraction_pages_and_errors():
    import base64
    import json
    import fitz

    warm = client.get("/warmup")
    assert warm.status_code == 200
    assert warm.json()["warm"] is True

    # 1) Valid 2-page PDF yields real loading_engine -> extracting (1/2, 2/2) -> extracted
    doc = fitz.open()
    p1 = doc.new_page()
    p1.insert_text((72, 72), "Page 1: Alice Smith Python Developer\nalice@example.com\nSUMMARY\nBackend engineer.")
    p2 = doc.new_page()
    p2.insert_text((72, 72), "Page 2: EXPERIENCE\nBuilt REST APIs serving 10k users.\nSKILLS\nPython, SQL, Docker")
    pdf_b64 = base64.b64encode(doc.tobytes()).decode("ascii")
    doc.close()

    r = client.post("/extract-text-stream", json={"filename": "resume.pdf", "file_base64": pdf_b64})
    assert r.status_code == 200
    events = [json.loads(line) for line in r.text.strip().splitlines() if line.strip()]
    stages = [e["stage"] for e in events]
    assert "loading_engine" in stages
    extract_events = [e for e in events if e["stage"] == "extracting"]
    assert [(e["pagesDone"], e["totalPages"]) for e in extract_events] == [(1, 2), (2, 2)]
    assert events[-1]["stage"] == "extracted"
    assert "Alice Smith" in events[-1]["text"]

    # 2) Corrupt PDF yields clean error event (never hangs)
    corrupt_b64 = base64.b64encode(b"%PDF-corrupt-garbage-bytes").decode("ascii")
    rc = client.post("/extract-text-stream", json={"filename": "corrupt.pdf", "file_base64": corrupt_b64})
    ce = [json.loads(line) for line in rc.text.strip().splitlines() if line.strip()]
    assert ce[-1]["stage"] == "error"
    assert "corrupt" in ce[-1]["message"].lower() or "unreadable" in ce[-1]["message"].lower()

    # 3) Empty text PDF yields clear empty PDF error
    edoc = fitz.open()
    edoc.new_page()
    empty_b64 = base64.b64encode(edoc.tobytes()).decode("ascii")
    edoc.close()
    re_ = client.post("/extract-text-stream", json={"filename": "empty.pdf", "file_base64": empty_b64})
    ee = [json.loads(line) for line in re_.text.strip().splitlines() if line.strip()]
    assert ee[-1]["stage"] == "error"
    assert "empty pdf" in ee[-1]["message"].lower() or "no readable text" in ee[-1]["message"].lower()

    # 4) Scanned PDF with embedded image & no text layer yields clear scanned PDF error
    sdoc = fitz.open()
    sp = sdoc.new_page()
    pix = fitz.Pixmap(fitz.csRGB, fitz.IRect(0, 0, 20, 20), 0)
    sp.insert_image(fitz.Rect(20, 20, 120, 120), pixmap=pix)
    scanned_b64 = base64.b64encode(sdoc.tobytes()).decode("ascii")
    sdoc.close()
    rs = client.post("/extract-text-stream", json={"filename": "scanned.pdf", "file_base64": scanned_b64})
    se = [json.loads(line) for line in rs.text.strip().splitlines() if line.strip()]
    assert se[-1]["stage"] == "error"
    assert "scanned pdf" in se[-1]["message"].lower()


def test_resume_validator_non_it_and_jd_rejection():
    from app.services.resume_validator import validate_resume_text

    non_it = (
        "Neha Kapoor\nneha@example.com | +91 9820011223\n"
        "EDUCATION   EXPERIENCE\nB.Com Honors, Delhi University\n"
        "Accounts Executive (Jan 2022 - Present)\n"
        "Skills: Tally, GST, Auditing, Excel, Taxation, Financial Modeling"
    )
    ok, _ = validate_resume_text(non_it)
    assert ok is True

    jd = (
        "Job Description\nAbout the role: We are looking for an engineer.\n"
        "What you will bring: Python, SQL, AWS. Salary range: $100k-$130k. Equal opportunity employer. Apply now."
    )
    ok_jd, reason_jd = validate_resume_text(jd)
    assert ok_jd is False
    assert "valid resume" in reason_jd.lower()


def test_improve_summary_and_bullet_distinct_clean_outputs():
    # Summary with JD should produce 3 distinct, non-duplicate rewrites without 'Alternative:' prefix
    rs = client.post("/improve-resume", json={
        "task": "summary",
        "original": "Summary: Hardworking python developer with 2 years experience in Django and SQL.",
        "job_description": "Looking for Python Backend Developer with Django, PostgreSQL, Docker experience.",
    })
    assert rs.status_code == 200
    s_data = rs.json()
    assert len(s_data["suggestions"]) == 3
    assert len(set(s_data["suggestions"])) == 3
    assert all(not s.startswith("Alternative:") for s in s_data["suggestions"])
    assert "Python" in s_data["why"] or "Django" in s_data["why"]

    # Bullet should strip weak opener ('worked on building') and produce 3 clean distinct bullets
    rb = client.post("/improve-resume", json={
        "task": "bullet",
        "original": "- worked on building python backend REST APIs for internal tools",
        "job_description": "Python FastAPI REST API developer",
    })
    assert rb.status_code == 200
    b_data = rb.json()
    assert len(b_data["suggestions"]) == 3
    assert len(set(b_data["suggestions"])) == 3
    for bullet in b_data["suggestions"]:
        assert not bullet.lower().startswith("worked on")
        assert "building python" not in bullet.lower()
        assert "started with a strong verb" not in bullet.lower()
        assert not bullet.startswith("Alternative:")

    # Bullet with existing number preserves it without prompting to add metric
    rb_num = client.post("/improve-resume", json={
        "task": "bullet",
        "original": "Reduced database query latency by 40% using PostgreSQL indexes",
    })
    assert rb_num.status_code == 200
    assert "40%" in rb_num.json()["suggestions"][0]
    assert "preserved" in rb_num.json()["why"].lower()


def test_job_match_non_it_skills_prioritization_and_keyword_dedup():
    from app.services.candidate import detect_degree

    # 'MS Excel' must NOT falsely match as Master of Science degree
    assert detect_degree("Skills: MS Excel, Basic Troubleshooting, Problem Solving") == ""

    # Teaching resume vs English Teacher JD with domain skills + phrasing variations
    teaching_resume = (
        "Sonia Gupta\nsonia@example.com | +91 9811122334\n"
        "SUMMARY\nDedicated educator skilled in English grammar, communication, and MS Excel.\n"
        "EDUCATION\nB.Ed, Delhi University\n"
        "SKILLS\nEnglish, Communication, MS Excel, Problem Solving\n"
    )

    # 'teacher english' short JD extracts BOTH Teaching and English and deduplicates subset keywords
    eng_only_resume = (
        "Sonia Gupta\nsonia@example.com | +91 9811122334\n"
        "SUMMARY\nGraduated in English literature with strong communication and MS Excel.\n"
        "EDUCATION\nB.A. English, Delhi University\n"
        "SKILLS\nEnglish, Communication, MS Excel, Problem Solving\n"
    )
    short_teacher = client.post("/match-job", json={"resume_text": eng_only_resume, "job_description": "teacher english"})
    assert short_teacher.status_code == 200
    st = short_teacher.json()
    assert st["has_jd_skills"] is True
    assert "English" in st["matched_skills"]
    assert "Teaching" in st["missing_skills"]
    assert len(st["missing_keywords"]) == len(set(st["missing_keywords"]))
    assert not ("teacher" in st["missing_keywords"] and "teacher english" in st["missing_keywords"])
    teaching_jd = (
        "Hiring English Teacher. Required: Lesson Planning, Classroom Management, English, Curriculum Design. "
        "Preferred: Educational Technology."
    )
    res = client.post("/match-job", json={"resume_text": teaching_resume, "job_description": teaching_jd})
    assert res.status_code == 200
    data = res.json()
    assert data["has_jd_skills"] is True
    assert "English" in data["matched_skills"]
    assert "Lesson Planning" in data["missing_skills"]
    assert "Classroom Management" in data["missing_skills"]
    assert "Curriculum Development" in data["missing_skills"]
    # Preferred skill should rank after mandatory missing skills
    assert data["missing_skills"].index("Lesson Planning") < data["missing_skills"].index("Educational Technology")
    # Missing keywords should not duplicate subset single word when multi-word phrase exists
    kws = data["missing_keywords"]
    assert len(kws) == len(set(kws))

    # JD without explicit skills sets has_jd_skills=False so UI never confuses it with 'None'
    abstract_jd = "Seeking dedicated coordinator with strong dedication for full time daytime office work."
    res_empty = client.post("/match-job", json={"resume_text": teaching_resume, "job_description": abstract_jd})
    assert res_empty.status_code == 200
    assert res_empty.json()["has_jd_skills"] is False
    assert res_empty.json()["matched_skills"] == []
    assert res_empty.json()["missing_skills"] == []

    # Office resume with Google Sheets & MS Word matches cleanly
    office_resume = (
        "Ankit Sharma\nankit@example.com\n"
        "SKILLS\nMS Word, MS Excel, MS PowerPoint, Google Sheets, Communication\n"
        "EDUCATION\nB.Com, Mumbai University"
    )
    office_jd = "Office Coordinator required: MS Word, Excel, Google Sheets, Data Entry."
    res_office = client.post("/match-job", json={"resume_text": office_resume, "job_description": office_jd})
    assert res_office.status_code == 200
    assert "Google Sheets" in res_office.json()["matched_skills"]
    assert "MS Word" in res_office.json()["matched_skills"]
    assert "Data Entry" in res_office.json()["missing_skills"]

    # Invalid whitespace-only JD returns 422 instead of silent empty output
    bad = client.post("/match-job", json={"resume_text": teaching_resume, "job_description": "          "})
    assert bad.status_code == 422
