import React, { useState, useEffect } from "react";
import { collection, query, getDocs, doc, getDoc, addDoc, Timestamp, where } from "firebase/firestore";
import { db, handleFirestoreError, OperationType } from "../lib/firebase";
import { Class, Exam, Student, Submission, Question } from "../types";
import { GraduationCap, ArrowRight, CheckCircle2, ChevronLeft, Send, ClipboardList, XCircle, School, GripVertical, Sparkles } from "lucide-react";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import { motion } from "motion/react";
import { cn } from "../lib/utils";

export default function StudentPortal() {
  const [classes, setClasses] = useState<Class[]>([]);
  const [exams, setExams] = useState<Exam[]>([]);
  const [selectedClass, setSelectedClass] = useState<Class | null>(null);
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [isStudentConfirmed, setIsStudentConfirmed] = useState(false);
  const [activeExam, setActiveExam] = useState<Exam | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const [classCode, setClassCode] = useState("");
  const [classError, setClassError] = useState("");
  const [schoolName, setSchoolName] = useState("");
  const [showSchoolInput, setShowSchoolInput] = useState(false);

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!classCode.trim()) return;
    
    setLoading(true);
    setClassError("");
    try {
      const q = query(collection(db, "classes"), where("code", "==", classCode.toUpperCase().trim()));
      const querySnapshot = await getDocs(q);
      
      if (querySnapshot.empty) {
        setClassError("Mã lớp không chính xác. Vui lòng kiểm tra lại.");
        setLoading(false);
        return;
      }

      const doc = querySnapshot.docs[0];
      const classData = { id: doc.id, ...doc.data() } as Class;
      setSelectedClass(classData);
      setShowSchoolInput(true); // Move to school name step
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
    setShowSchoolInput(false);
    setSchoolName("");
    setClassCode("");
    setClassError("");
    setIsStudentConfirmed(false);
    setSelectedStudent(null);
  };

  const fetchExamsForClass = async (classId: string) => {
    setLoading(true);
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
    
    setLoading(true);
    setExamError(null);
    
    const alreadySubmitted = await checkIfAlreadySubmitted(exam.id, selectedStudent.id, selectedClass.id);
    
    if (alreadySubmitted) {
      setExamError(`Học sinh "${selectedStudent.name}" đã hoàn thành bài thi này trước đó. Mỗi học sinh chỉ được nộp bài 1 lần.`);
      setLoading(false);
      return;
    }
    
    setActiveExam(exam);
    setLoading(false);
  };

  if (activeExam && selectedStudent && selectedClass) {
    return (
      <ExamTaker 
        exam={activeExam} 
        student={selectedStudent} 
        schoolName={schoolName}
        classId={selectedClass.id}
        onComplete={() => {
          setActiveExam(null);
          setSubmitted(true);
        }} 
        onCancel={() => setActiveExam(null)}
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F0F7FF] text-slate-800 flex flex-col items-center justify-center p-6 md:p-12 font-sans selection:bg-blue-100 selection:text-blue-900">
      <div className="w-full max-w-2xl space-y-12">
        <div className="text-center space-y-4 animate-in fade-in slide-in-from-top-12 duration-1000 ease-out">
          <div className="mx-auto w-20 h-20 bg-slate-900 text-white rounded-[32px] flex items-center justify-center shadow-xl shadow-slate-200 border-4 border-white rotate-3 hover:rotate-0 transition-transform duration-500">
            <GraduationCap size={44} className="text-blue-500" />
          </div>
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 text-blue-600 text-[9px] font-black uppercase tracking-widest mb-3 border border-blue-100">
              Student Access Point
            </div>
            <h1 className="text-4xl md:text-5xl font-serif text-slate-900 font-black leading-tight">DÀNH CHO HỌC SINH</h1>
            <p className="text-slate-400 text-base mt-2 font-medium italic opacity-80">Trải nghiệm thi cử hiện đại & thông minh</p>
          </div>
        </div>

        {submitted ? (
          <div className="bg-white p-10 md:p-12 rounded-[48px] border border-blue-100/50 shadow-2xl shadow-blue-100 text-center space-y-8 animate-in zoom-in-95 duration-700">
            <div className="mx-auto w-20 h-20 bg-emerald-50 text-emerald-500 rounded-full flex items-center justify-center shadow-inner">
              <CheckCircle2 size={44} />
            </div>
            <div className="space-y-3">
              <h2 className="text-3xl font-serif text-slate-900 font-black">Nộp bài thành công!</h2>
              <p className="text-slate-500 text-base leading-relaxed font-medium">Kết quả của bạn đã được hệ thống AI xử lý và gửi đến giáo viên quản lý.</p>
            </div>
            <button
              onClick={() => {
                setSubmitted(false);
                setSelectedStudent(null);
                handleBackToCode();
              }}
              className="w-full bg-slate-900 text-white py-5 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-blue-600 transition-all shadow-xl shadow-slate-200 active:scale-95"
            >
              Quay lại trang chủ
            </button>
          </div>
        ) : (
          <div className="bg-white p-8 md:p-10 rounded-[40px] border border-blue-100/50 shadow-2xl shadow-blue-100 space-y-8">
            {!selectedClass ? (
              <div className="space-y-8 animate-in fade-in slide-in-from-bottom-8 duration-700">
                <div className="space-y-2">
                  <h3 className="font-serif text-2xl text-slate-900 font-black flex items-center gap-4">
                    <span className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-lg font-black shadow-sm">1</span>
                    Vào lớp học
                  </h3>
                  <p className="text-slate-400 font-medium ml-14 text-sm">Nhập mã lớp học do giáo viên cung cấp</p>
                </div>
                
                <form onSubmit={handleVerifyCode} className="space-y-6">
                  <div className="space-y-4">
                    <div className="relative group">
                      <input
                        type="text"
                        value={classCode}
                        onChange={(e) => setClassCode(e.target.value)}
                        placeholder="VD: NTL-1234"
                        className={cn(
                          "w-full p-6 bg-slate-50 border-2 border-slate-100 rounded-[24px] focus:border-blue-500 focus:bg-white outline-none text-2xl font-black text-center tracking-[0.2em] placeholder-slate-200 transition-all uppercase shadow-inner",
                          classError && "border-rose-200 bg-rose-50/30 focus:border-rose-500"
                        )}
                        required
                      />
                      <div className="absolute inset-0 rounded-[24px] border-2 border-blue-500 opacity-0 group-focus-within:opacity-10 pointer-events-none transition-opacity"></div>
                    </div>
                    {classError && (
                      <div className="flex items-center justify-center gap-2 text-rose-500 text-[9px] font-black uppercase tracking-widest bg-rose-50 py-1.5 rounded-full border border-rose-100">
                        <XCircle size={12} />
                        {classError}
                      </div>
                    )}
                  </div>
                  
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full bg-slate-900 text-white py-5 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-blue-600 transition-all shadow-xl shadow-slate-200 disabled:opacity-50 flex items-center justify-center gap-3 group active:scale-95"
                  >
                    {loading ? "Đang xác thực..." : "Tiếp tục tham gia"}
                    <ArrowRight size={18} className="group-hover:translate-x-1 transition-transform" />
                  </button>
                </form>
              </div>
            ) : showSchoolInput ? (
              <div className="space-y-8 animate-in fade-in slide-in-from-right-8 duration-700">
                <div className="flex items-center gap-4">
                  <button onClick={handleBackToCode} className="w-10 h-10 flex items-center justify-center bg-slate-50 rounded-xl text-slate-400 hover:text-blue-500 hover:bg-blue-50 transition-all shadow-sm">
                    <ChevronLeft size={20} />
                  </button>
                  <h3 className="font-serif text-2xl text-slate-900 font-black flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-lg font-black shadow-sm">2</span>
                    Thông tin trường học
                  </h3>
                </div>

                <div className="bg-blue-50/50 p-5 rounded-2xl border border-blue-100/50 flex items-center justify-between">
                  <div>
                    <p className="text-[9px] font-black text-blue-500 uppercase tracking-widest">Đang ở lớp học</p>
                    <p className="text-slate-900 font-black text-lg mt-0.5">{selectedClass.name}</p>
                  </div>
                  <School className="text-blue-200" size={24} />
                </div>

                <form 
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (schoolName.trim()) setShowSchoolInput(false);
                  }} 
                  className="space-y-6"
                >
                  <div className="space-y-4">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Nhập tên trường của bạn *</label>
                    <div className="relative group">
                      <input
                        type="text"
                        value={schoolName}
                        onChange={(e) => setSchoolName(e.target.value)}
                        placeholder="VD: THPT Chuyên Hùng Vương"
                        className="w-full p-5 bg-slate-50 border-2 border-slate-100 rounded-[24px] focus:border-blue-500 focus:bg-white outline-none text-lg font-bold transition-all shadow-inner"
                        required
                      />
                      <div className="absolute inset-0 rounded-[24px] border-2 border-blue-500 opacity-0 group-focus-within:opacity-10 pointer-events-none transition-opacity"></div>
                    </div>
                  </div>
                  
                  <button
                    type="submit"
                    className="w-full bg-slate-900 text-white py-5 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-blue-600 transition-all shadow-xl shadow-slate-200 flex items-center justify-center gap-3 group active:scale-95"
                  >
                    Tiếp tục chọn tên
                    <ArrowRight size={18} className="group-hover:translate-x-1 transition-transform" />
                  </button>
                </form>
              </div>
            ) : !isStudentConfirmed ? (
              <div className="space-y-8 animate-in fade-in slide-in-from-right-8 duration-700">
                <div className="flex items-center gap-4">
                  <button onClick={() => {
                    setShowSchoolInput(true);
                    setSelectedStudent(null);
                  }} className="w-10 h-10 flex items-center justify-center bg-slate-50 rounded-xl text-slate-400 hover:text-blue-500 hover:bg-blue-50 transition-all shadow-sm">
                    <ChevronLeft size={20} />
                  </button>
                  <h3 className="font-serif text-2xl text-slate-900 font-black flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-lg font-black shadow-sm">3</span>
                    Xác nhận danh tính
                  </h3>
                </div>
                <div className="bg-blue-50/50 p-5 rounded-2xl border border-blue-100/50 flex items-center justify-between">
                  <div className="space-y-1">
                    <p className="text-[9px] font-black text-blue-500 uppercase tracking-widest">Trường: {schoolName}</p>
                    <p className="text-slate-900 font-black text-lg">{selectedClass.name}</p>
                  </div>
                  <School className="text-blue-200" size={24} />
                </div>
                <div className="space-y-6">
                  <div className="space-y-4">
                    <label className="text-[10px] font-black text-slate-400 uppercase tracking-widest ml-1">Chọn tên của bạn từ danh sách *</label>
                    <div className="relative">
                      <select
                        value={selectedStudent?.id || ""}
                        onChange={(e) => {
                          const student = selectedClass.students.find(s => s.id === e.target.value);
                          if (student) setSelectedStudent(student);
                        }}
                        className="w-full p-5 bg-slate-50 border-2 border-slate-100 rounded-[24px] focus:border-blue-500 focus:bg-white outline-none text-lg font-bold transition-all shadow-inner appearance-none cursor-pointer"
                      >
                        <option value="" disabled>--- Nhấn vào đây để chọn tên ---</option>
                        {selectedClass.students.map((student) => (
                          <option key={student.id} value={student.id}>
                            {student.name}
                          </option>
                        ))}
                      </select>
                      <div className="absolute right-6 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
                        <ChevronLeft size={20} className="-rotate-90" />
                      </div>
                    </div>
                  </div>

                  {selectedStudent && (
                    <motion.div 
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="bg-blue-600 text-white p-6 rounded-[24px] shadow-xl shadow-blue-500/20 flex items-center justify-between group"
                    >
                      <div>
                        <p className="text-[9px] font-black uppercase tracking-[0.2em] opacity-60">Bạn đã chọn</p>
                        <p className="text-xl font-black">{selectedStudent.name}</p>
                      </div>
                      <button 
                        onClick={() => setSelectedStudent(null)}
                        className="p-2 hover:bg-white/10 rounded-full transition-colors"
                      >
                        <ArrowRight className="rotate-180 opacity-40" size={16} />
                      </button>
                    </motion.div>
                  )}

                  <button
                    onClick={() => {
                      if (selectedStudent) {
                        setIsStudentConfirmed(true);
                        setExamError(null);
                      }
                    }}
                    disabled={!selectedStudent}
                    className="w-full bg-slate-900 text-white py-5 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-blue-600 transition-all shadow-xl shadow-slate-200 flex items-center justify-center gap-3 group active:scale-95 disabled:opacity-50"
                  >
                    Tiếp tục vào thi
                    <ArrowRight size={18} className="group-hover:translate-x-1 transition-transform" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-8 animate-in fade-in slide-in-from-bottom-8 duration-700">
                <div className="flex items-center gap-4">
                  <button onClick={() => { setIsStudentConfirmed(false); setExamError(null); }} className="w-10 h-10 flex items-center justify-center bg-slate-50 rounded-xl text-slate-400 hover:text-blue-500 hover:bg-blue-50 transition-all shadow-sm">
                    <ChevronLeft size={20} />
                  </button>
                  <h3 className="font-serif text-2xl text-slate-900 font-black flex items-center gap-3">
                    <span className="w-10 h-10 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center text-lg font-black shadow-sm">4</span>
                    Bắt đầu bài thi
                  </h3>
                </div>
                <div className="grid grid-cols-1 gap-4">
                  {examError && (
                    <div className="p-6 bg-rose-50 border border-rose-100 rounded-[24px] flex items-center gap-4 animate-in shake-in duration-500">
                      <div className="w-10 h-10 bg-rose-100 text-rose-600 rounded-xl flex items-center justify-center shrink-0 shadow-sm">
                        <XCircle size={24} />
                      </div>
                      <p className="text-rose-700 font-black text-[10px] leading-relaxed uppercase tracking-wide">{examError}</p>
                    </div>
                  )}
                  {loading && !examError ? (
                    <div className="text-center py-10 space-y-4">
                      <div className="w-8 h-8 border-3 border-blue-500 border-t-transparent rounded-full animate-spin mx-auto"></div>
                      <p className="text-slate-400 text-[9px] font-black uppercase tracking-widest">Đang tải dữ liệu phòng thi...</p>
                    </div>
                  ) : exams.length === 0 ? (
                    <div className="text-center py-16 space-y-4 bg-slate-50/50 rounded-[32px] border-2 border-dashed border-slate-100">
                      <ClipboardList size={48} className="mx-auto text-slate-200" />
                      <p className="text-slate-400 font-black text-[9px] uppercase tracking-widest">Hiện không có bài thi nào đang mở.</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {exams.map((exam) => (
                        <div
                          key={exam.id}
                          className="p-8 rounded-[32px] border border-slate-100 bg-slate-50/30 flex flex-col md:flex-row md:items-center justify-between gap-6 group hover:border-blue-500 hover:bg-white hover:shadow-2xl hover:shadow-blue-100 transition-all duration-500"
                        >
                          <div className="space-y-2">
                            <h4 className="font-black text-xl text-slate-900 group-hover:text-blue-500 transition-colors leading-tight">{exam.title}</h4>
                            <div className="flex items-center gap-2">
                              <span className="px-2 py-0.5 rounded-full bg-white border border-slate-100 text-[8px] font-black uppercase tracking-widest text-slate-400">
                                {exam.questions.length} CÂU HỎI
                              </span>
                              {exam.duration && (
                                <span className="px-2 py-0.5 rounded-full bg-amber-50 border border-amber-100 text-[8px] font-black uppercase tracking-widest text-amber-600">
                                  {exam.duration} PHÚT
                                </span>
                              )}
                              <span className="px-2 py-0.5 rounded-full bg-blue-600 text-white text-[8px] font-black uppercase tracking-widest shadow-lg shadow-blue-500/20">
                                {parseFloat(exam.questions.reduce((a, b) => a + b.points, 0).toFixed(2))} ĐIỂM
                              </span>
                            </div>
                          </div>
                          <button
                            onClick={() => handleStartExam(exam)}
                            disabled={loading}
                            className="bg-slate-900 text-white px-8 py-4 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-blue-600 transition-all flex items-center justify-center gap-3 shadow-xl shadow-slate-200 active:scale-95 disabled:opacity-50 group/btn"
                          >
                            Bắt đầu làm bài
                            <ArrowRight size={18} className="group-hover/btn:translate-x-1 transition-transform" />
                          </button>
                        </div>
                      ))}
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

function ExamTaker({ exam, student, schoolName, classId, onComplete, onCancel }: { exam: Exam, student: Student, schoolName: string, classId: string, onComplete: () => void, onCancel: () => void }) {
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, any>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [processedQuestions, setProcessedQuestions] = useState<(Question & { shuffledOptions?: { text: string, originalIndex: number }[] })[]>([]);
  const [timeLeft, setTimeLeft] = useState<number | null>(exam.duration ? exam.duration * 60 : null);

  useEffect(() => {
    if (timeLeft === null) return;
    
    if (timeLeft <= 0) {
      handleSubmit();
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
      return q;
    });

    setProcessedQuestions(processed);
  }, [exam]);

  const currentQuestion = processedQuestions[currentQuestionIndex];

  const handleAnswer = (val: any) => {
    if (!currentQuestion) return;
    setAnswers(prev => ({ ...prev, [currentQuestion.id]: val }));
  };

  useEffect(() => {
    if (processedQuestions.length > 0 && currentQuestion) {
      if (currentQuestion.type === "practice" && answers[currentQuestion.id] === undefined) {
        handleAnswer(true);
      }
    }
  }, [processedQuestions, currentQuestionIndex, answers, currentQuestion]);

  if (processedQuestions.length === 0) {
    return (
      <div className="min-h-screen bg-[#F7F4EF] flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-[#5A634D]"></div>
      </div>
    );
  }

  const isLastQuestion = currentQuestionIndex === processedQuestions.length - 1;

  const onDragEnd = (result: DropResult) => {
    if (!result.destination) return;

    const current = answers[currentQuestion.id] || currentQuestion.options || [];
    const next = Array.from(current);
    const [reorderedItem] = next.splice(result.source.index, 1);
    next.splice(result.destination.index, 0, reorderedItem);
    handleAnswer(next);
  };

  const handleSubmit = async () => {
    setIsSubmitting(true);
    const path = "submissions";
    try {
      let score = 0;
      exam.questions.forEach((q) => {
        const studentAnswer = answers[q.id];
        if (q.type === 'single_choice' || q.type === 'multiple_choice') {
          if (JSON.stringify(studentAnswer) === JSON.stringify(q.correctAnswer)) {
            score += q.points;
          }
        } else if (q.type === 'matching') {
          // Check if all pairs match
          let allCorrect = true;
          q.options?.forEach((opt, idx) => {
            if (studentAnswer?.[opt] !== q.matchingOptions?.[idx]) {
              allCorrect = false;
            }
          });
          if (allCorrect && Object.keys(studentAnswer || {}).length === (q.options?.length || 0)) {
            score += q.points;
          }
        } else if (q.type === 'reorder') {
          if (JSON.stringify(studentAnswer) === JSON.stringify(q.options)) {
            score += q.points;
          }
        } else if (q.type === 'drag_and_drop') {
          let allCorrect = true;
          Object.keys(q.correctAnswer || {}).forEach((key) => {
            if (String(studentAnswer?.[key]).trim().toLowerCase() !== String(q.correctAnswer[key]).trim().toLowerCase()) {
              allCorrect = false;
            }
          });
          if (allCorrect) score += q.points;
        }
      });

      const totalPoints = exam.questions.reduce((a, b) => a + b.points, 0);
      let finalScore = score;
      if (totalPoints > 0 && totalPoints !== 10) {
        finalScore = (score / totalPoints) * 10;
      }
      finalScore = Math.round(finalScore);

      await addDoc(collection(db, path), {
        examId: exam.id,
        studentId: student.id,
        studentName: student.name,
        schoolName: schoolName,
        classId: classId,
        answers,
        score: finalScore,
        submittedAt: Timestamp.now(),
      });
      onComplete();
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, path);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F0F7FF] text-slate-800 flex flex-col font-sans selection:bg-blue-100 selection:text-blue-900">
      {/* Header */}
      <header id="exam-taker-header" className="min-h-[88px] md:min-h-[104px] px-8 md:px-16 lg:px-20 py-6 md:py-7 bg-white/90 border-b border-blue-100/60 flex justify-between items-center sticky top-0 z-50 backdrop-blur-2xl shadow-sm transition-all">
        <div className="flex items-center gap-5">
          {timeLeft !== null && (
            <div className={cn(
              "hidden md:flex items-center gap-3 px-6 py-3 rounded-2xl border-2 transition-all shadow-sm",
              timeLeft < 60 ? "bg-rose-50 border-rose-200 text-rose-600 animate-pulse" : "bg-blue-50 border-blue-100 text-blue-600"
            )}>
              <div className="flex flex-col items-center">
                <span className="text-[8px] font-black uppercase tracking-[0.2em] opacity-60 leading-none mb-1">Thời gian</span>
                <span className="text-xl font-black tabular-nums leading-none">{formatTime(timeLeft)}</span>
              </div>
            </div>
          )}
          <div className="w-12 h-12 md:w-14 md:h-14 bg-slate-900 text-blue-500 rounded-2xl flex items-center justify-center shadow-xl shadow-slate-200 shrink-0">
            <ClipboardList size={26} />
          </div>
          <div>
            <h2 className="font-serif text-xl md:text-2xl text-slate-900 font-black leading-tight tracking-tight">{exam.title}</h2>
            <div className="flex flex-wrap items-center gap-3 mt-1">
              <span className="text-[9px] md:text-[10px] font-black uppercase tracking-widest text-slate-500 bg-slate-100 px-2.5 py-0.5 rounded-md">
                Học sinh: {student.name}
              </span>
              <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse"></span>
              <span className="text-[9px] md:text-[10px] font-black uppercase tracking-widest text-emerald-600 font-bold">Trực tuyến</span>
            </div>
          </div>
        </div>
        <button 
          id="btn-exit-exam"
          onClick={onCancel} 
          className="text-slate-500 hover:text-rose-600 transition-all text-[10px] font-black uppercase tracking-widest border border-slate-200 px-5 py-2.5 rounded-full hover:bg-rose-50 hover:border-rose-200 shadow-sm"
        >
          Thoát
        </button>
      </header>

      {/* Progress */}
      <div className="h-2 bg-slate-100 w-full sticky top-[88px] md:top-[104px] z-40">
        <div 
          className="h-full bg-blue-600 transition-all duration-1000 ease-out shadow-[0_0_15px_rgba(37,99,235,0.5)]" 
          style={{ width: `${((currentQuestionIndex + 1) / processedQuestions.length) * 100}%` }}
        />
      </div>

      {/* Mobile Timer Floating */}
      {timeLeft !== null && (
        <div className={cn(
          "md:hidden fixed bottom-6 left-1/2 -translate-x-1/2 z-[100] px-6 py-3 rounded-full border-2 shadow-2xl transition-all flex items-center gap-3",
          timeLeft < 60 ? "bg-rose-600 border-rose-400 text-white animate-pulse" : "bg-slate-900 border-slate-700 text-white"
        )}>
          <span className="text-[10px] font-black uppercase tracking-widest opacity-60">Thời gian:</span>
          <span className="text-lg font-black tabular-nums">{formatTime(timeLeft)}</span>
        </div>
      )}

      {/* Content */}
      <main className="flex-1 flex flex-col items-center py-8 md:py-12 px-6 max-w-4xl mx-auto w-full">
        <div className="w-full space-y-10 animate-in fade-in slide-in-from-right-12 duration-700 ease-out">
          <div className="space-y-4">
            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-50 text-blue-600 text-[9px] font-black uppercase tracking-widest border border-blue-100 shadow-sm">
                <span className="opacity-50">Câu hỏi</span> {currentQuestionIndex + 1} <span className="opacity-50">/</span> {processedQuestions.length}
              </div>
              {currentQuestion.type === "essay" && (
                <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 text-amber-700 text-[9px] font-black uppercase tracking-widest border border-amber-200 shadow-sm">
                  Phần Tự Luận
                </div>
              )}
            </div>
            <h1 className="text-3xl md:text-4xl font-serif text-slate-900 leading-[1.1] font-black tracking-tight">{currentQuestion.text}</h1>
          </div>

          <div className="grid grid-cols-1 gap-4">
            {currentQuestion.type === "single_choice" && (currentQuestion.shuffledOptions || currentQuestion.options?.map((t, i) => ({ text: t, originalIndex: i })) || []).map((opt, idx) => (
              <button
                key={idx}
                onClick={() => handleAnswer(opt.originalIndex)}
                className={cn(
                  "p-6 rounded-[24px] border-2 text-left transition-all text-lg font-black flex items-center justify-between group shadow-sm hover:shadow-xl hover:-translate-y-0.5 duration-300",
                  answers[currentQuestion.id] === opt.originalIndex 
                    ? "bg-white border-blue-500 text-blue-600 shadow-blue-100" 
                    : "bg-white border-slate-100 text-slate-500 hover:border-blue-500 hover:text-slate-900"
                )}
              >
                <div className="flex items-center gap-4">
                  <span className={cn(
                    "w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black transition-colors",
                    answers[currentQuestion.id] === opt.originalIndex ? "bg-blue-600 text-white" : "bg-slate-50 text-slate-400 group-hover:bg-blue-50 group-hover:text-blue-500"
                  )}>
                    {String.fromCharCode(65 + idx)}
                  </span>
                  <span>{opt.text}</span>
                </div>
                <div className={cn(
                  "w-6 h-6 rounded-full border-2 flex items-center justify-center transition-all",
                  answers[currentQuestion.id] === opt.originalIndex ? "border-blue-500 bg-blue-500 text-white scale-110" : "border-slate-100 group-hover:border-blue-200"
                )}>
                  {answers[currentQuestion.id] === opt.originalIndex && <div className="w-2 h-2 bg-white rounded-full" />}
                </div>
              </button>
            ))}

            {currentQuestion.type === "multiple_choice" && (currentQuestion.shuffledOptions || currentQuestion.options?.map((t, i) => ({ text: t, originalIndex: i })) || []).map((opt, idx) => {
              const currentAnswers = (answers[currentQuestion.id] as number[]) || [];
              const isSelected = currentAnswers.includes(opt.originalIndex);
              return (
                <button
                  key={idx}
                  onClick={() => {
                    const next = isSelected ? currentAnswers.filter(i => i !== opt.originalIndex) : [...currentAnswers, opt.originalIndex].sort((a, b) => a - b);
                    handleAnswer(next);
                  }}
                  className={cn(
                    "p-6 rounded-[24px] border-2 text-left transition-all text-lg font-black flex items-center justify-between group shadow-sm hover:shadow-xl hover:-translate-y-0.5 duration-300",
                    isSelected ? "bg-white border-blue-500 text-blue-600 shadow-blue-100" : "bg-white border-slate-100 text-slate-500 hover:border-blue-500 hover:text-slate-900"
                  )}
                >
                  <div className="flex items-center gap-4">
                    <span className={cn(
                      "w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black transition-colors",
                      isSelected ? "bg-blue-600 text-white" : "bg-slate-50 text-slate-400 group-hover:bg-blue-50 group-hover:text-blue-500"
                    )}>
                      {String.fromCharCode(65 + idx)}
                    </span>
                    <span>{opt.text}</span>
                  </div>
                  <div className={cn(
                    "w-6 h-6 rounded-xl border-2 flex items-center justify-center transition-all",
                    isSelected ? "border-blue-500 bg-blue-500 text-white scale-110" : "border-slate-100 group-hover:border-blue-200"
                  )}>
                    {isSelected && <CheckCircle2 size={16} />}
                  </div>
                </button>
              );
            })}

            {currentQuestion.type === "essay" && (
              <div className="relative group">
                <textarea
                  value={answers[currentQuestion.id] || ""}
                  onChange={(e) => handleAnswer(e.target.value)}
                  placeholder="Nhập câu trả lời của bạn..."
                  className="w-full bg-white border-2 border-slate-100 rounded-[32px] p-8 text-xl focus:border-blue-500 focus:shadow-2xl focus:shadow-blue-100 outline-none min-h-[300px] transition-all font-medium leading-relaxed placeholder-slate-200 shadow-inner"
                />
                <div className="absolute bottom-6 right-6 text-[8px] font-black uppercase tracking-widest text-slate-300 group-hover:text-blue-300 transition-colors">
                  Tự động lưu bài làm
                </div>
              </div>
            )}

            {currentQuestion.type === "practice" && (
              <div className="bg-blue-50/50 p-10 rounded-[32px] border-2 border-blue-100 border-dashed text-center space-y-6">
                <div className="w-20 h-20 bg-blue-100 text-blue-600 rounded-3xl flex items-center justify-center mx-auto shadow-sm">
                  <Sparkles size={40} />
                </div>
                <div className="space-y-2">
                  <h3 className="text-2xl font-serif text-slate-900 font-black">Nội dung thực hành</h3>
                  <p className="text-slate-500 text-sm font-medium">Bạn hãy thực hiện yêu cầu trên máy tính của mình. Câu hỏi này không yêu cầu trả lời trên phần mềm.</p>
                </div>
                <div className="inline-block px-6 py-2 bg-blue-600 text-white rounded-full text-[10px] font-black uppercase tracking-widest shadow-lg shadow-blue-500/20">
                  Thực hành trực tiếp
                </div>
              </div>
            )}

            {currentQuestion.type === "matching" && (
              <div className="grid grid-cols-2 gap-8">
                <div className="space-y-3">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Cột A</p>
                  {currentQuestion.options?.map((opt, i) => (
                    <div key={i} className="p-4 bg-white border-2 border-slate-100 rounded-2xl text-sm font-bold flex items-center justify-between">
                      {opt}
                      <select 
                        value={answers[currentQuestion.id]?.[opt] || ""}
                        onChange={(e) => {
                          const currentAnswers = answers[currentQuestion.id] || {};
                          handleAnswer({ ...currentAnswers, [opt]: e.target.value });
                        }}
                        className="bg-slate-50 border border-slate-100 rounded-lg px-2 py-1 text-xs outline-none focus:border-blue-500"
                      >
                        <option value="">Chọn nối với...</option>
                        {currentQuestion.matchingOptions?.map((mOpt, j) => (
                          <option key={j} value={mOpt}>{mOpt}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
                <div className="space-y-3">
                  <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-2">Cột B (Gợi ý)</p>
                  {currentQuestion.matchingOptions?.map((opt, i) => (
                    <div key={i} className="p-4 bg-slate-50 border-2 border-slate-100 border-dashed rounded-2xl text-sm font-medium text-slate-400">
                      {opt}
                    </div>
                  ))}
                </div>
              </div>
            )}

            {currentQuestion.type === "reorder" && (
              <div className="space-y-6">
                <div className="bg-blue-50 p-6 rounded-[24px] border border-blue-100 text-sm text-blue-800 flex items-center gap-4">
                  <div className="w-10 h-10 bg-blue-600 text-white rounded-full flex items-center justify-center shrink-0 shadow-lg shadow-blue-500/20">
                    <GripVertical size={20} />
                  </div>
                  <p className="font-bold uppercase tracking-wider text-[10px]">Hướng dẫn: Nhấn giữ và kéo các mục để sắp xếp lại đúng thứ tự.</p>
                </div>

                <DragDropContext onDragEnd={onDragEnd}>
                  <Droppable droppableId="student-reorder">
                    {(provided) => (
                      <div 
                        {...provided.droppableProps}
                        ref={provided.innerRef}
                        className="space-y-3"
                      >
                        {(answers[currentQuestion.id] || currentQuestion.options || []).map((opt: string, i: number) => {
                          const DraggableAny = Draggable as any;
                          return (
                            <DraggableAny key={`${currentQuestion.id}-dr-item-${i}`} draggableId={`${currentQuestion.id}-dr-item-${i}`} index={i}>
                              {(provided: any, snapshot: any) => (
                                <div
                                  ref={provided.innerRef}
                                  {...provided.draggableProps}
                                  {...provided.dragHandleProps}
                                  className={cn(
                                    "bg-white border-2 p-6 rounded-[24px] flex items-center gap-6 transition-all shadow-sm",
                                    snapshot.isDragging ? "border-blue-500 ring-4 ring-blue-500/10 scale-[1.02] shadow-xl z-50" : "border-slate-100 hover:border-blue-200"
                                  )}
                                >
                                  <div className="text-slate-300">
                                    <GripVertical size={20} />
                                  </div>
                                  <span className="w-10 h-10 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs font-black shadow-lg shadow-slate-900/10 shrink-0">
                                    {i + 1}
                                  </span>
                                  <span className="text-lg font-bold text-slate-700">{opt}</span>
                                </div>
                              )}
                            </DraggableAny>
                          );
                        })}
                        {provided.placeholder}
                      </div>
                    )}
                  </Droppable>
                </DragDropContext>
              </div>
            )}

            {currentQuestion.type === "drag_and_drop" && (
              <div className="space-y-12">
                <div className="bg-blue-50 p-6 rounded-[32px] border border-blue-100 text-sm text-blue-800 flex items-center gap-4">
                  <div className="w-10 h-10 bg-blue-600 text-white rounded-full flex items-center justify-center shrink-0 shadow-lg shadow-blue-500/20">
                    <motion.div
                      animate={{ y: [0, -4, 0] }}
                      transition={{ duration: 2, repeat: Infinity }}
                    >
                      <GripVertical size={20} />
                    </motion.div>
                  </div>
                  <p className="font-bold uppercase tracking-wider text-[10px]">Hướng dẫn: Kéo các nhãn đáp án ở dưới và thả vào các ô trống tương ứng trong đoạn văn.</p>
                </div>

                <div className="bg-white border-2 border-slate-100 rounded-[40px] p-8 md:p-16 leading-[3] text-xl md:text-2xl font-serif text-slate-900 shadow-inner relative">
                  {(() => {
                    const parts = currentQuestion.text.split(/\[blank\]/);
                    return parts.map((part, i) => (
                      <React.Fragment key={i}>
                        {part}
                        {i < parts.length - 1 && (
                          <div
                            id={`blank-${currentQuestion.id}-${i}`}
                            className={cn(
                              "inline-flex mx-3 min-w-[160px] h-12 border-b-4 transition-all rounded-t-2xl font-sans font-black text-lg relative items-center justify-center",
                              answers[currentQuestion.id]?.[i] 
                                ? "bg-blue-50 border-blue-500 text-blue-600" 
                                : "bg-slate-50 border-slate-200 text-slate-300"
                            )}
                          >
                            {answers[currentQuestion.id]?.[i] ? (
                              <motion.div
                                layoutId={`answer-${currentQuestion.id}-${answers[currentQuestion.id][i]}`}
                                className="cursor-grab active:cursor-grabbing px-4 py-1"
                                onClick={() => {
                                  const next = { ...answers[currentQuestion.id] };
                                  delete next[i];
                                  handleAnswer(next);
                                }}
                              >
                                {answers[currentQuestion.id][i]}
                              </motion.div>
                            ) : (
                              <span className="text-[10px] uppercase tracking-widest opacity-40">Ô trống {i + 1}</span>
                            )}
                          </div>
                        )}
                      </React.Fragment>
                    ));
                  })()}
                </div>

                <div className="space-y-6">
                  <div className="flex flex-wrap justify-center gap-4 p-8 bg-slate-50/50 rounded-[32px] border-2 border-dashed border-slate-100">
                    {currentQuestion.options?.map((opt, i) => {
                      const isUsed = Object.values(answers[currentQuestion.id] || {}).includes(opt);
                      return (
                        <div key={i} className="relative">
                          <div className={cn(
                            "px-6 py-4 rounded-2xl border-2 font-black text-base transition-all bg-slate-100 border-slate-100 text-transparent select-none",
                            !isUsed && "hidden"
                          )}>
                            {opt}
                          </div>
                          {!isUsed && (
                            <motion.div
                              drag
                              dragSnapToOrigin
                              layoutId={`answer-${currentQuestion.id}-${opt}`}
                              onDragEnd={(_, info) => {
                                // Find if dropped over a blank
                                const blanksCount = (currentQuestion.text.match(/\[blank\]/g) || []).length;
                                for (let b = 0; b < blanksCount; b++) {
                                  const element = document.getElementById(`blank-${currentQuestion.id}-${b}`);
                                  if (element) {
                                    const rect = element.getBoundingClientRect();
                                    if (
                                      info.point.x > rect.left &&
                                      info.point.x < rect.right &&
                                      info.point.y > rect.top &&
                                      info.point.y < rect.bottom
                                    ) {
                                      const next = { ...answers[currentQuestion.id], [b]: opt };
                                      handleAnswer(next);
                                      break;
                                    }
                                  }
                                }
                              }}
                              whileHover={{ scale: 1.05, rotate: 1 }}
                              whileDrag={{ scale: 1.1, rotate: -1, zIndex: 100, boxShadow: "0 20px 25px -5px rgb(0 0 0 / 0.1)" }}
                              className="px-8 py-4 rounded-2xl border-2 border-white bg-white text-slate-700 font-black text-base cursor-grab active:cursor-grabbing shadow-sm hover:border-blue-500 hover:text-blue-500 transition-colors"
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
                      onClick={() => handleAnswer({})}
                      className="px-6 py-2 rounded-full text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 hover:text-blue-500 hover:bg-blue-50 transition-all border border-transparent hover:border-blue-100"
                    >
                      Xóa tất cả ô trống
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Footer */}
      <footer className="p-6 md:px-10 bg-white/70 backdrop-blur-xl border-t border-blue-100/50 flex justify-between items-center sticky bottom-0 z-50">
        <button
          onClick={() => setCurrentQuestionIndex(prev => Math.max(0, prev - 1))}
          disabled={currentQuestionIndex === 0}
          className="px-8 py-4 rounded-2xl font-black uppercase tracking-widest text-[9px] text-slate-400 hover:text-blue-500 hover:bg-blue-50 disabled:opacity-0 transition-all flex items-center gap-2 border border-transparent hover:border-blue-100"
        >
          <ChevronLeft size={18} /> Câu trước
        </button>

        <div className="flex flex-wrap justify-center gap-2 max-w-full overflow-x-auto py-2">
          {processedQuestions.map((q, idx) => (
            <button
              key={idx}
              onClick={() => setCurrentQuestionIndex(idx)}
              className={cn(
                "w-8 h-8 rounded-lg text-[10px] font-black transition-all duration-300 flex items-center justify-center border-2",
                idx === currentQuestionIndex 
                  ? "bg-blue-600 border-blue-600 text-white shadow-lg shadow-blue-500/30 scale-110" 
                  : answers[q.id] !== undefined
                    ? "bg-emerald-50 border-emerald-200 text-emerald-600"
                    : q.type === "essay"
                      ? "bg-amber-50/60 border-amber-200/80 text-amber-700 hover:border-amber-300"
                      : "bg-white border-slate-100 text-slate-400 hover:border-blue-200"
              )}
              title={q.type === "essay" ? `Câu ${idx + 1} (Tự luận)` : `Câu ${idx + 1}`}
            >
              {idx + 1}
            </button>
          ))}
        </div>

        {isLastQuestion ? (
          <button
            onClick={() => {
              const unansweredCount = processedQuestions.length - Object.keys(answers).length;
              if (unansweredCount > 0) {
                if (window.confirm(`Bạn còn ${unansweredCount} câu chưa trả lời. Bạn có chắc chắn muốn nộp bài không?`)) {
                  handleSubmit();
                }
              } else {
                handleSubmit();
              }
            }}
            disabled={isSubmitting}
            className="bg-slate-900 text-white px-8 md:px-12 py-4 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-blue-600 transition-all flex items-center gap-3 shadow-2xl shadow-slate-200 active:scale-95 disabled:opacity-50 group"
          >
            {isSubmitting ? "Đang gửi..." : "Nộp bài"}
            <Send size={18} className="group-hover:translate-x-1 group-hover:-translate-y-1 transition-transform" />
          </button>
        ) : (
          <button
            onClick={() => setCurrentQuestionIndex(prev => prev + 1)}
            className="bg-blue-600 text-white px-8 md:px-12 py-4 rounded-2xl font-black uppercase tracking-widest text-[10px] hover:bg-slate-900 transition-all flex items-center gap-3 shadow-2xl shadow-blue-500/20 active:scale-95 group"
          >
            Câu tiếp theo
            <ArrowRight size={18} className="group-hover:translate-x-1 transition-transform" />
          </button>
        )}
      </footer>
    </div>

  );
}
