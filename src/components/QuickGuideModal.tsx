import React from "react";
import { motion, AnimatePresence } from "motion/react";
import { X, CheckCircle2, Users, FilePlus, Share2, BarChart3, HelpCircle } from "lucide-react";

interface QuickGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export default function QuickGuideModal({ isOpen, onClose }: QuickGuideModalProps) {
  const steps = [
    {
      title: "1. Quản lý Lớp học",
      desc: "Tạo lớp học và nhập danh sách học sinh. Bạn có thể sao chép nhanh danh sách từ Excel hoặc Word.",
      icon: Users,
      color: "bg-purple-500",
    },
    {
      title: "2. Soạn Đề thi",
      desc: "Thiết kế đề thi với nhiều loại câu hỏi (Trắc nghiệm, Ghép nối, Sắp xếp...). Hỗ trợ chèn công thức và hình ảnh.",
      icon: FilePlus,
      color: "bg-emerald-500",
    },
    {
      title: "3. Chia sẻ & Làm bài",
      desc: "Gửi link bài thi hoặc mã QR cho học sinh. Học sinh chỉ cần chọn tên mình trong danh sách để bắt đầu làm bài.",
      icon: Share2,
      color: "bg-blue-500",
    },
    {
      title: "4. Xem Kết quả",
      desc: "Theo dõi bài làm thời gian thực. Tải báo cáo điểm tổng hợp (Excel), bản Word để chỉnh sửa hoặc bản PDF chất lượng cao (hiển thị đầy đủ Tiếng Việt).",
      icon: BarChart3,
      color: "bg-rose-500",
    },
  ];

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="absolute inset-0 bg-slate-900/40 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            className="relative bg-white w-full max-w-2xl rounded-[32px] shadow-2xl overflow-hidden"
          >
            <div className="p-8 md:p-10">
              <div className="flex justify-between items-start mb-8">
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 text-blue-600 text-[8px] font-black uppercase tracking-widest mb-3 border border-blue-100">
                    <HelpCircle size={10} />
                    Quick Start Guide
                  </div>
                  <h2 className="text-3xl font-serif text-slate-900 font-black">Hướng dẫn nhanh</h2>
                </div>
                <button
                  onClick={onClose}
                  className="p-2 hover:bg-slate-100 rounded-full transition-colors text-slate-400"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-10">
                {steps.map((step, idx) => (
                  <div key={idx} className="flex gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-100 group hover:border-blue-200 transition-all">
                    <div className={`${step.color} w-10 h-10 rounded-xl flex items-center justify-center text-white shrink-0 shadow-lg transition-transform group-hover:scale-110`}>
                      <step.icon size={20} />
                    </div>
                    <div>
                      <h4 className="text-sm font-bold text-slate-900 mb-1">{step.title}</h4>
                      <p className="text-[11px] text-slate-500 leading-relaxed font-medium">{step.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              <button
                onClick={onClose}
                className="w-full bg-sky-600 text-white py-4 rounded-2xl font-black text-xs uppercase tracking-widest hover:bg-sky-700 transition-all shadow-xl shadow-sky-200 flex items-center justify-center gap-2"
              >
                <CheckCircle2 size={16} />
                Tôi đã hiểu, bắt đầu thôi!
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
