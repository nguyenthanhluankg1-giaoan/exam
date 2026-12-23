import React, { useMemo, useRef, useState } from "react";
import { doc, writeBatch } from "firebase/firestore";
import { Check, Edit3, Sparkles, X } from "lucide-react";
import { db, handleFirestoreError, OperationType } from "../lib/firebase";
import { Class, Exam, Question, Submission } from "../types";
import {
  calculateExamTotalPoints,
  calculateRawSubmissionScore,
  evaluateQuestion,
  formatPoints,
  roundScore,
} from "../lib/submissionExport";
import { cn } from "../lib/utils";

interface BulkPracticeGradeModalProps {
  exam: Exam;
  submissions: Submission[];
  classes: Class[];
  targetLabel: string;
  onClose: () => void;
  onSaved: (
    updates: { id: string; manualGrades: Record<string, number>; score: number }[],
    modeLabel: string
  ) => void;
}

const BATCH_LIMIT = 450;

const parseGradeInput = (raw: string): number | null => {
  const normalized = raw.trim().replace(",", ".");
  if (normalized === "") return null;
  const num = Number(normalized);
  if (!Number.isFinite(num)) return NaN;
  return Math.round(num * 100) / 100;
};

export default function BulkPracticeGradeModal({
  exam,
  submissions,
  classes,
  targetLabel,
  onClose,
  onSaved,
}: BulkPracticeGradeModalProps) {
  const practiceQuestions = useMemo(
    () => exam.questions.filter((q) => q.type === "practice"),
    [exam.questions]
  );
  const essayQuestions = useMemo(
    () => exam.questions.filter((q) => q.type === "essay"),
    [exam.questions]
  );

  const initialMode: "practice" | "essay" =
    practiceQuestions.length > 0 ? "practice" : "essay";
  const [activeMode, setActiveMode] = useState<"practice" | "essay">(initialMode);

  const editableQuestions: Question[] =
    activeMode === "practice" ? practiceQuestions : essayQuestions;
  const editableIdSet = useMemo(
    () => new Set(editableQuestions.map((q) => q.id)),
    [editableQuestions]
  );

  const questionOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    exam.questions.forEach((q, idx) => map.set(q.id, idx + 1));
    return map;
  }, [exam.questions]);

  const examTotalPoints = useMemo(() => calculateExamTotalPoints(exam), [exam]);

  // Draft values keyed by submissionId -> questionId -> string
  const [drafts, setDrafts] = useState<Record<string, Record<string, string>>>(() => {
    const initial: Record<string, Record<string, string>> = {};
    submissions.forEach((sub) => {
      const row: Record<string, string> = {};
      [...practiceQuestions, ...essayQuestions].forEach((q) => {
        const val = sub.manualGrades?.[q.id];
        row[q.id] = val !== undefined && val !== null ? String(val) : "";
      });
      initial[sub.id] = row;
    });
    return initial;
  });

  const [quickFillValues, setQuickFillValues] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const inputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Precompute each student's raw score from all questions NOT in editableQuestions
  const otherScoresMap = useMemo(() => {
    const map = new Map<string, number>();
    submissions.forEach((sub) => {
      let sum = 0;
      exam.questions.forEach((q) => {
        if (editableIdSet.has(q.id)) return;
        const manual = sub.manualGrades?.[q.id];
        if (manual !== undefined) {
          sum += Number(manual);
          return;
        }
        const { isCorrect } = evaluateQuestion(q, sub.answers?.[q.id]);
        if (isCorrect) {
          sum += Number(q.points || 0);
        }
      });
      map.set(sub.id, Math.round(sum * 100) / 100);
    });
    return map;
  }, [exam.questions, submissions, editableIdSet]);

  const handleDraftChange = (submissionId: string, questionId: string, value: string) => {
    setErrorMessage(null);
    setDrafts((prev) => ({
      ...prev,
      [submissionId]: {
        ...(prev[submissionId] || {}),
        [questionId]: value,
      },
    }));
  };

  const handleCellKeyDown = (
    e: React.KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    questionId: string
  ) => {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      const nextSub = submissions[rowIdx + 1];
      if (nextSub) {
        inputRefs.current[`${nextSub.id}__${questionId}`]?.focus();
        inputRefs.current[`${nextSub.id}__${questionId}`]?.select();
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      const prevSub = submissions[rowIdx - 1];
      if (prevSub) {
        inputRefs.current[`${prevSub.id}__${questionId}`]?.focus();
        inputRefs.current[`${prevSub.id}__${questionId}`]?.select();
      }
    }
  };

  const applyQuickFill = (question: Question, mode: "emptyOnly" | "all") => {
    const raw = (quickFillValues[question.id] ?? String(question.points)).trim();
    const parsed = parseGradeInput(raw);
    if (parsed === null || Number.isNaN(parsed) || parsed < 0 || parsed > question.points) {
      setErrorMessage(
        `Điểm điền nhanh cho Câu ${questionOrderMap.get(question.id) || ""} phải từ 0 đến ${formatPoints(question.points)}.`
      );
      return;
    }
    setErrorMessage(null);
    const valStr = String(parsed);
    setDrafts((prev) => {
      const next = { ...prev };
      submissions.forEach((sub) => {
        const currentRow = { ...(next[sub.id] || {}) };
        if (mode === "all" || !currentRow[question.id]?.trim()) {
          currentRow[question.id] = valStr;
        }
        next[sub.id] = currentRow;
      });
      return next;
    });
  };

  const getRowValidationError = (submissionId: string, q: Question): boolean => {
    const raw = drafts[submissionId]?.[q.id] ?? "";
    const parsed = parseGradeInput(raw);
    if (parsed === null) return false;
    return Number.isNaN(parsed) || parsed < 0 || parsed > q.points;
  };

  const changedCount = useMemo(() => {
    let count = 0;
    submissions.forEach((sub) => {
      const row = drafts[sub.id] || {};
      let rowChanged = false;
      editableQuestions.forEach((q) => {
        const original = sub.manualGrades?.[q.id];
        const parsed = parseGradeInput(row[q.id] ?? "");
        if (parsed === null && original !== undefined) rowChanged = true;
        if (parsed !== null && !Number.isNaN(parsed) && parsed !== original) rowChanged = true;
      });
      if (rowChanged) count += 1;
    });
    return count;
  }, [submissions, drafts, editableQuestions]);

  const handleSaveAll = async () => {
    setErrorMessage(null);

    const updates: { id: string; manualGrades: Record<string, number>; score: number }[] = [];

    for (const sub of submissions) {
      const row = drafts[sub.id] || {};
      const nextManualGrades: Record<string, number> = { ...(sub.manualGrades || {}) };
      let rowChanged = false;

      for (const q of editableQuestions) {
        const raw = row[q.id] ?? "";
        const parsed = parseGradeInput(raw);

        if (Number.isNaN(parsed)) {
          setErrorMessage(
            `Điểm của học sinh "${sub.studentName}" ở Câu ${questionOrderMap.get(q.id)} không hợp lệ.`
          );
          return;
        }
        if (parsed !== null && (parsed < 0 || parsed > q.points)) {
          setErrorMessage(
            `Điểm của học sinh "${sub.studentName}" ở Câu ${questionOrderMap.get(q.id)} phải từ 0 đến ${formatPoints(q.points)}.`
          );
          return;
        }

        const original = sub.manualGrades?.[q.id];
        if (parsed === null) {
          if (original !== undefined) {
            delete nextManualGrades[q.id];
            rowChanged = true;
          }
        } else if (parsed !== original) {
          nextManualGrades[q.id] = parsed;
          rowChanged = true;
        }
      }

      if (rowChanged) {
        const nextScore = calculateRawSubmissionScore(exam.questions, sub.answers, nextManualGrades);
        updates.push({
          id: sub.id,
          manualGrades: nextManualGrades,
          score: nextScore,
        });
      }
    }

    if (updates.length === 0) {
      onClose();
      return;
    }

    setIsSaving(true);
    try {
      const now = new Date();
      for (let i = 0; i < updates.length; i += BATCH_LIMIT) {
        const chunk = updates.slice(i, i + BATCH_LIMIT);
        const batch = writeBatch(db);
        chunk.forEach((u) => {
          batch.update(doc(db, "submissions", u.id), {
            manualGrades: u.manualGrades,
            score: u.score,
            updatedAt: now,
          });
        });
        await batch.commit();
      }
      onSaved(updates, activeMode === "practice" ? "điểm thực hành" : "điểm tự luận");
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, "submissions");
      setErrorMessage("Không thể lưu điểm. Vui lòng kiểm tra kết nối và thử lại.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[9990] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
              <Edit3 size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="font-serif text-base sm:text-lg font-black text-slate-900 leading-tight truncate">
                Nhập điểm {activeMode === "practice" ? "thực hành" : "tự luận"} hàng loạt — {targetLabel}
              </h3>
              <p className="text-[11px] text-slate-500 font-medium truncate">
                {exam.title} • Tổng điểm đề: {formatPoints(examTotalPoints)} điểm • Nhấn <span className="font-bold text-slate-700">Enter</span> hoặc <span className="font-bold text-slate-700">↑/↓</span> để chuyển dòng nhanh
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {practiceQuestions.length > 0 && essayQuestions.length > 0 && (
              <div className="flex bg-slate-200/70 p-0.5 rounded-lg text-[10px] font-bold">
                <button
                  type="button"
                  onClick={() => setActiveMode("practice")}
                  className={cn(
                    "px-2.5 py-1 rounded-md transition-all",
                    activeMode === "practice" ? "bg-white text-amber-700 shadow-sm" : "text-slate-600"
                  )}
                >
                  Thực hành ({practiceQuestions.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveMode("essay")}
                  className={cn(
                    "px-2.5 py-1 rounded-md transition-all",
                    activeMode === "essay" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"
                  )}
                >
                  Tự luận ({essayQuestions.length})
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors"
              aria-label="Đóng"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Quick Fill Bar */}
        {editableQuestions.length > 0 && (
          <div className="px-5 py-2.5 bg-amber-50/70 border-b border-amber-100 flex flex-wrap items-center gap-3">
            <span className="text-[10px] font-black uppercase tracking-wider text-amber-800 flex items-center gap-1 shrink-0">
              <Sparkles size={12} />
              Điền nhanh:
            </span>
            <div className="flex flex-wrap items-center gap-2.5">
              {editableQuestions.map((q) => {
                const qNum = questionOrderMap.get(q.id);
                return (
                  <div
                    key={q.id}
                    className="flex items-center gap-1.5 bg-white border border-amber-200 rounded-lg px-2 py-1"
                  >
                    <span className="text-[10px] font-bold text-slate-600">Câu {qNum}</span>
                    <input
                      type="text"
                      inputMode="decimal"
                      value={quickFillValues[q.id] ?? String(q.points)}
                      onChange={(e) =>
                        setQuickFillValues((prev) => ({ ...prev, [q.id]: e.target.value }))
                      }
                      className="w-12 px-1.5 py-0.5 text-xs font-bold text-center border border-slate-200 rounded outline-none focus:border-amber-500"
                    />
                    <button
                      type="button"
                      onClick={() => applyQuickFill(q, "emptyOnly")}
                      className="text-[10px] font-bold text-amber-700 hover:text-amber-900 px-1.5 py-0.5 rounded bg-amber-50 hover:bg-amber-100 transition-colors"
                      title="Chỉ điền cho các ô đang bỏ trống"
                    >
                      Ô trống
                    </button>
                    <button
                      type="button"
                      onClick={() => applyQuickFill(q, "all")}
                      className="text-[10px] font-bold text-slate-600 hover:text-slate-900 px-1.5 py-0.5 rounded bg-slate-100 hover:bg-slate-200 transition-colors"
                      title="Điền điểm này cho tất cả học sinh"
                    >
                      Cả lớp
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="px-5 py-2 bg-rose-50 border-b border-rose-200 text-rose-700 text-xs font-bold">
            {errorMessage}
          </div>
        )}

        {/* Table Body */}
        <div className="flex-1 overflow-auto min-h-0">
          {editableQuestions.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <p className="text-sm font-bold text-slate-700">
                Đề thi này chưa có câu hỏi Thực hành hoặc Tự luận.
              </p>
              <p className="text-xs text-slate-500">
                Hãy thêm câu hỏi loại Thực hành hoặc Tự luận trong phần soạn đề để chấm điểm hàng loạt tại đây.
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10 bg-slate-100 border-b border-slate-200">
                <tr>
                  <th className="px-3 py-2.5 text-[10px] font-black uppercase tracking-wider text-slate-500 w-12 text-center">
                    STT
                  </th>
                  <th className="px-3 py-2.5 text-[10px] font-black uppercase tracking-wider text-slate-500 min-w-[180px]">
                    Học sinh
                  </th>
                  <th className="px-3 py-2.5 text-[10px] font-black uppercase tracking-wider text-slate-500 text-center w-24">
                    Phần khác
                  </th>
                  {editableQuestions.map((q) => (
                    <th
                      key={q.id}
                      className="px-3 py-2.5 text-[10px] font-black uppercase tracking-wider text-amber-800 text-center min-w-[130px]"
                      title={q.text}
                    >
                      <div>Câu {questionOrderMap.get(q.id)} ({q.type === "practice" ? "TH" : "TL"})</div>
                      <div className="text-[9px] font-semibold text-slate-500 normal-case tracking-normal">
                        Tối đa {formatPoints(q.points)} đ
                      </div>
                    </th>
                  ))}
                  <th className="px-3 py-2.5 text-[10px] font-black uppercase tracking-wider text-slate-700 text-center w-32">
                    Tổng (làm tròn)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {submissions.map((sub, rowIdx) => {
                  const className = classes.find((c) => c.id === sub.classId)?.name || "N/A";
                  const otherScore = otherScoresMap.get(sub.id) ?? 0;
                  let editableSum = 0;
                  let hasInvalid = false;

                  editableQuestions.forEach((q) => {
                    const parsed = parseGradeInput(drafts[sub.id]?.[q.id] ?? "");
                    if (Number.isNaN(parsed) || (parsed !== null && (parsed < 0 || parsed > q.points))) {
                      hasInvalid = true;
                    } else if (parsed !== null) {
                      editableSum += parsed;
                    }
                  });

                  const rawTotal = Math.round((otherScore + editableSum) * 100) / 100;
                  const roundedTotal = roundScore(rawTotal);
                  const ratio = examTotalPoints > 0 ? roundedTotal / examTotalPoints : 0;

                  return (
                    <tr
                      key={sub.id}
                      className="hover:bg-blue-50/30 transition-colors"
                    >
                      <td className="px-3 py-2 text-xs font-bold text-slate-400 text-center">
                        {rowIdx + 1}
                      </td>
                      <td className="px-3 py-2">
                        <div className="text-xs font-bold text-slate-800 leading-tight">
                          {sub.studentName}
                        </div>
                        <span className="inline-block text-[10px] font-semibold text-slate-400">
                          {className}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-center text-xs font-bold text-slate-600 tabular-nums">
                        {formatPoints(otherScore)}
                      </td>
                      {editableQuestions.map((q) => {
                        const val = drafts[sub.id]?.[q.id] ?? "";
                        const invalid = getRowValidationError(sub.id, q);
                        return (
                          <td key={q.id} className="px-3 py-1.5 text-center">
                            <input
                              ref={(el) => {
                                inputRefs.current[`${sub.id}__${q.id}`] = el;
                              }}
                              type="text"
                              inputMode="decimal"
                              value={val}
                              onChange={(e) => handleDraftChange(sub.id, q.id, e.target.value)}
                              onKeyDown={(e) => handleCellKeyDown(e, rowIdx, q.id)}
                              placeholder={`0 - ${formatPoints(q.points)}`}
                              className={cn(
                                "w-24 px-2.5 py-1.5 text-xs font-bold text-center rounded-lg border outline-none transition-all tabular-nums",
                                invalid
                                  ? "border-rose-400 bg-rose-50 text-rose-700 focus:ring-2 focus:ring-rose-200"
                                  : val.trim() !== ""
                                    ? "border-amber-300 bg-amber-50/40 text-slate-900 focus:border-amber-500 focus:ring-2 focus:ring-amber-100"
                                    : "border-slate-200 bg-white text-slate-700 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                              )}
                            />
                          </td>
                        );
                      })}
                      <td className="px-3 py-2 text-center">
                        {hasInvalid ? (
                          <span className="text-[10px] font-bold text-rose-600">Sai điểm</span>
                        ) : (
                          <div className="inline-flex items-center gap-1.5">
                            <span
                              className={cn(
                                "px-2.5 py-0.5 rounded-full text-xs font-black tabular-nums",
                                ratio >= 0.8
                                  ? "bg-emerald-100 text-emerald-700"
                                  : ratio >= 0.5
                                    ? "bg-amber-100 text-amber-700"
                                    : "bg-rose-100 text-rose-700"
                              )}
                            >
                              {roundedTotal}
                            </span>
                            {rawTotal !== roundedTotal && (
                              <span className="text-[10px] font-medium text-slate-400 tabular-nums">
                                ({formatPoints(rawTotal)})
                              </span>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50/80 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-slate-500 font-medium">
            {changedCount > 0 ? (
              <span>
                Có <span className="font-black text-amber-700">{changedCount}</span> học sinh đã thay đổi điểm chưa lưu.
              </span>
            ) : (
              <span>Tổng số: <span className="font-bold text-slate-700">{submissions.length}</span> học sinh.</span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-600 text-xs font-bold hover:bg-slate-100 transition-colors"
            >
              Đóng
            </button>
            <button
              type="button"
              disabled={isSaving || editableQuestions.length === 0}
              onClick={() => void handleSaveAll()}
              className="px-5 py-2 rounded-xl bg-amber-600 text-white text-xs font-bold uppercase tracking-wider hover:bg-amber-700 transition-colors flex items-center gap-1.5 shadow-sm disabled:opacity-50"
            >
              <Check size={15} />
              {isSaving
                ? "Đang lưu..."
                : changedCount > 0
                  ? `Lưu điểm (${changedCount} HS)`
                  : "Lưu tất cả"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
