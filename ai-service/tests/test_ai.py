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
