import React, { useMemo, useState } from "react";
import { AlertCircle, CheckCircle2, FileText, Trash2, Upload, X } from "lucide-react";
import { ParsedDocxQuestion } from "../lib/docxExamParser";
import { Question, QuestionType } from "../types";
import { cn } from "../lib/utils";
import { formatPoints } from "../lib/submissionExport";

interface DocxImportModalProps {
  fileName: string;
  initialQuestions: ParsedDocxQuestion[];
  warnings: string[];
  existingQuestionCount: number;
  onConfirm: (questions: Question[], mode: "append" | "replace") => void;
  onClose: () => void;
}

const SOURCE_LABELS: Record<NonNullable<ParsedDocxQuestion["answerSource"]>, string> = {
  star: "Dấu *",
  answer_key: "Đáp án cuối tệp",
  highlight: "Tô nền",
  underline: "Gạch chân",
  color: "Chữ màu",
  bold: "In đậm",
};

export default function DocxImportModal({
  fileName,
  initialQuestions,
  warnings,
  existingQuestionCount,
  onConfirm,
  onClose,
}: DocxImportModalProps) {
  const [items, setItems] = useState<ParsedDocxQuestion[]>(initialQuestions);
  const [importMode, setImportMode] = useState<"append" | "replace">(
    existingQuestionCount > 0 ? "append" : "replace"
  );
  const [bulkPoints, setBulkPoints] = useState("0.5");

  const stats = useMemo(() => {
    const mcqCount = items.filter((q) => q.type === "single_choice" || q.type === "multiple_choice").length;
    const otherCount = items.length - mcqCount;
    const totalPoints = Math.round(items.reduce((sum, q) => sum + Number(q.points || 0), 0) * 100) / 100;
    const missingAnswerCount = items.filter(
      (q) => (q.type === "single_choice" || q.type === "multiple_choice") && !q.answerAutoDetected
    ).length;
    return { mcqCount, otherCount, totalPoints, missingAnswerCount };
  }, [items]);

  const updateItem = (id: string, patch: Partial<ParsedDocxQuestion>) => {
    setItems((prev) => prev.map((q) => (q.id === id ? { ...q, ...patch } : q)));
  };

  const removeItem = (id: string) => {
    setItems((prev) => prev.filter((q) => q.id !== id));
  };

  const handleApplyBulkPoints = () => {
    const val = Number(bulkPoints.replace(",", "."));
    if (!Number.isFinite(val) || val < 0) return;
    const rounded = Math.round(val * 100) / 100;
    setItems((prev) => prev.map((q) => ({ ...q, points: rounded })));
  };

  const handleTypeChange = (q: ParsedDocxQuestion, nextType: QuestionType) => {
    if (nextType === "single_choice") {
      const nextCorrect = Array.isArray(q.correctAnswer)
        ? q.correctAnswer[0] ?? 0
        : typeof q.correctAnswer === "number"
          ? q.correctAnswer
          : 0;
      updateItem(q.id, {
        type: "single_choice",
        section: "MCQ",
        options: q.options && q.options.length >= 2 ? q.options : ["", "", "", ""],
        correctAnswer: nextCorrect,
      });
    } else if (nextType === "multiple_choice") {
      const nextCorrect = Array.isArray(q.correctAnswer)
        ? q.correctAnswer
        : typeof q.correctAnswer === "number"
          ? [q.correctAnswer]
          : [];
      updateItem(q.id, {
        type: "multiple_choice",
        section: "MCQ",
        options: q.options && q.options.length >= 2 ? q.options : ["", "", "", ""],
        correctAnswer: nextCorrect,
      });
    } else if (nextType === "practice" || nextType === "essay") {
      updateItem(q.id, {
        type: nextType,
        section: "ESSAY",
        correctAnswer: "",
        answerAutoDetected: true,
      });
    }
  };

  const handleConfirm = () => {
    const cleaned: Question[] = items.map(
      ({ originalNumber: _orig, answerAutoDetected: _auto, answerSource: _src, ...rest }) => rest
    );
    onConfirm(cleaned, importMode);
  };

  return (
    <div className="fixed inset-0 z-[9990] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-slate-100 flex items-center justify-between gap-3 bg-slate-50/70">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
              <FileText size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="font-serif text-base sm:text-lg font-black text-slate-900 leading-tight truncate">
                Xem trước câu hỏi nhập từ Word (.docx)
              </h3>
              <p className="text-[11px] text-slate-500 font-medium truncate">
                Tệp: <span className="font-bold text-slate-700">{fileName}</span> • {stats.mcqCount} trắc nghiệm
                {stats.otherCount > 0 ? ` • ${stats.otherCount} tự luận/thực hành` : ""} • Tổng{" "}
                <span className="font-bold text-blue-600">{formatPoints(stats.totalPoints)} điểm</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-200/60 transition-colors shrink-0"
            aria-label="Đóng"
          >
            <X size={18} />
          </button>
        </div>

        {/* Options & Warnings Bar */}
        <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {existingQuestionCount > 0 && (
              <div className="flex bg-slate-200/70 p-0.5 rounded-lg text-[10px] font-bold">
                <button
                  type="button"
                  onClick={() => setImportMode("append")}
                  className={cn(
                    "px-2.5 py-1 rounded-md transition-all",
                    importMode === "append" ? "bg-white text-blue-700 shadow-sm" : "text-slate-600"
                  )}
                >
                  Thêm nối tiếp ({existingQuestionCount} câu cũ)
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode("replace")}
                  className={cn(
                    "px-2.5 py-1 rounded-md transition-all",
                    importMode === "replace" ? "bg-white text-rose-700 shadow-sm" : "text-slate-600"
                  )}
                >
                  Thay thế toàn bộ
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-bold text-slate-500">Điểm tất cả:</span>
            <input
              type="text"
              inputMode="decimal"
              value={bulkPoints}
              onChange={(e) => setBulkPoints(e.target.value)}
              className="w-12 px-2 py-1 text-xs font-bold text-center border border-slate-200 bg-white rounded-md outline-none focus:border-blue-500"
            />
            <button
              type="button"
              onClick={handleApplyBulkPoints}
              className="px-2.5 py-1 rounded-md bg-white border border-slate-200 text-[10px] font-bold text-slate-700 hover:border-blue-400 hover:text-blue-600 transition-colors"
            >
              Áp dụng
            </button>
          </div>
        </div>

        {(warnings.length > 0 || stats.missingAnswerCount > 0) && (
          <div className="px-5 py-2 bg-amber-50 border-b border-amber-200/70 space-y-1">
            {stats.missingAnswerCount > 0 && (
              <p className="text-[11px] font-semibold text-amber-800 flex items-center gap-1.5">
                <AlertCircle size={13} className="shrink-0 text-amber-600" />
                Còn <span className="font-black">{stats.missingAnswerCount}</span> câu trắc nghiệm chưa xác định đáp án đúng tự động — bấm trực tiếp vào đáp án đúng (A/B/C/D) để đánh dấu nhanh.
              </p>
            )}
            {warnings
              .filter((w) => !w.includes("chưa nhận diện được đáp án đúng"))
              .map((w, idx) => (
                <p key={idx} className="text-[11px] font-semibold text-amber-800 flex items-center gap-1.5">
                  <AlertCircle size={13} className="shrink-0 text-amber-600" />
                  {w}
                </p>
              ))}
          </div>
        )}

        {/* Parsed Questions List */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3 bg-slate-50/40 min-h-0">
          {items.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <p className="text-sm font-bold text-slate-600">Không có câu hỏi nào để nhập.</p>
              <p className="text-xs text-slate-400">
                Vui lòng kiểm tra lại định dạng tệp Word và thử tải lên lại.
              </p>
            </div>
          ) : (
            items.map((q, idx) => {
              const isMcq = q.type === "single_choice" || q.type === "multiple_choice";
              return (
                <div
                  key={q.id}
                  className={cn(
                    "bg-white rounded-xl border p-3.5 space-y-2.5 shadow-sm",
                    isMcq && !q.answerAutoDetected ? "border-amber-200" : "border-slate-200"
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md bg-slate-900 text-white text-[10px] font-black uppercase">
                        Câu {idx + 1}
                      </span>
                      <select
                        value={q.type}
                        onChange={(e) => handleTypeChange(q, e.target.value as QuestionType)}
                        className="text-[11px] font-bold bg-slate-50 border border-slate-200 rounded-md px-2 py-0.5 outline-none focus:border-blue-500"
                      >
                        <option value="single_choice">Chọn 1 đáp án</option>
                        <option value="multiple_choice">Chọn nhiều đáp án</option>
                        <option value="essay">Tự luận</option>
                        <option value="practice">Thực hành</option>
                      </select>
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="0"
                          step="any"
                          value={q.points}
                          onChange={(e) =>
                            updateItem(q.id, { points: parseFloat(e.target.value) || 0 })
                          }
                          className="w-14 px-1.5 py-0.5 text-[11px] font-bold text-center border border-slate-200 rounded-md outline-none focus:border-blue-500"
                        />
                        <span className="text-[10px] font-bold text-slate-400">điểm</span>
                      </div>
                      {isMcq && (
                        q.answerAutoDetected ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                            <CheckCircle2 size={11} />
                            {q.answerSource ? SOURCE_LABELS[q.answerSource] : "Đã chọn đáp án"}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-700 text-[10px] font-bold">
                            <AlertCircle size={11} />
                            Chọn đáp án đúng
                          </span>
                        )
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => removeItem(q.id)}
                      className="p-1 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                      title="Xóa câu này khỏi danh sách nhập"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>

                  <textarea
                    rows={2}
                    value={q.text}
                    onChange={(e) => updateItem(q.id, { text: e.target.value })}
                    className="w-full px-3 py-1.5 text-sm font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:border-blue-500 outline-none resize-none leading-snug"
                  />

                  {isMcq && q.options && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {q.options.map((opt, optIdx) => {
                        const isSelected =
                          q.type === "single_choice"
                            ? q.correctAnswer === optIdx
                            : Array.isArray(q.correctAnswer) && q.correctAnswer.includes(optIdx);
                        return (
                          <button
                            key={optIdx}
                            type="button"
                            onClick={() => {
                              if (q.type === "single_choice") {
                                updateItem(q.id, {
                                  correctAnswer: optIdx,
                                  answerAutoDetected: true,
                                  answerSource: undefined,
                                });
                              } else {
                                const current = Array.isArray(q.correctAnswer) ? q.correctAnswer : [];
                                const next = current.includes(optIdx)
                                  ? current.filter((i) => i !== optIdx)
                                  : [...current, optIdx].sort((a, b) => a - b);
                                updateItem(q.id, {
                                  correctAnswer: next,
                                  answerAutoDetected: next.length > 0,
                                  answerSource: undefined,
                                });
                              }
                            }}
                            className={cn(
                              "flex items-center gap-2 px-2.5 py-1.5 rounded-lg border text-left text-xs transition-all",
                              isSelected
                                ? "bg-emerald-50 border-emerald-400 text-emerald-900 font-bold"
                                : "bg-white border-slate-200 text-slate-600 hover:border-blue-300"
                            )}
                          >
                            <span
                              className={cn(
                                "w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-black shrink-0",
                                isSelected ? "bg-emerald-600 text-white" : "bg-slate-100 text-slate-500"
                              )}
                            >
                              {String.fromCharCode(65 + optIdx)}
                            </span>
                            <span className="break-words">{opt}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] text-slate-500 font-medium">
            Sau khi nhập, bạn vẫn có thể chỉnh sửa thêm câu hỏi rồi bấm <span className="font-bold text-slate-700">Lưu đề thi ngay</span>.
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 transition-colors"
            >
              Hủy
            </button>
            <button
              type="button"
              disabled={items.length === 0}
              onClick={handleConfirm}
              className="px-5 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold uppercase tracking-wider hover:bg-blue-700 transition-colors flex items-center gap-1.5 shadow-sm disabled:opacity-50"
            >
              <Upload size={14} />
              Nhập {items.length} câu vào đề thi
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
