import React, { useState, useEffect } from "react";
import { collection, query, where, getDocs, addDoc, updateDoc, deleteDoc, doc } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth, OperationType, handleFirestoreError } from "../lib/firebase";
import { CommentTemplate } from "../types";
import { Plus, Trash2, Save, MessageSquare, ChevronDown, ChevronUp } from "lucide-react";
import { motion, AnimatePresence } from "motion/react";

export default function CommentTemplateManager() {
  const [templates, setTemplates] = useState<CommentTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [isExpanded, setIsExpanded] = useState(false);
  const [newTemplate, setNewTemplate] = useState({
    minScore: 0,
    maxScore: 10,
    text: "",
  });
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        fetchTemplates(user.uid);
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
      querySnapshot.forEach((doc) => {
        templatesList.push({ id: doc.id, ...doc.data() } as CommentTemplate);
      });
      // Sort by minScore
      templatesList.sort((a, b) => a.minScore - b.minScore);
      setTemplates(templatesList);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, "comment_templates");
    } finally {
      setLoading(false);
    }
  };

  const handleAddTemplate = async () => {
    if (!auth.currentUser || !newTemplate.text) return;
    setIsSaving(true);
    try {
      const docRef = await addDoc(collection(db, "comment_templates"), {
        teacherId: auth.currentUser.uid,
        minScore: Number(newTemplate.minScore),
        maxScore: Number(newTemplate.maxScore),
        text: newTemplate.text,
      });
      setTemplates([
        ...templates,
        { id: docRef.id, teacherId: auth.currentUser.uid, ...newTemplate } as CommentTemplate,
      ].sort((a, b) => a.minScore - b.minScore));
      setNewTemplate({ minScore: 0, maxScore: 10, text: "" });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, "comment_templates");
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteTemplate = async (id: string) => {
    if (!window.confirm("Bạn có chắc chắn muốn xóa mẫu nhận xét này?")) return;
    try {
      await deleteDoc(doc(db, "comment_templates", id));
      setTemplates(templates.filter((t) => t.id !== id));
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `comment_templates/${id}`);
    }
  };

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden mb-6">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full px-6 py-4 flex items-center justify-between hover:bg-slate-50 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-full bg-blue-100 flex items-center justify-center text-blue-600">
            <MessageSquare size={20} />
          </div>
          <div className="text-left">
            <h3 className="font-semibold text-slate-900">Quản lý mẫu nhận xét tự động</h3>
            <p className="text-xs text-slate-500">Thiết lập các câu nhận xét dựa trên khung điểm của học sinh</p>
          </div>
        </div>
        {isExpanded ? <ChevronUp className="text-slate-400" /> : <ChevronDown className="text-slate-400" />}
      </button>

      <AnimatePresence>
        {isExpanded && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3 }}
            className="border-t border-slate-100"
          >
            <div className="p-6 space-y-6">
              {/* Form thêm mới */}
              <div className="bg-slate-50 rounded-lg p-4 border border-slate-200">
                <h4 className="text-sm font-medium text-slate-700 mb-4 flex items-center gap-2">
                  <Plus size={16} /> Thêm mẫu nhận xét mới
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Điểm từ</label>
                    <input
                      type="number"
                      min="0"
                      max="10"
                      step="0.1"
                      value={newTemplate.minScore}
                      onChange={(e) => setNewTemplate({ ...newTemplate, minScore: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-md border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all outline-none"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Đến điểm</label>
                    <input
                      type="number"
                      min="0"
                      max="10"
                      step="0.1"
                      value={newTemplate.maxScore}
                      onChange={(e) => setNewTemplate({ ...newTemplate, maxScore: Number(e.target.value) })}
                      className="w-full px-3 py-2 rounded-md border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all outline-none"
                    />
                  </div>
                  <div className="md:col-span-2 space-y-1">
                    <label className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Nội dung nhận xét</label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        placeholder="Ví dụ: Bài làm rất tốt, cần phát huy!"
                        value={newTemplate.text}
                        onChange={(e) => setNewTemplate({ ...newTemplate, text: e.target.value })}
                        className="flex-1 px-3 py-2 rounded-md border border-slate-300 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all outline-none"
                      />
                      <button
                        onClick={handleAddTemplate}
                        disabled={isSaving || !newTemplate.text}
                        className="bg-blue-600 text-white px-4 py-2 rounded-md hover:bg-blue-700 disabled:opacity-50 transition-colors flex items-center gap-2"
                      >
                        <Save size={18} />
                        <span>Lưu</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Danh sách mẫu */}
              <div className="space-y-3">
                <h4 className="text-sm font-medium text-slate-700">Danh sách các mẫu hiện có</h4>
                {loading ? (
                  <div className="py-8 text-center text-slate-500 italic">Đang tải dữ liệu...</div>
                ) : templates.length === 0 ? (
                  <div className="py-8 text-center text-slate-500 italic border-2 border-dashed border-slate-200 rounded-lg">
                    Chưa có mẫu nhận xét nào. Hãy thêm mẫu đầu tiên!
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3">
                    {templates.map((t) => (
                      <motion.div
                        layout
                        key={t.id}
                        className="flex items-center justify-between p-4 bg-white border border-slate-200 rounded-lg group hover:border-blue-300 transition-all shadow-sm"
                      >
                        <div className="flex items-center gap-4">
                          <div className="flex flex-col items-center justify-center bg-slate-100 rounded px-3 py-1 min-w-[100px]">
                            <span className="text-xs text-slate-500 font-bold uppercase">Khung điểm</span>
                            <span className="text-sm font-bold text-slate-700">
                              {t.minScore} - {t.maxScore}
                            </span>
                          </div>
                          <p className="text-slate-800 font-medium">{t.text}</p>
                        </div>
                        <button
                          onClick={() => handleDeleteTemplate(t.id)}
                          className="text-slate-300 hover:text-red-500 p-2 rounded-full hover:bg-red-50 transition-all opacity-40 group-hover:opacity-100"
                        >
                          <Trash2 size={18} />
                        </button>
                      </motion.div>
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
