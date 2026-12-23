import React, { useState, useEffect } from "react";
import { onAuthStateChanged, User } from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { auth, db, signInWithGoogle } from "./lib/firebase";
import TeacherDashboard from "./components/TeacherDashboard";
import StudentPortal from "./components/StudentPortal";
import { AcademicYearProvider } from "./lib/AcademicYearContext";
import { GraduationCap, UserCircle, School, ArrowRight, Loader2, Clock } from "lucide-react";
import { cn } from "./lib/utils";
import { useDateTime } from "./hooks/useDateTime";

type AppRole = "landing" | "teacher" | "student";

export default function App() {
  const [role, setRole] = useState<AppRole>("landing");
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const { formattedDate, formattedTime } = useDateTime();

  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [isTakingExam, setIsTakingExam] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      if (firebaseUser) {
        if (!firebaseUser.emailVerified) {
          setUser(null);
          setRole("landing");
          setLoading(false);
          setIsLoggingIn(false);
          alert("Vui lòng xác minh email của bạn để đăng nhập vào hệ thống.");
          await auth.signOut();
          return;
        }

        // Ensure teacher profile exists
        try {
          const teacherRef = doc(db, "teachers", firebaseUser.uid);
          const teacherDoc = await getDoc(teacherRef);
          if (!teacherDoc.exists()) {
            await setDoc(teacherRef, {
              uid: firebaseUser.uid,
              email: firebaseUser.email,
              displayName: firebaseUser.displayName,
              role: "teacher"
            });
          }
        } catch (err) {
          console.error("Error ensuring teacher profile:", err);
        }
        setUser(firebaseUser);
        setRole("teacher");
      } else {
        setUser(null);
        if (role === "teacher") setRole("landing");
      }
      setLoading(false);
      setIsLoggingIn(false);
    });
    return () => unsubscribe();
  }, [role]);

  const handleTeacherLogin = async () => {
    if (isLoggingIn) return;
    setIsLoggingIn(true);
    try {
      await signInWithGoogle();
    } catch (error: any) {
      if (error.code !== "auth/popup-closed-by-user") {
        console.error("Login error:", error);
      }
      setIsLoggingIn(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center space-y-4">
        <Loader2 className="w-10 h-10 text-indigo-600 animate-spin" />
        <p className="text-slate-500 font-medium">Đang chuẩn bị hệ thống...</p>
      </div>
    );
  }

  if (role === "teacher" && user) {
    return (
      <AcademicYearProvider>
        <TeacherDashboard />
      </AcademicYearProvider>
    );
  }

  if (role === "student") {
    return (
      <div className="relative">
        {!isTakingExam && (
          <button
            onClick={() => {
              setIsTakingExam(false);
              setRole("landing");
            }}
            className="fixed top-6 left-6 z-50 bg-white/80 backdrop-blur p-2 rounded-full shadow-md text-slate-400 hover:text-indigo-600 transition-all"
          >
            <ArrowRight className="rotate-180" size={24} />
          </button>
        )}
        <StudentPortal onExamActiveChange={setIsTakingExam} />
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#F0F7FF] text-[#1E293B] flex flex-col font-sans selection:bg-blue-100 selection:text-blue-900">
      {/* Navigation */}
      <nav id="main-navigation-header" className="min-h-[64px] md:min-h-[72px] px-6 md:px-12 lg:px-16 flex items-center justify-between border-b border-blue-100/60 bg-white/85 backdrop-blur-2xl sticky top-0 z-50 shadow-sm transition-all">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-br from-blue-500 to-blue-600 rounded-xl flex items-center justify-center shadow-lg shadow-blue-500/20 shrink-0">
            <GraduationCap size={22} className="text-white" />
          </div>
          <div className="flex flex-col">
            <span className="font-serif text-lg md:text-xl font-black tracking-tight text-slate-900 leading-tight">
              TRƯỜNG TIỂU HỌC THẠNH YÊN 1
            </span>
            <span className="text-[8px] md:text-[9px] font-black uppercase tracking-[0.22em] text-slate-400">
              Nền tảng khảo thí thông minh
            </span>
          </div>
        </div>
        <div className="hidden md:flex items-center gap-7 text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">
          <span className="hover:text-blue-500 transition-colors cursor-pointer py-1">Hướng dẫn</span>
          <span className="hover:text-blue-500 transition-colors cursor-pointer py-1">Liên hệ</span>
        </div>
      </nav>

      <main className="flex-1 max-w-4xl mx-auto w-full px-5 md:px-8 pt-5 md:pt-7 pb-6 flex flex-col justify-start gap-5 md:gap-6">
        <div className="text-center max-w-3xl mx-auto animate-in fade-in slide-in-from-top-8 duration-700 ease-out">
          <h1 className="font-serif text-2xl sm:text-3xl md:text-4xl leading-tight text-slate-900 mb-2.5 font-black">
            <span className="inline-block text-blue-500 relative">
              THI TRẮC NGHIỆM TRỰC TUYẾN
              <svg className="absolute -bottom-1 left-0 w-full h-1.5 text-blue-200 -z-10" viewBox="0 0 100 10" preserveAspectRatio="none">
                <path d="M0 5 Q 25 0, 50 5 T 100 5" fill="none" stroke="currentColor" strokeWidth="4" />
              </svg>
            </span>
          </h1>
          <p className="text-slate-500 text-xs md:text-sm leading-relaxed max-w-lg mx-auto font-medium opacity-85">
            Tự động hóa hoàn toàn quy trình giao bài, chấm điểm và phân tích năng lực học sinh 
            trên nền tảng điện toán đám mây bảo mật.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5 max-w-3xl mx-auto w-full">
          {/* Teacher Card */}
          <div className="group relative bg-white rounded-3xl p-5 md:p-6 border border-blue-100/60 shadow-sm hover:shadow-xl hover:shadow-blue-200/40 hover:-translate-y-0.5 transition-all duration-300 ease-out animate-in fade-in slide-in-from-left-8 delay-100">
            <div className="absolute top-0 right-0 p-3 opacity-5 group-hover:opacity-10 transition-opacity">
              <School size={72} />
            </div>
            <div className="relative z-10 flex flex-col h-full justify-between">
              <div>
                <div className="w-9 h-9 bg-blue-50 text-blue-600 rounded-xl flex items-center justify-center mb-3 group-hover:bg-blue-500 group-hover:text-white transition-all duration-300">
                  <School size={18} />
                </div>
                <h2 className="font-serif text-lg md:text-xl mb-1 text-slate-900 font-black">DÀNH CHO GIÁO VIÊN</h2>
                <p className="text-slate-500 mb-3 text-xs leading-relaxed font-medium">Công cụ quản lý toàn diện dành cho thầy cô.</p>
                <ul className="space-y-1.5 mb-5">
                  {[
                    "Quản lý lớp & Nhập danh sách Excel",
                    "Ngân hàng đề thi đa dạng",
                    "Thống kê & Báo cáo điểm chi tiết",
                    "Tải bài làm của học sinh"
                  ].map((text, i) => (
                    <li key={i} className="flex items-center gap-2 text-slate-600 font-bold text-[11px]">
                      <div className="w-4 h-4 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                        <ArrowRight size={8} />
                      </div>
                      {text}
                    </li>
                  ))}
                </ul>
              </div>
              <button
                onClick={handleTeacherLogin}
                disabled={isLoggingIn}
                className="w-full bg-slate-900 text-white py-3 rounded-xl font-black uppercase tracking-widest text-[9px] flex items-center justify-center gap-2 hover:bg-blue-600 transition-all shadow-lg shadow-slate-200 active:scale-95 disabled:opacity-70"
              >
                {isLoggingIn ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <UserCircle size={15} />
                )}
                {isLoggingIn ? "Đang xử lý..." : "Bắt đầu với Google"}
              </button>
            </div>
          </div>

          {/* Student Card */}
          <div className="group relative bg-[#0F172A] rounded-3xl p-5 md:p-6 border border-white/5 shadow-xl hover:-translate-y-0.5 transition-all duration-300 ease-out animate-in fade-in slide-in-from-right-8 delay-200">
            <div className="absolute top-0 right-0 p-3 opacity-5 group-hover:opacity-10 transition-opacity text-white">
              <GraduationCap size={72} />
            </div>
            <div className="relative z-10 flex flex-col h-full justify-between">
              <div>
                <div className="w-9 h-9 bg-white/10 text-blue-400 rounded-xl flex items-center justify-center mb-3 group-hover:bg-blue-500 group-hover:text-white transition-all duration-300">
                  <GraduationCap size={18} />
                </div>
                <h2 className="font-serif text-lg md:text-xl mb-1 text-white font-black">DÀNH CHO HỌC SINH</h2>
                <p className="text-slate-400 mb-3 text-xs leading-relaxed font-medium">Truy cập nhanh chóng, làm bài trực quan.</p>
                <div className="p-3.5 bg-white/5 rounded-xl border border-white/5 mb-5 flex items-center justify-between">
                  <div>
                    <p className="text-white font-bold text-xs">Phòng thi đang mở</p>
                    <p className="text-slate-500 text-[8px] uppercase tracking-widest mt-0.5">Truy cập không giới hạn</p>
                  </div>
                  <div className="w-6 h-6 rounded-full bg-blue-500/20 flex items-center justify-center">
                    <div className="w-2 h-2 bg-blue-500 rounded-full animate-pulse shadow-[0_0_8px_rgba(59,130,246,0.8)]"></div>
                  </div>
                </div>
              </div>
              <button
                onClick={() => setRole("student")}
                className="w-full bg-blue-600 text-white py-3 rounded-xl font-black uppercase tracking-widest text-[9px] flex items-center justify-center gap-2 hover:bg-white hover:text-slate-900 transition-all shadow-lg shadow-blue-500/20 active:scale-95"
              >
                Vào làm bài ngay
                <ArrowRight size={15} />
              </button>
            </div>
          </div>
        </div>
      </main>

      <footer className="px-6 md:px-12 py-3.5 flex flex-col md:flex-row items-center justify-between border-t border-blue-100/50 bg-white text-[9px] font-black uppercase tracking-[0.2em] text-slate-400 gap-3">
        <div className="flex flex-wrap gap-5 items-center justify-center">
          <span>© 2026 NGUYỄN THÀNH LUÂN</span>
          <span className="hidden md:inline">•</span>
          <span className="flex items-center gap-1.5">
            <Clock size={10} className="text-blue-400" />
            {formattedDate} | {formattedTime}
          </span>
          <div className="px-2.5 py-0.5 bg-slate-50 rounded-full text-slate-500">v2.5.0</div>
        </div>
      </footer>
    </div>
  );
}
