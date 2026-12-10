import json
from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from ..schemas.models import ExtractRequest, AnalyzeRequest, MatchRequest, ImproveRequest, CandidateMatchRequest, CandidateScreenRequest
from ..services.parser import extract_text, extract_text_with_progress, warmup_pdf_engine
from ..services.scoring import score_resume
from ..services.matching import match_job, match_candidates
from ..services.candidate_screening import screen_candidates
from ..services.resume_validator import validate_resume_text
from ..services.improve import improve
from ..config import settings

router = APIRouter()

@router.post("/extract-text")
def extract(req: ExtractRequest):
    try:
        text, method = extract_text(req.filename, req.file_base64)
        text = text[: settings.MAX_TEXT_CHARS]
        return {"text": text, "chars": len(text), "method": method}
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))


@router.post("/extract-text-stream")
def extract_stream(req: ExtractRequest):
    def _gen():
        try:
            for evt in extract_text_with_progress(req.filename, req.file_base64):
                if evt.get("stage") == "extracted":
                    text = evt["text"][: settings.MAX_TEXT_CHARS]
                    payload = {"stage": "extracted", "text": text, "chars": len(text), "method": evt["method"]}
                    yield json.dumps(payload) + "\n"
                else:
                    yield json.dumps(evt) + "\n"
        except ValueError as e:
            yield json.dumps({"stage": "error", "statusCode": 422, "message": str(e)}) + "\n"
        except Exception as e:
            yield json.dumps({"stage": "error", "statusCode": 500, "message": f"Extraction failed: {e}"}) + "\n"

    return StreamingResponse(_gen(), media_type="application/x-ndjson")


@router.get("/warmup")
def warmup():
    return warmup_pdf_engine()

@router.post("/analyze-resume")
def analyze(req: AnalyzeRequest):
    ok, reason = validate_resume_text(req.text[: settings.MAX_TEXT_CHARS])
    if not ok:
        raise HTTPException(status_code=422, detail=reason)
    try:
        return score_resume(req.text[: settings.MAX_TEXT_CHARS])
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Analysis failed: {e}")

@router.post("/match-job")
def match(req: MatchRequest):
    try:
        return match_job(req.resume_text[: settings.MAX_TEXT_CHARS], req.job_description[: settings.MAX_TEXT_CHARS])
    except ValueError as e:
        raise HTTPException(status_code=422, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Match failed: {e}")

@router.post("/improve-resume")
def improve_route(req: ImproveRequest):
    try:
        return improve(req.task, req.original, req.job_description)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Improve failed: {e}")

@router.post("/match-candidates")
def match_candidates_route(req: CandidateMatchRequest):
    try:
        return match_candidates(req.requirements, req.resumes)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Candidate match failed: {e}")

@router.post("/screen-candidates")
def screen_candidates_route(req: CandidateScreenRequest):
    try:
        return screen_candidates(
            job_title=req.job_title,
            required_skills=req.required_skills,
            required_experience=req.required_experience,
            education=req.education,
            preferred_location=req.preferred_location,
            additional_requirements=req.additional_requirements,
            candidates_required=req.candidates_required,
            resumes=req.resumes,
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Candidate screening failed: {e}")

@router.get("/health")
def health():
    return {"status": "ok", "service": "resumeiq-ai-service"}
