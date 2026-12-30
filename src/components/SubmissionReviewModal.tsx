import React, { useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowRight,
  ArrowUp,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Edit3,
  Eye,
  FileText,
  GripVertical,
  LayoutList,
  MessageSquare,
  RotateCcw,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import { DragDropContext, Draggable, Droppable, DropResult } from "@hello-pangea/dnd";
import { Class, Exam, Submission } from "../types";
import { cn, getStableReorderIds } from "../lib/utils";
import {
  calculateExamTotalPoints,
  calculateRawSubmissionScore,
  evaluateQuestion,
  formatPoints,
  formatScore,
  getOptionCorrectState,
  getQuestionScoreBreakdown,
} from "../lib/submissionExport";

interface SubmissionReviewModalProps {
  selectedSubmission: Submission;
  selectedExam: Exam | undefined;
  classes: Class[];
  isEditing: boolean;
  editingAnswers: Record<string, any>;
  setEditingAnswers: React.Dispatch<React.SetStateAction<Record<string, any>>>;
  editingManualGrades: Record<string, number>;
  setEditingManualGrades: React.Dispatch<React.SetStateAction<Record<string, number>>>;
  editingFeedback: string;
  setEditingFeedback: React.Dispatch<React.SetStateAction<string>>;
  isSaving: boolean;
  onStartEditing: () => void;
  onCancelEditing: () => void;
  onSaveEditing: () => void;
  onGenerateAutoFeedback: () => void;
  onExportPDF: () => void;
  onExportDocx: () => void;
  onClose: () => void;
}

export default function SubmissionReviewModal({
  selectedSubmission,
  selectedExam,
  classes,
  isEditing,
  editingAnswers,
  setEditingAnswers,
  editingManualGrades,
  setEditingManualGrades,
  editingFeedback,
  setEditingFeedback,
  isSaving,
  onStartEditing,
  onCancelEditing,
  onSaveEditing,
  onGenerateAutoFeedback,
  onExportPDF,
  onExportDocx,
  onClose,
}: SubmissionReviewModalProps) {
  const [reviewMode, setReviewMode] = useState<"all" | "step">("all");
  const [currentIdx, setCurrentIdx] = useState(0);
  const questionRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const questions = selectedExam?.questions || [];
  const className = classes.find((c) => c.id === selectedSubmission.classId)?.name || "";

  const stats = useMemo(() => {
    let correct = 0;
    let wrong = 0;
    let essayOrPractice = 0;

    questions.forEach((q) => {
      const answer = isEditing ? editingAnswers[q.id] : selectedSubmission.answers[q.id];
      const manualGrade = isEditing ? editingManualGrades[q.id] : selectedSubmission.manualGrades?.[q.id];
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
  }, [questions, isEditing, editingAnswers, editingManualGrades, selectedSubmission]);

  const displayedScore = useMemo(() => {
    if (!selectedExam) return selectedSubmission.score;
    const activeAnswers = isEditing ? editingAnswers : selectedSubmission.answers;
    const activeManual = isEditing ? editingManualGrades : selectedSubmission.manualGrades;
    return calculateRawSubmissionScore(questions, activeAnswers, activeManual);
  }, [selectedExam, isEditing, selectedSubmission, questions, editingAnswers, editingManualGrades]);

  const effectiveMode = isEditing ? "all" : reviewMode;
  const visibleQuestions =
    effectiveMode === "step" && questions[currentIdx]
      ? [{ q: questions[currentIdx], idx: currentIdx }]
      : questions.map((q, idx) => ({ q, idx }));

  const handleReorderDragEnd = (qId: string, currentItems: string[], result: DropResult) => {
    if (!result.destination || result.destination.index === result.source.index) return;
    const next = [...currentItems];
    const [moved] = next.splice(result.source.index, 1);
    next.splice(result.destination.index, 0, moved);
    setEditingAnswers((prev) => ({ ...prev, [qId]: next }));
  };

  const handleReorderMove = (qId: string, currentItems: string[], fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= currentItems.length) return;
    const next = [...currentItems];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setEditingAnswers((prev) => ({ ...prev, [qId]: next }));
  };

  const jumpToQuestion = (idx: number, qId: string) => {
    setCurrentIdx(idx);
    if (effectiveMode === "all") {
      const el = questionRefs.current[qId];
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 backdrop-blur-sm p-3 md:p-6">
      <div className="bg-white rounded-[28px] shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in duration-200">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap justify-between items-center gap-3 bg-slate-50/70">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-serif text-xl md:text-2xl text-slate-900 font-black italic truncate">
                {selectedSubmission.studentName}
              </h3>
              {className && (
                <span className="px-2 py-0.5 rounded-md bg-blue-100 text-blue-700 text-[10px] font-black uppercase tracking-wider">
                  {className}
                </span>
              )}
            </div>
            <p className="text-slate-500 text-xs mt-0.5 truncate max-w-[460px]">
              {selectedExam?.title}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {!isEditing ? (
              <>
                <div className="hidden sm:flex items-center bg-white p-1 rounded-xl border border-slate-200 shadow-sm">
                  <button
                    onClick={() => setReviewMode("all")}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all",
                      reviewMode === "all"
                        ? "bg-slate-900 text-white shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    )}
                    title="Xem toàn bộ các câu hỏi"
                  >
                    <LayoutList size={13} />
                    Tất cả
                  </button>
                  <button
                    onClick={() => setReviewMode("step")}
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all",
                      reviewMode === "step"
                        ? "bg-blue-600 text-white shadow-sm"
                        : "text-slate-500 hover:text-slate-800"
                    )}
                    title="Xem từng câu giống lúc học sinh làm bài"
                  >
                    <Eye size={13} />
                    Từng câu
                  </button>
                </div>

                <button
                  onClick={onStartEditing}
                  className="flex items-center gap-1.5 bg-blue-50 text-blue-600 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-blue-100 transition-all border border-blue-100"
                >
                  <Edit3 size={13} />
                  Điều chỉnh
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  onClick={onSaveEditing}
                  disabled={isSaving}
                  className="bg-emerald-600 text-white px-4 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-emerald-700 transition-all shadow-md disabled:opacity-50"
                >
                  {isSaving ? "Đang lưu..." : "Lưu thay đổi"}
                </button>
                <button
                  onClick={onCancelEditing}
                  className="bg-slate-200 text-slate-600 px-3 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest hover:bg-slate-300 transition-all"
                >
                  Hủy
                </button>
              </div>
            )}

            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-rose-500 transition-all"
              title="Đóng"
            >
              <XCircle size={22} />
            </button>
          </div>
        </div>

        {/* Summary & Quick Question Selector Bar */}
        {questions.length > 0 && (
          <div className="px-6 py-3 bg-white border-b border-slate-100 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-black uppercase tracking-wider">
                  <Check size={12} strokeWidth={3} />
                  Đúng: {stats.correct}
                </span>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-black uppercase tracking-wider">
                  <X size={12} strokeWidth={3} />
                  Sai: {stats.wrong}
                </span>
                {stats.essayOrPractice > 0 && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 text-[10px] font-black uppercase tracking-wider">
                    Tự luận/Thực hành: {stats.essayOrPractice}
                  </span>
                )}
              </div>

              {!isEditing && (
                <div className="flex sm:hidden items-center bg-slate-50 p-0.5 rounded-lg border border-slate-200">
                  <button
                    onClick={() => setReviewMode("all")}
                    className={cn(
                      "px-2.5 py-1 rounded-md text-[9px] font-black uppercase tracking-wider",
                      reviewMode === "all" ? "bg-slate-900 text-white" : "text-slate-500"
                    )}
                  >
                    Tất cả
                  </button>
                  <button
                    onClick={() => setReviewMode("step")}
                    className={cn(
                      "px-2.5 py-1 rounded-md text-[9px] font-black uppercase tracking-wider",
                      reviewMode === "step" ? "bg-blue-600 text-white" : "text-slate-500"
                    )}
                  >
                    Từng câu
                  </button>
                </div>
              )}

              {!isEditing && (
                <div className="hidden lg:flex items-center gap-3 text-[10px] font-bold text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <span className="w-4 h-4 rounded-full bg-emerald-500 text-white inline-flex items-center justify-center">
                      <Check size={10} strokeWidth={3} />
                    </span>
                    Đáp án đúng
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <span className="w-4 h-4 rounded-full bg-rose-500 text-white inline-flex items-center justify-center">
                      <X size={10} strokeWidth={3} />
                    </span>
                    Học sinh chọn sai
                  </span>
                </div>
              )}
            </div>

            {/* Question Jump Numbers */}
            <div className="flex flex-wrap items-center gap-1.5">
              {questions.map((q, idx) => {
                const answer = isEditing ? editingAnswers[q.id] : selectedSubmission.answers[q.id];
                const manualGrade = isEditing ? editingManualGrades[q.id] : selectedSubmission.manualGrades?.[q.id];
                const ev = evaluateQuestion(q, answer, manualGrade);
                const isEssayOrPractice = q.type === "essay" || q.type === "practice";
                const isCurrent = effectiveMode === "step" && idx === currentIdx;

                return (
                  <button
                    key={q.id}
                    onClick={() => jumpToQuestion(idx, q.id)}
                    className={cn(
                      "w-8 h-8 rounded-lg text-[11px] font-black transition-all flex items-center justify-center border-2",
                      isCurrent && "ring-2 ring-blue-500 ring-offset-1 scale-110",
                      isEssayOrPractice
                        ? "bg-amber-50 border-amber-200 text-amber-700 hover:border-amber-400"
                        : ev.isCorrect
                          ? "bg-emerald-50 border-emerald-300 text-emerald-700 hover:border-emerald-500"
                          : "bg-rose-50 border-rose-300 text-rose-700 hover:border-rose-500"
                    )}
                    title={
                      isEssayOrPractice
                        ? `Câu ${idx + 1} (${q.type === "essay" ? "Tự luận" : "Thực hành"})`
                        : `Câu ${idx + 1}: ${ev.isCorrect ? "Đúng" : "Sai"}`
                    }
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Body */}
        <div
          className={cn(
            "flex-1 overflow-y-auto custom-scrollbar",
            isEditing ? "bg-[#F0F7FF]/60 p-4 md:p-6 space-y-6" : "bg-white px-6 py-4 md:px-8 md:py-5 space-y-2.5"
          )}
        >
          {visibleQuestions.map(({ q, idx }) => {
            const answer = isEditing ? editingAnswers[q.id] : selectedSubmission.answers[q.id];
            const manualGrade = isEditing ? editingManualGrades[q.id] : selectedSubmission.manualGrades?.[q.id];
            const isEssayOrPractice = q.type === "essay" || q.type === "practice";
            const isPartialType = q.type === "reorder" || q.type === "drag_and_drop";
            const partialBreakdown = isPartialType ? getQuestionScoreBreakdown(q, answer, manualGrade) : null;
            const { isUnanswered } = evaluateQuestion(q, answer, manualGrade);

            return (
              <div
                key={q.id}
                ref={(el) => {
                  questionRefs.current[q.id] = el;
                }}
                className={cn(
                  "scroll-mt-4",
                  isEditing
                    ? "bg-white p-5 md:p-7 rounded-[24px] border-2 border-blue-200 shadow-sm transition-all"
                    : "py-0.5"
                )}
              >
                {/* Question Header: label + text + points inline on same line */}
                <div className={cn(isEditing ? "mb-5" : "mb-1")}>
                  <h4 className="text-base md:text-[17px] font-serif text-black leading-snug font-black whitespace-pre-wrap break-words">
                    <span className="text-blue-600 mr-1.5">Câu {idx + 1}:</span>
                    {q.type === "drag_and_drop" ? "Điền từ vào chỗ trống" : q.text}
                    <span className="text-slate-500 font-sans font-bold text-xs md:text-sm ml-1.5 whitespace-nowrap">
                      ({q.points} điểm)
                    </span>
                    {q.type === "practice" && (
                      <span className="text-blue-700 font-sans text-xs font-bold ml-1.5 whitespace-nowrap">
                        [Thực hành]
                      </span>
                    )}
                    {q.type === "essay" && (
                      <span className="text-amber-700 font-sans text-xs font-bold ml-1.5 whitespace-nowrap">
                        [Tự luận]
                      </span>
                    )}
                    {q.type === "multiple_choice" && (
                      <span className="text-indigo-700 font-sans text-xs font-bold ml-1.5 whitespace-nowrap">
                        [Chọn nhiều]
                      </span>
                    )}
                    {q.type === "reorder" && (
                      <span className="text-violet-700 font-sans text-xs font-bold ml-1.5 whitespace-nowrap">
                        [Sắp xếp]
                      </span>
                    )}
                    {q.type === "drag_and_drop" && (
                      <span className="text-cyan-700 font-sans text-xs font-bold ml-1.5 whitespace-nowrap">
                        [Kéo thả]
                      </span>
                    )}
                    {!isEditing && isEssayOrPractice && (
                      <span
                        className={cn(
                          "font-sans text-xs font-bold ml-2 whitespace-nowrap",
                          manualGrade !== undefined ? "text-blue-700" : "text-slate-500"
                        )}
                      >
                        — {manualGrade !== undefined ? `Đã chấm: ${manualGrade}/${q.points}đ` : "Chưa chấm"}
                      </span>
                    )}
                    {!isEditing && partialBreakdown && partialBreakdown.totalParts > 0 && (
                      <span className="font-sans text-xs font-bold ml-2 whitespace-nowrap text-slate-700">
                        — Đúng {partialBreakdown.correctParts}/{partialBreakdown.totalParts} ý: {formatPoints(partialBreakdown.earnedPoints)}/{formatPoints(q.points)}đ
                      </span>
                    )}
                  </h4>
                </div>

                {/* Practice / Essay Manual Grade Input in Edit Mode */}
                {isEditing && isEssayOrPractice && (
                  <div className="mb-5 p-4 bg-blue-50/40 border border-blue-100 rounded-2xl space-y-3">
                    <div className="flex items-center justify-between">
                      <p className="text-[10px] font-black uppercase tracking-widest text-blue-600">
                        Nhập điểm thủ công:
                      </p>
                      <p className="text-[10px] font-bold text-slate-500">Tối đa: {q.points}đ</p>
                    </div>
                    <div className="flex items-center gap-3">
                      <input
                        type="number"
                        min="0"
                        max={q.points}
                        step="0.25"
                        value={editingManualGrades[q.id] ?? ""}
                        onChange={(e) => {
                          const val = e.target.value === "" ? 0 : parseFloat(e.target.value);
                          const cappedVal = Math.min(Math.max(0, val), q.points);
                          setEditingManualGrades((prev) => ({ ...prev, [q.id]: cappedVal }));
                        }}
                        className="flex-1 px-4 py-2 rounded-xl text-sm font-bold bg-white border-2 border-slate-200 focus:border-blue-500 outline-none transition-all"
                        placeholder="Nhập số điểm..."
                      />
                      <div className="px-4 py-2 bg-white rounded-xl text-xs font-bold text-slate-500 border border-slate-200">
                        /{q.points}đ
                      </div>
                    </div>
                  </div>
                )}

                {/* SINGLE CHOICE & MULTIPLE CHOICE */}
                {(q.type === "single_choice" || q.type === "multiple_choice") && q.options && (
                  <div className={cn(isEditing ? "space-y-3" : "pl-5 space-y-0.5")}>
                    {!isEditing && isUnanswered && (
                      <div className="flex items-center gap-1.5 text-rose-600 text-sm italic font-semibold mb-1">
                        <span className="w-4 h-4 rounded-full bg-rose-500 text-white inline-flex items-center justify-center shrink-0">
                          <X size={10} strokeWidth={3.5} />
                        </span>
                        Học sinh chưa chọn đáp án cho câu hỏi này
                      </div>
                    )}

                    <div className={cn("grid grid-cols-1", isEditing ? "gap-3" : "gap-0.5")}>
                      {q.options.map((opt, optIdx) => {
                        const isSelected = Array.isArray(answer)
                          ? answer.map(Number).includes(optIdx)
                          : answer !== undefined && answer !== null && answer !== "" && Number(answer) === optIdx;
                        const isOptionCorrect = getOptionCorrectState(q, optIdx);

                        if (isEditing) {
                          return (
                            <button
                              key={optIdx}
                              onClick={() => {
                                if (q.type === "single_choice") {
                                  setEditingAnswers((prev) => ({ ...prev, [q.id]: optIdx }));
                                } else {
                                  const current = Array.isArray(answer) ? answer.map(Number) : [];
                                  const next = current.includes(optIdx)
                                    ? current.filter((i) => i !== optIdx)
                                    : [...current, optIdx].sort((a, b) => a - b);
                                  setEditingAnswers((prev) => ({ ...prev, [q.id]: next }));
                                }
                              }}
                              className={cn(
                                "p-4 rounded-2xl border-2 text-left transition-all flex items-center justify-between gap-4",
                                isSelected
                                  ? "bg-blue-50 border-blue-500 text-blue-800 shadow-sm"
                                  : "bg-white border-slate-200 text-slate-600 hover:border-blue-300"
                              )}
                            >
                              <div className="flex items-center gap-3.5 flex-1 min-w-0">
                                <span
                                  className={cn(
                                    "w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black shrink-0",
                                    isSelected ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-500"
                                  )}
                                >
                                  {String.fromCharCode(65 + optIdx)}
                                </span>
                                <span className="text-sm md:text-base font-bold leading-snug whitespace-pre-wrap break-words">
                                  {opt}
                                </span>
                              </div>
                              <div
                                className={cn(
                                  "w-6 h-6 border-2 flex items-center justify-center shrink-0",
                                  q.type === "single_choice" ? "rounded-full" : "rounded-lg",
                                  isSelected ? "border-blue-500 bg-blue-500 text-white" : "border-slate-200"
                                )}
                              >
                                {isSelected && <Check size={14} strokeWidth={3} />}
                              </div>
                            </button>
                          );
                        }

                        // REVIEW MODE: Borderless clean exam sheet with inline ✓ / ✗ right behind the answer
                        const isSelectedCorrect = isSelected && isOptionCorrect;
                        const isSelectedWrong = isSelected && !isOptionCorrect;
                        const isMissedCorrect = !isSelected && isOptionCorrect;

                        return (
                          <div
                            key={optIdx}
                            className={cn(
                              "text-sm md:text-[15px] leading-snug whitespace-pre-wrap break-words font-normal",
                              (isSelectedCorrect || isMissedCorrect) && "text-emerald-800",
                              isSelectedWrong && "text-rose-700",
                              !isSelected && !isOptionCorrect && "text-black"
                            )}
                          >
                            <span
                              className={cn(
                                "mr-1.5 font-bold",
                                (isSelectedCorrect || isMissedCorrect) && "text-emerald-700",
                                isSelectedWrong && "text-rose-600",
                                !isSelected && !isOptionCorrect && "text-black"
                              )}
                            >
                              {String.fromCharCode(65 + optIdx)}.
                            </span>
                            <span>{opt}</span>
                            {isSelectedCorrect && (
                              <span
                                className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-500 text-white ml-2 align-middle"
                                title="Học sinh chọn đúng"
                              >
                                <Check size={12} strokeWidth={3.5} />
                              </span>
                            )}
                            {isSelectedWrong && (
                              <span
                                className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-rose-500 text-white ml-2 align-middle"
                                title="Học sinh chọn sai"
                              >
                                <X size={12} strokeWidth={3.5} />
                              </span>
                            )}
                            {isMissedCorrect && (
                              <span className="inline-flex items-center gap-1 ml-2 align-middle">
                                <span
                                  className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-emerald-500 text-white"
                                  title="Đáp án đúng"
                                >
                                  <Check size={12} strokeWidth={3.5} />
                                </span>
                                <span className="text-xs font-semibold italic text-emerald-700">
                                  (Đáp án đúng)
                                </span>
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* MATCHING */}
                {q.type === "matching" && q.options && (
                  <div className="pl-5 space-y-1.5">
                    {q.options.map((opt, i) => {
                      const stuVal = answer?.[opt] || "";
                      const corVal = q.matchingOptions?.[i] || "";
                      const rowOk = stuVal !== "" && stuVal === corVal;

                      return (
                        <div
                          key={i}
                          className="text-sm md:text-[15px] leading-relaxed whitespace-pre-wrap break-words"
                        >
                          <span className="font-bold text-slate-800 mr-1.5">{i + 1}. {opt}</span>
                          <ArrowRight size={14} className="inline text-slate-400 mx-1 align-middle" />
                          <span className={cn("font-bold", rowOk ? "text-emerald-700" : "text-rose-700")}>
                            {stuVal || "Chưa nối"}
                          </span>
                          <span
                            className={cn(
                              "inline-flex items-center justify-center w-4 h-4 rounded-full text-white ml-1.5 align-middle",
                              rowOk ? "bg-emerald-500" : "bg-rose-500"
                            )}
                          >
                            {rowOk ? (
                              <Check size={10} strokeWidth={3.5} />
                            ) : (
                              <X size={10} strokeWidth={3.5} />
                            )}
                          </span>
                          {!rowOk && corVal && (
                            <span className="ml-2 text-xs md:text-sm font-semibold italic text-emerald-700">
                              (Đúng: {corVal}{" "}
                              <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-500 text-white align-middle not-italic">
                                <Check size={10} strokeWidth={3.5} />
                              </span>
                              )
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* REORDER */}
                {q.type === "reorder" && q.options && (
                  <div className={cn(isEditing ? "space-y-3" : "pl-5 space-y-1.5")}>
                    {isEditing ? (
                      (() => {
                        const hasStudentOrder = Array.isArray(answer) && answer.length > 0;
                        const currentItems: string[] = hasStudentOrder
                          ? [...answer]
                          : [...q.options!];
                        const isAllCorrect =
                          hasStudentOrder &&
                          JSON.stringify(currentItems) === JSON.stringify(q.options);

                        return (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                              <div className="flex items-center gap-2 text-[11px] font-bold">
                                {!hasStudentOrder ? (
                                  <span className="text-amber-700">
                                    Học sinh chưa sắp xếp — kéo thả hoặc bấm mũi tên để thiết lập lại
                                  </span>
                                ) : isAllCorrect ? (
                                  <span className="text-emerald-700 inline-flex items-center gap-1">
                                    <Check size={14} strokeWidth={3} />
                                    Đúng {partialBreakdown?.correctParts}/{partialBreakdown?.totalParts} ý — {formatPoints(partialBreakdown?.earnedPoints || 0)}/{formatPoints(q.points)}đ
                                  </span>
                                ) : (
                                  <span className="text-slate-700 inline-flex items-center gap-1">
                                    Đúng {partialBreakdown?.correctParts ?? 0}/{partialBreakdown?.totalParts ?? q.options!.length} ý ({formatPoints(partialBreakdown?.earnedPoints ?? 0)}/{formatPoints(q.points)}đ) — kéo thả hoặc bấm mũi tên để điều chỉnh
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingAnswers((prev) => ({
                                      ...prev,
                                      [q.id]: [...(q.options || [])],
                                    }))
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-black uppercase tracking-wider hover:bg-emerald-100 transition-all inline-flex items-center gap-1"
                                >
                                  <Check size={12} strokeWidth={3} />
                                  Đặt đúng đáp án
                                </button>
                                {hasStudentOrder && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setEditingAnswers((prev) => ({ ...prev, [q.id]: [] }))
                                    }
                                    className="px-2.5 py-1 rounded-lg bg-white text-slate-500 border border-slate-200 text-[10px] font-black uppercase tracking-wider hover:text-rose-600 hover:border-rose-200 transition-all inline-flex items-center gap-1"
                                  >
                                    <RotateCcw size={11} />
                                    Xóa lựa chọn
                                  </button>
                                )}
                              </div>
                            </div>

                            <DragDropContext
                              onDragEnd={(result) =>
                                handleReorderDragEnd(q.id, currentItems, result)
                              }
                            >
                              <Droppable droppableId={`review-edit-reorder-${q.id}`}>
                                {(provided) => {
                                  const stableIds = getStableReorderIds(currentItems, `review-reorder-${q.id}`);
                                  return (
                                    <div
                                      {...provided.droppableProps}
                                      ref={provided.innerRef}
                                      className="space-y-2"
                                    >
                                      {currentItems.map((item, i) => {
                                        const posOk = hasStudentOrder && String(item ?? "").trim() === String(q.options?.[i] ?? "").trim();
                                        const DraggableAny = Draggable as any;
                                        const dragId = stableIds[i];
                                        return (
                                          <DraggableAny
                                            key={dragId}
                                            draggableId={dragId}
                                            index={i}
                                          >
                                          {(dragProvided: any, snapshot: any) => (
                                            <div
                                              ref={dragProvided.innerRef}
                                              {...dragProvided.draggableProps}
                                              className={cn(
                                                "flex items-center gap-3 p-3 rounded-xl border-2 bg-white transition-all",
                                                snapshot.isDragging
                                                  ? "border-blue-500 shadow-xl scale-[1.01] z-50"
                                                  : !hasStudentOrder
                                                    ? "border-dashed border-slate-300"
                                                    : posOk
                                                      ? "border-emerald-200 bg-emerald-50/30"
                                                      : "border-rose-200 bg-rose-50/30"
                                              )}
                                            >
                                              <div
                                                {...dragProvided.dragHandleProps}
                                                className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 cursor-grab active:cursor-grabbing shrink-0"
                                                title="Kéo để đổi vị trí"
                                              >
                                                <GripVertical size={18} />
                                              </div>
                                              <span
                                                className={cn(
                                                  "w-7 h-7 rounded-full flex items-center justify-center text-xs font-black shrink-0",
                                                  !hasStudentOrder
                                                    ? "bg-slate-200 text-slate-600"
                                                    : posOk
                                                      ? "bg-emerald-500 text-white"
                                                      : "bg-rose-500 text-white"
                                                )}
                                              >
                                                {i + 1}
                                              </span>
                                              <span className="flex-1 text-sm md:text-[15px] font-bold text-slate-800 whitespace-pre-wrap break-words">
                                                {item}
                                              </span>
                                              <div className="flex items-center gap-1 shrink-0">
                                                <button
                                                  type="button"
                                                  disabled={i === 0}
                                                  onClick={() =>
                                                    handleReorderMove(q.id, currentItems, i, i - 1)
                                                  }
                                                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-blue-600 hover:border-blue-300 disabled:opacity-30 transition-all"
                                                  title="Di chuyển lên"
                                                >
                                                  <ArrowUp size={14} />
                                                </button>
                                                <button
                                                  type="button"
                                                  disabled={i === currentItems.length - 1}
                                                  onClick={() =>
                                                    handleReorderMove(q.id, currentItems, i, i + 1)
                                                  }
                                                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-blue-600 hover:border-blue-300 disabled:opacity-30 transition-all"
                                                  title="Di chuyển xuống"
                                                >
                                                  <ArrowDown size={14} />
                                                </button>
                                              </div>
                                            </div>
                                          )}
                                        </DraggableAny>
                                      );
                                    })}
                                      {provided.placeholder}
                                    </div>
                                  );
                                }}
                              </Droppable>
                            </DragDropContext>

                            <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/80 space-y-1">
                              <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700">
                                Thứ tự đáp án đúng để đối chiếu:
                              </p>
                              <div className="space-y-0.5">
                                {q.options!.map((corItem, i) => (
                                  <p key={i} className="text-xs font-semibold text-emerald-800">
                                    {i + 1}. {corItem}
                                  </p>
                                ))}
                              </div>
                            </div>
                          </div>
                        );
                      })()
                    ) : !Array.isArray(answer) || answer.length === 0 ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center gap-1.5 text-rose-600 text-sm italic font-semibold">
                          <span className="w-4 h-4 rounded-full bg-rose-500 text-white inline-flex items-center justify-center shrink-0">
                            <X size={10} strokeWidth={3.5} />
                          </span>
                          Học sinh chưa sắp xếp thứ tự
                        </div>
                        <p className="text-xs font-bold text-emerald-700 uppercase tracking-wide pt-0.5">
                          Thứ tự đúng:
                        </p>
                        {q.options.map((corItem, i) => (
                          <div key={i} className="text-sm md:text-[15px] leading-relaxed text-emerald-800 font-bold">
                            <span className="mr-1.5">{i + 1}.</span>
                            {corItem}
                            <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-500 text-white ml-1.5 align-middle">
                              <Check size={10} strokeWidth={3.5} />
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      answer.map((stuItem: string, i: number) => {
                        const corItem = q.options?.[i] || "";
                        const posOk = stuItem === corItem;

                        return (
                          <div
                            key={i}
                            className="text-sm md:text-[15px] leading-relaxed whitespace-pre-wrap break-words"
                          >
                            <span className="font-bold text-slate-700 mr-1.5">{i + 1}.</span>
                            <span className={cn("font-bold", posOk ? "text-emerald-800" : "text-rose-700")}>
                              {stuItem}
                            </span>
                            <span
                              className={cn(
                                "inline-flex items-center justify-center w-4 h-4 rounded-full text-white ml-1.5 align-middle",
                                posOk ? "bg-emerald-500" : "bg-rose-500"
                              )}
                            >
                              {posOk ? (
                                <Check size={10} strokeWidth={3.5} />
                              ) : (
                                <X size={10} strokeWidth={3.5} />
                              )}
                            </span>
                            {!posOk && corItem && (
                              <span className="ml-2 text-xs md:text-sm font-semibold italic text-emerald-700">
                                (Đúng: {corItem}{" "}
                                <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-500 text-white align-middle not-italic">
                                  <Check size={10} strokeWidth={3.5} />
                                </span>
                                )
                              </span>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                )}

                {/* DRAG AND DROP (Fill in the blank) */}
                {q.type === "drag_and_drop" && (
                  <div className={cn(isEditing ? "space-y-3" : "pl-5 space-y-2")}>
                    {isEditing ? (
                      (() => {
                        const parts = q.text.split(/\[blank\]/);
                        const blanksCount = Math.max(0, parts.length - 1);
                        const currentMap: Record<string, string> =
                          answer && typeof answer === "object" ? { ...answer } : {};
                        const wordBank = Array.from(
                          new Set(
                            [
                              ...(q.options || []),
                              ...Object.values(q.correctAnswer || {}).map((v) => String(v ?? "")),
                            ]
                              .map((w) => w.trim())
                              .filter(Boolean)
                          )
                        );
                        const allBlanksOk =
                          blanksCount > 0 &&
                          Array.from({ length: blanksCount }).every((_, bi) => {
                            const sVal = String(currentMap[bi] ?? "").trim().toLowerCase();
                            const cVal = String(q.correctAnswer?.[bi] ?? "").trim().toLowerCase();
                            return sVal !== "" && sVal === cVal;
                          });

                        return (
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                              <span
                                className={cn(
                                  "text-[11px] font-bold inline-flex items-center gap-1",
                                  allBlanksOk ? "text-emerald-700" : "text-slate-600"
                                )}
                              >
                                {allBlanksOk ? (
                                  <>
                                    <Check size={14} strokeWidth={3} />
                                    Đúng {partialBreakdown?.correctParts}/{partialBreakdown?.totalParts} ý — {formatPoints(partialBreakdown?.earnedPoints || 0)}/{formatPoints(q.points)}đ
                                  </>
                                ) : (
                                  <>
                                    Đúng {partialBreakdown?.correctParts ?? 0}/{partialBreakdown?.totalParts ?? blanksCount} ý — {formatPoints(partialBreakdown?.earnedPoints ?? 0)}/{formatPoints(q.points)}đ
                                  </>
                                )}
                              </span>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    const correctMap: Record<string, string> = {};
                                    Object.entries(q.correctAnswer || {}).forEach(([k, v]) => {
                                      correctMap[k] = String(v ?? "");
                                    });
                                    setEditingAnswers((prev) => ({ ...prev, [q.id]: correctMap }));
                                  }}
                                  className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-black uppercase tracking-wider hover:bg-emerald-100 transition-all inline-flex items-center gap-1"
                                >
                                  <Check size={12} strokeWidth={3} />
                                  Đặt đúng đáp án
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setEditingAnswers((prev) => ({ ...prev, [q.id]: {} }))
                                  }
                                  className="px-2.5 py-1 rounded-lg bg-white text-slate-500 border border-slate-200 text-[10px] font-black uppercase tracking-wider hover:text-rose-600 hover:border-rose-200 transition-all inline-flex items-center gap-1"
                                >
                                  <RotateCcw size={11} />
                                  Xóa tất cả
                                </button>
                              </div>
                            </div>

                            <div className="p-4 rounded-2xl bg-blue-50/30 border border-blue-100 text-sm md:text-[15px] leading-[2.4] text-slate-900">
                              {parts.map((part, i) => {
                                if (i >= parts.length - 1) {
                                  return <React.Fragment key={i}>{part}</React.Fragment>;
                                }
                                const stuVal = String(currentMap[i] ?? "");
                                const corVal = String(q.correctAnswer?.[i] ?? "");
                                const blankOk =
                                  stuVal.trim() !== "" &&
                                  stuVal.trim().toLowerCase() === corVal.trim().toLowerCase();
                                const selectOptions =
                                  stuVal && !wordBank.includes(stuVal)
                                    ? [stuVal, ...wordBank]
                                    : wordBank;

                                return (
                                  <React.Fragment key={i}>
                                    {part}
                                    <select
                                      value={stuVal}
                                      onChange={(e) => {
                                        const val = e.target.value;
                                        const nextMap = { ...currentMap };
                                        if (!val) {
                                          delete nextMap[i];
                                        } else {
                                          nextMap[i] = val;
                                        }
                                        setEditingAnswers((prev) => ({
                                          ...prev,
                                          [q.id]: nextMap,
                                        }));
                                      }}
                                      className={cn(
                                        "mx-1.5 px-2.5 py-1 rounded-lg border-2 font-bold text-sm outline-none transition-all align-baseline cursor-pointer",
                                        !stuVal
                                          ? "bg-white border-slate-300 text-slate-500 focus:border-blue-500"
                                          : blankOk
                                            ? "bg-emerald-50 border-emerald-400 text-emerald-800 focus:border-emerald-500"
                                            : "bg-rose-50 border-rose-400 text-rose-800 focus:border-rose-500"
                                      )}
                                      aria-label={`Ô trống ${i + 1}`}
                                    >
                                      <option value="">-- Ô {i + 1} --</option>
                                      {selectOptions.map((opt, optIdx) => (
                                        <option key={optIdx} value={opt}>
                                          {opt}
                                        </option>
                                      ))}
                                    </select>
                                  </React.Fragment>
                                );
                              })}
                            </div>

                            {wordBank.length > 0 && (
                              <div className="space-y-1.5">
                                <p className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                                  Ngân hàng từ (bấm để điền nhanh vào ô trống tiếp theo):
                                </p>
                                <div className="flex flex-wrap gap-2">
                                  {wordBank.map((word, wIdx) => {
                                    const usedInBlank = Object.entries(currentMap).find(
                                      ([, v]) => v === word
                                    );
                                    return (
                                      <button
                                        key={wIdx}
                                        type="button"
                                        onClick={() => {
                                          const firstEmptyIdx = Array.from({
                                            length: blanksCount,
                                          }).findIndex((_, bi) => !currentMap[bi]);
                                          if (firstEmptyIdx >= 0) {
                                            setEditingAnswers((prev) => ({
                                              ...prev,
                                              [q.id]: { ...currentMap, [firstEmptyIdx]: word },
                                            }));
                                          }
                                        }}
                                        className={cn(
                                          "px-3 py-1.5 rounded-lg border text-xs font-bold transition-all",
                                          usedInBlank
                                            ? "bg-blue-50 border-blue-200 text-blue-700"
                                            : "bg-white border-slate-200 text-slate-700 hover:border-blue-400 hover:text-blue-600"
                                        )}
                                      >
                                        {word}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            <div className="p-3 rounded-xl bg-emerald-50/60 border border-emerald-200/80 flex flex-wrap items-center gap-x-4 gap-y-1">
                              <span className="text-[10px] font-black uppercase tracking-wider text-emerald-700">
                                Đáp án đúng:
                              </span>
                              {Array.from({ length: blanksCount }).map((_, bi) => (
                                <span key={bi} className="text-xs font-bold text-emerald-800">
                                  Ô {bi + 1}: {String(q.correctAnswer?.[bi] ?? "—")}
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })()
                    ) : (
                      <>
                        <div className="text-sm md:text-[15px] leading-loose text-slate-900">
                          {(() => {
                            const parts = q.text.split(/\[blank\]/);
                            return parts.map((part, i) => {
                              if (i >= parts.length - 1) {
                                return <React.Fragment key={i}>{part}</React.Fragment>;
                              }
                              const stuVal = answer?.[i] || "";
                              const corVal = q.correctAnswer?.[i] || "";
                              const blankOk =
                                stuVal !== "" &&
                                String(stuVal).trim().toLowerCase() ===
                                  String(corVal).trim().toLowerCase();

                              return (
                                <React.Fragment key={i}>
                                  {part}
                                  <span className="inline-flex flex-wrap items-center gap-1 mx-1 align-baseline">
                                    <span
                                      className={cn(
                                        "font-bold underline decoration-2 underline-offset-4",
                                        blankOk ? "text-emerald-700 decoration-emerald-400" : "text-rose-700 decoration-rose-400"
                                      )}
                                    >
                                      {stuVal || "Bỏ trống"}
                                    </span>
                                    <span
                                      className={cn(
                                        "inline-flex items-center justify-center w-4 h-4 rounded-full text-white align-middle",
                                        blankOk ? "bg-emerald-500" : "bg-rose-500"
                                      )}
                                    >
                                      {blankOk ? (
                                        <Check size={10} strokeWidth={3.5} />
                                      ) : (
                                        <X size={10} strokeWidth={3.5} />
                                      )}
                                    </span>
                                    {!blankOk && corVal && (
                                      <span className="text-xs md:text-sm font-semibold italic text-emerald-700">
                                        (Đúng: {corVal}{" "}
                                        <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-500 text-white align-middle not-italic">
                                          <Check size={10} strokeWidth={3.5} />
                                        </span>
                                        )
                                      </span>
                                    )}
                                  </span>
                                </React.Fragment>
                              );
                            });
                          })()}
                        </div>

                        {q.options && q.options.length > 0 && (
                          <p className="text-xs text-slate-500">
                            <span className="font-bold">Các nhãn đáp án đã cho:</span>{" "}
                            {q.options.join(", ")}
                          </p>
                        )}
                      </>
                    )}
                  </div>
                )}

                {/* ESSAY */}
                {q.type === "essay" && (
                  <div className={cn(isEditing ? "space-y-3" : "pl-5 space-y-2")}>
                    {isEditing ? (
                      <textarea
                        value={typeof answer === "string" ? answer : ""}
                        onChange={(e) =>
                          setEditingAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        className="w-full bg-blue-50/40 border-2 border-blue-200 rounded-2xl p-4 text-sm font-medium focus:border-blue-500 outline-none min-h-[120px]"
                        placeholder="Nhập câu trả lời điều chỉnh..."
                      />
                    ) : (
                      <div className="text-sm md:text-[15px] leading-relaxed whitespace-pre-wrap break-words">
                        <span className="font-bold text-slate-700 mr-1.5">Bài làm của học sinh:</span>
                        {answer && String(answer).trim() !== "" ? (
                          <span className="text-slate-900">{String(answer)}</span>
                        ) : (
                          <span className="text-rose-600 italic font-semibold inline-flex items-center gap-1">
                            <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-rose-500 text-white shrink-0">
                              <X size={10} strokeWidth={3.5} />
                            </span>
                            Học sinh chưa nhập câu trả lời.
                          </span>
                        )}
                      </div>
                    )}

                    {q.correctAnswer && String(q.correctAnswer).trim() !== "" && (
                      <div className="text-sm md:text-[15px] leading-relaxed text-emerald-800 whitespace-pre-wrap break-words">
                        <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-500 text-white mr-1.5 align-middle">
                          <Check size={10} strokeWidth={3.5} />
                        </span>
                        <span className="font-bold text-emerald-700 mr-1.5">Đáp án gợi ý / Chuẩn chấm:</span>
                        <span>{String(q.correctAnswer)}</span>
                      </div>
                    )}
                  </div>
                )}

                {/* PRACTICE */}
                {q.type === "practice" && (
                  <p className="pl-5 text-sm md:text-[15px] text-slate-700 italic">
                    Học sinh thực hành trực tiếp trên máy tính{" "}
                    <span className="font-semibold text-blue-700 not-italic">
                      (
                      {manualGrade !== undefined
                        ? `Điểm chấm: ${manualGrade}/${q.points}đ`
                        : "Chưa có điểm chấm thực hành"}
                      )
                    </span>
                  </p>
                )}
              </div>
            );
          })}

          {/* Step-by-step Navigation (mirroring StudentPortal) */}
          {!isEditing && effectiveMode === "step" && questions.length > 1 && (
            <div className="flex items-center justify-between gap-4 pt-3 border-t border-slate-200">
              <button
                onClick={() => setCurrentIdx((prev) => Math.max(0, prev - 1))}
                disabled={currentIdx === 0}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-black uppercase tracking-wider hover:bg-slate-200 transition-all disabled:opacity-40"
              >
                <ChevronLeft size={16} />
                Câu trước
              </button>
              <span className="text-xs font-black text-slate-500">
                Câu {currentIdx + 1} / {questions.length}
              </span>
              <button
                onClick={() => setCurrentIdx((prev) => Math.min(questions.length - 1, prev + 1))}
                disabled={currentIdx === questions.length - 1}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-black uppercase tracking-wider hover:bg-blue-700 transition-all shadow-sm disabled:opacity-40"
              >
                Câu tiếp theo
                <ChevronRight size={16} />
              </button>
            </div>
          )}

          {/* Teacher Feedback Section */}
          <div
            className={cn(
              isEditing
                ? "p-5 rounded-[24px] border border-slate-200 bg-white shadow-sm"
                : "pt-4 border-t border-slate-200"
            )}
          >
            <div className="flex justify-between items-center mb-2 gap-2">
              <div className="flex items-center gap-2">
                <MessageSquare size={16} className="text-indigo-600" />
                <h4 className="font-bold text-slate-800 text-sm">Nhận xét của giáo viên</h4>
              </div>
              {isEditing && (
                <button
                  onClick={onGenerateAutoFeedback}
                  className="flex items-center gap-1.5 bg-indigo-50 text-indigo-600 px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-widest hover:bg-indigo-100 transition-all border border-indigo-100"
                >
                  <Sparkles size={12} />
                  Nhận xét tự động
                </button>
              )}
            </div>

            {isEditing ? (
              <textarea
                value={editingFeedback}
                onChange={(e) => setEditingFeedback(e.target.value)}
                placeholder="Nhập nhận xét của giáo viên tại đây..."
                className="w-full h-36 px-5 py-3.5 rounded-xl border border-blue-200 focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 transition-all outline-none resize-none bg-[#FAFCFF] font-handwriting-vn text-[28px] leading-[1.6] text-[#1D4ED8] placeholder:font-sans placeholder:text-sm placeholder:text-slate-400"
              />
            ) : selectedSubmission.feedback && selectedSubmission.feedback.trim() ? (
              <p className="font-handwriting-vn text-[30px] leading-[1.55] text-[#1D4ED8] whitespace-pre-wrap pl-6 py-1">
                {selectedSubmission.feedback}
              </p>
            ) : (
              <p className="text-sm text-slate-400 italic whitespace-pre-wrap pl-6">
                Chưa có nhận xét cho bài làm này.
              </p>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 bg-white flex flex-wrap justify-between items-center gap-3">
          <div className="flex items-center gap-3">
            <div className="flex flex-col">
              <span className="text-slate-400 font-black uppercase tracking-widest text-[9px]">
                Điểm số
              </span>
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-serif font-black text-slate-900 italic leading-none">
                  {formatScore(displayedScore)}
                </span>
                <span className="text-xs font-bold text-slate-400">
                  / {formatPoints(calculateExamTotalPoints(selectedExam) || 10)}
                </span>
                {isEditing && (
                  <span className="ml-1.5 px-2 py-0.5 rounded-md bg-blue-50 text-blue-700 text-[9px] font-black uppercase tracking-wider">
                    Tạm tính
                  </span>
                )}
              </div>
            </div>
            <div className="hidden sm:flex items-center gap-2 pl-3 border-l border-slate-200 text-xs font-bold text-slate-500">
              <CheckCircle2 size={15} className="text-emerald-500" />
              <span>{stats.correct} đúng</span>
              <span className="text-slate-300">•</span>
              <XCircle size={15} className="text-rose-500" />
              <span>{stats.wrong} sai</span>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onExportPDF}
              className="bg-slate-900 text-white px-4 py-2.5 rounded-xl font-bold uppercase tracking-widest text-[10px] hover:bg-slate-800 transition-all shadow-lg flex items-center gap-1.5"
            >
              <FileText size={14} />
              Xuất PDF
            </button>
            <button
              onClick={onExportDocx}
              className="bg-white border border-slate-200 text-slate-600 px-4 py-2.5 rounded-xl font-bold uppercase tracking-widest text-[10px] hover:bg-slate-50 transition-all flex items-center gap-1.5 shadow-sm"
            >
              <FileText size={14} />
              Xuất Word
            </button>
            <button
              onClick={onClose}
              className="px-3 py-2.5 text-xs font-bold text-slate-500 hover:text-slate-800 transition-all"
            >
              Đóng
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
