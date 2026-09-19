import React, { useState, useEffect } from "react";
import { collection, query, where, getDocs, deleteDoc, doc, Timestamp, orderBy, updateDoc } from "firebase/firestore";
import { db, auth, OperationType, handleFirestoreError } from "../lib/firebase";
import { Exam, Class } from "../types";
import { Database, Trash2, Calendar, Users, ChevronRight, FileText, Search, Pencil, Plus } from "lucide-react";
import { format } from "date-fns";
import { vi } from "date-fns/locale";
import { cn } from "../lib/utils";
import { useAcademicYear } from "../lib/AcademicYearContext";

export default function ExamBank({ onEdit }: { onEdit: (exam: Exam) => void }) {
  const { currentYear } = useAcademicYear();
  const [exams, setExams] = useState<Exam[]>([]);
  const [classes, setClasses] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedGrade, setSelectedGrade] = useState<string>("all");
  const [selectedSubject, setSelectedSubject] = useState<string>("all");
  const [assigningExam, setAssigningExam] = useState<Exam | null>(null);
  const [allClasses, setAllClasses] = useState<Class[]>([]);
  const [assignClassIds, setAssignClassIds] = useState<string[]>([]);
  const [assignIsActive, setAssignIsActive] = useState(false);
  const [assignShuffle, setAssignShuffle] = useState(false);

  useEffect(() => {
    if (assigningExam) {
      setAssignClassIds(assigningExam.classIds || []);
      setAssignIsActive(assigningExam.isActive);
      setAssignShuffle(assigningExam.shuffle || false);
    }
  }, [assigningExam]);

  useEffect(() => {
    fetchExamsAndClasses();
  }, []);

  const fetchExamsAndClasses = async () => {
    if (!auth.currentUser || !currentYear) {
      setExams([]);
      setAllClasses([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const classQ = query(
        collection(db, "classes"), 
        where("teacherId", "==", auth.currentUser.uid),
        where("academicYearId", "==", currentYear.id)
      );
      const classSnap = await getDocs(classQ);
      const classMap: Record<string, string> = {};
      const classList: Class[] = [];
      classSnap.forEach(doc => {
        const data = doc.data();
        classMap[doc.id] = data.name;
        classList.push({ id: doc.id, ...data } as Class);
      });
      setClasses(classMap);
      setAllClasses(classList);

      const examQ = query(
        collection(db, "exams"), 
        where("teacherId", "==", auth.currentUser.uid),
        where("academicYearId", "==", currentYear.id),
        orderBy("createdAt", "desc")
      );
      const examSnap = await getDocs(examQ);
      const examList: Exam[] = [];
      examSnap.forEach(doc => {
        examList.push({ id: doc.id, ...doc.data() } as Exam);
      });
      setExams(examList);
    } catch (error) {
      console.error("Error fetching exams:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleDeleteExam = async (id: string) => {
    if (!confirm("Bạn có chắc chắn muốn xóa đề thi này? Hành động này không thể hoàn tác.")) return;
    try {
      await deleteDoc(doc(db, "exams", id));
      setExams(exams.filter(e => e.id !== id));
    } catch (error) {
      console.error("Error deleting exam:", error);
    }
  };

  const handleAssign = async () => {
    if (!assigningExam) return;
    try {
      const examRef = doc(db, "exams", assigningExam.id);
      const updateData = { 
        classIds: assignClassIds, 
        isActive: assignIsActive, 
        shuffle: assignShuffle,
        updatedAt: Timestamp.now()
      };
      await updateDoc(examRef, updateData);
      setExams(exams.map(e => e.id === assigningExam.id ? { ...e, ...updateData } : e));
      setAssigningExam(null);
    } catch (error) {
      console.error("Error assigning exam:", error);
    }
  };

  const grades = Array.from(new Set(exams.map(e => e.grade).filter(Boolean))).sort((a, b) => Number(a) - Number(b));
  const subjects = Array.from(new Set(exams.map(e => e.subject).filter(Boolean))).sort();

  const filteredExams = exams.filter(e => {
    const matchesSearch = e.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (e.classIds || []).some(id => (classes[id] || "").toLowerCase().includes(searchTerm.toLowerCase()));
    const matchesGrade = selectedGrade === "all" || e.grade === selectedGrade;
    const matchesSubject = selectedSubject === "all" || e.subject === selectedSubject;
    return matchesSearch && matchesGrade && matchesSubject;
  });

  return (
    <div className="space-y-6 animate-in fade-in duration-700">
      <div className="flex flex-col gap-4">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <h2 className="text-2xl font-serif text-[#2A2D24]">Ngân hàng câu hỏi</h2>
            {currentYear && (
              <p className="text-[#6B6B5E] text-[10px] font-black uppercase tracking-widest mt-1 text-blue-600">Năm học: {currentYear.name}</p>
            )}
          </div>
          <div className="relative w-full md:w-72">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-[#9A9A8C]" size={18} />
            <input
              type="text"
              placeholder="Tìm kiếm..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-10 pr-4 py-2 bg-white border border-[#E5E0D5] rounded-xl focus:ring-2 focus:ring-blue-600 outline-none transition-all shadow-sm text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-4 bg-[#F7F4EF]/50 p-4 rounded-[24px] border border-[#E5E0D5]">
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-black uppercase tracking-widest text-[#9A9A8C]">Khối:</span>
            <select 
              value={selectedGrade}
              onChange={(e) => setSelectedGrade(e.target.value)}
              className="bg-white border border-[#E5E0D5] px-3 py-1.5 rounded-lg text-xs font-bold outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">Tất cả</option>
              {[...Array(12)].map((_, i) => (
                <option key={i + 1} value={String(i + 1)}>Khối {i + 1}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[9px] font-black uppercase tracking-widest text-[#9A9A8C]">Môn:</span>
            <select 
              value={selectedSubject}
              onChange={(e) => setSelectedSubject(e.target.value)}
              className="bg-white border border-[#E5E0D5] px-3 py-1.5 rounded-lg text-xs font-bold outline-none focus:ring-2 focus:ring-blue-600"
            >
              <option value="all">Tất cả</option>
              {subjects.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map(i => (
            <div key={i} className="bg-white p-6 rounded-[32px] border border-[#E5E0D5] animate-pulse h-48" />
          ))}
        </div>
      ) : filteredExams.length === 0 ? (
        <div className="bg-white border-2 border-dashed border-[#E5E0D5] rounded-[32px] p-12 text-center flex flex-col items-center gap-4 shadow-sm">
          <div className="p-6 bg-[#F7F4EF] rounded-full text-[#9A9A8C]">
            <Database size={48} />
          </div>
          <div>
            <p className="text-xl font-serif text-[#2A2D24] mb-1">Trống</p>
            <p className="text-[#6B6B5E] text-sm">Không tìm thấy đề thi phù hợp.</p>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          {filteredExams.map((exam) => (
            <div 
              key={exam.id} 
              className="bg-gradient-to-r from-white via-white to-blue-50/40 px-6 py-4 rounded-[20px] border border-[#E5E0D5] hover:border-[#1E40AF] hover:shadow-xl transition-all group flex flex-col md:flex-row items-center gap-4 relative overflow-hidden"
            >
              <div className="absolute top-0 left-0 w-1 h-full bg-[#1E40AF] opacity-0 group-hover:opacity-100 transition-all duration-300" />
              
              {/* Left side: Icon and Tags */}
              <div className="flex items-center gap-4 min-w-fit relative z-10">
                <div className="p-2.5 bg-[#F8FAFC] text-[#1E40AF] rounded-lg group-hover:bg-[#1E40AF] group-hover:text-white transition-all duration-300 shadow-sm border border-slate-100">
                  <FileText size={20} />
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[8px] font-bold uppercase tracking-tighter text-[#1E40AF] bg-blue-50 px-2 py-0.5 rounded border border-blue-100">Khối {exam.grade}</span>
                  <span className="text-[8px] font-bold uppercase tracking-tighter text-white bg-[#1E40AF] px-2 py-0.5 rounded shadow-sm">{exam.subject}</span>
                </div>
              </div>

              {/* Center: Title and Stats */}
              <div className="flex-1 min-w-0 relative z-10">
                <h3 className="text-lg font-serif text-[#1E293B] truncate group-hover:text-[#1E40AF] transition-all leading-tight">
                  {exam.title}
                </h3>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 mt-0.5">
                  <div className="flex items-center gap-1.5 text-[#64748B] text-[10px] font-medium">
                    <Users size={12} className="opacity-70" />
                    <span className="truncate max-w-[200px]">Lớp: {exam.classIds?.map(id => classes[id] || "Lớp").join(", ") || "Chưa giao"}</span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[#64748B] text-[10px] font-medium">
                    <FileText size={12} className="opacity-70" />
                    <span>{exam.questions.length} câu</span>
                  </div>
                  {exam.duration && (
                    <div className="flex items-center gap-1.5 text-amber-600 text-[10px] font-bold">
                      <Calendar size={12} className="opacity-70" />
                      <span>{exam.duration} phút</span>
                    </div>
                  )}
                </div>
              </div>

              {/* Right side: Status and Actions */}
              <div className="flex items-center gap-3 min-w-fit relative z-10">
                <span className={cn(
                  "px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-widest border transition-all",
                  exam.isActive 
                    ? "bg-emerald-50 text-emerald-600 border-emerald-100" 
                    : "bg-slate-50 text-slate-400 border-slate-200"
                )}>
                  {exam.isActive ? "Mở" : "Đóng"}
                </span>
                
                <div className="flex items-center gap-1.5 border-l border-slate-100 pl-3">
                  <button 
                    onClick={() => onEdit(exam)}
                    className="text-slate-400 hover:text-[#1E40AF] transition-colors p-1.5 hover:bg-blue-50 rounded"
                    title="Sửa"
                  >
                    <Pencil size={16} />
                  </button>
                  <button 
                    onClick={() => setAssigningExam(exam)}
                    className="bg-[#1E40AF] text-white hover:bg-blue-700 transition-all px-3 py-1.5 rounded-lg text-[9px] font-bold uppercase tracking-widest shadow-md"
                  >
                    Giao
                  </button>
                  <button 
                    onClick={() => handleDeleteExam(exam.id)}
                    className="text-slate-400 hover:text-red-500 transition-colors p-1.5 hover:bg-red-50 rounded"
                    title="Xóa"
                  >
                    <Trash2 size={16} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Assign Modal remains the same */}
      {assigningExam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#2A2D24]/80 backdrop-blur-md p-4">
          <div className="bg-white rounded-[32px] shadow-2xl w-full max-w-md p-8 animate-in zoom-in-95 duration-300">
            <h3 className="text-2xl font-serif text-[#2A2D24] mb-1 italic">Giao bài thi</h3>
            <p className="text-[#6B6B5E] text-xs mb-6 truncate">{assigningExam.title}</p>
            
            <div className="space-y-5">
              <div className="space-y-2">
                <label className="text-[9px] font-black uppercase tracking-widest text-[#9A9A8C]">Các lớp học</label>
                <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto pr-1.5 custom-scrollbar">
                  {allClasses.map(cls => (
                    <button
                      key={cls.id}
                      onClick={() => {
                        if (assignClassIds.includes(cls.id)) {
                          setAssignClassIds(assignClassIds.filter(id => id !== cls.id));
                        } else {
                          setAssignClassIds([...assignClassIds, cls.id]);
                        }
                      }}
                      className={cn(
                        "p-3 rounded-xl border text-xs font-bold transition-all text-left flex justify-between items-center",
                        assignClassIds.includes(cls.id)
                          ? "bg-blue-600 border-blue-600 text-white shadow-lg"
                          : "bg-blue-50/30 border-[#E5E0D5] text-slate-600 hover:border-blue-600"
                      )}
                    >
                      {cls.name}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-3 p-3 bg-blue-50/50 rounded-xl border border-blue-100 cursor-pointer hover:border-blue-400 transition-all" onClick={() => setAssignShuffle(!assignShuffle)}>
                <div className={cn(
                  "w-5 h-5 rounded border-2 flex items-center justify-center transition-all",
                  assignShuffle ? "bg-blue-600 border-blue-600" : "border-slate-300 bg-white"
                )}>
                  {assignShuffle && <Plus size={14} className="text-white rotate-45" />}
                </div>
                <div className="flex flex-col">
                  <span className="text-xs font-bold text-slate-600">Đảo câu hỏi trắc nghiệm & đáp án</span>
                  <span className="text-[10px] font-medium text-slate-400">(Câu hỏi tự luận giữ nguyên thứ tự và luôn nằm ở cuối)</span>
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-[9px] font-black uppercase tracking-widest text-[#9A9A8C]">Trạng thái</label>
                <div className="flex gap-3">
                  <button 
                    onClick={() => setAssignIsActive(true)}
                    className={cn(
                      "flex-1 py-3 rounded-xl font-bold transition-all text-xs",
                      assignIsActive ? "bg-blue-600 text-white shadow-lg" : "bg-slate-100 text-slate-500"
                    )}
                  >
                    Mở
                  </button>
                  <button 
                    onClick={() => setAssignIsActive(false)}
                    className={cn(
                      "flex-1 py-3 rounded-xl font-bold transition-all text-xs",
                      !assignIsActive ? "bg-blue-600 text-white shadow-lg" : "bg-slate-100 text-slate-500"
                    )}
                  >
                    Đóng
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-8 flex gap-3">
              <button 
                onClick={() => setAssigningExam(null)}
                className="flex-1 py-3 rounded-xl font-black uppercase tracking-widest text-[10px] text-[#9A9A8C] hover:text-[#3D3D33] transition-colors"
              >
                Hủy
              </button>
              <button 
                onClick={handleAssign}
                className="flex-1 bg-blue-600 text-white py-3 rounded-xl font-black uppercase tracking-widest text-[10px] shadow-lg shadow-blue-500/20 hover:bg-blue-700 transition-all"
              >
                Xác nhận
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
