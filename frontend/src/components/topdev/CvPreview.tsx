"use client";
import { useEffect, useState, useRef } from "react";
import { ChevronLeft, ChevronRight, ScanText, Trash2 } from "lucide-react";
import { mentionsSkill } from "@/lib/job-skills";
import type { PDFDocumentProxy } from "pdfjs-dist";

export function extractContact(text: string) {
  const email = text.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0];
  const phone = text
    .match(/(?:\+84|0)(?:[ .()-]*\d){9,10}(?!\d)/)?.[0]
    .replace(/[ .()-]/g, "");
  const name = text
    .split(/\r?\n/)
    .slice(0, 5)
    .map((line) =>
      line.trim().replace(/^(họ và tên|full name|name)\s*:\s*/i, ""),
    )
    .find(
      (line) =>
        /^[\p{L}]{2,}(?:\s+[\p{L}]{2,}){1,4}$/u.test(line) &&
        !/(engineer|developer|curriculum|software|resume|profile|kỹ sư|lập trình|backend|frontend|thông tin|liên hệ|designer)/i.test(
          line,
        ),
    );
  return { name, email, phone };
}
export function CvPreview({
  file,
  skills = [],
  clear,
  fill,
}: {
  file: File;
  skills?: string[];
  clear: () => void;
  fill: (v: ReturnType<typeof extractContact>) => void;
}) {
  const [doc, setDoc] = useState<PDFDocumentProxy>();
  const [page, setPage] = useState(1);
  const [message, setMessage] = useState("Đang kiểm tra văn bản…");
  const [text, setText] = useState("");
  const [preview, setPreview] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let active = true;
    let dispose: (() => void) | undefined;
    async function read() {
      if (!file.arrayBuffer) {
        setMessage("Trình duyệt không hỗ trợ xem trước.");
        return;
      }
      const pdf = await import("pdfjs-dist");
      pdf.GlobalWorkerOptions.workerSrc = new URL(
        "pdfjs-dist/build/pdf.worker.min.mjs",
        import.meta.url,
      ).toString();
      const data = await file.arrayBuffer();
      if (!active) return;
      const task = pdf.getDocument({
        data,
        isEvalSupported: false,
        stopAtErrors: true,
      });
      dispose = () => {
        void task.destroy();
      };
      const document = await task.promise;
      if (!active) return;
      setDoc(document);
      let source = "";
      for (let i = 1; i <= Math.min(document.numPages, 3) && active; i++) {
        const pg = await document.getPage(i);
        const content = await pg.getTextContent();
        source +=
          content.items
            .map((x) => ("str" in x ? x.str + (x.hasEOL ? "\n" : " ") : ""))
            .join("") + "\n";
      }
      if (active) {
        setText(source);
        setMessage(
          source.trim().length < 50
            ? "Ít văn bản ở các trang đầu. Nếu CV là ảnh, hãy thay bằng bản PDF có chữ để dễ đánh giá."
            : document.numPages + " trang · Đọc được văn bản",
        );
      }
    }
    read().catch(() => {
      if (active)
        setMessage(
          "Không đọc được bản xem trước. Kiểm tra tệp bị hỏng hoặc có mật khẩu.",
        );
    });
    return () => {
      active = false;
      dispose?.();
    };
  }, [file]);
  useEffect(() => {
    if (!doc || !preview) return;
    let active = true;
    let stop: (() => void) | undefined;
    (async () => {
      const pg = await doc.getPage(page);
      if (!active || !canvas.current) return;
      const initial = pg.getViewport({ scale: 1 });
      const viewport = pg.getViewport({
        scale: Math.min(1200 / initial.width, 1800 / initial.height),
      });
      const el = canvas.current;
      el.width = viewport.width;
      el.height = viewport.height;
      const render = pg.render({ canvas: el, viewport });
      stop = () => render.cancel();
      await render.promise;
    })().catch(() => {
      if (active) setMessage("Không thể hiển thị trang này.");
    });
    return () => {
      active = false;
      stop?.();
    };
  }, [doc, page, preview]);
  const fields = extractContact(text);
  const found = skills.filter((skill) => mentionsSkill(text, skill));
  const missing = skills.filter((skill) => !found.includes(skill));
  const button =
    "rounded-lg bg-white border border-slate-200 py-2 px-3 text-xs font-semibold hover:bg-slate-50 disabled:opacity-50";
  return (
    <div className="mt-3 grid gap-3 text-sm">
      <p role="status" className="text-slate-600">
        {message}
      </p>
      {doc && text.trim().length >= 50 && skills.length > 0 && (
        <details className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3 text-slate-700">
          <summary className="cursor-pointer font-semibold text-indigo-900">
            Từ khóa trong CV · {found.length}/{skills.length} từ trong yêu cầu
          </summary>
          <p className="my-2 text-sm">
            Đối chiếu trên thiết bị trong {Math.min(doc.numPages, 3)} trang đầu.
            Kết quả này không phải điểm đánh giá của nhà tuyển dụng.
          </p>
          {!!found.length && (
            <p>
              <strong>Đã tìm thấy</strong> · {found.join(", ")}
            </p>
          )}
          {!!missing.length && (
            <>
              <p className="mt-1">
                <strong>Chưa tìm thấy</strong> · {missing.join(", ")}
              </p>
              <p className="mt-2">
                Nếu đã sử dụng các công nghệ này, hãy mô tả vai trò và kết quả
                của bạn trong dự án liên quan.
              </p>
            </>
          )}
        </details>
      )}
      <div className="flex flex-wrap gap-2">
        {doc && (
          <button
            type="button"
            className={button}
            onClick={() => setPreview(!preview)}
            aria-expanded={preview}
          >
            {preview ? "Ẩn bản xem trước" : "Xem trước CV"}
          </button>
        )}
        {(fields.email || fields.phone || fields.name) && (
          <button
            type="button"
            className={button}
            onClick={() => {
              fill(fields);
              setMessage(
                "Đã gợi ý thông tin vào các ô trống. Hãy kiểm tra trước khi gửi.",
              );
            }}
          >
            <ScanText className="mr-1 inline" size={16} />
            Điền ô trống từ CV
          </button>
        )}
        <button
          type="button"
          className={button + " text-rose-700"}
          onClick={clear}
        >
          <Trash2 className="mr-1 inline" size={14} />
          Gỡ tệp
        </button>
      </div>
      {doc && preview && (
        <div className="grid gap-2 rounded-xl bg-slate-100 p-3">
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              className={button}
              aria-label="Trang trước"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              <ChevronLeft size={15} />
            </button>
            Trang {page}/{doc.numPages}
            <button
              type="button"
              className={button}
              aria-label="Trang tiếp theo"
              disabled={page === doc.numPages}
              onClick={() => setPage(page + 1)}
            >
              <ChevronRight size={15} />
            </button>
          </div>
          <canvas
            ref={canvas}
            className="mx-auto h-auto w-full max-w-xl bg-white"
            aria-label={"CV trang " + page}
          />
        </div>
      )}
    </div>
  );
}
