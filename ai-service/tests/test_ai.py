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
