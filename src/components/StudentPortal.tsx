import React, { useState, useEffect, useRef, useCallback } from "react";
import { collection, query, getDocs, doc, getDoc, addDoc, Timestamp, where } from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../lib/firebase";
import { Class, Exam, Student, Submission, Question } from "../types";
import { GraduationCap, ArrowRight, CheckCircle2, ChevronLeft, Send, ClipboardList, XCircle, School, GripVertical, Sparkles, ShieldAlert, Maximize2, Lock, BookOpen, ArrowUp, ArrowDown } from "lucide-react";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import { motion } from "motion/react";
import { cn, shuffleReorderItems, getStableReorderIds } from "../lib/utils";
import { calculateRawSubmissionScore } from "../lib/submissionExport";

const isFullscreenActive = (): boolean => {
  if (typeof document === "undefined") return false;
  const docAny = document as Document & { webkitFullscreenElement?: Element | null };
  return Boolean(document.fullscreenElement || docAny.webkitFullscreenElement);
};

const enterFullscreen = async (): Promise<boolean> => {
  if (typeof document === "undefined") return false;
  if (isFullscreenActive()) return true;
  const elem = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
  try {
    if (typeof elem.requestFullscreen === "function") {
      await elem.requestFullscreen();
      return true;
    }
    if (typeof elem.webkitRequestFullscreen === "function") {
      await elem.webkitRequestFullscreen();
      return true;
    }
  } catch {
    // Fullscreen can be rejected by browser policies or restricted iframes
  }
  return isFullscreenActive();
};

const exitFullscreen = async (): Promise<void> => {
  if (typeof document === "undefined") return;
  if (!isFullscreenActive()) return;
  const docAny = document as Document & { webkitExitFullscreen?: () => Promise<void> | void };
  try {
    if (typeof document.exitFullscreen === "function") {
      await document.exitFullscreen();
    } else if (typeof docAny.webkitExitFullscreen === "function") {
      await docAny.webkitExitFullscreen();
    }
  } catch {
    // Ignore errors when exiting fullscreen
  }
};

export default function StudentPortal({ onExamActiveChange }: { onExamActiveChange?: (active: boolean) => void }) {
  const [classes, setClasses] = useState<Class[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [selectedClass, setSelectedClass] = useState<Class | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [isStudentConfirmed, setIsStudentConfirmed] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState("");
  const [activeExam, setActiveExam] = useState<Exam | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const [classCode, setClassCode] = useState("");
  const [classError, setClassError] = useState("");

  useEffect(() => {
    onExamActiveChange?.(Boolean(activeExam));
  }, [activeExam, onExamActiveChange]);

  useEffect(() => {
    return () => {
      onExamActiveChange?.(false);
    };
  }, [onExamActiveChange]);

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedCode = classCode.replace(/\D/g, "").trim();
    if (!normalizedCode) {
      setClassError("Vui lòng nhập mã lớp bằng chữ số.");
      return;
    }

    setLoading(true);
    setClassError("");
    try {
      const q = query(collection(db, "classes"), where("code", "==", normalizedCode));
      const querySnapshot = await getDocs(q);
      
      if (querySnapshot.empty) {
        setClassError("Mã lớp không chính xác. Vui lòng kiểm tra lại.");
        setLoading(false);
        return;
      }

      const doc = querySnapshot.docs[0];
      const classData = { id: doc.id, ...doc.data() } as Class;
      setSelectedClass(classData);
      fetchExamsForClass(doc.id);
    } catch (error) {
      console.error("Error verifying code:", error);
      setClassError("Có lỗi xảy ra. Vui lòng thử lại.");
    } finally {
      setLoading(false);
    }
  };

  const handleBackToCode = () => {
    setSelectedClass(null);
    setClassCode("");
    setClassError("");
    setIsStudentConfirmed(false);
    setSelectedStudent(null);
    setSelectedSubject("");
  };

  const fetchExamsForClass = async (classId: string) => {
    setLoading(true);
    setSelectedSubject("");
    try {
      // Use query to find exams where classIds contains the current classId
      const q = query(
        collection(db, "exams"), 
        where("classIds", "array-contains", classId),
        where("isActive", "==", true)
      );
      const querySnapshot = await getDocs(q);
      const examsList: Exam[] = [];
      querySnapshot.forEach((doc) => {
        examsList.push({ id: doc.id, ...doc.data() } as Exam);
      });
      
      // Fallback for legacy data (classId field)
      const legacyQ = query(
        collection(db, "exams"),
        where("classId", "==", classId),
        where("isActive", "==", true)
      );
      const legacySnap = await getDocs(legacyQ);
      legacySnap.forEach((doc) => {
        if (!examsList.find(e => e.id === doc.id)) {
          examsList.push({ id: doc.id, ...doc.data() } as Exam);
        }
      });

      setExams(examsList);
    } catch (error) {
      console.error("Error fetching exams:", error);
    } finally {
      setLoading(false);
    }
  };

  const [examError, setExamError] = useState<string | null>(null);

  const hasNamedSubjects = exams.some((e) => Boolean((e.subject || "").trim()));
  const availableSubjects: string[] = hasNamedSubjects
    ? Array.from(new Set<string>(exams.map((e) => (e.subject || "").trim() || "Chưa phân môn"))).sort((a, b) => {
        if (a === "Chưa phân môn") return 1;
        if (b === "Chưa phân môn") return -1;
        return a.localeCompare(b, "vi");
      })
    : [];
  const activeSubject = availableSubjects.length === 1 ? availableSubjects[0] : selectedSubject;
  const visibleExams =
    availableSubjects.length > 1
      ? activeSubject
        ? exams.filter((e) => ((e.subject || "").trim() || "Chưa phân môn") === activeSubject)
        : []
      : exams;

  const checkIfAlreadySubmitted = async (examId: string, studentId: string, classId: string) => {
    const path = "submissions";
    try {
      const q = query(
        collection(db, path),
        where("examId", "==", examId),
        where("studentId", "==", studentId),
        where("classId", "==", classId)
      );
      const querySnapshot = await getDocs(q);
      return !querySnapshot.empty;
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, path);
      return false;
    }
  };

  const handleStartExam = async (exam: Exam) => {
    if (!selectedStudent || !selectedClass) return;

    // Trigger fullscreen synchronously inside the user click gesture
    const fullscreenPromise = enterFullscreen();

    setLoading(true);
    setExamError(null);

    const alreadySubmitted = await checkIfAlreadySubmitted(exam.id, selectedStudent.id, selectedClass.id);

    if (alreadySubmitted) {
      await fullscreenPromise;
      await exitFullscreen();
      setExamError(`Học sinh "${selectedStudent.name}" đã hoàn thành bài thi này trước đó. Mỗi học sinh chỉ được nộp bài 1 lần.`);
      setLoading(false);
      return;
    }

    await fullscreenPromise;
    setActiveExam(exam);
    setLoading(false);
  };

  if (activeExam && selectedStudent && selectedClass) {
    return (
      <ExamTaker
        exam={activeExam}
        student={selectedStudent}
        classId={selectedClass.id}
        onComplete={() => {
          setActiveExam(null);
          setSubmitted(true);
        }}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F0F7FF] text-slate-800 flex flex-col items-center justify-start pt-5 md:pt-7 pb-6 px-4 font-sans selection:bg-blue-100 selection:text-blue-900">
      <div className="w-full max-w-md space-y-4">
        <div className="flex items-center justify-center gap-3 animate-in fade-in slide-in-from-top-4 duration-500 ease-out">
          <div className="w-10 h-10 bg-slate-900 text-white rounded-xl flex items-center justify-center shadow-md shadow-slate-200 border border-white shrink-0">
            <GraduationCap size={22} className="text-blue-400" />
          </div>
          <div className="text-left">
            <h1 className="text-lg sm:text-xl font-serif text-slate-900 font-black leading-tight">DÀNH CHO HỌC SINH</h1>
            <p className="text-slate-400 text-[11px] font-medium">Trải nghiệm thi cử hiện đại & thông minh</p>
          </div>
        </div>

        {submitted ? (
          <div className="bg-white p-5 sm:p-6 rounded-2xl border border-blue-100/70 shadow-lg shadow-blue-100/60 text-center space-y-4 animate-in zoom-in-95 duration-500">
            <div className="mx-auto w-12 h-12 bg-emerald-50 text-emerald-500 rounded-full flex items-center justify-center">
              <CheckCircle2 size={28} />
            </div>
            <div className="space-y-1">
              <h2 className="text-lg font-serif text-slate-900 font-black">Nộp bài thành công!</h2>
              <p className="text-slate-500 text-xs leading-relaxed font-medium">Kết quả của bạn đã được hệ thống xử lý và gửi đến giáo viên quản lý.</p>
            </div>
            <button
              onClick={() => {
                setSubmitted(false);
                setSelectedStudent(null);
                handleBackToCode();
              }}
              className="w-full bg-slate-900 text-white py-3 rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-blue-600 transition-all shadow-md shadow-slate-200 active:scale-95"
            >
              Quay lại trang chủ
            </button>
          </div>
        ) : (
          <div className="bg-white p-5 rounded-2xl border border-blue-100/70 shadow-lg shadow-blue-100/60 space-y-4">
            {!selectedClass ? (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-4 duration-400">
                <div className="flex items-center gap-2.5">
                  <span className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-xs font-black shrink-0">1</span>
                  <div>
                    <h3 className="font-serif text-base sm:text-lg text-slate-900 font-black leading-tight">Vào lớp học</h3>
                    <p className="text-slate-400 font-medium text-[11px]">Nhập mã lớp học do giáo viên cung cấp</p>
                  </div>
                </div>
                
                <form onSubmit={handleVerifyCode} className="space-y-3">
                  <div className="space-y-2">
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={classCode}
                      onChange={(e) => setClassCode(e.target.value.replace(/\D/g, ""))}
                      placeholder="VD: 1234"
                      className={cn(
                        "w-full py-3 px-4 bg-slate-50 border-2 border-slate-100 rounded-xl focus:border-blue-500 focus:bg-white outline-none text-lg font-black text-center tracking-[0.2em] placeholder-slate-300 transition-all",
                        classError && "border-rose-200 bg-rose-50/30 focus:border-rose-500"
                      )}
                      required
                    />
                    {classError && (
                      <div className="flex items-center justify-center gap-1.5 text-rose-500 text-[10px] font-bold bg-rose-50 py-1 rounded-lg border border-rose-100">
                        <XCircle size={12} />
                        {classError}
                      </div>
                    )}
                  </div>
                  
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-slate-900 text-white py-3 rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-blue-600 transition-all shadow-md shadow-slate-200 disabled:opacity-50 flex items-center justify-center gap-2 group active:scale-95"
                  >
                    {loading ? "Đang xác thực..." : "Tiếp tục tham gia"}
                    <ArrowRight size={14} className="group-hover:translate-x-1 transition-transform" />
                  </button>
                </form>
              </div>
            ) : !isStudentConfirmed ? (
              <div className="space-y-4 animate-in fade-in slide-in-from-right-4 duration-400">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <button onClick={handleBackToCode} className="w-7 h-7 flex items-center justify-center bg-slate-50 rounded-lg text-slate-400 hover:text-blue-500 hover:bg-blue-50 transition-all shrink-0">
                      <ChevronLeft size={16} />
                    </button>
                    <span className="w-7 h-7 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-xs font-black shrink-0">2</span>
                    <h3 className="font-serif text-base sm:text-lg text-slate-900 font-black truncate">Xác nhận danh tính</h3>
                  </div>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 border border-blue-100 text-blue-700 shrink-0">
                    <School size={13} className="text-blue-500" />
                    <span className="text-xs font-black">{selectedClass.name}</span>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-0.5">Chọn tên của bạn từ danh sách *</label>
                    <div className="relative">
                      <select
                        value={selectedStudent?.id || ""}
                        onChange={(e) => {
                          const student = selectedClass.students.find(s => s.id === e.target.value);
                          if (student) setSelectedStudent(student);
                        }}
                        className={cn(
                          "w-full py-2.5 px-3.5 pr-9 bg-slate-50 border-2 rounded-xl focus:border-blue-500 focus:bg-white outline-none text-sm font-bold transition-all appearance-none cursor-pointer",
                          selectedStudent ? "border-blue-400 bg-blue-50/30 text-blue-900" : "border-slate-100 text-slate-700"
                        )}
                      >
                        <option value="" disabled>--- Nhấn vào đây để chọn tên ---</option>
                        {selectedClass.students.map((student) => (
                          <option key={student.id} value={student.id}>
                            {student.name}
                          </option>
                        ))}
                      </select>
                      <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                        <ChevronLeft size={15} className="-rotate-90" />
                      </div>
                    </div>
                  </div>

                  {selectedStudent && (
                    <div className="flex items-center justify-between px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200/80 text-emerald-700 text-xs">
                      <span className="flex items-center gap-1.5 font-bold truncate">
                        <CheckCircle2 size={14} className="shrink-0 text-emerald-500" />
                        Đã chọn: {selectedStudent.name}
                      </span>
                      <button
                        onClick={() => setSelectedStudent(null)}
                        className="text-[10px] font-black uppercase tracking-wider text-emerald-600 hover:text-emerald-800 shrink-0 ml-2"
                      >
                        Chọn lại
                      </button>
                    </div>
                  )}

                  <button
                    onClick={() => {
                      if (selectedStudent) {
                        setIsStudentConfirmed(true);
                        setExamError(null);
                      }
                    }}
                    disabled={!selectedStudent}
                    className="w-full bg-slate-900 text-white py-3 rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-blue-600 transition-all shadow-md shadow-slate-200 flex items-center justify-center gap-2 group active:scale-95 disabled:opacity-45"
                  >
                    Tiếp tục vào thi
                    <ArrowRight size={14} className="group-hover:translate-x-1 transition-transform" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-4 animate-in fade-in slide-in-from-bottom-6 duration-500">
                <div className="flex items-center gap-2.5">
                  <button
                    onClick={() => {
                      setIsStudentConfirmed(false);
                      setSelectedSubject("");
                      setExamError(null);
                    }}
                    className="w-8 h-8 flex items-center justify-center bg-slate-50 rounded-lg text-slate-400 hover:text-blue-500 hover:bg-blue-50 transition-all shadow-sm shrink-0"
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <h3 className="font-serif text-lg md:text-xl text-slate-900 font-black flex items-center gap-2.5">
                    <span className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center text-sm font-black shadow-sm shrink-0">3</span>
                    {availableSubjects.length > 1 ? "Chọn môn & bài thi" : "Bắt đầu bài thi"}
                  </h3>
                </div>

                {/* Confirmed student identity bar */}
                <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 border border-slate-100 text-xs">
                  <span className="font-bold text-slate-700 truncate">
                    Học sinh: <span className="font-black text-slate-900">{selectedStudent?.name}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-100 text-blue-700 font-black text-[11px] shrink-0">
                    <School size={12} className="text-blue-500" />
                    Lớp {selectedClass.name}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3">
                  {examError && (
                    <div className="p-4 bg-rose-50 border border-rose-100 rounded-2xl flex items-center gap-3 animate-in shake-in duration-500">
                      <div className="w-8 h-8 bg-rose-100 text-rose-600 rounded-lg flex items-center justify-center shrink-0 shadow-sm">
                        <XCircle size={18} />
                      </div>
                      <p className="text-rose-700 font-black text-[10px] leading-relaxed uppercase tracking-wide">{examError}</p>
                    </div>
                  )}
                  {loading && !examError ? (
                    <div className="text-center py-8 space-y-3">
                      <div className="w-7 h-7 border-3 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
                      <p className="text-slate-400 text-[9px] font-black uppercase tracking-widest">Đang tải dữ liệu phòng thi...</p>
                    </div>
                  ) : exams.length === 0 ? (
                    <div className="text-center py-10 space-y-3 bg-slate-50/50 rounded-2xl border-2 border-dashed border-slate-100">
                      <ClipboardList size={36} className="mx-auto text-slate-200" />
                      <p className="text-slate-400 font-black text-[9px] uppercase tracking-widest">Hiện không có bài thi nào đang mở.</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {availableSubjects.length > 1 ? (
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-bold text-slate-400 uppercase tracking-wider ml-0.5 block">
                            Chọn môn học cần thi *
                          </label>
                          <div className="relative">
                            <div className="absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none text-blue-500">
                              <BookOpen size={15} />
                            </div>
                            <select
                              value={activeSubject}
                              onChange={(e) => {
                                setSelectedSubject(e.target.value);
                                setExamError(null);
                              }}
                              className={cn(
                                "w-full py-2.5 pl-9 pr-9 bg-slate-50 border-2 rounded-xl focus:border-blue-500 focus:bg-white outline-none text-sm font-bold transition-all appearance-none cursor-pointer",
                                activeSubject ? "border-blue-400 bg-blue-50/30 text-blue-900" : "border-slate-100 text-slate-700"
                              )}
                            >
                              <option value="" disabled>--- Nhấn vào đây để chọn môn học ---</option>
                              {availableSubjects.map((subject) => {
                                const count = exams.filter(
                                  (e) => ((e.subject || "").trim() || "Chưa phân môn") === subject
                                ).length;
                                return (
                                  <option key={subject} value={subject}>
                                    {subject} ({count} bài thi)
                                  </option>
                                );
                              })}
                            </select>
                            <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                              <ChevronLeft size={15} className="-rotate-90" />
                            </div>
                          </div>
                        </div>
                      ) : availableSubjects.length === 1 && activeSubject && activeSubject !== "Chưa phân môn" ? (
                        <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-indigo-50/70 border border-indigo-100 text-indigo-800 text-xs">
                          <BookOpen size={14} className="text-indigo-600 shrink-0" />
                          <span className="font-bold">
                            Môn học: <span className="font-black">{activeSubject}</span>
                          </span>
                        </div>
                      ) : null}

                      {availableSubjects.length > 1 && !activeSubject ? (
                        <div className="text-center py-6 px-4 bg-slate-50/60 rounded-2xl border-2 border-dashed border-slate-200/80 space-y-1.5">
                          <BookOpen size={24} className="mx-auto text-slate-300" />
                          <p className="text-slate-500 font-bold text-xs">
                            Hãy chọn môn học ở trên để xem bài thi.
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {visibleExams.map((exam) => (
                            <div
                              key={exam.id}
                              className="p-4 md:p-5 rounded-2xl border border-slate-100 bg-slate-50/40 flex flex-col sm:flex-row sm:items-center justify-between gap-4 group hover:border-blue-500 hover:bg-white hover:shadow-lg hover:shadow-blue-100 transition-all duration-300"
                            >
                              <div className="space-y-1.5 min-w-0">
                                {(exam.subject || "").trim() && (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200 text-[10px] font-black uppercase tracking-wider">
                                    <BookOpen size={11} />
                                    Môn: {(exam.subject || "").trim()}
                                  </span>
                                )}
                                <h4 className="font-black text-base text-slate-900 group-hover:text-blue-600 transition-colors leading-tight">{exam.title}</h4>
                                <div className="flex items-center flex-wrap gap-1.5">
                                  <span className="px-2 py-0.5 rounded-full bg-white border border-slate-100 text-[8px] font-black uppercase tracking-widest text-slate-400">
                                    {exam.questions.length} CÂU HỎI
                                  </span>
                                  {exam.duration && (
                                    <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-100 text-[8px] font-black uppercase tracking-widest text-amber-600">
                                      {exam.duration} PHÚT
                                    </span>
                                  )}
                                  <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[8px] font-black uppercase tracking-widest">
                                    {parseFloat(exam.questions.reduce((a, b) => a + b.points, 0).toFixed(2))} ĐIỂM
                                  </span>
                                </div>
                              </div>
                              <button
                                onClick={() => handleStartExam(exam)}
                                disabled={loading}
                                className="shrink-0 bg-slate-900 text-white px-5 py-2.5 rounded-xl font-black uppercase tracking-widest text-[10px] hover:bg-blue-600 transition-all flex items-center justify-center gap-2 shadow-md shadow-slate-200 active:scale-95 disabled:opacity-50 group/btn"
                              >
                                Bắt đầu làm bài
                                <ArrowRight size={14} className="group-hover/btn:translate-x-1 transition-transform" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>

  );
}

function ExamTaker({ exam, student, classId, onComplete }: { exam: Exam, student: Student, classId: string, onComplete: () => void }) {
  const [activeQuestionIndex, setActiveQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [processedQuestions, setProcessedQuestions] = useState<(Question & { shuffledOptions?: { text: string, originalIndex: number }[], shuffledReorderOptions?: string[] })[]>([]);
  const [timeLeft, setTimeLeft] = useState<number | null>(exam.duration ? exam.duration * 60 : null);
  const [isFullscreenLocked, setIsFullscreenLocked] = useState(false);
  const [exitAttempts, setExitAttempts] = useState(0);
  const [showSubmitConfirm, setShowSubmitConfirm] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const wasFullscreenRef = useRef(false);
  const hasFinishedRef = useRef(false);
  const isSubmittingRef = useRef(false);

  const handleReenterFullscreen = useCallback(async () => {
    const ok = await enterFullscreen();
    if (ok) {
      wasFullscreenRef.current = true;
      setIsFullscreenLocked(false);
    }
  }, []);

  useEffect(() => {
    if (isFullscreenActive()) {
      wasFullscreenRef.current = true;
    } else {
      void enterFullscreen().then((ok) => {
        if (ok) {
          wasFullscreenRef.current = true;
          setIsFullscreenLocked(false);
        }
      });
    }

    const handleFullscreenChange = () => {
      if (isFullscreenActive()) {
        wasFullscreenRef.current = true;
        setIsFullscreenLocked(false);
      } else if (wasFullscreenRef.current && !hasFinishedRef.current) {
        setExitAttempts((prev) => prev + 1);
        setIsFullscreenLocked(true);
      }
    };

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (hasFinishedRef.current) return;
      e.preventDefault();
      e.returnValue = "";
    };

    const handlePopState = () => {
      if (hasFinishedRef.current) return;
      window.history.pushState({ examLock: true }, "", window.location.href);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (hasFinishedRef.current) return;
      const key = e.key.toLowerCase();
      const isReload = key === "f5" || ((e.ctrlKey || e.metaKey) && key === "r");
      const isCloseTab = (e.ctrlKey || e.metaKey) && key === "w";
      const isNav = e.altKey && (e.key === "ArrowLeft" || e.key === "ArrowRight");
      const isFullscreenKey = e.key === "F11" || e.key === "Escape";

      if (isReload || isCloseTab || isNav || isFullscreenKey) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    window.history.pushState({ examLock: true }, "", window.location.href);
    document.addEventListener("fullscreenchange", handleFullscreenChange);
    document.addEventListener("webkitfullscreenchange", handleFullscreenChange as EventListener);
    window.addEventListener("beforeunload", handleBeforeUnload);
    window.addEventListener("popstate", handlePopState);
    window.addEventListener("keydown", handleKeyDown, true);

    return () => {
      document.removeEventListener("fullscreenchange", handleFullscreenChange);
      document.removeEventListener("webkitfullscreenchange", handleFullscreenChange as EventListener);
      window.removeEventListener("beforeunload", handleBeforeUnload);
      window.removeEventListener("popstate", handlePopState);
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, []);

  useEffect(() => {
    if (timeLeft === null) return;

    if (timeLeft <= 0) {
      if (!isSubmittingRef.current && !hasFinishedRef.current) {
        void handleSubmit();
      }
      return;
    }

    const timer = setInterval(() => {
      setTimeLeft(prev => (prev !== null ? prev - 1 : null));
    }, 1000);

    return () => clearInterval(timer);
  }, [timeLeft]);

  const formatTime = (seconds: number) => {
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    if (h > 0) {
      return `${h}:${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
    }
    return `${m}:${s.toString().padStart(2, "0")}`;
  };

  useEffect(() => {
    // Helper to shuffle array
    const shuffleArray = <T,>(array: T[]): T[] => {
      const newArr = [...array];
      for (let i = newArr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [newArr[i], newArr[j]] = [newArr[j], newArr[i]];
      }
      return newArr;
    };

    // Separate non-essay and essay questions
    const nonEssayQuestions = exam.questions.filter(q => q.type !== "essay");
    const essayQuestions = exam.questions.filter(q => q.type === "essay");

    // Only shuffle non-essay questions if exam.shuffle is enabled
    const shuffledNonEssay = exam.shuffle ? shuffleArray(nonEssayQuestions) : nonEssayQuestions;

    // Essay questions are NEVER shuffled and ALWAYS placed at the very end
    const qs = [...shuffledNonEssay, ...essayQuestions];

    const processed = qs.map(q => {
      if ((q.type === 'single_choice' || q.type === 'multiple_choice') && q.options && exam.shuffle) {
        const mappedOptions = q.options.map((opt, idx) => ({ text: opt, originalIndex: idx }));
        return { ...q, shuffledOptions: shuffleArray(mappedOptions) };
      }
      if (q.type === 'reorder' && q.options && q.options.length > 0) {
        return { ...q, shuffledReorderOptions: shuffleReorderItems(q.options) };
      }
      return q;
    });

    setProcessedQuestions(processed);

    // Automatically mark practice questions as completed since all questions are visible at once
    const initialPractice: Record<string, boolean> = {};
    processed.forEach(q => {
      if (q.type === "practice") {
        initialPractice[q.id] = true;
      }
    });
    if (Object.keys(initialPractice).length > 0) {
      setAnswers(prev => ({ ...initialPractice, ...prev }));
    }
  }, [exam]);

  const handleAnswer = (questionId: string, val: any) => {
    setAnswers(prev => ({ ...prev, [questionId]: val }));
  };

  const isQuestionAnswered = (q: Question) => {
    const val = answers[q.id];
    if (val === undefined || val === null) return false;
    if (q.type === "multiple_choice" || q.type === "reorder") {
      return Array.isArray(val) && val.length > 0;
    }
    if (q.type === "essay") {
      return typeof val === "string" && val.trim().length > 0;
    }
    if (q.type === "matching" || q.type === "drag_and_drop") {
      return typeof val === "object" && Object.values(val).some(v => v !== undefined && v !== null && String(v).trim() !== "");
    }
    return true;
  };

  const answeredCount = processedQuestions.filter(isQuestionAnswered).length;

  const scrollToQuestion = (idx: number) => {
    setActiveQuestionIndex(idx);
    const q = processedQuestions[idx];
    if (!q) return;
    const el = document.getElementById(`question-card-${q.id}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleQuestionScroll = () => {
    const container = scrollContainerRef.current;
    if (!container || processedQuestions.length === 0) return;
    const containerTop = container.getBoundingClientRect().top;
    let closestIdx = 0;
    let smallestDist = Number.POSITIVE_INFINITY;
    processedQuestions.forEach((q, idx) => {
      const el = document.getElementById(`question-card-${q.id}`);
      if (!el) return;
      const dist = Math.abs(el.getBoundingClientRect().top - containerTop - 32);
      if (dist < smallestDist) {
        smallestDist = dist;
        closestIdx = idx;
      }
    });
    if (closestIdx !== activeQuestionIndex) {
      setActiveQuestionIndex(closestIdx);
    }
  };

  const confirmAndSubmit = () => {
    const unansweredCount = processedQuestions.length - answeredCount;
    if (unansweredCount > 0) {
      setShowSubmitConfirm(true);
    } else {
      void handleSubmit();
    }
  };

  if (processedQuestions.length === 0) {
    return (
      <div className="min-h-screen bg-[#F7F4EF] flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#5A634D]"></div>
      </div>
    );
  }

  const onDragEnd = (question: Question & { shuffledReorderOptions?: string[] }, result: DropResult) => {
    if (!result.destination || result.destination.index === result.source.index) return;

    const current = answers[question.id] || question.shuffledReorderOptions || question.options || [];
    const next = Array.from(current);
    const [reorderedItem] = next.splice(result.source.index, 1);
    next.splice(result.destination.index, 0, reorderedItem);
    handleAnswer(question.id, next);
  };

  const handleReorderMove = (
    question: Question & { shuffledReorderOptions?: string[] },
    fromIdx: number,
    toIdx: number
  ) => {
    const current = answers[question.id] || question.shuffledReorderOptions || question.options || [];
    if (toIdx < 0 || toIdx >= current.length) return;
    const next = Array.from(current);
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    handleAnswer(question.id, next);
  };

  const handleSubmit = async () => {
    if (isSubmittingRef.current || hasFinishedRef.current) return;
    isSubmittingRef.current = true;
    hasFinishedRef.current = true;
    setShowSubmitConfirm(false);
    setIsFullscreenLocked(false);
    setIsSubmitting(true);
    const path = "submissions";
    try {
      const finalScore = calculateRawSubmissionScore(exam.questions, answers);

      await addDoc(collection(db, path), {
        examId: exam.id,
        studentId: student.id,
        studentName: student.name,
        schoolName: "",
        classId: classId,
        answers,
        score: finalScore,
        submittedAt: Timestamp.now(),
      });
      await exitFullscreen();
      onComplete();
    } catch (error) {
      hasFinishedRef.current = false;
      handleFirestoreError(error, OperationType.WRITE, path);
    } finally {
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen lg:h-screen lg:overflow-hidden bg-[#F0F7FF] text-slate-800 flex flex-col font-sans selection:bg-blue-100 selection:text-blue-900">
      {/* Header */}
      <header id="exam-taker-header" className="shrink-0 min-h-[64px] md:min-h-[70px] px-4 md:px-6 py-2.5 bg-white/95 border-b border-blue-100/80 flex justify-between items-center sticky top-0 z-50 backdrop-blur-2xl shadow-sm">
        <div className="flex items-center gap-4 min-w-0">
          {timeLeft !== null && (
            <div className={cn(
              "hidden md:flex items-center gap-2 px-4 py-2 rounded-2xl border-2 transition-all shadow-sm shrink-0",
              timeLeft < 60 ? "bg-rose-50 border-rose-200 text-rose-600 animate-pulse" : "bg-blue-50 border-blue-100 text-blue-600"
            )}>
              <div className="flex flex-col items-center">
                <span className="text-[8px] font-black uppercase tracking-[0.2em] opacity-60 leading-none mb-1">Thời gian</span>
                <span className="text-lg font-black tabular-nums leading-none">{formatTime(timeLeft)}</span>
              </div>
            </div>
          )}
          <div className="w-11 h-11 md:w-12 md:h-12 bg-slate-900 text-blue-500 rounded-2xl flex items-center justify-center shadow-lg shadow-slate-200 shrink-0">
            <ClipboardList size={22} />
          </div>
          <div className="min-w-0">
            <h2 className="font-serif text-lg md:text-2xl text-slate-900 font-black leading-tight tracking-tight truncate">{exam.title}</h2>
            <div className="flex flex-wrap items-center gap-2.5 mt-0.5">
              <span className="text-[9px] md:text-[10px] font-black uppercase tracking-widest text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-md">
                Học sinh: {student.name}
              </span>
              {(exam.subject || "").trim() && (
                <span className="inline-flex items-center gap-1 text-[9px] md:text-[10px] font-black uppercase tracking-widest text-indigo-700 bg-indigo-50 border border-indigo-200 px-2.5 py-0.5 rounded-md">
                  <BookOpen size={11} />
                  Môn: {(exam.subject || "").trim()}
                </span>
              )}
              <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></span>
              <span className="text-[9px] md:text-[10px] font-black uppercase tracking-widest text-emerald-600">
                Đã làm {answeredCount}/{processedQuestions.length} câu
              </span>
            </div>
          </div>
        </div>
        <div className="shrink-0 hidden sm:inline-flex items-center gap-1.5 text-amber-700 bg-amber-50 border border-amber-200 px-3 py-1.5 rounded-full text-[10px] font-black uppercase tracking-wider">
          <Lock size={12} />
          Đang khóa màn hình thi
        </div>
      </header>

      {/* Progress */}
      <div className="shrink-0 h-1.5 bg-slate-100 w-full sticky top-[64px] md:top-[70px] z-40">
        <div 
          className="h-full bg-blue-600 transition-all duration-500 ease-out" 
          style={{ width: `${(answeredCount / processedQuestions.length) * 100}%` }}
        />
      </div>

      {/* Mobile Timer Floating */}
      {timeLeft !== null && (
        <div className={cn(
          "md:hidden fixed bottom-4 left-1/2 -translate-x-1/2 z-[100] px-5 py-2 rounded-full border-2 shadow-2xl transition-all flex items-center gap-2.5",
          timeLeft < 60 ? "bg-rose-600 border-rose-400 text-white animate-pulse" : "bg-slate-900 border-slate-700 text-white"
        )}>
          <span className="text-[10px] font-black uppercase tracking-widest opacity-60">Thời gian:</span>
          <span className="text-base font-black tabular-nums">{formatTime(timeLeft)}</span>
        </div>
      )}

      {/* Split Workspace: Scrollable Questions Left | Question Numbers Right */}
      <div className="flex-1 min-h-0 flex flex-col-reverse lg:flex-row lg:overflow-hidden">
        {/* LEFT: Scrollable list of ALL questions & answers */}
        <main
          ref={scrollContainerRef}
          onScroll={handleQuestionScroll}
          className="flex-1 min-w-0 lg:overflow-y-auto px-4 sm:px-6 py-4 md:py-5"
        >
          <div className="max-w-4xl mx-auto space-y-4 pb-10">
            {processedQuestions.map((question, qIndex) => {
              const answered = isQuestionAnswered(question);
              const isActive = qIndex === activeQuestionIndex;
              return (
                <section
                  key={question.id}
                  id={`question-card-${question.id}`}
                  onClick={() => setActiveQuestionIndex(qIndex)}
                  className={cn(
                    "scroll-mt-24 lg:scroll-mt-4 bg-white rounded-3xl border-2 p-4 sm:p-6 space-y-4 shadow-sm transition-all",
                    isActive
                      ? "border-blue-400 shadow-lg shadow-blue-100/70"
                      : answered
                        ? "border-emerald-200"
                        : "border-slate-100 hover:border-blue-200"
                  )}
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2 flex-wrap">
                        <div className={cn(
                          "inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-widest border",
                          answered
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-blue-50 text-blue-600 border-blue-100"
                        )}>
                          Câu {qIndex + 1} / {processedQuestions.length}
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-slate-50 border border-slate-100 text-[10px] font-bold text-slate-500">
                          {question.points} điểm
                        </span>
                        {question.type === "essay" && (
                          <div className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 text-amber-700 text-[10px] font-black uppercase tracking-widest border border-amber-200">
                            Phần Tự Luận
                          </div>
                        )}
                      </div>
                      {answered && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-widest text-emerald-600">
                          <CheckCircle2 size={14} /> Đã làm
                        </span>
                      )}
                    </div>
                    <h3 className="text-xl sm:text-2xl font-serif text-slate-900 leading-snug font-black tracking-tight">
                      {question.text}
                    </h3>
                  </div>

                  <div className="grid grid-cols-1 gap-3">
                    {question.type === "single_choice" && (question.shuffledOptions || question.options?.map((t, i) => ({ text: t, originalIndex: i })) || []).map((opt, idx) => {
                      const isSelected = answers[question.id] === opt.originalIndex;
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleAnswer(question.id, opt.originalIndex)}
                          className={cn(
                            "p-4 rounded-2xl border-2 text-left transition-all text-base font-bold flex items-center justify-between gap-3 group",
                            isSelected
                              ? "bg-blue-50/60 border-blue-500 text-blue-700 shadow-sm"
                              : "bg-white border-slate-100 text-slate-700 hover:border-blue-300 hover:bg-slate-50/60"
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className={cn(
                              "w-8 h-8 rounded-xl shrink-0 flex items-center justify-center text-xs font-black transition-colors",
                              isSelected ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-500 group-hover:bg-blue-100 group-hover:text-blue-600"
                            )}>
                              {String.fromCharCode(65 + idx)}
                            </span>
                            <span className="break-words">{opt.text}</span>
                          </div>
                          <div className={cn(
                            "w-5 h-5 rounded-full border-2 shrink-0 flex items-center justify-center transition-all",
                            isSelected ? "border-blue-500 bg-blue-500 text-white" : "border-slate-200 group-hover:border-blue-300"
                          )}>
                            {isSelected && <div className="w-2 h-2 bg-white rounded-full" />}
                          </div>
                        </button>
                      );
                    })}

                    {question.type === "multiple_choice" && (question.shuffledOptions || question.options?.map((t, i) => ({ text: t, originalIndex: i })) || []).map((opt, idx) => {
                      const currentAnswers = (answers[question.id] as number[]) || [];
                      const isSelected = currentAnswers.includes(opt.originalIndex);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => {
                            const next = isSelected ? currentAnswers.filter(i => i !== opt.originalIndex) : [...currentAnswers, opt.originalIndex].sort((a, b) => a - b);
                            handleAnswer(question.id, next);
                          }}
                          className={cn(
                            "p-4 rounded-2xl border-2 text-left transition-all text-base font-bold flex items-center justify-between gap-3 group",
                            isSelected
                              ? "bg-blue-50/60 border-blue-500 text-blue-700 shadow-sm"
                              : "bg-white border-slate-100 text-slate-700 hover:border-blue-300 hover:bg-slate-50/60"
                          )}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            <span className={cn(
                              "w-8 h-8 rounded-xl shrink-0 flex items-center justify-center text-xs font-black transition-colors",
                              isSelected ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-500 group-hover:bg-blue-100 group-hover:text-blue-600"
                            )}>
                              {String.fromCharCode(65 + idx)}
                            </span>
                            <span className="break-words">{opt.text}</span>
                          </div>
                          <div className={cn(
                            "w-5 h-5 rounded-md border-2 shrink-0 flex items-center justify-center transition-all",
                            isSelected ? "border-blue-500 bg-blue-500 text-white" : "border-slate-200 group-hover:border-blue-300"
                          )}>
                            {isSelected && <CheckCircle2 size={14} />}
                          </div>
                        </button>
                      );
                    })}

                    {question.type === "essay" && (
                      <div className="relative group">
                        <textarea
                          value={answers[question.id] || ""}
                          onChange={(e) => handleAnswer(question.id, e.target.value)}
                          placeholder="Nhập câu trả lời của bạn..."
                          className="w-full bg-slate-50/50 border-2 border-slate-200 rounded-2xl p-5 text-base focus:bg-white focus:border-blue-500 outline-none min-h-[180px] transition-all font-medium leading-relaxed placeholder-slate-300"
                        />
                        <div className="absolute bottom-3 right-4 text-[9px] font-black uppercase tracking-widest text-slate-300 group-hover:text-blue-400 transition-colors">
                          Tự động lưu bài làm
                        </div>
                      </div>
                    )}

                    {question.type === "practice" && (
                      <div className="bg-blue-50/50 p-6 rounded-2xl border-2 border-blue-100 border-dashed text-center space-y-3">
                        <div className="w-14 h-14 bg-blue-100 text-blue-600 rounded-2xl flex items-center justify-center mx-auto shadow-sm">
                          <Sparkles size={28} />
                        </div>
                        <div className="space-y-1">
                          <h4 className="text-lg font-serif text-slate-900 font-black">Nội dung thực hành</h4>
                          <p className="text-slate-500 text-xs font-medium">Bạn hãy thực hiện yêu cầu trên máy tính của mình. Câu hỏi này không yêu cầu trả lời trên phần mềm.</p>
                        </div>
                        <div className="inline-block px-4 py-1.5 bg-blue-600 text-white rounded-full text-[9px] font-black uppercase tracking-widest">
                          Thực hành trực tiếp
                        </div>
                      </div>
                    )}

                    {question.type === "matching" && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="space-y-2.5">
                          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Cột A</p>
                          {question.options?.map((opt, i) => (
                            <div key={i} className="p-3 bg-slate-50/70 border border-slate-200 rounded-xl text-sm font-bold flex items-center justify-between gap-2">
                              <span className="min-w-0 break-words">{opt}</span>
                              <select 
                                value={answers[question.id]?.[opt] || ""}
                                onChange={(e) => {
                                  const currentAnswers = answers[question.id] || {};
                                  handleAnswer(question.id, { ...currentAnswers, [opt]: e.target.value });
                                }}
                                className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs outline-none focus:border-blue-500 shrink-0 max-w-[160px]"
                              >
                                <option value="">Chọn nối với...</option>
                                {question.matchingOptions?.map((mOpt, j) => (
                                  <option key={j} value={mOpt}>{mOpt}</option>
                                ))}
                              </select>
                            </div>
                          ))}
                        </div>
                        <div className="space-y-2.5">
                          <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">Cột B (Gợi ý)</p>
                          {question.matchingOptions?.map((opt, i) => (
                            <div key={i} className="p-3 bg-slate-50 border border-slate-200 border-dashed rounded-xl text-sm font-medium text-slate-500">
                              {opt}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {question.type === "reorder" && (
                      <div className="space-y-4">
                        <div className="bg-blue-50 p-4 rounded-2xl border border-blue-100 text-xs text-blue-800 flex items-center gap-3">
                          <div className="w-8 h-8 bg-blue-600 text-white rounded-full flex items-center justify-center shrink-0">
                            <GripVertical size={16} />
                          </div>
                          <p className="font-bold uppercase tracking-wider text-[10px]">Hướng dẫn: Nhấn giữ và kéo các mục để sắp xếp lại đúng thứ tự.</p>
                        </div>

                        <DragDropContext onDragEnd={(result) => onDragEnd(question, result)}>
                          <Droppable droppableId={`student-reorder-${question.id}`}>
                            {(provided) => {
                              const currentItems: string[] = answers[question.id] || question.shuffledReorderOptions || question.options || [];
                              const stableIds = getStableReorderIds(currentItems, `student-reorder-${question.id}`);
                              return (
                                <div
                                  {...provided.droppableProps}
                                  ref={provided.innerRef}
                                  className="space-y-2.5"
                                >
                                  {currentItems.map((opt: string, i: number) => {
                                    const DraggableAny = Draggable as any;
                                    const dragId = stableIds[i];
                                    return (
                                      <DraggableAny key={dragId} draggableId={dragId} index={i}>
                                        {(provided: any, snapshot: any) => (
                                          <div
                                            ref={provided.innerRef}
                                            {...provided.draggableProps}
                                            className={cn(
                                              "bg-white border-2 p-3.5 sm:p-4 rounded-2xl flex items-center gap-3 transition-all shadow-sm",
                                              snapshot.isDragging ? "border-blue-500 ring-4 ring-blue-500/10 scale-[1.01] shadow-xl z-50" : "border-slate-100 hover:border-blue-200"
                                            )}
                                          >
                                            <div
                                              {...provided.dragHandleProps}
                                              className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-blue-50 cursor-grab active:cursor-grabbing shrink-0"
                                              title="Nhấn giữ và kéo để sắp xếp"
                                            >
                                              <GripVertical size={18} />
                                            </div>
                                            <span className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs font-black shrink-0">
                                              {i + 1}
                                            </span>
                                            <span className="flex-1 text-base font-bold text-slate-700 break-words">{opt}</span>
                                            <div className="flex items-center gap-1 shrink-0">
                                              <button
                                                type="button"
                                                disabled={i === 0}
                                                onClick={() => handleReorderMove(question, i, i - 1)}
                                                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-blue-600 hover:border-blue-300 disabled:opacity-30 transition-all"
                                                title="Di chuyển lên"
                                              >
                                                <ArrowUp size={15} />
                                              </button>
                                              <button
                                                type="button"
                                                disabled={i === currentItems.length - 1}
                                                onClick={() => handleReorderMove(question, i, i + 1)}
                                                className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-blue-600 hover:border-blue-300 disabled:opacity-30 transition-all"
                                                title="Di chuyển xuống"
                                              >
                                                <ArrowDown size={15} />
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
                      </div>
                    )}

                    {question.type === "drag_and_drop" && (
                      <div className="space-y-6">
                        <div className="bg-blue-50 p-4 rounded-2xl border border-blue-100 text-xs text-blue-800 flex items-center gap-3">
                          <div className="w-8 h-8 bg-blue-600 text-white rounded-full flex items-center justify-center shrink-0">
                            <motion.div
                              animate={{ y: [0, -3, 0] }}
                              transition={{ duration: 2, repeat: Infinity }}
                            >
                              <GripVertical size={16} />
                            </motion.div>
                          </div>
                          <p className="font-bold uppercase tracking-wider text-[10px]">Hướng dẫn: Kéo các nhãn đáp án ở dưới và thả vào các ô trống tương ứng trong đoạn văn.</p>
                        </div>

                        <div className="bg-slate-50/50 border-2 border-slate-100 rounded-3xl p-6 md:p-8 leading-[2.8] text-lg md:text-xl font-serif text-slate-900 shadow-inner relative">
                          {(() => {
                            const parts = question.text.split(/\[blank\]/);
                            return parts.map((part, i) => (
                              <React.Fragment key={i}>
                                {part}
                                {i < parts.length - 1 && (
                                  <div
                                    id={`blank-${question.id}-${i}`}
                                    className={cn(
                                      "inline-flex mx-2 min-w-[140px] h-10 border-b-4 transition-all rounded-t-xl font-sans font-black text-base relative items-center justify-center",
                                      answers[question.id]?.[i] 
                                        ? "bg-blue-50 border-blue-500 text-blue-600" 
                                        : "bg-white border-slate-200 text-slate-300"
                                    )}
                                  >
                                    {answers[question.id]?.[i] ? (
                                      <motion.div
                                        layoutId={`answer-${question.id}-${answers[question.id][i]}`}
                                        className="cursor-grab active:cursor-grabbing px-3 py-0.5"
                                        onClick={() => {
                                          const next = { ...answers[question.id] };
                                          delete next[i];
                                          handleAnswer(question.id, next);
                                        }}
                                      >
                                        {answers[question.id][i]}
                                      </motion.div>
                                    ) : (
                                      <span className="text-[9px] uppercase tracking-widest opacity-50">Ô trống {i + 1}</span>
                                    )}
                                  </div>
                                )}
                              </React.Fragment>
                            ));
                          })()}
                        </div>

                        <div className="space-y-3">
                          <div className="flex flex-wrap justify-center gap-3 p-5 bg-slate-50/50 rounded-2xl border-2 border-dashed border-slate-200">
                            {question.options?.map((opt, i) => {
                              const isUsed = Object.values(answers[question.id] || {}).includes(opt);
                              return (
                                <div key={i} className="relative">
                                  <div className={cn(
                                    "px-5 py-2.5 rounded-xl border-2 font-black text-sm transition-all bg-slate-100 border-slate-100 text-transparent select-none",
                                    !isUsed && "hidden"
                                  )}>
                                    {opt}
                                  </div>
                                  {!isUsed && (
                                    <motion.div
                                      drag
                                      dragSnapToOrigin
                                      layoutId={`answer-${question.id}-${opt}`}
                                      onDragEnd={(_, info) => {
                                        const blanksCount = (question.text.match(/\[blank\]/g) || []).length;
                                        for (let b = 0; b < blanksCount; b++) {
                                          const element = document.getElementById(`blank-${question.id}-${b}`);
                                          if (element) {
                                            const rect = element.getBoundingClientRect();
                                            if (
                                              info.point.x > rect.left &&
                                              info.point.x < rect.right &&
                                              info.point.y > rect.top &&
                                              info.point.y < rect.bottom
                                            ) {
                                              const next = { ...answers[question.id], [b]: opt };
                                              handleAnswer(question.id, next);
                                              break;
                                            }
                                          }
                                        }
                                      }}
                                      whileHover={{ scale: 1.05 }}
                                      whileDrag={{ scale: 1.08, zIndex: 100, boxShadow: "0 20px 25px -5px rgb(0 0 0 / 0.1)" }}
                                      className="px-6 py-2.5 rounded-xl border-2 border-slate-200 bg-white text-slate-700 font-black text-sm cursor-grab active:cursor-grabbing shadow-sm hover:border-blue-500 hover:text-blue-600 transition-colors"
                                    >
                                      {opt}
                                    </motion.div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                          <div className="flex justify-center">
                            <button 
                              type="button"
                              onClick={() => handleAnswer(question.id, {})}
                              className="px-5 py-1.5 rounded-full text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 hover:text-blue-500 hover:bg-blue-50 transition-all border border-transparent hover:border-blue-100"
                            >
                              Xóa tất cả ô trống
                            </button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              );
            })}

          </div>
        </main>

        {/* RIGHT: Fixed Question Number Navigator Sidebar */}
        <aside className="w-full lg:w-[290px] xl:w-[320px] shrink-0 bg-white border-b lg:border-b-0 lg:border-l border-blue-100/80 flex flex-col lg:h-full shadow-sm">
          <div className="p-5 lg:p-6 flex-1 lg:overflow-y-auto space-y-5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-serif text-base font-black text-slate-900">Danh sách câu hỏi</h3>
              <span className="text-[10px] font-black uppercase tracking-wider text-blue-600 bg-blue-50 border border-blue-100 px-2.5 py-1 rounded-full">
                {answeredCount}/{processedQuestions.length}
              </span>
            </div>

            <div className="grid grid-cols-6 sm:grid-cols-8 lg:grid-cols-5 gap-2">
              {processedQuestions.map((q, idx) => {
                const answered = isQuestionAnswered(q);
                const isActive = idx === activeQuestionIndex;
                return (
                  <button
                    key={q.id}
                    type="button"
                    onClick={() => scrollToQuestion(idx)}
                    className={cn(
                      "h-10 rounded-xl text-xs font-black transition-all flex items-center justify-center border-2",
                      isActive
                        ? "bg-blue-600 border-blue-600 text-white shadow-md shadow-blue-500/30 scale-105"
                        : answered
                          ? "bg-emerald-50 border-emerald-300 text-emerald-700 hover:border-emerald-400"
                          : q.type === "essay"
                            ? "bg-amber-50 border-amber-200 text-amber-700 hover:border-amber-400"
                            : "bg-slate-50 border-slate-200 text-slate-500 hover:border-blue-300 hover:text-blue-600"
                    )}
                    title={q.type === "essay" ? `Câu ${idx + 1} (Tự luận)` : `Câu ${idx + 1}`}
                  >
                    {idx + 1}
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-100 grid grid-cols-2 gap-2.5 text-[10px] font-bold text-slate-500">
              <div className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded bg-blue-600 border border-blue-600 inline-block shrink-0" />
                <span>Đang xem</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded bg-emerald-50 border border-emerald-300 inline-block shrink-0" />
                <span>Đã làm</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded bg-slate-50 border border-slate-200 inline-block shrink-0" />
                <span>Chưa làm</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-3.5 h-3.5 rounded bg-amber-50 border border-amber-200 inline-block shrink-0" />
                <span>Tự luận</span>
              </div>
            </div>
          </div>

          <div className="p-4 lg:p-5 border-t border-slate-100 bg-slate-50/70 space-y-2.5 shrink-0">
            <div className="flex items-center justify-between text-[11px] font-bold text-slate-600">
              <span>Tiến độ hoàn thành</span>
              <span className="text-blue-600 font-black">
                {processedQuestions.length > 0 ? Math.round((answeredCount / processedQuestions.length) * 100) : 0}%
              </span>
            </div>
            <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all duration-300"
                style={{ width: `${(answeredCount / processedQuestions.length) * 100}%` }}
              />
            </div>
            <button
              type="button"
              onClick={confirmAndSubmit}
              disabled={isSubmitting}
              className="w-full bg-slate-900 text-white py-3.5 rounded-2xl font-black uppercase tracking-widest text-[11px] hover:bg-blue-600 transition-all flex items-center justify-center gap-2.5 shadow-lg shadow-slate-200 active:scale-95 disabled:opacity-50 group"
            >
              {isSubmitting ? "Đang gửi..." : "Nộp bài"}
              <Send size={16} className="group-hover:translate-x-1 group-hover:-translate-y-1 transition-transform" />
            </button>
          </div>
        </aside>
      </div>

      {/* In-app Submit Confirmation Modal (avoids native confirm breaking fullscreen) */}
      {showSubmitConfirm && (
        <div className="fixed inset-0 z-[9990] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl border border-slate-100 shadow-2xl max-w-sm w-full p-6 text-center space-y-4">
            <div className="mx-auto w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
              <Send size={22} />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-serif text-lg font-black text-slate-900">Xác nhận nộp bài</h3>
              <p className="text-slate-500 text-sm font-medium leading-relaxed">
                Bạn còn <span className="font-black text-rose-600">{processedQuestions.length - answeredCount}</span> câu chưa trả lời. Bạn có chắc chắn muốn nộp bài không?
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setShowSubmitConfirm(false)}
                className="py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-black uppercase tracking-wider hover:bg-slate-50 transition-all"
              >
                Làm tiếp
              </button>
              <button
                type="button"
                onClick={() => void handleSubmit()}
                disabled={isSubmitting}
                className="py-2.5 rounded-xl bg-slate-900 text-white text-xs font-black uppercase tracking-wider hover:bg-blue-600 transition-all disabled:opacity-50"
              >
                {isSubmitting ? "Đang gửi..." : "Nộp bài"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Blocking Fullscreen Exit Warning Overlay */}
      {isFullscreenLocked && (
        <div className="fixed inset-0 z-[9999] bg-slate-900/95 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl max-w-md w-full p-6 sm:p-7 text-center space-y-5 border border-rose-100">
            <div className="mx-auto w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center shadow-sm">
              <ShieldAlert size={30} />
            </div>
            <div className="space-y-2">
              <h3 className="font-serif text-xl font-black text-slate-900">
                Bạn đã thoát chế độ toàn màn hình
              </h3>
              <p className="text-slate-500 text-sm font-medium leading-relaxed">
                Bạn không được phép thoát khỏi màn hình thi cho đến khi <span className="font-bold text-slate-800">nộp bài</span> hoặc <span className="font-bold text-slate-800">hết thời gian làm bài</span>.
              </p>
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-600 text-[11px] font-black uppercase tracking-wider mt-1">
                Số lần thoát: {exitAttempts}
              </div>
            </div>
            <button
              type="button"
              onClick={() => void handleReenterFullscreen()}
              className="w-full bg-blue-600 text-white py-3.5 rounded-2xl font-black uppercase tracking-widest text-xs hover:bg-blue-700 transition-all flex items-center justify-center gap-2 shadow-lg shadow-blue-500/25 active:scale-95"
            >
              <Maximize2 size={16} />
              Quay lại chế độ toàn màn hình
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
