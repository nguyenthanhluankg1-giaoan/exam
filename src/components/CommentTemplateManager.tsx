import React, { useState, useEffect, useMemo } from "react";
import { collection, query, where, getDocs, deleteDoc, doc, writeBatch } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth, OperationType, handleFirestoreError } from "../lib/firebase";
import { CommentTemplate } from "../types";
import { Plus, Trash2, Save, MessageSquare, ChevronDown, ChevronUp, Check, X } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

const BATCH_LIMIT = 450;

export default function CommentTemplateManager() {
  const [templates, setTemplates] = useState<CommentTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [isExpanded, setIsExpanded] = useState(false);
  const [minScore, setMinScore] = useState<string>("0");
  const [maxScore, setMaxScore] = useState<string>("10");
  const [bulkText, setBulkText] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [confirmDeleteGroupKey, setConfirmDeleteGroupKey] = useState<string | null>(null);
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);

  const showNotice = (type: "success" | "error", text: string) => {
    setNotice({ type, text });
    window.setTimeout(() => {
      setNotice((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        void fetchTemplates(user.uid);
      } else {
        setTemplates([]);
        setLoading(false);
      }
    });
    return () => unsubscribe();
  }, []);

  const fetchTemplates = async (userId: string) => {
    setLoading(true);
    try {
      const q = query(
        collection(db, "comment_templates"),
        where("teacherId", "==", userId)
      );
      const querySnapshot = await getDocs(q);
      const templatesList: CommentTemplate[] = [];
      querySnapshot.forEach((d) => {
        templatesList.push({ id: d.id, ...d.data() } as CommentTemplate);
      });
      templatesList.sort((a, b) => a.minScore - b.minScore || a.maxScore - b.maxScore);
      setTemplates(templatesList);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, "comment_templates");
    } finally {
      setLoading(false);
    }
  };

  const parsedLines = useMemo(() => {
    const seen = new Set<string>();
    const result: string[] = [];
    bulkText.split(/\r?\n/).forEach((rawLine) => {
      const trimmed = rawLine.trim();
      if (!trimmed) return;
      const key = trimmed.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        result.push(trimmed);
      }
    });
    return result;
  }, [bulkText]);

  const groupedTemplates = useMemo(() => {
    const groups = new Map<string, { key: string; minScore: number; maxScore: number; items: CommentTemplate[] }>();
    templates.forEach((t) => {
      const key = `${t.minScore}-${t.maxScore}`;
      const existing = groups.get(key);
      if (existing) {
        existing.items.push(t);
      } else {
        groups.set(key, { key, minScore: t.minScore, maxScore: t.maxScore, items: [t] });
      }
    });
    return Array.from(groups.values()).sort((a, b) => a.minScore - b.minScore || a.maxScore - b.maxScore);
  }, [templates]);

  const handleAddTemplates = async () => {
    if (!auth.currentUser) return;
    const min = Number(minScore);
    const max = Number(maxScore);

    if (Number.isNaN(min) || Number.isNaN(max) || min < 0 || max > 10 || min > max) {
      showNotice("error", "Khung điểm không hợp lệ (từ 0 đến 10, điểm bắt đầu ≤ điểm kết thúc).");
      return;
    }

    if (parsedLines.length === 0) {
      showNotice("error", "Vui lòng nhập ít nhất 1 lời nhận xét mẫu (mỗi lời nhận xét 1 dòng).");
      return;
    }

    const existingKeys = new Set(
      templates
        .filter((t) => t.minScore === min && t.maxScore === max)
        .map((t) => t.text.trim().toLowerCase())
    );

    const linesToCreate = parsedLines.filter((line) => !existingKeys.has(line.toLowerCase()));
    const skippedCount = parsedLines.length - linesToCreate.length;

    if (linesToCreate.length === 0) {
      showNotice("error", "Tất cả các lời nhận xét đã tồn tại trong khung điểm này.");
      return;
    }

    setIsSaving(true);
    try {
      const colRef = collection(db, "comment_templates");
      const created: CommentTemplate[] = [];
      const uid = auth.currentUser.uid;

      for (let i = 0; i < linesToCreate.length; i += BATCH_LIMIT) {
        const chunk = linesToCreate.slice(i, i + BATCH_LIMIT);
        const batch = writeBatch(db);
        chunk.forEach((text) => {
          const newDocRef = doc(colRef);
          const payload = {
            teacherId: uid,
            minScore: min,
            maxScore: max,
            text,
          };
          batch.set(newDocRef, payload);
          created.push({ id: newDocRef.id, ...payload });
        });
        await batch.commit();
      }

      setTemplates((prev) =>
        [...prev, ...created].sort((a, b) => a.minScore - b.minScore || a.maxScore - b.maxScore)
      );
      setBulkText("");
      showNotice(
        "success",
        skippedCount > 0
          ? `Đã thêm ${created.length} lời nhận xét (bỏ qua ${skippedCount} câu trùng lặp).`
          : `Đã thêm ${created.length} lời nhận xét mẫu vào khung ${min} - ${max} điểm.`
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, "comment_templates");
      showNotice("error", "Không thể lưu mẫu nhận xét. Vui lòng thử lại.");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    setIsDeleting(true);
    try {
      await deleteDoc(doc(db, "comment_templates", id));
      setTemplates((prev) => prev.filter((t) => t.id !== id));
      setConfirmDeleteId(null);
      showNotice("success", "Đã xóa lời nhận xét mẫu.");
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `comment_templates/${id}`);
      showNotice("error", "Không thể xóa mẫu nhận xét.");
    } finally {
      setIsDeleting(false);
    }
  };

  const deleteManyTemplates = async (ids: string[], successMessage: string) => {
    if (ids.length === 0) return;
    setIsDeleting(true);
    try {
      for (let i = 0; i < ids.length; i += BATCH_LIMIT) {
        const chunk = ids.slice(i, i + BATCH_LIMIT);
        const batch = writeBatch(db);
        chunk.forEach((id) => {
          batch.delete(doc(db, "comment_templates", id));
        });
        await batch.commit();
      }
      const deletedSet = new Set(ids);
      setTemplates((prev) => prev.filter((t) => !deletedSet.has(t.id)));
      setConfirmDeleteGroupKey(null);
      setConfirmDeleteAll(false);
      showNotice("success", successMessage);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, "comment_templates");
      showNotice("error", "Không thể xóa các mẫu nhận xét đã chọn.");
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden mb-5">
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full px-5 py-3.5 flex items-center justify-between hover:bg-slate-50 transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-lg bg-blue-100 flex items-center justify-center text-blue-600 shrink-0">
            <MessageSquare size={18} />
          </div>
          <div className="text-left min-w-0">
            <h3 className="font-semibold text-sm text-slate-900 truncate">Quản lý mẫu nhận xét tự động</h3>
            <p className="text-[11px] text-slate-500 truncate">
              Nhập nhiều lời nhận xét (mỗi dòng 1 câu) — hệ thống sẽ chọn ngẫu nhiên theo khung điểm
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0 ml-2">
          <span className="text-[10px] font-bold text-blue-600 bg-blue-50 border border-blue-100 px-2 py-0.5 rounded-full">
            {templates.length} mẫu
          </span>
          {isExpanded ? <ChevronUp size={18} className="text-slate-400" /> : <ChevronDown size={18} className="text-slate-400" />}
        </div>
      </button>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="border-t border-slate-100"
          >
            <div className="p-4 sm:p-5 space-y-5">
              {notice && (
                <div
                  className={cnNotice(notice.type)}
                >
                  {notice.text}
                </div>
              )}

              {/* Form thêm nhiều mẫu cùng lúc */}
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-200 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                    <Plus size={14} className="text-blue-600" />
                    Thêm mẫu nhận xét (nhiều dòng cùng lúc)
                  </h4>
                  <span className="text-[11px] font-semibold text-blue-600 bg-white border border-blue-100 px-2 py-0.5 rounded-full">
                    {parsedLines.length > 0 ? `Sẽ thêm ${parsedLines.length} lời nhận xét` : "Mỗi dòng là 1 lời nhận xét"}
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Điểm từ</label>
                    <input
                      type="number"
                      min="0"
                      max="10"
                      step="0.1"
                      value={minScore}
                      onChange={(e) => setMinScore(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-semibold bg-white rounded-lg border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Đến điểm</label>
                    <input
                      type="number"
                      min="0"
                      max="10"
                      step="0.1"
                      value={maxScore}
                      onChange={(e) => setMaxScore(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-semibold bg-white rounded-lg border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all outline-none"
                    />
                  </div>
                  <div className="col-span-2 flex items-end justify-end">
                    <button
                      type="button"
                      onClick={() => void handleAddTemplates()}
                      disabled={isSaving || parsedLines.length === 0}
                      className="w-full sm:w-auto bg-blue-600 text-white px-5 py-2 rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-blue-700 disabled:opacity-50 transition-colors flex items-center justify-center gap-2 shadow-sm"
                    >
                      <Save size={15} />
                      <span>{isSaving ? "Đang lưu..." : `Lưu ${parsedLines.length > 0 ? parsedLines.length : ""} mẫu`}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    Danh sách lời nhận xét (Enter để xuống dòng)
                  </label>
                  <textarea
                    rows={4}
                    placeholder={"Bài làm rất tốt, em cần phát huy!\nEm nắm vững kiến thức, trình bày cẩn thận.\nKết quả xuất sắc, đáng khen ngợi."}
                    value={bulkText}
                    onChange={(e) => setBulkText(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm bg-white rounded-lg border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all outline-none resize-y leading-relaxed"
                  />
                </div>
              </div>

              {/* Danh sách mẫu */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Danh sách các mẫu hiện có ({templates.length})
                  </h4>
                  {templates.length > 0 && (
                    confirmDeleteAll ? (
                      <div className="flex items-center gap-1.5">
                        <span className="text-[11px] font-semibold text-rose-600">Xóa toàn bộ {templates.length} mẫu?</span>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => void deleteManyTemplates(templates.map((t) => t.id), "Đã xóa toàn bộ mẫu nhận xét tự động.")}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-600 text-white text-[11px] font-bold hover:bg-rose-700 disabled:opacity-50"
                        >
                          <Check size={12} /> Xác nhận
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAll(false)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-slate-200 text-slate-600 text-[11px] font-bold hover:bg-slate-100"
                        >
                          <X size={12} /> Hủy
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteAll(true);
                          setConfirmDeleteGroupKey(null);
                          setConfirmDeleteId(null);
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-rose-200 bg-rose-50 text-rose-600 text-[11px] font-bold hover:bg-rose-100 transition-colors"
                      >
                        <Trash2 size={12} />
                        Xóa tất cả
                      </button>
                    )
                  )}
                </div>

                {loading ? (
                  <div className="py-6 text-center text-xs text-slate-500 italic">Đang tải dữ liệu...</div>
                ) : groupedTemplates.length === 0 ? (
                  <div className="py-7 text-center text-xs text-slate-500 italic border-2 border-dashed border-slate-200 rounded-lg">
                    Chưa có mẫu nhận xét nào. Hãy nhập các lời nhận xét ở trên (mỗi lời 1 dòng)!
                  </div>
                ) : (
                  <div className="space-y-3">
                    {groupedTemplates.map((group) => (
                      <div key={group.key} className="border border-slate-200 rounded-xl overflow-hidden bg-white">
                        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-blue-600 text-white text-[11px] font-black">
                              {group.minScore} - {group.maxScore} điểm
                            </span>
                            <span className="text-[11px] font-semibold text-slate-500">
                              {group.items.length} lời nhận xét
                            </span>
                          </div>
                          {confirmDeleteGroupKey === group.key ? (
                            <div className="flex items-center gap-1.5">
                              <span className="text-[11px] font-semibold text-rose-600">Xóa khung này?</span>
                              <button
                                type="button"
                                disabled={isDeleting}
                                onClick={() =>
                                  void deleteManyTemplates(
                                    group.items.map((item) => item.id),
                                    `Đã xóa ${group.items.length} mẫu thuộc khung ${group.minScore} - ${group.maxScore} điểm.`
                                  )
                                }
                                className="px-2 py-0.5 rounded bg-rose-600 text-white text-[10px] font-bold hover:bg-rose-700 disabled:opacity-50"
                              >
                                Xóa
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteGroupKey(null)}
                                className="px-2 py-0.5 rounded border border-slate-200 text-slate-600 text-[10px] font-bold hover:bg-slate-100"
                              >
                                Hủy
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteGroupKey(group.key);
                                setConfirmDeleteAll(false);
                                setConfirmDeleteId(null);
                              }}
                              className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-500 hover:text-rose-600 transition-colors"
                            >
                              <Trash2 size={12} />
                              Xóa khung
                            </button>
                          )}
                        </div>

                        <div className="divide-y divide-slate-100">
                          {group.items.map((t, index) => (
                            <div
                              key={t.id}
                              className="flex items-center justify-between gap-3 px-3.5 py-2.5 hover:bg-blue-50/30 transition-colors"
                            >
                              <div className="flex items-start gap-2.5 min-w-0">
                                <span className="text-[10px] font-bold text-slate-400 mt-0.5 w-5 shrink-0">
                                  {index + 1}.
                                </span>
                                <p className="text-sm text-slate-800 font-medium break-words">{t.text}</p>
                              </div>
                              <div className="shrink-0">
                                {confirmDeleteId === t.id ? (
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={isDeleting}
                                      onClick={() => void handleDeleteTemplate(t.id)}
                                      className="px-2 py-1 rounded bg-rose-600 text-white text-[10px] font-bold hover:bg-rose-700 disabled:opacity-50"
                                    >
                                      Xóa
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteId(null)}
                                      className="px-2 py-1 rounded border border-slate-200 text-slate-600 text-[10px] font-bold hover:bg-slate-100"
                                    >
                                      Hủy
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setConfirmDeleteId(t.id);
                                      setConfirmDeleteGroupKey(null);
                                      setConfirmDeleteAll(false);
                                    }}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                                    title="Xóa lời nhận xét này"
                                  >
                                    <Trash2 size={15} />
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function cnNotice(type: "success" | "error") {
  return type === "success"
    ? "px-3.5 py-2 rounded-lg text-xs font-semibold bg-emerald-50 border border-emerald-200 text-emerald-700"
    : "px-3.5 py-2 rounded-lg text-xs font-semibold bg-rose-50 border border-rose-200 text-rose-700";
}
