import React, { useState, useEffect } from "react";
import { RefreshCw, Plus, CheckCircle2, Calendar, Database, Users, BarChart3, MessageSquare, ChevronRight, Archive, Star } from "lucide-react";
import { collection, query, where, getDocs, addDoc, updateDoc, doc, writeBatch, Timestamp, orderBy } from "firebase/firestore";
import { db, auth, OperationType, handleFirestoreError } from "../lib/firebase";
import { motion, AnimatePresence } from "motion/react";
import { cn } from "../lib/utils";
import { AcademicYear } from "../types";

export default function AcademicYearManager() {
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [loading, setLoading] = useState(true);
  const [isProcessing, setIsProcessing] = useState(false);
  const [success, setSuccess] = useState(false);
  const [showNewYearModal, setShowNewYearModal] = useState(false);
  const [newYearName, setNewYearName] = useState("");
  const [copyOptions, setCopyOptions] = useState({
    exams: true,
    comment_templates: true,
  });

  useEffect(() => {
    fetchYears();
  }, []);

  const fetchYears = async () => {
    if (!auth.currentUser) return;
    setLoading(true);
    try {
      const q = query(
        collection(db, "academic_years"),
        where("teacherId", "==", auth.currentUser.uid),
        orderBy("createdAt", "desc")
      );
      const snap = await getDocs(q);
      const yearsList: AcademicYear[] = [];
      snap.forEach(doc => {
        const data = doc.data();
        yearsList.push({
          id: doc.id,
          name: data.name,
          isCurrent: data.isCurrent,
          teacherId: data.teacherId,
          createdAt: data.createdAt?.toDate() || new Date(),
        });
      });
      setYears(yearsList);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, "academic_years");
    } finally {
      setLoading(false);
    }
  };

  const handleCreateNewYear = async () => {
    if (!auth.currentUser || !newYearName.trim()) return;
    setIsProcessing(true);
    try {
      const user = auth.currentUser;
      const batch = writeBatch(db);

      // 1. Mark all existing years as not current
      const currentYear = years.find(y => y.isCurrent);
      if (currentYear) {
        batch.update(doc(db, "academic_years", currentYear.id), { isCurrent: false });
      }

      // 2. Create new year
      const newYearRef = doc(collection(db, "academic_years"));
      batch.set(newYearRef, {
        name: newYearName,
        isCurrent: true,
        teacherId: user.uid,
        createdAt: Timestamp.now(),
      });

      // 3. Copy data if selected
      if (copyOptions.exams && currentYear) {
        const examsSnap = await getDocs(query(collection(db, "exams"), where("teacherId", "==", user.uid), where("academicYearId", "==", currentYear.id)));
        examsSnap.forEach(examDoc => {
          const data = examDoc.data();
          const newExamRef = doc(collection(db, "exams"));
          batch.set(newExamRef, {
            ...data,
            academicYearId: newYearRef.id,
            createdAt: Timestamp.now(),
            classIds: [], // Reset classes as they are year-specific
          });
        });
      }

      await batch.commit();
      setNewYearName("");
      setShowNewYearModal(false);
      await fetchYears();
      setSuccess(true);
      setTimeout(() => setSuccess(false), 3000);
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, "academic_year");
    } finally {
      setIsProcessing(false);
    }
  };

  const handleSetCurrent = async (yearId: string) => {
    if (!auth.currentUser) return;
    setIsProcessing(true);
    try {
      const batch = writeBatch(db);
      years.forEach(y => {
        batch.update(doc(db, "academic_years", y.id), { isCurrent: y.id === yearId });
      });
      await batch.commit();
      await fetchYears();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, "academic_years");
    } finally {
      setIsProcessing(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <RefreshCw className="animate-spin text-blue-600" size={32} />
      </div>
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-5 animate-in fade-in slide-in-from-bottom-4 duration-500">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl md:text-3xl font-serif font-black text-slate-900 mb-1">Quản lý năm học</h1>
          <p className="text-slate-500 text-sm font-medium">Kết chuyển dữ liệu và lưu trữ lịch sử giảng dạy</p>
        </div>
        <button
          onClick={() => setShowNewYearModal(true)}
          className="flex items-center gap-2 bg-blue-600 text-white px-5 py-2.5 rounded-xl font-black text-xs uppercase tracking-widest hover:bg-blue-700 transition-all shadow-lg shadow-blue-200"
        >
          <Plus size={16} />
          Bắt đầu năm học mới
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 space-y-4">
          <h2 className="text-sm font-black text-slate-400 uppercase tracking-[0.2em] mb-4">Lịch sử năm học</h2>
          {years.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 border border-dashed border-slate-200 text-center">
              <div className="w-16 h-16 bg-slate-50 rounded-2xl flex items-center justify-center mx-auto mb-4 text-slate-300">
                <Calendar size={32} />
              </div>
              <p className="text-slate-500 font-medium italic">Chưa có dữ liệu năm học nào.</p>
            </div>
          ) : (
            years.map((year) => (
              <div
                key={year.id}
                className={cn(
                  "bg-white rounded-3xl p-6 border-2 transition-all flex items-center justify-between group",
                  year.isCurrent ? "border-blue-600 shadow-xl shadow-blue-900/5 ring-4 ring-blue-50" : "border-slate-100"
                )}
              >
                <div className="flex items-center gap-4">
                  <div className={cn(
                    "w-14 h-14 rounded-2xl flex items-center justify-center transition-transform group-hover:scale-110",
                    year.isCurrent ? "bg-blue-600 text-white shadow-lg shadow-blue-200" : "bg-slate-50 text-slate-400"
                  )}>
                    <Calendar size={24} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="font-black text-slate-900 text-lg">{year.name}</span>
                      {year.isCurrent && (
                        <span className="bg-blue-50 text-blue-600 text-[8px] font-black uppercase tracking-widest px-2 py-0.5 rounded-full">
                          Hiện tại
                        </span>
                      )}
                    </div>
                    <p className="text-slate-400 text-xs font-medium">Khởi tạo: {year.createdAt.toLocaleDateString('vi-VN')}</p>
                  </div>
                </div>
                {!year.isCurrent && (
                  <button
                    onClick={() => handleSetCurrent(year.id)}
                    className="flex items-center gap-2 text-slate-400 hover:text-blue-600 font-black text-[10px] uppercase tracking-widest transition-all px-4 py-2 rounded-xl hover:bg-blue-50"
                  >
                    <Star size={14} />
                    Đặt làm hiện tại
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        <div className="space-y-6">
          <div className="bg-slate-900 rounded-[40px] p-8 text-white relative overflow-hidden shadow-2xl">
            <div className="absolute top-0 right-0 w-32 h-32 bg-white/10 rounded-full blur-2xl -mr-16 -mt-16"></div>
            <div className="relative z-10">
              <Archive className="text-blue-400 mb-4" size={32} />
              <h3 className="text-xl font-serif font-black mb-4">Lưu trữ an toàn</h3>
              <p className="text-slate-400 text-sm leading-relaxed mb-6">
                Khi kết chuyển, dữ liệu của năm học cũ sẽ được **lưu trữ** lại. Bạn có thể quay lại bất kỳ lúc nào để xem điểm số hoặc báo cáo cũ.
              </p>
              <div className="space-y-3">
                <div className="flex items-center gap-3 text-xs font-bold text-slate-300">
                  <CheckCircle2 size={16} className="text-blue-400" />
                  Giữ lại đề thi gốc
                </div>
                <div className="flex items-center gap-3 text-xs font-bold text-slate-300">
                  <CheckCircle2 size={16} className="text-blue-400" />
                  Bảo toàn bảng điểm cũ
                </div>
                <div className="flex items-center gap-3 text-xs font-bold text-slate-300">
                  <CheckCircle2 size={16} className="text-blue-400" />
                  Độc lập theo từng năm
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* New Year Modal */}
      <AnimatePresence>
        {showNewYearModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowNewYearModal(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div
              initial={{ scale: 0.9, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: 20 }}
              className="bg-white rounded-[40px] p-8 md:p-12 w-full max-w-xl relative shadow-2xl overflow-hidden"
            >
              <div className="absolute top-0 right-0 w-48 h-48 bg-blue-50 rounded-full blur-3xl -mr-24 -mt-24"></div>
              
              <div className="relative z-10">
                <h2 className="text-3xl font-serif font-black text-slate-900 mb-2">Bắt đầu năm học mới</h2>
                <p className="text-slate-500 font-medium mb-8">Thiết lập không gian làm việc cho năm học tiếp theo.</p>

                <div className="space-y-6">
                  <div>
                    <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-3">Tên năm học</label>
                    <input
                      type="text"
                      value={newYearName}
                      onChange={(e) => setNewYearName(e.target.value)}
                      placeholder="Ví dụ: Năm học 2026 - 2027"
                      className="w-full px-6 py-4 rounded-2xl bg-slate-50 border-2 border-transparent focus:border-blue-600 focus:bg-white outline-none transition-all font-bold text-slate-900"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-black text-slate-400 uppercase tracking-widest mb-4">Lựa chọn dữ liệu kết chuyển</label>
                    <div className="grid grid-cols-1 gap-3">
                      <button
                        onClick={() => setCopyOptions(prev => ({ ...prev, exams: !prev.exams }))}
                        className={cn(
                          "flex items-center justify-between p-4 rounded-2xl border-2 transition-all",
                          copyOptions.exams ? "border-blue-600 bg-blue-50/50" : "border-slate-100 bg-white"
                        )}
                      >
                        <div className="flex items-center gap-3">
                          <Database size={18} className={cn(copyOptions.exams ? "text-blue-600" : "text-slate-400")} />
                          <span className="font-bold text-sm text-slate-700">Sao chép Ngân hàng đề thi</span>
                        </div>
                        {copyOptions.exams && <CheckCircle2 size={18} className="text-blue-600" />}
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-400 font-bold italic mt-3">
                      * Kết quả điểm và danh sách lớp sẽ được lưu trữ an toàn trong năm cũ.
                    </p>
                  </div>

                  <div className="flex gap-4 pt-4">
                    <button
                      onClick={() => setShowNewYearModal(false)}
                      className="flex-1 py-4 rounded-2xl font-black text-sm uppercase tracking-widest text-slate-400 hover:bg-slate-50 transition-all"
                    >
                      Hủy bỏ
                    </button>
                    <button
                      onClick={handleCreateNewYear}
                      disabled={isProcessing || !newYearName.trim()}
                      className="flex-1 py-4 rounded-2xl font-black text-sm uppercase tracking-widest bg-blue-600 text-white hover:bg-blue-700 transition-all shadow-xl shadow-blue-200 disabled:opacity-50"
                    >
                      {isProcessing ? "Đang xử lý..." : "Xác nhận"}
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {success && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed bottom-10 left-1/2 -translate-x-1/2 bg-emerald-600 text-white px-8 py-4 rounded-2xl shadow-2xl flex items-center gap-3 z-50 font-black text-sm uppercase tracking-widest"
          >
            <CheckCircle2 size={20} />
            Khởi tạo năm học mới thành công!
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
