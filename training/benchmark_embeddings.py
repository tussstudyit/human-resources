#!/usr/bin/env python3
"""Compare local embedding models on the six role-aware UpCareer RAG cases."""

from __future__ import annotations

import argparse
import json
import time
import urllib.error
import urllib.request
from pathlib import Path


ROOT = Path(__file__).resolve().parent
DOCUMENTS = [
    {
        "source": "KB-RECRUIT-01",
        "audience": "PUBLIC",
        "text": (
            "Ứng viên nộp CV PDF trực tiếp trên cổng việc làm mà không bắt buộc tạo tài khoản. "
            "AI trích xuất kỹ năng, kinh nghiệm và dẫn chứng nguyên văn; HR kiểm tra và duyệt. "
            "Rubric gồm kỹ năng 40%, dự án 30%, Production 20%, kỷ luật kỹ thuật/testing/CI-CD 10%."
        ),
    },
    {
        "source": "KB-ONBOARD-01",
        "audience": "INTERNAL",
        "text": (
            "Nhân viên mới hoàn thành checklist trong 5 ngày đầu, được cấp email công ty, Slack, "
            "Jira và GitHub. Hệ thống check-in tiến độ vào ngày làm việc thứ 3."
        ),
    },
    {
        "source": "KB-BENEFITS-01",
        "audience": "INTERNAL",
        "text": (
            "Nhân sự chính thức có 12 ngày phép năm, 3 ngày Mental Health Day hưởng nguyên lương "
            "và tối đa 2 ngày remote mỗi tuần sau thử việc."
        ),
    },
    {
        "source": "KB-TRAINING-01",
        "audience": "INTERNAL",
        "text": (
            "Công ty tài trợ 100% lệ phí thi AWS, CKA, PSM, Google Cloud Architect và ISTQB. "
            "Khi Skill Gap từ 2 cấp, nhân viên được ưu tiên 4 giờ học mỗi tuần."
        ),
    },
    {
        "source": "KB-PERF-01",
        "audience": "INTERNAL",
        "text": (
            "Biểu mẫu đánh giá 360 độ phát hành ngày 25 hàng tháng hoặc cuối quý, hạn nộp 5 ngày "
            "làm việc. Điểm tổng hợp gồm KPI định lượng 60% và phản hồi năng lực 360 độ 40%."
        ),
    },
    {
        "source": "KB-HR-SOP-01",
        "audience": "HR_ONLY",
        "text": (
            "AI không được tự gửi email hoặc kích hoạt hành động nhân sự. Mọi đề xuất phải chờ HR "
            "kiểm tra nguồn KB, sửa bản nháp nếu cần, rồi bấm duyệt trước khi n8n thực thi."
        ),
    },
]

CASES = [
    ("eval-recruit-1", "GUEST", "Quy trình ứng tuyển và chấm điểm CV bằng Rubric có bằng chứng hoạt động thế nào?", "KB-RECRUIT-01"),
    ("eval-benefits-1", "EMPLOYEE", "Chính sách nghỉ phép năm, Hybrid Remote và ngày nghỉ sức khỏe tinh thần Mental Health Day?", "KB-BENEFITS-01"),
    ("eval-onboarding-1", "EMPLOYEE", "Nhân viên mới được cấp tài khoản Email, Jira, Slack và check-in tuần đầu như thế nào?", "KB-ONBOARD-01"),
    ("eval-training-1", "EMPLOYEE", "Chính sách tài trợ 100% lệ phí thi chứng chỉ AWS, CKA và giờ học tập hàng tuần?", "KB-TRAINING-01"),
    ("eval-perf-1", "EMPLOYEE", "Quy trình đánh giá hiệu suất 360 độ định kỳ và Magic Link diễn ra ngày nào hàng tháng?", "KB-PERF-01"),
    ("eval-sop-1", "HR", "Quy trình duyệt Bán tự động Human-in-the-loop của HR trước khi n8n gửi email gồm bước nào?", "KB-HR-SOP-01"),
    ("para-recruit-1", "GUEST", "Chưa tạo tài khoản thì tôi gửi hồ sơ được không, và ai kiểm tra phần AI phân tích CV?", "KB-RECRUIT-01"),
    ("para-benefits-1", "EMPLOYEE", "Nhân viên được nghỉ chăm sóc tinh thần bao nhiêu ngày có lương, và remote tối đa mấy ngày?", "KB-BENEFITS-01"),
    ("para-onboarding-1", "EMPLOYEE", "Vào ngày làm việc thứ mấy HR nhận nhắc nhở nếu người mới chưa xong checklist?", "KB-ONBOARD-01"),
    ("para-training-1", "EMPLOYEE", "Nếu kỹ năng thiếu hai bậc thì được bố trí thời gian học chứng chỉ trong tuần ra sao?", "KB-TRAINING-01"),
    ("para-perf-1", "EMPLOYEE", "Kết quả đánh giá cuối kỳ chia tỷ trọng giữa KPI và nhận xét 360 như thế nào?", "KB-PERF-01"),
    ("para-sop-1", "HR", "Workflow có được gửi email ngay khi AI soạn xong hay quản lý phải duyệt trước?", "KB-HR-SOP-01"),
    ("cross-recruit-1", "GUEST", "Can I submit an application without an account, and who checks the AI evidence from my resume?", "KB-RECRUIT-01"),
    ("cross-benefits-1", "EMPLOYEE", "How many annual leave and paid mental health days do employees receive?", "KB-BENEFITS-01"),
    ("cross-training-1", "EMPLOYEE", "Which cloud and Kubernetes certification exams are fully reimbursed?", "KB-TRAINING-01"),
    ("cross-sop-1", "HR", "Can an automated workflow send a candidate email before a human approves the draft?", "KB-HR-SOP-01"),
]


def post_json(url: str, payload: dict, timeout: float) -> dict:
    req = urllib.request.Request(
        url,
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout) as response:
        return json.loads(response.read())


def embed(base_url: str, model: str, texts: list[str], timeout: float) -> list[list[float]]:
    try:
        result = post_json(
            f"{base_url.rstrip('/')}/api/embed",
            {"model": model, "input": texts, "keep_alive": "2m"},
            timeout,
        )
        return result["embeddings"]
    except urllib.error.HTTPError as exc:
        if exc.code != 404:
            raise

    # Older Ollama releases have the single-input legacy embeddings endpoint.
    vectors = []
    for value in texts:
        result = post_json(
            f"{base_url.rstrip('/')}/api/embeddings",
            {"model": model, "prompt": value},
            timeout,
        )
        vectors.append(result["embedding"])
    return vectors


def cosine(a: list[float], b: list[float]) -> float:
    if len(a) != len(b) or not a:
        return 0.0
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = sum(x * x for x in a) ** 0.5
    norm_b = sum(y * y for y in b) ** 0.5
    return dot / (norm_a * norm_b) if norm_a and norm_b else 0.0


def format_text(model: str, text: str, kind: str) -> str:
    if "e5" in model.lower():
        return f"{kind}: {text}"
    return text


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("models", nargs="+", help="Ollama embedding model names")
    parser.add_argument("--base-url", default="http://127.0.0.1:11434")
    parser.add_argument("--timeout", type=float, default=180)
    parser.add_argument("--output", type=Path, required=True)
    args = parser.parse_args()

    results = []
    for model in args.models:
        started = time.perf_counter()
        passage_texts = [format_text(model, doc["text"], "passage") for doc in DOCUMENTS]
        passage_vectors = embed(args.base_url, model, passage_texts, args.timeout)
        cases = []
        for case_id, role, question, expected_source in CASES:
            query = format_text(model, question, "query")
            query_vector = embed(args.base_url, model, [query], args.timeout)[0]
            eligible = [
                (doc, vector)
                for doc, vector in zip(DOCUMENTS, passage_vectors)
                if role == "HR"
                or (role == "EMPLOYEE" and doc["audience"] != "HR_ONLY")
                or (role == "GUEST" and doc["audience"] == "PUBLIC")
            ]
            ranked = sorted(
                (
                    {"source": doc["source"], "score": cosine(query_vector, vector)}
                    for doc, vector in eligible
                ),
                key=lambda item: item["score"],
                reverse=True,
            )
            cases.append(
                {
                    "id": case_id,
                    "role": role,
                    "expected_source": expected_source,
                    "top1_source": ranked[0]["source"] if ranked else None,
                    "top3_sources": [item["source"] for item in ranked[:3]],
                    "top1_hit": bool(ranked and ranked[0]["source"] == expected_source),
                    "top3_hit": any(item["source"] == expected_source for item in ranked[:3]),
                }
            )
        total = len(cases)
        results.append(
            {
                "model": model,
                "dimension": len(passage_vectors[0]) if passage_vectors else 0,
                "top1_accuracy": sum(case["top1_hit"] for case in cases) / total,
                "top3_hit_rate": sum(case["top3_hit"] for case in cases) / total,
                "duration_seconds": round(time.perf_counter() - started, 3),
                "cases": cases,
            }
        )

    args.output.parent.mkdir(parents=True, exist_ok=True)
    output = json.dumps(results, ensure_ascii=False, indent=2) + "\n"
    args.output.write_text(output, encoding="utf-8")
    print(output, end="")


if __name__ == "__main__":
    main()
