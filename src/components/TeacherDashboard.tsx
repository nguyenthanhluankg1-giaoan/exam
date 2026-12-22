import React, { useState } from "react";
import { LayoutDashboard, Users, FilePlus, BarChart3, LogOut, GraduationCap, ArrowRight, Database, Clock, HelpCircle, RefreshCw } from "lucide-react";
import { motion } from "motion/react";
import { auth } from "../lib/firebase";
import { Class, Exam } from "../types";
import ClassManager from "./ClassManager";
import ExamCreator from "./ExamCreator";
import SubmissionViewer from "./SubmissionViewer";
import ExamBank from "./ExamBank";
import QuickGuideModal from "./QuickGuideModal";
import AcademicYearManager from "./AcademicYearManager";
import { cn } from "../lib/utils";
import { useDateTime } from "../hooks/useDateTime";
import { useAcademicYear } from "../lib/AcademicYearContext";

type View = "dashboard" | "classes" | "exams" | "results" | "bank" | "academic_year";

export default function TeacherDashboard() {
  const { currentYear } = useAcademicYear();
  const [currentView, setCurrentView] = useState<View>("dashboard");
  const [editingExam, setEditingExam] = useState<Exam | null>(null);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const { greeting, formattedDate, formattedTime } = useDateTime();

  const menuItems = [
    { id: "dashboard", label: "Tổng quan", icon: LayoutDashboard },
    { id: "bank", label: "Ngân hàng câu hỏi", icon: Database },
    { id: "classes", label: "Quản lý lớp", icon: Users },
    { id: "exams", label: "Tạo đề thi", icon: FilePlus },
    { id: "results", label: "Báo cáo điểm", icon: BarChart3 },
    { id: "academic_year", label: "Kết chuyển năm học", icon: RefreshCw },
  ];

  const startEditing = (exam: Exam) => {
    setEditingExam(exam);
    setCurrentView("exams");
  };

  const handleSaveSuccess = () => {
    setEditingExam(null);
    setCurrentView("bank");
  };

  return (
    <div className="flex min-h-screen bg-[#F0F7FF]">
      {/* Sidebar */}
      <aside className="w-72 bg-sky-600 flex flex-col sticky top-0 h-screen shadow-2xl z-20 transition-all">
        <div id="teacher-sidebar-header" className="p-8 md:p-9 min-h-[96px] flex items-center gap-4 border-b border-white/10">
          <div className="w-11 h-11 bg-white rounded-2xl flex items-center justify-center shadow-lg shadow-black/5 shrink-0">
            <GraduationCap size={24} className="text-sky-600" />
          </div>
          <div className="flex flex-col">
            <span className="font-serif italic text-2xl font-black tracking-tight text-white leading-tight">
              QUẢN LÝ ĐIỂM THI
            </span>
            <span className="text-[8px] font-black uppercase tracking-[0.2em] text-sky-100/60">Teacher Portal</span>
            {currentYear && (
              <div className="mt-2 bg-white/20 px-2 py-0.5 rounded border border-white/10 w-fit">
                <span className="text-[8px] font-black text-white uppercase tracking-widest">{currentYear.name}</span>
              </div>
            )}
          </div>
        </div>

        <nav className="flex-1 px-4 py-6 space-y-1 overflow-y-auto custom-scrollbar">
          <div className="px-4 mb-4">
            <p className="text-[9px] font-black uppercase tracking-[0.2em] text-sky-100/40">Hệ thống</p>
          </div>
          {menuItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setCurrentView(item.id as View);
                  if (item.id !== "exams") setEditingExam(null);
                }}
                title={item.label}
                className={cn(
                  "w-full flex items-center gap-3 px-4 py-3 rounded-xl transition-all font-bold text-xs group relative overflow-hidden",
                  currentView === item.id 
                    ? "bg-white text-sky-600 shadow-xl shadow-black/5" 
                    : "text-white/70 hover:text-white hover:bg-white/10"
                )}
              >
                {currentView === item.id && (
                  <motion.div 
                    layoutId="active-pill"
                    className="absolute inset-0 bg-white -z-10"
                    transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                  />
                )}
                <Icon size={16} className={cn("transition-transform duration-300", currentView === item.id ? "scale-110" : "group-hover:scale-110")} />
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 bg-black/10">
          <div className="flex items-center gap-3 p-3 bg-white/10 rounded-[20px] mb-4 border border-white/10">
            <div className="w-10 h-10 rounded-xl bg-white flex items-center justify-center text-sky-600 font-serif italic text-lg font-black shadow-inner shrink-0">
              {auth.currentUser?.displayName?.[0] || auth.currentUser?.email?.[0]?.toUpperCase()}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-black text-white truncate leading-none">{auth.currentUser?.displayName || "Giáo viên"}</p>
              <p className="text-[8px] text-sky-100/60 truncate uppercase tracking-widest font-black mt-1.5">{auth.currentUser?.email}</p>
            </div>
          </div>
          <button
            onClick={() => auth.signOut()}
            className="w-full flex items-center justify-center gap-2 px-4 py-3 text-white/60 hover:text-white hover:bg-white/10 rounded-xl transition-all text-[9px] font-black uppercase tracking-widest border border-transparent hover:border-white/10"
          >
            <LogOut size={14} />
            Đăng xuất
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-6 md:p-10 overflow-y-auto bg-[#F0F7FF]">
        {currentView === "dashboard" && (
          <div className="max-w-5xl mx-auto space-y-10 animate-in fade-in slide-in-from-bottom-8 duration-1000 ease-out">
            <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-4">
              <div>
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 text-blue-600 text-[8px] font-black uppercase tracking-widest mb-3 border border-blue-100">
                  <BarChart3 size={10} />
                  Dashboard Overview
                </div>
                <h1 className="text-3xl md:text-4xl font-serif text-slate-900 leading-tight font-black">
                  {greeting}, <br/>
                  <span className="text-blue-600 italic">{auth.currentUser?.displayName || "Thầy/Cô"}</span>
                </h1>
              </div>
              <div className="flex flex-col md:items-end gap-1">
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setIsGuideOpen(true)}
                    className="flex items-center gap-2 text-blue-600 font-black text-[10px] uppercase tracking-widest bg-blue-50 border border-blue-100 px-4 py-2 rounded-xl shadow-sm hover:bg-blue-100 transition-colors"
                  >
                    <HelpCircle size={12} />
                    <span>Hướng dẫn</span>
                  </button>
                  <div className="flex items-center gap-2 text-slate-600 font-black text-[10px] uppercase tracking-widest bg-white border border-slate-100 px-4 py-2 rounded-xl shadow-sm">
                    <Clock size={12} className="text-blue-500" />
                    <span>{formattedTime}</span>
                    <span className="text-slate-300 mx-1">|</span>
                    <span>{formattedDate}</span>
                  </div>
                </div>
                <p className="text-slate-400 text-[9px] font-bold md:text-right uppercase tracking-wider mt-1 opacity-70">Chúc Thầy/Cô một ngày làm việc hiệu quả!</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[
                { id: "bank", title: "Ngân hàng đề", desc: "Quản lý kho lưu trữ đề thi.", icon: Database, color: "bg-blue-500" },
                { id: "exams", title: "Tạo đề thi mới", desc: "Thiết kế bài kiểm tra với AI.", icon: FilePlus, color: "bg-emerald-500" },
                { id: "classes", title: "Quản lý lớp học", desc: "Nhập danh sách và theo dõi tiến độ.", icon: Users, color: "bg-purple-500" },
                { id: "results", title: "Báo cáo kết quả", desc: "Phân tích điểm số chi tiết.", icon: BarChart3, color: "bg-blue-600" },
                { id: "academic_year", title: "Kết chuyển năm học", desc: "Làm sạch dữ liệu cho năm mới.", icon: RefreshCw, color: "bg-rose-500" },
              ].map((card, i) => (
                <button 
                  key={card.id}
                  onClick={() => {
                    if (card.id === "exams") setEditingExam(null);
                    setCurrentView(card.id as View);
                  }}
                  className="group relative p-8 bg-white rounded-[32px] border border-slate-100 hover:border-blue-200 hover:shadow-2xl hover:shadow-blue-200/20 transition-all duration-500 text-left flex flex-col justify-between overflow-hidden"
                >
                  <div className="absolute -top-10 -right-10 w-40 h-40 bg-blue-50 rounded-full scale-0 group-hover:scale-100 transition-transform duration-700 -z-0"></div>
                  <div className="relative z-10">
                    <div className={cn("p-4 rounded-xl w-fit mb-6 text-white shadow-lg transition-transform duration-500 group-hover:scale-110 group-hover:rotate-6", card.color)}>
                      <card.icon size={22} />
                    </div>
                    <h3 className="text-xl font-serif text-slate-900 mb-2 font-black">{card.title}</h3>
                    <p className="text-slate-500 leading-relaxed font-medium text-[13px]">{card.desc}</p>
                  </div>
                  <div className="relative z-10 mt-6 flex items-center gap-2 text-slate-900 text-[9px] font-black uppercase tracking-widest opacity-0 group-hover:opacity-100 translate-x-4 group-hover:translate-x-0 transition-all duration-500">
                    Truy cập ngay <ArrowRight size={12} className="text-blue-500" />
                  </div>
                </button>
              ))}
            </div>

          </div>
        ) || null}

        {currentView === "classes" && <ClassManager />}
        {currentView === "exams" && <ExamCreator initialExam={editingExam} onSaveSuccess={handleSaveSuccess} />}
        {currentView === "results" && <SubmissionViewer />}
        {currentView === "bank" && <ExamBank onEdit={startEditing} />}
        {currentView === "academic_year" && <AcademicYearManager />}

        <QuickGuideModal isOpen={isGuideOpen} onClose={() => setIsGuideOpen(false)} />
      </main>
    </div>
  );
}
