import { format } from "date-fns";
import {
  AlignmentType,
  BorderStyle,
  HeadingLevel,
  HeightRule,
  Paragraph,
  Table,
  TableCell,
  TableLayoutType,
  TableRow,
  TextRun,
  UnderlineType,
  VerticalAlign,
  VerticalMergeType,
  WidthType,
} from "docx";
import { Class, Exam, Question, Submission } from "../types";

export type QuestionEval = {
  isCorrect: boolean | null;
  isUnanswered: boolean;
};

export function roundScore(score: number): number {
  const clean = Math.round(Number(score || 0) * 100) / 100;
  return Math.round(clean);
}

export function formatScore(score: number): string {
  if (score === null || score === undefined || Number.isNaN(Number(score))) {
    return "0";
  }
  return String(roundScore(Number(score)));
}

export function formatPoints(points: number): string {
  if (points === null || points === undefined || Number.isNaN(Number(points))) {
    return "0";
  }
  return String(Math.round(Number(points) * 100) / 100);
}

export function calculateExamTotalPoints(exam: Exam | null | undefined): number {
  if (!exam || !Array.isArray(exam.questions)) return 0;
  return Math.round(exam.questions.reduce((sum, q) => sum + Number(q.points || 0), 0) * 100) / 100;
}

export interface QuestionScoreBreakdown {
  correctParts: number;
  totalParts: number;
  earnedPoints: number;
  rawEarnedPoints: number;
}

export function getQuestionScoreBreakdown(
  q: Question,
  answer: any,
  manualGrade?: number
): QuestionScoreBreakdown {
  const maxPoints = Number(q.points || 0);

  if (manualGrade !== undefined) {
    const manual = Number(manualGrade);
    return {
      correctParts: manual >= maxPoints ? 1 : 0,
      totalParts: 1,
      earnedPoints: Math.round(manual * 100) / 100,
      rawEarnedPoints: manual,
    };
  }

  if (q.type === "reorder") {
    const correctItems = Array.isArray(q.options) ? q.options : [];
    const totalParts = correctItems.length;
    if (totalParts === 0 || !Array.isArray(answer) || answer.length === 0) {
      return { correctParts: 0, totalParts, earnedPoints: 0, rawEarnedPoints: 0 };
    }
    let correctParts = 0;
    for (let i = 0; i < totalParts; i++) {
      if (String(answer[i] ?? "").trim() === String(correctItems[i] ?? "").trim()) {
        correctParts += 1;
      }
    }
    const rawEarnedPoints = (correctParts / totalParts) * maxPoints;
    return {
      correctParts,
      totalParts,
      earnedPoints: Math.round(rawEarnedPoints * 100) / 100,
      rawEarnedPoints,
    };
  }

  if (q.type === "drag_and_drop") {
    const keys = Object.keys(q.correctAnswer || {});
    const totalParts = keys.length;
    if (totalParts === 0 || !answer || typeof answer !== "object") {
      return { correctParts: 0, totalParts, earnedPoints: 0, rawEarnedPoints: 0 };
    }
    let correctParts = 0;
    keys.forEach((k) => {
      const stu = String(answer?.[k] ?? "").trim().toLowerCase();
      const cor = String(q.correctAnswer[k] ?? "").trim().toLowerCase();
      if (stu !== "" && stu === cor) {
        correctParts += 1;
      }
    });
    const rawEarnedPoints = (correctParts / totalParts) * maxPoints;
    return {
      correctParts,
      totalParts,
      earnedPoints: Math.round(rawEarnedPoints * 100) / 100,
      rawEarnedPoints,
    };
  }

  const { isCorrect } = evaluateQuestion(q, answer);
  const rawEarnedPoints = isCorrect ? maxPoints : 0;
  return {
    correctParts: isCorrect ? 1 : 0,
    totalParts: 1,
    earnedPoints: Math.round(rawEarnedPoints * 100) / 100,
    rawEarnedPoints,
  };
}

export function calculateRawSubmissionScore(
  questions: Question[],
  answers: Record<string, any>,
  manualGrades?: Record<string, number>
): number {
  let rawScore = 0;
  questions.forEach((q) => {
    const manual = manualGrades?.[q.id];
    if (manual !== undefined) {
      rawScore += Number(manual);
      return;
    }
    rawScore += getQuestionScoreBreakdown(q, answers?.[q.id]).rawEarnedPoints;
  });
  return roundScore(rawScore);
}

export interface SectionScoreBreakdown {
  mcqCount: number;
  essayCount: number;
  mcqPoints: number;
  essayPoints: number;
  rawMcqPoints: number;
  rawEssayPoints: number;
  totalScore: number;
}

export function isMcqQuestion(q: Question): boolean {
  return (
    q.section === "MCQ" ||
    (!q.section && (q.type === "single_choice" || q.type === "multiple_choice"))
  );
}

export function getSectionScoreBreakdown(
  questions: Question[],
  answers: Record<string, any>,
  manualGrades?: Record<string, number>
): SectionScoreBreakdown {
  let mcqCount = 0;
  let essayCount = 0;
  let rawMcqPoints = 0;
  let rawEssayPoints = 0;

  questions.forEach((q) => {
    const manual = manualGrades?.[q.id];
    const earned =
      manual !== undefined
        ? Number(manual)
        : getQuestionScoreBreakdown(q, answers?.[q.id]).rawEarnedPoints;

    if (isMcqQuestion(q)) {
      mcqCount += 1;
      rawMcqPoints += earned;
    } else {
      essayCount += 1;
      rawEssayPoints += earned;
    }
  });

  const round2 = (v: number) => Math.round(v * 100) / 100;

  return {
    mcqCount,
    essayCount,
    mcqPoints: round2(rawMcqPoints),
    essayPoints: round2(rawEssayPoints),
    rawMcqPoints,
    rawEssayPoints,
    totalScore: roundScore(rawMcqPoints + rawEssayPoints),
  };
}

export function evaluateQuestion(
  q: Question,
  answer: any,
  manualGrade?: number
): QuestionEval {
  const isEssayOrPractice = q.type === "essay" || q.type === "practice";

  if (isEssayOrPractice) {
    const isUnanswered =
      q.type === "essay" &&
      (answer === undefined || answer === null || String(answer).trim() === "");
    if (manualGrade !== undefined) {
      return { isCorrect: manualGrade >= q.points, isUnanswered };
    }
    return { isCorrect: null, isUnanswered };
  }

  if (q.type === "single_choice") {
    const isUnanswered = answer === undefined || answer === null || answer === "";
    const isCorrect =
      !isUnanswered &&
      q.correctAnswer !== undefined &&
      q.correctAnswer !== null &&
      Number(answer) === Number(q.correctAnswer);
    return { isCorrect, isUnanswered };
  }

  if (q.type === "multiple_choice") {
    const stuArr = Array.isArray(answer)
      ? Array.from(new Set(answer.map(Number))).sort((a, b) => a - b)
      : [];
    const corArr = Array.isArray(q.correctAnswer)
      ? Array.from(new Set(q.correctAnswer.map(Number))).sort((a, b) => a - b)
      : [];
    const isUnanswered = stuArr.length === 0;
    const isCorrect =
      !isUnanswered &&
      stuArr.length === corArr.length &&
      stuArr.every((v, i) => v === corArr[i]);
    return { isCorrect, isUnanswered };
  }

  if (q.type === "matching") {
    const opts = q.options || [];
    const total = opts.length;
    const answeredCount = opts.filter(
      (opt) => answer?.[opt] && String(answer[opt]).trim() !== ""
    ).length;
    const isUnanswered = answeredCount === 0;
    const allCorrect =
      total > 0 &&
      answeredCount === total &&
      opts.every((opt, idx) => answer?.[opt] === q.matchingOptions?.[idx]);
    return { isCorrect: allCorrect, isUnanswered };
  }

  if (q.type === "reorder") {
    const correctItems = Array.isArray(q.options) ? q.options : [];
    const isUnanswered = !Array.isArray(answer) || answer.length === 0;
    const isCorrect =
      !isUnanswered &&
      correctItems.length > 0 &&
      answer.length === correctItems.length &&
      correctItems.every(
        (item, i) => String(answer[i] ?? "").trim() === String(item ?? "").trim()
      );
    return { isCorrect, isUnanswered };
  }

  if (q.type === "drag_and_drop") {
    const keys = Object.keys(q.correctAnswer || {});
    const isUnanswered =
      !answer ||
      typeof answer !== "object" ||
      keys.every((k) => !String(answer[k] ?? "").trim());
    const allCorrect =
      keys.length > 0 &&
      keys.every(
        (k) =>
          String(answer?.[k] ?? "").trim().toLowerCase() ===
          String(q.correctAnswer[k] ?? "").trim().toLowerCase()
      );
    return { isCorrect: allCorrect, isUnanswered };
  }

  return {
    isCorrect: false,
    isUnanswered: answer === undefined || answer === null || answer === "",
  };
}

export function getOptionCorrectState(q: Question, optIdx: number): boolean {
  if (q.type === "single_choice") {
    return (
      q.correctAnswer !== undefined &&
      q.correctAnswer !== null &&
      Number(q.correctAnswer) === optIdx
    );
  }
  if (q.type === "multiple_choice") {
    return (
      Array.isArray(q.correctAnswer) &&
      q.correctAnswer.map(Number).includes(optIdx)
    );
  }
  return false;
}

export function getSubmissionStats(exam: Exam, sub: Submission) {
  let correct = 0;
  let wrong = 0;
  let essayOrPractice = 0;

  exam.questions.forEach((q) => {
    const answer = sub.answers[q.id];
    const manualGrade = sub.manualGrades?.[q.id];
    const ev = evaluateQuestion(q, answer, manualGrade);
    if (q.type === "essay" || q.type === "practice") {
      essayOrPractice += 1;
    } else if (ev.isCorrect) {
      correct += 1;
    } else {
      wrong += 1;
    }
  });

  return { correct, wrong, essayOrPractice };
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function safeDate(val: any): Date {
  if (val instanceof Date) return val;
  if (val && typeof val.toDate === "function") return val.toDate();
  return new Date();
}

const badgeDataUrlCache: { check?: string; cross?: string } = {};

function getBadgeDataUrl(kind: "check" | "cross"): string {
  const cached = badgeDataUrlCache[kind];
  if (cached) return cached;

  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    const dim = 64;
    canvas.width = dim;
    canvas.height = dim;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.clearRect(0, 0, dim, dim);
      ctx.beginPath();
      ctx.arc(dim / 2, dim / 2, dim / 2 - 2, 0, Math.PI * 2);
      ctx.fillStyle = kind === "check" ? "#10b981" : "#f43f5e";
      ctx.fill();

      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = 8;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      if (kind === "check") {
        ctx.moveTo(18, 33);
        ctx.lineTo(28, 43);
        ctx.lineTo(47, 21);
      } else {
        ctx.moveTo(22, 22);
        ctx.lineTo(42, 42);
        ctx.moveTo(42, 22);
        ctx.lineTo(22, 42);
      }
      ctx.stroke();

      const url = canvas.toDataURL("image/png");
      badgeDataUrlCache[kind] = url;
      return url;
    }
  }

  const svg =
    kind === "check"
      ? `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="#10b981"/><polyline points="18 33 28 43 47 21" fill="none" stroke="#ffffff" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/></svg>`
      : `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><circle cx="32" cy="32" r="30" fill="#f43f5e"/><line x1="22" y1="22" x2="42" y2="42" stroke="#ffffff" stroke-width="8" stroke-linecap="round"/><line x1="42" y1="22" x2="22" y2="42" stroke="#ffffff" stroke-width="8" stroke-linecap="round"/></svg>`;
  const fallback = `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
  badgeDataUrlCache[kind] = fallback;
  return fallback;
}

function checkCircleSvg(size = 15): string {
  const offset = Math.max(1, Math.round((size - 10) / 2));
  return `<img src="${getBadgeDataUrl("check")}" alt="Đúng" width="${size}" height="${size}" style="display: inline-block; width: ${size}px; height: ${size}px; vertical-align: -${offset}px; border: 0; margin: 0;" />`;
}

function crossCircleSvg(size = 15): string {
  const offset = Math.max(1, Math.round((size - 10) / 2));
  return `<img src="${getBadgeDataUrl("cross")}" alt="Sai" width="${size}" height="${size}" style="display: inline-block; width: ${size}px; height: ${size}px; vertical-align: -${offset}px; border: 0; margin: 0;" />`;
}

export interface SubmissionExportParams {
  exam: Exam;
  submission: Submission;
  classes: Class[];
  pdfFontSizeBase: number;
  pdfFontSizeFeedback: number;
  schoolName?: string;
  academicYearName?: string;
}

function formatExamHeaderTitle(examTitle: string, academicYearName?: string): string {
  const cleanTitle = (examTitle || "").trim();
  const cleanYear = (academicYearName || "").trim();
  if (!cleanYear || /năm\s*học/i.test(cleanTitle)) {
    return cleanTitle;
  }
  const yearLabel = /^năm\s*học/i.test(cleanYear) ? cleanYear : `Năm học ${cleanYear}`;
  return cleanTitle ? `${cleanTitle} - ${yearLabel}` : yearLabel;
}

function renderPdfQuestionBody(
  q: Question,
  answer: any,
  manualGrade: number | undefined,
  isUnanswered: boolean,
  baseSize: number
): string {
  const optSize = Math.max(9.5, baseSize - 1);
  const smallSize = Math.max(8.5, baseSize - 2.5);

  if ((q.type === "single_choice" || q.type === "multiple_choice") && q.options) {
    const unansweredBanner = isUnanswered
      ? `<div style="margin-bottom: 4px; color: #000000; font-size: ${smallSize}pt; font-style: italic; font-weight: bold;">${crossCircleSvg(15)} <span style="margin-left: 3px;">Học sinh chưa chọn đáp án cho câu hỏi này</span></div>`
      : "";

    const rows = q.options
      .map((opt, optIdx) => {
        const isSelected = Array.isArray(answer)
          ? answer.map(Number).includes(optIdx)
          : answer !== undefined &&
            answer !== null &&
            answer !== "" &&
            Number(answer) === optIdx;
        const isOptionCorrect = getOptionCorrectState(q, optIdx);

        const isSelectedCorrect = isSelected && isOptionCorrect;
        const isSelectedWrong = isSelected && !isOptionCorrect;
        const isMissedCorrect = !isSelected && isOptionCorrect;

        let textColor = "#000000";
        let letterColor = "#000000";
        const fontWeight = "normal";
        let inlineMarker = "";

        if (isSelectedCorrect) {
          textColor = "#000000";
          letterColor = "#000000";
          inlineMarker = ` <span style="margin-left: 4px;">${checkCircleSvg(15)}</span>`;
        } else if (isSelectedWrong) {
          textColor = "#000000";
          letterColor = "#000000";
          inlineMarker = ` <span style="margin-left: 4px;">${crossCircleSvg(15)}</span>`;
        } else if (isMissedCorrect) {
          textColor = "#000000";
          letterColor = "#000000";
          inlineMarker = ` <span style="margin-left: 4px;">${checkCircleSvg(15)}</span> <span style="color: #000000; font-size: ${smallSize}pt; font-style: italic; font-weight: bold;">(Đáp án đúng)</span>`;
        }

        return `<div style="padding: 0; margin: 0; font-size: ${optSize}pt; line-height: 1.35; color: ${textColor}; font-weight: ${fontWeight}; word-break: break-word;"><span style="color: ${letterColor}; font-weight: bold; margin-right: 4px;">${String.fromCharCode(65 + optIdx)}.</span>${escapeHtml(opt)}${inlineMarker}</div>`;
      })
      .join("");

    return `<div style="padding-left: 16px;">${unansweredBanner}${rows}</div>`;
  }

  if (q.type === "matching" && q.options) {
    const rows = q.options
      .map((opt, i) => {
        const stuVal = answer?.[opt] || "";
        const corVal = q.matchingOptions?.[i] || "";
        const rowOk = stuVal !== "" && stuVal === corVal;

        return `<div style="padding: 0; margin: 0; font-size: ${optSize}pt; line-height: 1.35; word-break: break-word;">
          <span style="font-weight: bold; color: #000000;">${i + 1}. ${escapeHtml(opt)}</span>
          <span style="color: #000000; margin: 0 4px;">→</span>
          <span style="font-weight: bold; color: #000000;">${escapeHtml(stuVal || "Chưa nối")}</span>
          <span style="margin-left: 4px;">${rowOk ? checkCircleSvg(13) : crossCircleSvg(13)}</span>
          ${!rowOk && corVal ? `<span style="margin-left: 5px; color: #000000; font-size: ${smallSize}pt; font-style: italic; font-weight: bold;">(Đúng: ${escapeHtml(corVal)} ${checkCircleSvg(12)})</span>` : ""}
        </div>`;
      })
      .join("");

    return `<div style="padding-left: 16px;">${rows}</div>`;
  }

  if (q.type === "reorder" && q.options) {
    if (!Array.isArray(answer) || answer.length === 0) {
      const correctRows = q.options
        .map(
          (corItem, i) =>
            `<div style="padding: 0; margin: 0; font-size: ${optSize}pt; line-height: 1.35; color: #000000; font-weight: bold;">${i + 1}. ${escapeHtml(corItem)} <span style="margin-left: 4px;">${checkCircleSvg(13)}</span></div>`
        )
        .join("");

      return `
        <div style="padding-left: 16px;">
          <div style="margin-bottom: 2px; color: #000000; font-size: ${smallSize}pt; font-style: italic; font-weight: bold;">${crossCircleSvg(13)} <span style="margin-left: 3px;">Học sinh chưa sắp xếp thứ tự</span></div>
          <div style="font-size: ${smallSize}pt; font-weight: bold; color: #000000; text-transform: uppercase; margin-top: 1px;">Thứ tự đúng:</div>
          ${correctRows}
        </div>
      `;
    }

    const rows = answer
      .map((stuItem: string, i: number) => {
        const corItem = q.options?.[i] || "";
        const posOk = stuItem === corItem;

        return `<div style="padding: 0; margin: 0; font-size: ${optSize}pt; line-height: 1.35; word-break: break-word;">
          <span style="font-weight: bold; color: #000000;">${i + 1}. </span>
          <span style="font-weight: bold; color: #000000;">${escapeHtml(stuItem)}</span>
          <span style="margin-left: 4px;">${posOk ? checkCircleSvg(13) : crossCircleSvg(13)}</span>
          ${!posOk && corItem ? `<span style="margin-left: 5px; color: #000000; font-size: ${smallSize}pt; font-style: italic; font-weight: bold;">(Đúng: ${escapeHtml(corItem)} ${checkCircleSvg(12)})</span>` : ""}
        </div>`;
      })
      .join("");

    return `<div style="padding-left: 16px;">${rows}</div>`;
  }

  if (q.type === "drag_and_drop") {
    const parts = q.text.split(/\[blank\]/);
    const filledHtml = parts
      .map((part, i) => {
        if (i >= parts.length - 1) return escapeHtml(part);
        const stuVal = answer?.[i] || "";
        const corVal = q.correctAnswer?.[i] || "";
        const blankOk =
          stuVal !== "" &&
          String(stuVal).trim().toLowerCase() ===
            String(corVal).trim().toLowerCase();

        const stuSpan = `<span style="color: #000000; font-weight: bold; text-decoration: underline;">${escapeHtml(stuVal || "Bỏ trống")}</span> <span style="margin: 0 2px;">${blankOk ? checkCircleSvg(13) : crossCircleSvg(13)}</span>`;
        const corSpan =
          !blankOk && corVal
            ? `<span style="color: #000000; font-size: ${smallSize}pt; font-style: italic; font-weight: bold;">(Đúng: ${escapeHtml(corVal)} ${checkCircleSvg(12)})</span>`
            : "";
        return `${escapeHtml(part)} ${stuSpan} ${corSpan} `;
      })
      .join("");

    const bankHtml =
      q.options && q.options.length > 0
        ? `<div style="margin-top: 4px; font-size: ${smallSize}pt; color: #475569;"><strong>Các nhãn đáp án đã cho:</strong> ${q.options.map((opt) => escapeHtml(opt)).join(", ")}</div>`
        : "";

    return `
      <div style="padding-left: 16px;">
        <div style="font-size: ${optSize}pt; line-height: 1.7; color: #0f172a;">${filledHtml}</div>
        ${bankHtml}
      </div>
    `;
  }

  if (q.type === "essay") {
    const stuHtml =
      answer && String(answer).trim() !== ""
        ? `<span style="color: #0f172a;">${escapeHtml(answer)}</span>`
        : `<span style="color: #000000; font-style: italic; font-weight: bold;">${crossCircleSvg(13)} <span style="margin-left: 2px;">Học sinh chưa nhập câu trả lời.</span></span>`;

    const refHtml =
      q.correctAnswer && String(q.correctAnswer).trim() !== ""
        ? `<div style="margin-top: 3px; font-size: ${optSize}pt; line-height: 1.45; color: #000000; white-space: pre-wrap; word-break: break-word;">${checkCircleSvg(13)} <strong style="color: #000000; margin-left: 3px;">Đáp án gợi ý / Chuẩn chấm:</strong> <span>${escapeHtml(q.correctAnswer)}</span></div>`
        : "";

    return `
      <div style="padding-left: 16px;">
        <div style="font-size: ${optSize}pt; line-height: 1.5; white-space: pre-wrap; word-break: break-word;"><strong style="color: #334155;">Bài làm của học sinh:</strong> ${stuHtml}</div>
        ${refHtml}
      </div>
    `;
  }

  // practice
  return `
    <div style="padding-left: 16px; font-size: ${optSize}pt; color: #334155; font-style: italic;">
      Học sinh thực hành trực tiếp trên máy tính <span style="font-style: normal; font-weight: bold; color: #1d4ed8;">(${manualGrade !== undefined ? `Điểm chấm: ${manualGrade}/${q.points}đ` : "Chưa có điểm chấm thực hành"})</span>
    </div>
  `;
}

function renderPdfQuestionCard(
  q: Question,
  idx: number,
  _totalQuestions: number,
  sub: Submission,
  baseSize: number
): string {
  const answer = sub.answers[q.id];
  const manualGrade = sub.manualGrades?.[q.id];
  const isEssayOrPractice = q.type === "essay" || q.type === "practice";
  const { isUnanswered } = evaluateQuestion(q, answer, manualGrade);
  const smallSize = Math.max(8.5, baseSize - 2.5);
  const titleSize = Math.max(10, baseSize - 0.5);

  const typeLabel =
    q.type === "essay"
      ? ` <span style="color: #b45309; font-size: ${smallSize}pt; font-weight: bold;">[Tự luận]</span>`
      : q.type === "practice"
        ? ` <span style="color: #1d4ed8; font-size: ${smallSize}pt; font-weight: bold;">[Thực hành]</span>`
        : q.type === "multiple_choice"
          ? ` <span style="color: #4338ca; font-size: ${smallSize}pt; font-weight: bold;">[Chọn nhiều]</span>`
          : "";

  const isPartialType = q.type === "reorder" || q.type === "drag_and_drop";
  const partialBreakdown = isPartialType ? getQuestionScoreBreakdown(q, answer, manualGrade) : null;

  const statusLabel = isEssayOrPractice
    ? ` <span style="color: ${manualGrade !== undefined ? "#1d4ed8" : "#64748b"}; font-size: ${smallSize}pt; font-weight: bold;">— ${manualGrade !== undefined ? `Đã chấm: ${manualGrade}/${q.points}đ` : "Chưa chấm"}</span>`
    : partialBreakdown && partialBreakdown.totalParts > 0
      ? ` <span style="color: #000000; font-size: ${smallSize}pt; font-weight: bold;">— Đúng ${partialBreakdown.correctParts}/${partialBreakdown.totalParts} ý: ${formatPoints(partialBreakdown.earnedPoints)}/${formatPoints(q.points)}đ</span>`
      : "";

  const headerText = q.type === "drag_and_drop" ? "Điền từ vào chỗ trống" : escapeHtml(q.text);

  return `
    <div class="pdf-question-card" style="margin-top: 0; margin-bottom: 0.3pt; padding: 0 0 1px 0; page-break-inside: avoid; break-inside: avoid;">
      <div style="font-size: ${titleSize}pt; font-weight: bold; color: #000000; line-height: 1.25; white-space: pre-wrap; word-break: break-word; margin: 0;"><span style="color: #2563eb;">Câu ${idx + 1}:</span> ${headerText} <span style="color: #475569; font-size: ${smallSize}pt; font-weight: bold; white-space: nowrap;">(${q.points} điểm)</span>${typeLabel}${statusLabel}</div>
      ${renderPdfQuestionBody(q, answer, manualGrade, isUnanswered, baseSize)}
    </div>
  `;
}

export function buildSubmissionPDFHtml({
  exam,
  submission,
  classes,
  pdfFontSizeBase,
  pdfFontSizeFeedback,
  schoolName: schoolNameOverride,
  academicYearName,
}: SubmissionExportParams): string {
  const studentName = submission.studentName;
  const schoolName =
    (schoolNameOverride && schoolNameOverride.trim()) ||
    submission.schoolName ||
    "Trường Tiểu học Thạnh Yên 1";
  const className = classes.find((c) => c.id === submission.classId)?.name || "...";
  const headerExamTitle = formatExamHeaderTitle(exam.title, academicYearName);
  const submittedAtDateOnly = format(safeDate(submission.submittedAt), "dd/MM/yyyy");

  const mcqQuestions = exam.questions.filter((q) => isMcqQuestion(q));
  const essayQuestions = exam.questions.filter((q) => !isMcqQuestion(q));
  const sectionScores = getSectionScoreBreakdown(
    exam.questions,
    submission.answers,
    submission.manualGrades
  );
  const mcqScoreText = sectionScores.mcqCount > 0 ? formatPoints(sectionScores.mcqPoints) : "—";
  const essayScoreText =
    sectionScores.essayCount > 0 ? formatPoints(sectionScores.essayPoints) : "—";
  const totalScoreText = formatScore(sectionScores.totalScore);

  let questionsHtml = "";
  if (mcqQuestions.length > 0 && essayQuestions.length > 0) {
    questionsHtml += `<p style="margin: 8px 0 4px 0; font-size: ${pdfFontSizeBase}pt; font-weight: bold; color: #000000;">I. TRẮC NGHIỆM</p>`;
    questionsHtml += mcqQuestions
      .map((q) => {
        const idx = exam.questions.findIndex((item) => item.id === q.id);
        return renderPdfQuestionCard(q, idx, exam.questions.length, submission, pdfFontSizeBase);
      })
      .join("");

    questionsHtml += `<p style="margin: 10px 0 4px 0; font-size: ${pdfFontSizeBase}pt; font-weight: bold; color: #000000;">II. TỰ LUẬN & THỰC HÀNH</p>`;
    questionsHtml += essayQuestions
      .map((q) => {
        const idx = exam.questions.findIndex((item) => item.id === q.id);
        return renderPdfQuestionCard(q, idx, exam.questions.length, submission, pdfFontSizeBase);
      })
      .join("");
  } else {
    questionsHtml += exam.questions
      .map((q, idx) =>
        renderPdfQuestionCard(q, idx, exam.questions.length, submission, pdfFontSizeBase)
      )
      .join("");
  }

  return `
    <div style="padding: 0 0 18px 0; font-family: 'Times New Roman', serif; color: #000; line-height: 1.3; box-sizing: border-box;">
      <div style="width: 100%; border: 1px solid #000; box-sizing: border-box; margin-bottom: 6px;">
        <div style="display: flex; width: 100%; border-bottom: 1px solid #000; box-sizing: border-box;">
          <div style="width: 42%; border-right: 1px solid #000; box-sizing: border-box; padding: 6px 10px 8px 10px; font-size: ${pdfFontSizeBase}pt; font-weight: bold; line-height: 1.45; text-align: left;">
            <div>${escapeHtml(schoolName)}</div>
            <div>Lớp: ${escapeHtml(className)}</div>
            <div>Họ và tên: ${escapeHtml(studentName)}</div>
          </div>
          <div style="width: 58%; box-sizing: border-box; padding: 6px 10px 8px 10px; font-size: ${pdfFontSizeBase}pt; line-height: 1.45; text-align: center;">
            <div style="font-weight: bold;">${escapeHtml(headerExamTitle)}</div>
            <div style="font-weight: bold;">Môn: ${escapeHtml(exam.subject)} - Lớp ${escapeHtml(exam.grade)}</div>
            <div style="font-weight: bold;">Ngày kiểm tra: ${submittedAtDateOnly}</div>
            ${exam.duration ? `<div style="font-weight: normal;">Thời gian: ${exam.duration} phút</div>` : ""}
          </div>
        </div>
        <div style="display: flex; width: 100%; min-height: 92px; box-sizing: border-box;">
          <div style="width: 19%; border-right: 1px solid #000; box-sizing: border-box; display: flex; flex-direction: column;">
            <div style="flex: 1; border-bottom: 1px solid #000; box-sizing: border-box; padding: 4px 8px; display: flex; align-items: center; justify-content: flex-start; font-size: ${pdfFontSizeBase}pt; font-weight: bold; line-height: 1.25; color: #000000; white-space: nowrap;">TN: <span style="margin-left: 4px;">${mcqScoreText}</span></div>
            <div style="flex: 1; box-sizing: border-box; padding: 4px 8px; display: flex; align-items: center; justify-content: flex-start; font-size: ${pdfFontSizeBase}pt; font-weight: bold; line-height: 1.25; color: #000000; white-space: nowrap;">TL: <span style="margin-left: 4px;">${essayScoreText}</span></div>
          </div>
          <div style="width: 23%; border-right: 1px solid #000; box-sizing: border-box; padding: 6px 8px 10px 8px; display: flex; flex-direction: column; align-items: center; justify-content: flex-start;">
            <div style="font-weight: bold; text-decoration: underline; font-size: ${pdfFontSizeBase}pt; line-height: 1.25; margin-bottom: 6px;">Điểm</div>
            <div style="flex: 1; display: flex; align-items: center; justify-content: center; font-size: 26pt; font-weight: bold; line-height: 1; padding-bottom: 6px; color: #000000;">${totalScoreText}</div>
          </div>
          <div style="width: 58%; box-sizing: border-box; padding: 6px 12px 10px 12px; display: flex; flex-direction: column;">
            <div style="font-weight: bold; text-decoration: underline; font-size: ${pdfFontSizeBase}pt; line-height: 1.25; text-align: center; margin-bottom: 4px;">Nhận xét của giáo viên</div>
            <div style="flex: 1; display: flex; align-items: center; justify-content: flex-start; text-align: left; font-family: 'Great Vibes', cursive; font-weight: 400; font-size: ${Math.round(pdfFontSizeFeedback * 1.55)}pt; line-height: 1.45; letter-spacing: 0.01em; color: #000000; white-space: pre-wrap; word-break: break-word;">${escapeHtml(submission.feedback || "") || "&nbsp;"}</div>
          </div>
        </div>
      </div>

      <div style="margin-top: 2px;">
        ${questionsHtml}
      </div>
      <div style="height: 18px; line-height: 18px; font-size: 1pt;">&nbsp;</div>
    </div>
  `;
}

export function buildSubmissionDocxChildren(
  exam: Exam,
  submission: Submission,
  classes: Class[],
  addPageBreakAfter = false,
  schoolNameOverride?: string,
  academicYearName?: string
): (Paragraph | Table)[] {
  const studentName = submission.studentName;
  const schoolName =
    (schoolNameOverride && schoolNameOverride.trim()) ||
    submission.schoolName ||
    "Trường Tiểu học Thạnh Yên 1";
  const className = classes.find((c) => c.id === submission.classId)?.name || "...";
  const headerExamTitle = formatExamHeaderTitle(exam.title, academicYearName);
  const sectionScores = getSectionScoreBreakdown(
    exam.questions,
    submission.answers,
    submission.manualGrades
  );
  const mcqScoreText = sectionScores.mcqCount > 0 ? formatPoints(sectionScores.mcqPoints) : "—";
  const essayScoreText =
    sectionScores.essayCount > 0 ? formatPoints(sectionScores.essayPoints) : "—";
  const totalScoreText = formatScore(sectionScores.totalScore);
  const submittedAtDateOnly = format(safeDate(submission.submittedAt), "dd/MM/yyyy");

  const cellBorder = { style: BorderStyle.SINGLE, size: 6, color: "000000" };
  const noBorder = { style: BorderStyle.NONE, size: 0, color: "FFFFFF" };

  const rightHeaderParagraphs: Paragraph[] = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 20, after: 20 },
      children: [new TextRun({ text: headerExamTitle, bold: true })],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 20, after: 20 },
      children: [
        new TextRun({ text: `Môn: ${exam.subject} - Lớp ${exam.grade}`, bold: true }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 20, after: 20 },
      children: [
        new TextRun({ text: `Ngày kiểm tra: ${submittedAtDateOnly}`, bold: true }),
      ],
    }),
  ];
  if (exam.duration) {
    rightHeaderParagraphs.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 20, after: 20 },
        children: [new TextRun({ text: `Thời gian: ${exam.duration} phút` })],
      })
    );
  }

  const children: (Paragraph | Table)[] = [
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      columnWidths: [3931, 5429],
      borders: {
        top: cellBorder,
        bottom: cellBorder,
        left: cellBorder,
        right: cellBorder,
        insideHorizontal: noBorder,
        insideVertical: cellBorder,
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              width: { size: 42, type: WidthType.PERCENTAGE },
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: [
                new Paragraph({
                  spacing: { before: 20, after: 20 },
                  children: [new TextRun({ text: schoolName, bold: true })],
                }),
                new Paragraph({
                  spacing: { before: 20, after: 20 },
                  children: [new TextRun({ text: `Lớp: ${className}`, bold: true })],
                }),
                new Paragraph({
                  spacing: { before: 20, after: 20 },
                  children: [new TextRun({ text: `Họ và tên: ${studentName}`, bold: true })],
                }),
              ],
            }),
            new TableCell({
              width: { size: 58, type: WidthType.PERCENTAGE },
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 80, bottom: 80, left: 120, right: 120 },
              children: rightHeaderParagraphs,
            }),
          ],
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      layout: TableLayoutType.FIXED,
      columnWidths: [1778, 2153, 5429],
      borders: {
        top: noBorder,
        bottom: cellBorder,
        left: cellBorder,
        right: cellBorder,
        insideHorizontal: cellBorder,
        insideVertical: cellBorder,
      },
      rows: [
        new TableRow({
          height: { value: 590, rule: HeightRule.ATLEAST },
          children: [
            new TableCell({
              width: { size: 19, type: WidthType.PERCENTAGE },
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 40, bottom: 40, left: 100, right: 80 },
              children: [
                new Paragraph({
                  spacing: { before: 0, after: 0 },
                  alignment: AlignmentType.LEFT,
                  children: [
                    new TextRun({
                      text: `TN: ${mcqScoreText}`,
                      bold: true,
                      color: "000000",
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 23, type: WidthType.PERCENTAGE },
              verticalMerge: VerticalMergeType.RESTART,
              verticalAlign: VerticalAlign.TOP,
              borders: {
                top: noBorder,
                bottom: noBorder,
                left: cellBorder,
                right: cellBorder,
              },
              margins: { top: 80, bottom: 100, left: 100, right: 100 },
              children: [
                new Paragraph({
                  spacing: { before: 0, after: 100 },
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: "Điểm",
                      bold: true,
                      underline: { type: UnderlineType.SINGLE },
                    }),
                  ],
                }),
                new Paragraph({
                  spacing: { before: 80, after: 40 },
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: totalScoreText,
                      bold: true,
                      color: "000000",
                      size: 52,
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 58, type: WidthType.PERCENTAGE },
              verticalMerge: VerticalMergeType.RESTART,
              verticalAlign: VerticalAlign.TOP,
              borders: {
                top: noBorder,
                bottom: noBorder,
                left: cellBorder,
                right: cellBorder,
              },
              margins: { top: 80, bottom: 100, left: 140, right: 140 },
              children: [
                new Paragraph({
                  spacing: { before: 0, after: 100 },
                  alignment: AlignmentType.CENTER,
                  children: [
                    new TextRun({
                      text: "Nhận xét của giáo viên",
                      bold: true,
                      underline: { type: UnderlineType.SINGLE },
                    }),
                  ],
                }),
                new Paragraph({
                  spacing: { before: 40, after: 40 },
                  children: [
                    new TextRun({
                      text: submission.feedback || "",
                      font: "Great Vibes",
                      color: "000000",
                      italics: true,
                      size: 28,
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        new TableRow({
          height: { value: 590, rule: HeightRule.ATLEAST },
          children: [
            new TableCell({
              width: { size: 19, type: WidthType.PERCENTAGE },
              verticalAlign: VerticalAlign.CENTER,
              margins: { top: 40, bottom: 40, left: 100, right: 80 },
              children: [
                new Paragraph({
                  spacing: { before: 0, after: 0 },
                  alignment: AlignmentType.LEFT,
                  children: [
                    new TextRun({
                      text: `TL: ${essayScoreText}`,
                      bold: true,
                      color: "000000",
                    }),
                  ],
                }),
              ],
            }),
            new TableCell({
              width: { size: 23, type: WidthType.PERCENTAGE },
              verticalMerge: VerticalMergeType.CONTINUE,
              borders: {
                top: noBorder,
                bottom: cellBorder,
                left: cellBorder,
                right: cellBorder,
              },
              children: [new Paragraph({ spacing: { before: 0, after: 0 }, children: [] })],
            }),
            new TableCell({
              width: { size: 58, type: WidthType.PERCENTAGE },
              verticalMerge: VerticalMergeType.CONTINUE,
              borders: {
                top: noBorder,
                bottom: cellBorder,
                left: cellBorder,
                right: cellBorder,
              },
              children: [new Paragraph({ spacing: { before: 0, after: 0 }, children: [] })],
            }),
          ],
        }),
      ],
    }),
  ];

  exam.questions.forEach((q, idx) => {
    const answer = submission.answers[q.id];
    const manualGrade = submission.manualGrades?.[q.id];
    const isEssayOrPractice = q.type === "essay" || q.type === "practice";
    const { isUnanswered } = evaluateQuestion(q, answer, manualGrade);

    const isPartialType = q.type === "reorder" || q.type === "drag_and_drop";
    const partialBreakdown = isPartialType ? getQuestionScoreBreakdown(q, answer, manualGrade) : null;

    const statusText = isEssayOrPractice
      ? manualGrade !== undefined
        ? ` — Đã chấm: ${manualGrade}/${q.points}đ`
        : " — Chưa chấm"
      : partialBreakdown && partialBreakdown.totalParts > 0
        ? ` — Đúng ${partialBreakdown.correctParts}/${partialBreakdown.totalParts} ý: ${formatPoints(partialBreakdown.earnedPoints)}/${formatPoints(q.points)}đ`
        : "";
    const statusColor = isEssayOrPractice
      ? manualGrade !== undefined
        ? "1D4ED8"
        : "64748B"
      : "000000";
    const typeText =
      q.type === "essay"
        ? " [Tự luận]"
        : q.type === "practice"
          ? " [Thực hành]"
          : q.type === "multiple_choice"
            ? " [Chọn nhiều]"
            : "";
    const typeColor =
      q.type === "essay" ? "B45309" : q.type === "practice" ? "1D4ED8" : "4338CA";

    const questionRuns: TextRun[] = [
      new TextRun({ text: `Câu ${idx + 1}: `, bold: true, color: "1D4ED8" }),
      new TextRun({
        text: q.type === "drag_and_drop" ? "Điền từ vào chỗ trống" : q.text,
        bold: true,
        color: "0F172A",
      }),
      new TextRun({
        text: ` (${q.points} điểm)`,
        bold: true,
        color: "64748B",
      }),
    ];
    if (typeText) {
      questionRuns.push(new TextRun({ text: typeText, bold: true, color: typeColor }));
    }
    if (statusText) {
      questionRuns.push(new TextRun({ text: statusText, bold: true, color: statusColor }));
    }

    children.push(
      new Paragraph({
        spacing: { before: 6, after: 0 },
        children: questionRuns,
      })
    );

    const indent = { left: 320 };

    if ((q.type === "single_choice" || q.type === "multiple_choice") && q.options) {
      if (isUnanswered) {
        children.push(
          new Paragraph({
            indent,
            spacing: { after: 30 },
            children: [
              new TextRun({ text: "✗ ", bold: true, color: "E11D48" }),
              new TextRun({
                text: "Học sinh chưa chọn đáp án cho câu hỏi này",
                bold: true,
                italics: true,
                color: "000000",
              }),
            ],
          })
        );
      }

      q.options.forEach((opt, optIdx) => {
        const isSelected = Array.isArray(answer)
          ? answer.map(Number).includes(optIdx)
          : answer !== undefined &&
            answer !== null &&
            answer !== "" &&
            Number(answer) === optIdx;
        const isOptionCorrect = getOptionCorrectState(q, optIdx);

        const isSelectedCorrect = isSelected && isOptionCorrect;
        const isSelectedWrong = isSelected && !isOptionCorrect;
        const isMissedCorrect = !isSelected && isOptionCorrect;

        const optionRuns: TextRun[] = [
          new TextRun({
            text: `${String.fromCharCode(65 + optIdx)}. `,
            bold: true,
            color: "000000",
          }),
          new TextRun({
            text: opt,
            bold: false,
            color: "000000",
          }),
        ];

        if (isSelectedCorrect) {
          optionRuns.push(new TextRun({ text: "  ✓", bold: true, color: "059669", size: 28 }));
        } else if (isSelectedWrong) {
          optionRuns.push(new TextRun({ text: "  ✗", bold: true, color: "E11D48", size: 28 }));
        } else if (isMissedCorrect) {
          optionRuns.push(
            new TextRun({ text: "  ✓ ", bold: true, color: "059669", size: 28 }),
            new TextRun({ text: "(Đáp án đúng)", bold: true, italics: true, color: "000000" })
          );
        }

        children.push(
          new Paragraph({
            indent,
            spacing: { before: 0, after: 0 },
            children: optionRuns,
          })
        );
      });
    } else if (q.type === "matching" && q.options) {
      q.options.forEach((opt, i) => {
        const stuVal = answer?.[opt] || "";
        const corVal = q.matchingOptions?.[i] || "";
        const rowOk = stuVal !== "" && stuVal === corVal;

        children.push(
          new Paragraph({
            indent,
            spacing: { after: 30 },
            children: [
              new TextRun({ text: `${i + 1}. ${opt} → `, bold: true, color: "000000" }),
              new TextRun({
                text: `${stuVal || "Chưa nối"} `,
                bold: true,
                color: "000000",
              }),
              new TextRun({
                text: rowOk ? "✓" : "✗",
                bold: true,
                color: rowOk ? "059669" : "E11D48",
              }),
              ...(!rowOk && corVal
                ? [
                    new TextRun({
                      text: `  (Đúng: ${corVal} `,
                      bold: true,
                      italics: true,
                      color: "000000",
                    }),
                    new TextRun({ text: "✓", bold: true, color: "059669" }),
                    new TextRun({ text: ")", bold: true, italics: true, color: "000000" }),
                  ]
                : []),
            ],
          })
        );
      });
    } else if (q.type === "reorder" && q.options) {
      if (!Array.isArray(answer) || answer.length === 0) {
        children.push(
          new Paragraph({
            indent,
            spacing: { after: 30 },
            children: [
              new TextRun({ text: "✗ ", bold: true, color: "E11D48" }),
              new TextRun({
                text: "Học sinh chưa sắp xếp thứ tự",
                bold: true,
                italics: true,
                color: "000000",
              }),
            ],
          }),
          new Paragraph({
            indent,
            spacing: { after: 20 },
            children: [
              new TextRun({ text: "THỨ TỰ ĐÚNG:", bold: true, color: "000000" }),
            ],
          })
        );
        q.options.forEach((corItem, i) => {
          children.push(
            new Paragraph({
              indent,
              spacing: { after: 30 },
              children: [
                new TextRun({
                  text: `${i + 1}. ${corItem}  `,
                  bold: true,
                  color: "000000",
                }),
                new TextRun({ text: "✓", bold: true, color: "059669" }),
              ],
            })
          );
        });
      } else {
        answer.forEach((stuItem: string, i: number) => {
          const corItem = q.options?.[i] || "";
          const posOk = stuItem === corItem;
          children.push(
            new Paragraph({
              indent,
              spacing: { after: 30 },
              children: [
                new TextRun({ text: `${i + 1}. `, bold: true, color: "000000" }),
                new TextRun({
                  text: `${stuItem} `,
                  bold: true,
                  color: "000000",
                }),
                new TextRun({
                  text: posOk ? "✓" : "✗",
                  bold: true,
                  color: posOk ? "059669" : "E11D48",
                }),
                ...(!posOk && corItem
                  ? [
                      new TextRun({
                        text: `  (Đúng: ${corItem} `,
                        bold: true,
                        italics: true,
                        color: "000000",
                      }),
                      new TextRun({ text: "✓", bold: true, color: "059669" }),
                      new TextRun({ text: ")", bold: true, italics: true, color: "000000" }),
                    ]
                  : []),
              ],
            })
          );
        });
      }
    } else if (q.type === "drag_and_drop") {
      const parts = q.text.split(/\[blank\]/);
      const runs: TextRun[] = [];
      parts.forEach((part, i) => {
        if (part) runs.push(new TextRun({ text: part }));
        if (i < parts.length - 1) {
          const stuVal = answer?.[i] || "";
          const corVal = q.correctAnswer?.[i] || "";
          const blankOk =
            stuVal !== "" &&
            String(stuVal).trim().toLowerCase() ===
              String(corVal).trim().toLowerCase();
          runs.push(
            new TextRun({
              text: ` ${stuVal || "Bỏ trống"} `,
              bold: true,
              color: "000000",
            }),
            new TextRun({
              text: blankOk ? "✓" : "✗",
              bold: true,
              color: blankOk ? "059669" : "E11D48",
            }),
            new TextRun({ text: " " })
          );
          if (!blankOk && corVal) {
            runs.push(
              new TextRun({
                text: `(Đúng: ${corVal} `,
                bold: true,
                italics: true,
                color: "000000",
              }),
              new TextRun({ text: "✓", bold: true, color: "059669" }),
              new TextRun({ text: ") ", bold: true, italics: true, color: "000000" })
            );
          }
        }
      });
      children.push(
        new Paragraph({
          indent,
          spacing: { after: 30 },
          children: runs,
        })
      );
      if (q.options && q.options.length > 0) {
        children.push(
          new Paragraph({
            indent,
            spacing: { after: 30 },
            children: [
              new TextRun({ text: "Các nhãn đáp án đã cho: ", bold: true, color: "475569" }),
              new TextRun({ text: q.options.join(", "), color: "475569" }),
            ],
          })
        );
      }
    } else if (q.type === "essay") {
      children.push(
        new Paragraph({
          indent,
          spacing: { after: 30 },
          children: [
            new TextRun({ text: "Bài làm của học sinh: ", bold: true, color: "000000" }),
            ...(answer && String(answer).trim() !== ""
              ? [new TextRun({ text: String(answer), color: "000000" })]
              : [
                  new TextRun({ text: "✗ ", bold: true, color: "E11D48" }),
                  new TextRun({
                    text: "Học sinh chưa nhập câu trả lời.",
                    italics: true,
                    bold: true,
                    color: "000000",
                  }),
                ]),
          ],
        })
      );
      if (q.correctAnswer && String(q.correctAnswer).trim() !== "") {
        children.push(
          new Paragraph({
            indent,
            spacing: { after: 30 },
            children: [
              new TextRun({ text: "✓ ", bold: true, color: "059669" }),
              new TextRun({ text: "Đáp án gợi ý / Chuẩn chấm: ", bold: true, color: "000000" }),
              new TextRun({ text: String(q.correctAnswer), color: "000000" }),
            ],
          })
        );
      }
    } else {
      // practice
      children.push(
        new Paragraph({
          indent,
          spacing: { after: 30 },
          children: [
            new TextRun({
              text: "Học sinh thực hành trực tiếp trên máy tính ",
              color: "334155",
              italics: true,
            }),
            new TextRun({
              text:
                manualGrade !== undefined
                  ? `(Điểm chấm: ${manualGrade}/${q.points}đ)`
                  : "(Chưa có điểm chấm thực hành)",
              bold: true,
              color: "1D4ED8",
            }),
          ],
        })
      );
    }
  });

  if (addPageBreakAfter) {
    children.push(new Paragraph({ text: "", pageBreakBefore: true }));
  }

  return children;
}
