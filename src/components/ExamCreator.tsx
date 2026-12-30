import React, { useState, useEffect, useRef } from "react";
import { collection, addDoc, query, where, getDocs, Timestamp, updateDoc, doc } from "firebase/firestore";
import { db, auth } from "../lib/firebase";
import { Class, Question, QuestionType, Exam } from "../types";
import { Plus, Trash2, Save, Sparkles, AlertCircle, ChevronDown, ChevronUp, FilePlus, Pencil, CheckCircle2, Eye, X, ArrowRight, ArrowUp, ArrowDown, GripVertical, Calendar, Upload, FileText } from "lucide-react";
import { motion } from "motion/react";
import { DragDropContext, Droppable, Draggable, DropResult } from "@hello-pangea/dnd";
import { cn, shuffleReorderItems, getStableReorderIds } from "../lib/utils";
import { getQuestionScoreBreakdown } from "../lib/submissionExport";
import { useAcademicYear } from "../lib/AcademicYearContext";
import { parseDocxExamFile, ParsedDocxQuestion } from "../lib/docxExamParser";
import DocxImportModal from "./DocxImportModal";

interface QuestionItemProps {
  q: Question;
  index: number;
  removeQuestion: (id: string) => void;
  updateQuestion: (id: string, updates: Partial<Question>) => void;
  onDragEnd: (result: DropResult, questionId: string, isCreator: boolean) => void;
}

const QuestionItem: React.FC<QuestionItemProps> = ({ q, index, removeQuestion, updateQuestion, onDragEnd }) => {
  return (
    <div className="bg-white p-8 rounded-[32px] border border-[#E5E0D5] shadow-sm space-y-6 relative group hover:border-[#5A634D] transition-all">
      <div className="flex justify-between items-center border-b border-[#F7F4EF] pb-4">
        <span className="bg-[#F0EFE9] text-[#5A634D] text-xs font-black px-4 py-1.5 rounded-full uppercase tracking-widest">Câu hỏi {index + 1}</span>
        <button
          onClick={() => removeQuestion(q.id)}
          className="text-[#E5E0D5] hover:text-red-500 transition-colors p-2"
        >
          <Trash2 size={22} />
        </button>
      </div>
      
      <textarea
        value={q.text}
        onChange={(e) => updateQuestion(q.id, { text: e.target.value })}
        placeholder="Nhập nội dung câu hỏi tại đây..."
        className="w-full px-0 text-2xl font-serif text-[#2A2D24] border-none focus:ring-0 placeholder-[#E5E0D5] resize-none leading-snug"
        rows={2}
      />

      {(q.type === "single_choice" || q.type === "multiple_choice") && q.options && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
            {q.options.map((opt, optIdx) => (
              <div key={optIdx} className={cn(
                "flex items-center gap-4 p-4 rounded-2xl border transition-all relative group/opt",
                (q.type === "single_choice" ? q.correctAnswer === optIdx : (q.correctAnswer as number[]).includes(optIdx)) 
                  ? "border-[#5A634D] bg-[#F0EFE9]" 
                  : "border-[#E5E0D5] bg-[#F7F4EF]/30"
              )}>
                <input
                  type={q.type === "single_choice" ? "radio" : "checkbox"}
                  checked={q.type === "single_choice" ? q.correctAnswer === optIdx : (q.correctAnswer as number[]).includes(optIdx)}
                  onChange={() => {
                    if (q.type === "single_choice") {
                      updateQuestion(q.id, { correctAnswer: optIdx });
                    } else {
                      const current = [...(q.correctAnswer as number[])];
                      const next = current.includes(optIdx) ? current.filter(i => i !== optIdx) : [...current, optIdx];
                      updateQuestion(q.id, { correctAnswer: next });
                    }
                  }}
                  className="w-5 h-5 text-[#5A634D] focus:ring-[#5A634D] cursor-pointer"
                />
                <input
                  type="text"
                  value={opt}
                  onChange={(e) => {
                    const newOptions = [...q.options!];
                    newOptions[optIdx] = e.target.value;
                    updateQuestion(q.id, { options: newOptions });
                  }}
                  placeholder={`Đáp án ${String.fromCharCode(65 + optIdx)}`}
                  className="flex-1 bg-transparent border-none p-0 text-sm font-bold text-[#3D3D33] outline-none placeholder-[#9A9A8C]"
                />
                {q.options!.length > 2 && (
                  <button
                    onClick={() => {
                      const newOptions = q.options!.filter((_, i) => i !== optIdx);
                      // Update correctAnswer indices
                      let newCorrect: any = q.correctAnswer;
                      if (q.type === "single_choice") {
                        if (q.correctAnswer === optIdx) newCorrect = 0;
                        else if (q.correctAnswer! > optIdx) newCorrect = q.correctAnswer! - 1;
                      } else {
                        newCorrect = (q.correctAnswer as number[])
                          .filter(i => i !== optIdx)
                          .map(i => i > optIdx ? i - 1 : i);
                      }
                      updateQuestion(q.id, { options: newOptions, correctAnswer: newCorrect });
                    }}
                    className="opacity-0 group-hover/opt:opacity-100 text-red-300 hover:text-red-500 transition-all p-1"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            ))}
          </div>
          <button
            onClick={() => {
              updateQuestion(q.id, { options: [...q.options!, ""] });
            }}
            className="text-xs font-bold text-[#5A634D] hover:underline flex items-center gap-1 mt-2"
          >
            <Plus size={14} /> Thêm đáp án
          </button>
        </div>
      )}

      {q.type === "matching" && q.options && q.matchingOptions && (
        <div className="space-y-4">
          <p className="text-xs font-bold text-[#9A9A8C] uppercase tracking-wider">Thiết lập cặp nối (Vế A - Vế B)</p>
          <div className="space-y-3">
            {q.options.map((opt, optIdx) => (
              <div key={optIdx} className="flex items-center gap-4">
                <input
                  type="text"
                  value={opt}
                  onChange={(e) => {
                    const newOptions = [...q.options!];
                    newOptions[optIdx] = e.target.value;
                    updateQuestion(q.id, { options: newOptions });
                  }}
                  placeholder={`Vế A ${optIdx + 1}`}
                  className="flex-1 px-4 py-2 bg-[#F7F4EF] border border-[#E5E0D5] rounded-xl text-sm"
                />
                <div className="text-[#9A9A8C]">→</div>
                <input
                  type="text"
                  value={q.matchingOptions![optIdx]}
                  onChange={(e) => {
                    const newMatching = [...q.matchingOptions!];
                    newMatching[optIdx] = e.target.value;
                    updateQuestion(q.id, { matchingOptions: newMatching });
                  }}
                  placeholder={`Vế B ${optIdx + 1}`}
                  className="flex-1 px-4 py-2 bg-[#F7F4EF] border border-[#E5E0D5] rounded-xl text-sm"
                />
                <button 
                  onClick={() => {
                    const newOptions = q.options!.filter((_, i) => i !== optIdx);
                    const newMatching = q.matchingOptions!.filter((_, i) => i !== optIdx);
                    updateQuestion(q.id, { options: newOptions, matchingOptions: newMatching });
                  }}
                  className="text-red-400 p-1"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            ))}
            <button 
              onClick={() => {
                updateQuestion(q.id, { 
                  options: [...q.options!, ""], 
                  matchingOptions: [...q.matchingOptions!, ""] 
                });
              }}
              className="text-xs font-bold text-[#5A634D] hover:underline"
            >
              + Thêm cặp nối
            </button>
          </div>
        </div>
      )}

      {q.type === "reorder" && q.options && (
        <div className="space-y-4">
          <div className="bg-[#F7F4EF] p-4 rounded-2xl border border-[#E5E0D5] text-xs text-[#6B6B5E] space-y-1">
            <p className="font-bold flex items-center gap-2 text-[#5A634D]"><Sparkles size={14} /> Chế độ kéo thả thông minh:</p>
            <p>Thầy/Cô hãy kéo và thả các mục bên dưới để thiết lập <b>thứ tự đúng</b> mà học sinh cần đạt được.</p>
          </div>
          
          <div className="space-y-3">
            <p className="text-xs font-bold text-[#9A9A8C] uppercase tracking-wider">Nhập danh sách theo thứ tự đúng</p>
            
            <DragDropContext onDragEnd={(result) => onDragEnd(result, q.id, true)}>
              <Droppable droppableId={`creator-reorder-${q.id}`}>
                {(provided) => {
                  const stableIds = getStableReorderIds(q.options!, `creator-reorder-${q.id}`);
                  return (
                    <div
                      {...provided.droppableProps}
                      ref={provided.innerRef}
                      className="space-y-2"
                    >
                      {q.options!.map((opt, i) => {
                        const DraggableAny = Draggable as any;
                        const dragId = stableIds[i];
                        return (
                          <DraggableAny key={dragId} draggableId={dragId} index={i}>
                          {(provided: any, snapshot: any) => (
                            <div
                              ref={provided.innerRef}
                              {...provided.draggableProps}
                              className={cn(
                                "flex items-center gap-3 p-1 rounded-2xl transition-all",
                                snapshot.isDragging ? "z-[100] scale-[1.02]" : ""
                              )}
                            >
                              <div 
                                {...provided.dragHandleProps}
                                className="p-3 bg-white border border-[#E5E0D5] rounded-xl text-[#9A9A8C] cursor-grab active:cursor-grabbing hover:text-[#5A634D] shadow-sm"
                              >
                                <GripVertical size={16} />
                              </div>
                              
                              <div className="flex-1 flex items-center gap-3">
                                <span className="w-8 h-8 rounded-full bg-[#E5E0D5] text-[#5A634D] flex items-center justify-center text-[10px] font-black shrink-0">
                                  {i + 1}
                                </span>
                                <input
                                  type="text"
                                  value={opt}
                                  onChange={(e) => {
                                    const nextOptions = [...q.options!];
                                    nextOptions[i] = e.target.value;
                                    updateQuestion(q.id, { options: nextOptions });
                                  }}
                                  placeholder={`Mục ${i + 1}`}
                                  className="flex-1 px-4 py-3 bg-white border border-[#E5E0D5] rounded-xl text-sm font-bold text-[#2A2D24] shadow-sm focus:border-[#5A634D] outline-none"
                                />
                                <button
                                  onClick={() => {
                                    const nextOptions = q.options!.filter((_, idx) => idx !== i);
                                    updateQuestion(q.id, { options: nextOptions });
                                  }}
                                  className="p-3 text-rose-300 hover:text-rose-500 transition-colors"
                                >
                                  <Trash2 size={18} />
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
            
            <button
              onClick={() => {
                updateQuestion(q.id, { options: [...(q.options || []), ""] });
              }}
              className="w-full py-3 border-2 border-dashed border-[#E5E0D5] rounded-2xl text-[#9A9A8C] text-xs font-black uppercase tracking-widest hover:border-[#5A634D] hover:text-[#5A634D] transition-all bg-white/50"
            >
              + Thêm mục mới
            </button>
          </div>
        </div>
      )}

      {q.type === "drag_and_drop" && (
        <div className="space-y-6">
          <div className="bg-[#F7F4EF] p-4 rounded-2xl border border-[#E5E0D5] text-xs text-[#6B6B5E] space-y-2">
            <p className="font-bold flex items-center gap-2"><Sparkles size={14} /> Hướng dẫn dạng Kéo thả:</p>
            <p>1. Nhập văn bản câu hỏi, dùng <b>[blank]</b> để đánh dấu vị trí ô trống.</p>
            <p>2. Nhập đáp án đúng tương ứng cho từng ô trống ở bên dưới.</p>
            <p>3. Thêm các "Đáp án gây nhiễu" vào Ngân hàng để làm bài thi khó hơn.</p>
          </div>
          
          {(() => {
            const blanks = (q.text.match(/\[blank\]/g) || []).length;
            if (blanks > 0) {
              return (
                <div className="space-y-4">
                  <div className="space-y-3">
                    <p className="text-xs font-bold text-[#9A9A8C] uppercase tracking-wider">Đáp án đúng cho các ô trống</p>
                    {[...Array(blanks)].map((_, i) => (
                      <div key={i} className="flex items-center gap-4">
                        <span className="text-xs font-bold text-[#5A634D]">Ô {i + 1}:</span>
                        <input
                          type="text"
                          value={(q.correctAnswer as Record<number, string>)[i] || ""}
                          onChange={(e) => {
                            const val = e.target.value;
                            const nextAnswers = { ...(q.correctAnswer as Record<number, string>), [i]: val };
                            
                            // Auto update options bank with correct answers
                            const otherCorrectAnswers = Object.entries(nextAnswers)
                              .filter(([k, _]) => Number(k) !== i)
                              .map(([_, v]) => v);
                            const distractors = (q.options || []).filter(opt => !Object.values(q.correctAnswer || {}).includes(opt));
                            
                            const newOptions = Array.from(new Set([...otherCorrectAnswers, val, ...distractors])).filter(Boolean);
                            
                            updateQuestion(q.id, { 
                              correctAnswer: nextAnswers,
                              options: newOptions
                            });
                          }}
                          placeholder="Đáp án đúng..."
                          className="flex-1 px-4 py-2 bg-[#F7F4EF] border border-[#E5E0D5] rounded-xl text-sm"
                        />
                      </div>
                    ))}
                  </div>

                  <div className="space-y-3">
                    <p className="text-xs font-bold text-[#9A9A8C] uppercase tracking-wider">Ngân hàng đáp án (Tất cả lựa chọn học sinh sẽ thấy)</p>
                    <div className="flex flex-wrap gap-2 p-4 bg-[#F7F4EF] rounded-2xl border border-dashed border-[#E5E0D5]">
                      {q.options?.map((opt, optIdx) => (
                        <div key={optIdx} className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-xl border border-[#E5E0D5] shadow-sm group">
                          <span className="text-sm font-bold text-[#5A634D]">{opt}</span>
                          <button 
                            onClick={() => {
                              const newOptions = q.options!.filter((_, idx) => idx !== optIdx);
                              updateQuestion(q.id, { options: newOptions });
                            }}
                            className="text-red-400 opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                      <button 
                        onClick={() => {
                          const val = prompt("Nhập đáp án gây nhiễu:");
                          if (val) {
                            updateQuestion(q.id, { options: [...(q.options || []), val] });
                          }
                        }}
                        className="text-xs font-bold text-[#5A634D] px-4 py-1.5 border border-dashed border-[#5A634D] rounded-xl hover:bg-[#5A634D] hover:text-white transition-all"
                      >
                        + Thêm đáp án gây nhiễu
                      </button>
                    </div>
                  </div>
                </div>
              );
            }
            return <p className="text-sm italic text-slate-400">Vui lòng dùng [blank] trong câu hỏi để bắt đầu thiết lập đáp án.</p>;
          })()}
        </div>
      )}

      {q.type === "essay" && (
        <div className="bg-[#F7F4EF] p-6 rounded-2xl border border-[#E5E0D5] italic text-[#6B6B5E] text-sm flex items-start gap-3">
          <AlertCircle size={18} className="shrink-0" />
          Học sinh sẽ nhập câu trả lời tự luận dài. Giáo viên có thể chấm điểm dựa trên phản hồi này.
        </div>
      )}

      {q.type === "practice" && (
        <div className="bg-blue-50 p-6 rounded-2xl border border-blue-100 italic text-blue-600 text-sm flex items-start gap-3">
          <Sparkles size={18} className="shrink-0" />
          Học sinh chỉ xem yêu cầu thực hành trên máy tính và không cần trả lời trên phần mềm. Giáo viên sẽ chấm điểm thủ công sau.
        </div>
      )}

      <div className="flex items-center justify-between pt-6 border-t border-[#F7F4EF]">
        <div className="flex items-center gap-3 text-sm font-bold text-[#6B6B5E]">
          Điểm:
          <input
            type="number"
            step="any"
            value={q.points}
            onChange={(e) => updateQuestion(q.id, { points: parseFloat(e.target.value) || 0 })}
            className="w-20 px-3 py-1.5 bg-[#F7F4EF] border border-[#E5E0D5] rounded-xl text-center outline-none focus:border-[#5A634D] text-[#5A634D] font-black"
          />
        </div>
      </div>
    </div>
  );
};

export default function ExamCreator({ initialExam, onSaveSuccess }: { initialExam?: Exam | null, onSaveSuccess?: () => void }) {
  const { currentYear } = useAcademicYear();
  const [loading, setLoading] = useState(false);
  const [title, setTitle] = useState(initialExam?.title || "");
  const [grade, setGrade] = useState(initialExam?.grade || "1");
  const [subject, setSubject] = useState(initialExam?.subject || "");
  const [selectedClassIds, setSelectedClassIds] = useState<string[]>(initialExam?.classIds || (initialExam as any)?.classId ? [(initialExam as any).classId] : []);
  const [duration, setDuration] = useState<number | "">(initialExam?.duration || "");
  const [questions, setQuestions] = useState<Question[]>(initialExam?.questions || []);
  const [showPreview, setShowPreview] = useState(false);
  const [previewMode, setPreviewMode] = useState<"view" | "test">("view");
  const [testAnswers, setTestAnswers] = useState<Record<string, any>>({});
  const [testScore, setTestScore] = useState<number | null>(null);
  const [shuffledPreviewReorder, setShuffledPreviewReorder] = useState<Record<string, string[]>>({});

  const buildShuffledReorderMap = () => {
    const map: Record<string, string[]> = {};
    questions.forEach((q) => {
      if (q.type !== "reorder" || !q.options || q.options.length === 0) return;
      map[q.id] = shuffleReorderItems(q.options);
    });
    return map;
  };

  const onDragEnd = (result: DropResult, questionId: string, isCreator: boolean) => {
    if (!result.destination || result.destination.index === result.source.index) return;

    if (isCreator) {
      const q = questions.find(item => item.id === questionId);
      if (!q || !q.options) return;
      
      const newOptions = [...q.options];
      const [reorderedItem] = newOptions.splice(result.source.index, 1);
      newOptions.splice(result.destination.index, 0, reorderedItem);
      
      updateQuestion(questionId, { options: newOptions });
    } else {
      // For Preview Test mode
      const q = questions.find(item => item.id === questionId);
      if (!q) return;
      const current = (testAnswers[questionId] as string[]) || shuffledPreviewReorder[questionId] || q.options || [];
      const next = [...current];
      const [reorderedItem] = next.splice(result.source.index, 1);
      next.splice(result.destination.index, 0, reorderedItem);
      handlePreviewAnswer(questionId, next);
    }
  };

  const handlePreviewReorderMove = (q: Question, fromIdx: number, toIdx: number) => {
    const current = (testAnswers[q.id] as string[]) || shuffledPreviewReorder[q.id] || q.options || [];
    if (toIdx < 0 || toIdx >= current.length) return;
    const next = [...current];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    handlePreviewAnswer(q.id, next);
  };

  const calculateTestScore = () => {
    let score = 0;
    questions.forEach((q) => {
      const studentAnswer = testAnswers[q.id];
      if (q.type === "single_choice") {
        if (studentAnswer === q.correctAnswer) score += q.points;
      } else if (q.type === "multiple_choice") {
        if (JSON.stringify([...(studentAnswer || [])].sort()) === JSON.stringify([...(q.correctAnswer || [])].sort())) {
          score += q.points;
        }
      } else if (q.type === "matching") {
        let allCorrect = true;
        q.options?.forEach((opt, idx) => {
          if (studentAnswer?.[opt] !== q.matchingOptions?.[idx]) allCorrect = false;
        });
        if (allCorrect && Object.keys(studentAnswer || {}).length === (q.options?.length || 0)) score += q.points;
      } else if (q.type === "reorder" || q.type === "drag_and_drop") {
        score += getQuestionScoreBreakdown(q, studentAnswer).rawEarnedPoints;
      }
    });
    setTestScore(Math.round(score * 100) / 100);
  };

  const handlePreviewAnswer = (questionId: string, answer: any) => {
    setTestAnswers(prev => ({ ...prev, [questionId]: answer }));
    setTestScore(null); // Reset score when answer changes
  };

  useEffect(() => {
    if (initialExam) {
      setTitle(initialExam.title);
      setGrade(initialExam.grade || "1");
      setSubject(initialExam.subject || "");
      setSelectedClassIds(initialExam.classIds || (initialExam as any).classId ? [(initialExam as any).classId] : []);
      setDuration(initialExam.duration || "");
      setQuestions(initialExam.questions);
    } else {
      setTitle("");
      setGrade("1");
      setSubject("");
      setSelectedClassIds([]);
      setDuration("");
      setQuestions([]);
    }
    setShuffledPreviewReorder({});
    setTestAnswers({});
    setTestScore(null);
  }, [initialExam]);

  const addQuestion = (type: QuestionType, section?: "MCQ" | "ESSAY") => {
    const newQuestion: Question = {
      id: Math.random().toString(36).substr(2, 9),
      type,
      section: section || (type === "essay" ? "ESSAY" : "MCQ"),
      text: "",
      options: type === "single_choice" || type === "multiple_choice" ? ["", ""] : 
               type === "matching" ? ["", ""] :
               type === "reorder" ? ["", "", ""] :
               type === "drag_and_drop" ? [] : [],
      matchingOptions: type === "matching" ? ["", ""] : undefined,
      correctAnswer: type === "single_choice" ? 0 : 
                     type === "multiple_choice" ? [] : 
                     type === "matching" ? {} :
                     type === "reorder" ? [] :
                     type === "drag_and_drop" ? {} : "",
      points: 1,
    };
    setQuestions([...questions, newQuestion]);
  };

  const removeQuestion = (id: string) => {
    setQuestions(questions.filter((q) => q.id !== id));
  };

  const updateQuestion = (id: string, updates: Partial<Question>) => {
    setQuestions(questions.map((q) => (q.id === id ? { ...q, ...updates } : q)));
  };

  const docxInputRef = useRef<HTMLInputElement | null>(null);
  const [isParsingDocx, setIsParsingDocx] = useState(false);
  const [docxError, setDocxError] = useState<string | null>(null);
  const [docxPreviewData, setDocxPreviewData] = useState<{
    fileName: string;
    questions: ParsedDocxQuestion[];
    warnings: string[];
  } | null>(null);

  const handleDocxFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".docx")) {
      setDocxError("Vui lòng chọn tệp Word định dạng .docx.");
      return;
    }

    setDocxError(null);
    setIsParsingDocx(true);
    try {
      const result = await parseDocxExamFile(file, 0.5);
      setDocxPreviewData({
        fileName: file.name,
        questions: result.questions,
        warnings: result.warnings,
      });
    } catch (err: any) {
      setDocxError(err?.message || "Không thể đọc tệp Word (.docx). Vui lòng kiểm tra lại tệp.");
    } finally {
      setIsParsingDocx(false);
    }
  };

  const handleConfirmDocxImport = (importedQuestions: Question[], mode: "append" | "replace") => {
    setQuestions((prev) => (mode === "replace" ? importedQuestions : [...prev, ...importedQuestions]));
    setDocxPreviewData(null);
    setDocxError(null);
  };

  const handleSaveExam = async () => {
    if (!title || !subject || questions.length === 0 || !auth.currentUser) {
      alert("Vui lòng nhập đầy đủ tiêu đề, môn học và nội dung câu hỏi.");
      return;
    }

    setLoading(true);
    try {
      const deepSanitize = (obj: any): any => {
        if (Array.isArray(obj)) {
          return obj
            .filter(item => item !== undefined)
            .map(deepSanitize);
        } else if (obj !== null && typeof obj === 'object' && !(obj instanceof Timestamp)) {
          const newObj: any = {};
          Object.keys(obj).forEach(key => {
            if (obj[key] !== undefined) {
              newObj[key] = deepSanitize(obj[key]);
            }
          });
          return newObj;
        }
        return obj;
      };

      const rawExamData = {
        title: title.trim(),
        grade,
        subject: subject.trim(),
        classIds: selectedClassIds || [],
        duration: duration === "" ? null : Number(duration),
        teacherId: auth.currentUser.uid,
        academicYearId: initialExam?.academicYearId || currentYear?.id,
        questions: questions,
        isActive: initialExam ? (initialExam.isActive ?? true) : true,
        createdAt: initialExam?.createdAt || Timestamp.now(),
        updatedAt: Timestamp.now(),
      };

      const examData = deepSanitize(rawExamData);

      if (initialExam) {
        await updateDoc(doc(db, "exams", initialExam.id), examData);
        alert("Đề thi đã được cập nhật thành công!");
      } else {
        await addDoc(collection(db, "exams"), examData);
        alert("Đề thi đã được lưu thành công!");
        
        // Chỉ xóa trắng form khi tạo mới thành công
        setTitle("");
        setGrade("1");
        setSubject("");
        setSelectedClassIds([]);
        setQuestions([]);
      }

      if (onSaveSuccess) onSaveSuccess();
    } catch (error: any) {
      console.error("Error saving exam:", error);
      alert("Lỗi khi lưu đề thi: " + (error.message || "Không rõ nguyên nhân. Vui lòng kiểm tra lại nội dung câu hỏi."));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-5 pb-8 animate-in fade-in duration-500">
      {/* Preview Modal */}
      {showPreview && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 md:p-8 bg-slate-900/60 backdrop-blur-sm">
          <div className="bg-[#F0F7FF] w-full max-w-4xl h-full max-h-[95vh] rounded-[40px] shadow-2xl flex flex-col overflow-hidden border border-white/20">
            <div className="p-8 border-b border-slate-100 flex items-center justify-between bg-white">
              <div className="flex items-center gap-6">
                <div>
                  <h3 className="text-2xl font-serif text-slate-900 font-black">Thi thử & Đối soát</h3>
                  <p className="text-slate-400 text-[10px] font-black uppercase tracking-widest mt-1">Kiểm tra logic và nội dung đề thi</p>
                </div>
                <div className="h-10 w-[1px] bg-slate-100 hidden md:block"></div>
                <div className="flex bg-slate-50 p-1 rounded-2xl border border-slate-100">
                  <button 
                    onClick={() => { setPreviewMode("view"); setTestScore(null); }}
                    className={cn(
                      "px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                      previewMode === "view" ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
                    )}
                  >
                    Xem đáp án
                  </button>
                  <button 
                    onClick={() => {
                      setShuffledPreviewReorder(buildShuffledReorderMap());
                      setTestAnswers({});
                      setTestScore(null);
                      setPreviewMode("test");
                    }}
                    className={cn(
                      "px-6 py-2 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all",
                      previewMode === "test" ? "bg-white text-blue-600 shadow-sm" : "text-slate-400 hover:text-slate-600"
                    )}
                  >
                    Làm bài thử
                  </button>
                </div>
              </div>
              <button 
                onClick={() => { setShowPreview(false); setTestAnswers({}); setTestScore(null); }} 
                className="p-3 hover:bg-slate-50 rounded-2xl text-slate-400 transition-colors"
              >
                <X size={24} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-8 space-y-8 scrollbar-hide">
              {testScore !== null && (
                <motion.div 
                  initial={{ opacity: 0, y: -20 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-emerald-500 text-white p-6 rounded-[32px] flex items-center justify-between shadow-lg shadow-emerald-500/20"
                >
                  <div className="flex items-center gap-4">
                    <div className="w-12 h-12 bg-white/20 rounded-2xl flex items-center justify-center font-black text-xl">
                      {testScore}
                    </div>
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-[0.2em] opacity-80">Kết quả thi thử</p>
                      <p className="font-bold">Đề thi của Thầy/Cô đạt {testScore}/{questions.reduce((acc, q) => acc + q.points, 0)} điểm.</p>
                    </div>
                  </div>
                  <button onClick={() => setTestScore(null)} className="p-2 hover:bg-white/10 rounded-lg"><X size={16}/></button>
                </motion.div>
              )}

              <div className="bg-white p-8 rounded-[32px] border border-slate-100 shadow-sm text-center">
                <h4 className="text-3xl font-serif text-slate-900 font-black mb-2 uppercase">{title || "Đề thi chưa đặt tên"}</h4>
                <div className="flex items-center justify-center gap-6 text-slate-400 text-[10px] font-black uppercase tracking-widest">
                  <span>Môn: {subject || "Tự do"}</span>
                  <span className="w-1 h-1 bg-slate-200 rounded-full"></span>
                  <span>Khối: {grade}</span>
                </div>
              </div>

              {questions.map((q, i) => (
                <div key={q.id} className="bg-white p-8 rounded-[32px] border border-slate-100 shadow-sm space-y-6 relative">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <span className="w-8 h-8 rounded-full bg-slate-900 text-white flex items-center justify-center text-xs font-black">
                        {i + 1}
                      </span>
                      <span className="text-slate-400 text-[10px] font-black uppercase tracking-widest">
                        {q.type.replace('_', ' ')}
                      </span>
                    </div>
                    <div className="text-[10px] font-black text-blue-500 bg-blue-50 px-3 py-1 rounded-full uppercase tracking-widest">
                      {q.points} Điểm
                    </div>
                  </div>

                  <div className="text-xl font-serif text-slate-900 leading-relaxed font-bold">
                    {q.type === 'drag_and_drop' ? (
                      <div className="space-y-10">
                        <div className="bg-white border-2 border-slate-50 rounded-[40px] p-8 md:p-12 leading-[3] text-xl md:text-2xl font-serif text-slate-900 shadow-inner relative">
                          {q.text.split('[blank]').map((part, idx, arr) => (
                            <React.Fragment key={idx}>
                              {part}
                              {idx < arr.length - 1 && (
                                <div
                                  id={`preview-blank-${q.id}-${idx}`}
                                  className={cn(
                                    "inline-flex mx-3 min-w-[140px] h-12 border-b-4 items-center justify-center transition-all px-6 rounded-t-2xl font-sans font-black text-lg",
                                    previewMode === "view" ? "bg-emerald-50 border-emerald-500 text-emerald-600" : 
                                    (testAnswers[q.id]?.[idx] ? "bg-blue-50 border-blue-500 text-blue-600" : "bg-slate-50 border-slate-200 text-slate-300")
                                  )}
                                >
                                  {previewMode === "view" ? (
                                    (q.correctAnswer as Record<number, string>)[idx]
                                  ) : (
                                    testAnswers[q.id]?.[idx] ? (
                                      <motion.div
                                        layoutId={`preview-answer-${q.id}-${testAnswers[q.id][idx]}`}
                                        className="cursor-grab active:cursor-grabbing"
                                        onClick={() => {
                                          const next = { ...testAnswers[q.id] };
                                          delete next[idx];
                                          handlePreviewAnswer(q.id, next);
                                        }}
                                      >
                                        {testAnswers[q.id][idx]}
                                      </motion.div>
                                    ) : (
                                      <span className="text-[10px] uppercase tracking-widest opacity-40">...</span>
                                    )
                                  )}
                                </div>
                              )}
                            </React.Fragment>
                          ))}
                        </div>
                        {previewMode === "test" && (
                          <div className="flex flex-wrap justify-center gap-3 p-8 bg-slate-50/50 rounded-[32px] border-2 border-dashed border-slate-100">
                            {q.options?.map((opt, optIdx) => {
                              const isUsed = Object.values(testAnswers[q.id] || {}).includes(opt);
                              return (
                                <div key={optIdx} className="relative">
                                  <div className={cn(
                                    "px-6 py-3 rounded-xl border-2 font-black text-sm transition-all bg-slate-100 border-slate-100 text-transparent select-none",
                                    !isUsed && "hidden"
                                  )}>
                                    {opt}
                                  </div>
                                  {!isUsed && (
                                    <motion.div
                                      drag
                                      dragSnapToOrigin
                                      layoutId={`preview-answer-${q.id}-${opt}`}
                                      onDragEnd={(_, info) => {
                                        const blanksCount = (q.text.match(/\[blank\]/g) || []).length;
                                        for (let b = 0; b < blanksCount; b++) {
                                          const element = document.getElementById(`preview-blank-${q.id}-${b}`);
                                          if (element) {
                                            const rect = element.getBoundingClientRect();
                                            if (
                                              info.point.x > rect.left &&
                                              info.point.x < rect.right &&
                                              info.point.y > rect.top &&
                                              info.point.y < rect.bottom
                                            ) {
                                              const next = { ...testAnswers[q.id], [b]: opt };
                                              handlePreviewAnswer(q.id, next);
                                              break;
                                            }
                                          }
                                        }
                                      }}
                                      whileHover={{ scale: 1.05 }}
                                      whileDrag={{ scale: 1.1, zIndex: 100, boxShadow: "0 20px 25px -5px rgb(0 0 0 / 0.1)" }}
                                      className="px-6 py-3 rounded-xl border-2 border-white bg-white text-slate-700 font-black text-sm cursor-grab active:cursor-grabbing shadow-sm hover:border-blue-500 hover:text-blue-500 transition-colors"
                                    >
                                      {opt}
                                    </motion.div>
                                  )}
                                </div>
                              );
                            })}
                            <button 
                              onClick={() => handlePreviewAnswer(q.id, {})}
                              className="px-4 py-2 text-[10px] font-black uppercase tracking-widest text-slate-400 hover:text-blue-500 transition-all"
                            >
                              Xóa hết
                            </button>
                          </div>
                        )}
                      </div>
                    ) : q.text || "Nội dung câu hỏi..."}
                  </div>

                  {(q.type === "single_choice" || q.type === "multiple_choice") && q.options && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {q.options.map((opt, optIdx) => {
                        const isCorrect = q.type === "single_choice" 
                          ? q.correctAnswer === optIdx 
                          : (q.correctAnswer as number[]).includes(optIdx);
                        
                        const isSelected = q.type === "single_choice"
                          ? testAnswers[q.id] === optIdx
                          : (testAnswers[q.id] || []).includes(optIdx);

                        return (
                          <button
                            key={optIdx}
                            disabled={previewMode === "view"}
                            onClick={() => {
                              if (q.type === "single_choice") {
                                handlePreviewAnswer(q.id, optIdx);
                              } else {
                                const current = testAnswers[q.id] || [];
                                const next = current.includes(optIdx) 
                                  ? current.filter((v: number) => v !== optIdx)
                                  : [...current, optIdx];
                                handlePreviewAnswer(q.id, next);
                              }
                            }}
                            className={cn(
                              "p-5 rounded-2xl border-2 flex items-center gap-4 transition-all text-left",
                              previewMode === "view" 
                                ? (isCorrect ? "border-emerald-100 bg-emerald-50/50" : "border-slate-50 bg-slate-50/30")
                                : (isSelected ? "border-blue-500 bg-blue-50/50" : "border-slate-100 bg-white hover:border-blue-200")
                            )}
                          >
                            <div className={cn(
                              "w-6 h-6 rounded-lg flex items-center justify-center text-[10px] font-black border-2",
                              previewMode === "view"
                                ? (isCorrect ? "bg-emerald-500 border-emerald-500 text-white" : "border-slate-200 text-slate-400")
                                : (isSelected ? "bg-blue-500 border-blue-500 text-white" : "border-slate-200 text-slate-400")
                            )}>
                              {previewMode === "view" && isCorrect ? <CheckCircle2 size={14} /> : String.fromCharCode(65 + optIdx)}
                            </div>
                            <span className={cn(
                              "text-sm font-bold",
                              previewMode === "view" && isCorrect ? "text-emerald-700" : "text-slate-600"
                            )}>
                              {opt || "Đáp án trống"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {q.type === "matching" && q.options && q.matchingOptions && (
                    <div className="grid grid-cols-1 gap-3">
                      {q.options.map((opt, optIdx) => (
                        <div key={optIdx} className="flex flex-col md:flex-row items-center gap-4">
                          <div className="flex-1 w-full p-4 bg-white border border-slate-100 rounded-xl text-sm font-bold shadow-sm">
                            {opt}
                          </div>
                          <div className="text-blue-400 rotate-90 md:rotate-0"><ArrowRight size={16} /></div>
                          {previewMode === "view" ? (
                            <div className="flex-1 w-full p-4 bg-emerald-50 border border-emerald-100 rounded-xl text-sm font-bold text-emerald-700 shadow-sm">
                              {q.matchingOptions![optIdx]}
                            </div>
                          ) : (
                            <select
                              value={testAnswers[q.id]?.[opt] || ""}
                              onChange={(e) => {
                                const current = testAnswers[q.id] || {};
                                handlePreviewAnswer(q.id, { ...current, [opt]: e.target.value });
                              }}
                              className="flex-1 w-full p-4 bg-white border-2 border-slate-100 rounded-xl text-sm font-bold outline-none focus:border-blue-500"
                            >
                              <option value="">Chọn vế nối...</option>
                              {q.matchingOptions?.map((mOpt, mIdx) => (
                                <option key={mIdx} value={mOpt}>{mOpt}</option>
                              ))}
                            </select>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {q.type === "reorder" && q.options && (
                    <DragDropContext onDragEnd={(result) => onDragEnd(result, q.id, false)}>
                      <Droppable droppableId={`preview-reorder-${q.id}`}>
                        {(provided) => {
                          const previewItems: string[] = previewMode === "view" ? q.options! : (testAnswers[q.id] || shuffledPreviewReorder[q.id] || q.options!);
                          const stableIds = getStableReorderIds(previewItems, `preview-reorder-${q.id}`);
                          return (
                            <div
                              {...provided.droppableProps}
                              ref={provided.innerRef}
                              className="space-y-2"
                            >
                              {previewItems.map((opt: string, optIdx: number) => {
                                const DraggableAny = Draggable as any;
                                const dragId = stableIds[optIdx];
                                return (
                                  <DraggableAny
                                    key={dragId}
                                    draggableId={dragId}
                                    index={optIdx}
                                    isDragDisabled={previewMode === "view"}
                                  >
                                    {(provided: any, snapshot: any) => (
                                      <div
                                        ref={provided.innerRef}
                                        {...provided.draggableProps}
                                        className={cn(
                                          "p-4 rounded-xl text-sm font-bold flex items-center justify-between gap-2 border-2 transition-all shadow-sm",
                                          snapshot.isDragging ? "scale-[1.02] shadow-xl z-[101]" : "",
                                          previewMode === "view" ? "bg-emerald-50 border-emerald-100 text-emerald-700" : "bg-white border-slate-100 hover:border-blue-200"
                                        )}
                                      >
                                        <div className="flex items-center gap-3 min-w-0">
                                          {previewMode === "test" && (
                                            <div
                                              {...provided.dragHandleProps}
                                              className="p-1 text-slate-400 hover:text-blue-600 cursor-grab active:cursor-grabbing shrink-0"
                                              title="Kéo để sắp xếp"
                                            >
                                              <GripVertical size={16} />
                                            </div>
                                          )}
                                          <span className={cn(
                                            "w-6 h-6 rounded-full flex items-center justify-center text-[10px] font-black shrink-0",
                                            previewMode === "view" ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-400"
                                          )}>
                                            {optIdx + 1}
                                          </span>
                                          <span className="break-words">{opt}</span>
                                        </div>
                                        {previewMode === "test" && (
                                          <div className="flex items-center gap-1 shrink-0">
                                            <button
                                              type="button"
                                              disabled={optIdx === 0}
                                              onClick={() => handlePreviewReorderMove(q, optIdx, optIdx - 1)}
                                              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-blue-600 hover:border-blue-300 disabled:opacity-30 transition-all"
                                              title="Di chuyển lên"
                                            >
                                              <ArrowUp size={14} />
                                            </button>
                                            <button
                                              type="button"
                                              disabled={optIdx === previewItems.length - 1}
                                              onClick={() => handlePreviewReorderMove(q, optIdx, optIdx + 1)}
                                              className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-500 hover:text-blue-600 hover:border-blue-300 disabled:opacity-30 transition-all"
                                              title="Di chuyển xuống"
                                            >
                                              <ArrowDown size={14} />
                                            </button>
                                          </div>
                                        )}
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
                  )}
                </div>
              ))}
            </div>

            <div className="p-8 border-t border-slate-100 bg-white flex flex-col md:flex-row items-center justify-between gap-4">
              <div className="text-slate-400 text-[10px] font-black uppercase tracking-widest">
                Đang ở chế độ: <span className="text-blue-600">{previewMode === "view" ? "Xem đáp án" : "Thi thử"}</span>
              </div>
              <div className="flex items-center gap-4 w-full md:w-auto">
                {previewMode === "test" && (
                  <button 
                    onClick={calculateTestScore}
                    className="flex-1 md:flex-none bg-emerald-500 text-white px-8 py-4 rounded-2xl font-black text-xs uppercase tracking-[0.2em] hover:bg-emerald-600 transition-all shadow-lg shadow-emerald-500/20"
                  >
                    Chấm điểm thử
                  </button>
                )}
                <button 
                  onClick={() => { setShowPreview(false); setTestAnswers({}); setTestScore(null); }}
                  className="flex-1 md:flex-none bg-slate-900 text-white px-8 py-4 rounded-2xl font-black text-xs uppercase tracking-[0.2em] hover:bg-slate-800 transition-all"
                >
                  Đóng bản xem
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="flex justify-between items-center bg-white p-4 md:p-5 rounded-2xl border border-[#E5E0D5] shadow-sm sticky top-0 z-10">
        <div>
          <h2 className="text-2xl font-serif text-[#2A2D24]">Thiết kế đề thi mới</h2>
          <p className="text-[#6B6B5E] text-xs mt-0.5">Sáng tạo nội dung bài kiểm tra chuyên nghiệp</p>
        </div>
        <div className="flex items-center gap-3">
          {currentYear && (
            <div className="hidden md:flex flex-col items-end px-4 border-r border-slate-100 mr-1">
              <span className="text-[8px] font-black uppercase text-slate-400 tracking-widest">Đang thiết kế cho</span>
              <span className="text-[10px] font-bold text-blue-600">{currentYear.name}</span>
            </div>
          )}
          <button
            onClick={() => {
              setShuffledPreviewReorder(buildShuffledReorderMap());
              setShowPreview(true);
            }}
            className="flex items-center gap-2 bg-white border-2 border-slate-100 text-slate-600 px-5 py-2.5 rounded-xl hover:border-blue-500 hover:text-blue-500 transition-all font-bold text-sm"
          >
            <Eye size={18} />
            Xem trước
          </button>
          <button
            onClick={handleSaveExam}
            disabled={loading}
            className="flex items-center gap-2 bg-[#5A634D] text-white px-5 py-2.5 rounded-xl hover:bg-[#484F3D] transition-all disabled:opacity-50 font-bold text-sm shadow-lg shadow-[#5A634D]/20"
          >
            <Save size={18} />
            {loading ? "Đang lưu..." : "Lưu đề thi ngay"}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Basic Info */}
        <div className="lg:col-span-1 space-y-4">
          <div className="bg-white p-5 rounded-2xl border border-[#E5E0D5] shadow-sm space-y-4">
            <h3 className="font-serif text-xl text-[#2A2D24] flex items-center gap-3 border-b border-[#F7F4EF] pb-4">
              <AlertCircle size={22} className="text-[#5A634D]" />
              Thiết lập chung
            </h3>
            <div className="space-y-3">
              <label className="text-sm font-bold uppercase tracking-widest text-[#9A9A8C]">Tiêu đề bài thi</label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="VD: Kiểm tra Toán chương 1"
                className="w-full px-5 py-3 bg-[#F7F4EF] border border-[#E5E0D5] rounded-2xl focus:ring-2 focus:ring-[#5A634D] outline-none transition-all"
              />
            </div>
            <div className="space-y-3">
              <label className="text-sm font-bold uppercase tracking-widest text-[#9A9A8C]">Khối lớp</label>
              <select
                value={grade}
                onChange={(e) => setGrade(e.target.value)}
                className="w-full px-5 py-3 bg-[#F7F4EF] border border-[#E5E0D5] rounded-2xl focus:ring-2 focus:ring-[#5A634D] outline-none transition-all font-bold"
              >
                {[...Array(12)].map((_, i) => (
                  <option key={i + 1} value={String(i + 1)}>Khối {i + 1}</option>
                ))}
              </select>
            </div>
            <div className="space-y-3">
              <label className="text-sm font-bold uppercase tracking-widest text-[#9A9A8C]">Tên môn học</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder="VD: Toán học, Vật lý..."
                className="w-full px-5 py-3 bg-[#F7F4EF] border border-[#E5E0D5] rounded-2xl focus:ring-2 focus:ring-[#5A634D] outline-none transition-all"
              />
            </div>
            <div className="space-y-3">
              <label className="text-sm font-bold uppercase tracking-widest text-[#9A9A8C]">Thời gian làm bài (phút)</label>
              <input
                type="number"
                value={duration}
                onChange={(e) => setDuration(e.target.value === "" ? "" : parseInt(e.target.value))}
                placeholder="VD: 15, 45, 90..."
                className="w-full px-5 py-3 bg-[#F7F4EF] border border-[#E5E0D5] rounded-2xl focus:ring-2 focus:ring-[#5A634D] outline-none transition-all"
              />
              <p className="text-[10px] text-[#9A9A8C] italic">* Để trống nếu không giới hạn thời gian.</p>
            </div>
          </div>

          {/* Upload .docx Exam Card */}
          <div className="bg-white p-5 rounded-2xl border border-blue-200/80 shadow-sm space-y-3">
            <input
              ref={docxInputRef}
              type="file"
              accept=".docx"
              onChange={(e) => void handleDocxFileChange(e)}
              className="hidden"
            />
            <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
              <div className="w-8 h-8 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <FileText size={17} />
              </div>
              <div>
                <h4 className="font-serif text-base font-black text-slate-900 leading-tight">
                  Tải đề thi từ Word (.docx)
                </h4>
                <p className="text-[10px] text-slate-500 font-medium">
                  Nhập nhanh toàn bộ câu hỏi từ tệp Word
                </p>
              </div>
            </div>

            <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-2.5 text-[10px] text-slate-600 leading-relaxed font-mono">
              <div className="font-sans font-bold text-slate-500 uppercase tracking-wider text-[9px] mb-1">
                Định dạng mẫu:
              </div>
              <div>Câu 1. Nội dung câu hỏi? (0.5 điểm)</div>
              <div>A. Đáp án A</div>
              <div>B. Đáp án B</div>
              <div>C. Đáp án C</div>
              <div>D. Đáp án D</div>
            </div>

            <p className="text-[10px] text-slate-400 leading-snug">
              Tự động nhận diện đáp án đúng nếu in đậm, gạch chân, tô màu/nền, đánh dấu <span className="font-bold text-slate-600">*</span> hoặc có mục <span className="font-bold text-slate-600">Đáp án</span> ở cuối tệp.
            </p>

            {docxError && (
              <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 text-[11px] font-bold">
                {docxError}
              </div>
            )}

            <button
              type="button"
              disabled={isParsingDocx}
              onClick={() => docxInputRef.current?.click()}
              className="w-full bg-blue-600 text-white py-2.5 px-4 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-blue-700 transition-all flex items-center justify-center gap-2 shadow-sm disabled:opacity-50"
            >
              <Upload size={15} />
              {isParsingDocx ? "Đang đọc tệp..." : "Chọn tệp .docx tải lên"}
            </button>
          </div>
        </div>

        {/* Questions List */}
        <div className="lg:col-span-2 space-y-5">
          {questions.length === 0 ? (
            <div className="bg-white border-2 border-dashed border-[#E5E0D5] rounded-2xl p-10 text-center flex flex-col items-center gap-4">
              <div className="p-6 bg-[#F7F4EF] rounded-full text-[#9A9A8C]">
                <FilePlus size={48} />
              </div>
              <div>
                <p className="text-xl font-serif text-[#2A2D24] mb-2">Chưa có câu hỏi nào</p>
                <p className="text-[#6B6B5E]">Tải lên tệp Word (.docx) ở bên trái hoặc bấm nút bên dưới để thêm nhanh.</p>
              </div>
              <button
                type="button"
                disabled={isParsingDocx}
                onClick={() => docxInputRef.current?.click()}
                className="bg-blue-600 text-white px-5 py-2.5 rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-blue-700 transition-all shadow-md flex items-center gap-2 disabled:opacity-50"
              >
                <Upload size={15} />
                {isParsingDocx ? "Đang đọc tệp..." : "Tải đề thi từ file .docx"}
              </button>
              <div className="flex flex-wrap justify-center gap-4 mt-2">
                <div className="flex flex-col items-center gap-2">
                  <span className="text-[10px] font-black uppercase text-slate-400">I. TRẮC NGHIỆM</span>
                  <div className="flex gap-2">
                    <button onClick={() => addQuestion("single_choice", "MCQ")} className="bg-white border border-[#E5E0D5] px-4 py-2 rounded-xl text-xs font-bold hover:border-[#5A634D] hover:text-[#5A634D] transition-all shadow-sm">+ Chọn 1</button>
                    <button onClick={() => addQuestion("multiple_choice", "MCQ")} className="bg-white border border-[#E5E0D5] px-4 py-2 rounded-xl text-xs font-bold hover:border-[#5A634D] hover:text-[#5A634D] transition-all shadow-sm">+ Chọn nhiều</button>
                  </div>
                </div>
                <div className="w-[1px] bg-slate-100 mx-2 self-stretch" />
                <div className="flex flex-col items-center gap-2">
                  <span className="text-[10px] font-black uppercase text-slate-400">II. TỰ LUẬN</span>
                  <div className="flex gap-2">
                    <button onClick={() => addQuestion("matching", "ESSAY")} className="bg-white border border-[#E5E0D5] px-4 py-2 rounded-xl text-xs font-bold hover:border-[#5A634D] hover:text-[#5A634D] transition-all shadow-sm">+ Nối vế</button>
                    <button onClick={() => addQuestion("drag_and_drop", "ESSAY")} className="bg-white border border-[#E5E0D5] px-4 py-2 rounded-xl text-xs font-bold hover:border-[#5A634D] hover:text-[#5A634D] transition-all shadow-sm">+ Kéo thả</button>
                    <button onClick={() => addQuestion("reorder", "ESSAY")} className="bg-white border border-[#E5E0D5] px-4 py-2 rounded-xl text-xs font-bold hover:border-[#5A634D] hover:text-[#5A634D] transition-all shadow-sm">+ Sắp xếp</button>
                    <button onClick={() => addQuestion("essay", "ESSAY")} className="bg-white border border-[#E5E0D5] px-4 py-2 rounded-xl text-xs font-bold hover:border-[#5A634D] hover:text-[#5A634D] transition-all shadow-sm">+ Tự luận</button>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-12">
              {/* MCQ Section */}
              {questions.some(q => q.section === "MCQ" || (!q.section && (q.type === "single_choice" || q.type === "multiple_choice"))) && (
                <div className="space-y-6">
                  <div className="flex items-center gap-4 px-2">
                    <h4 className="text-sm font-black text-slate-800 uppercase tracking-[0.2em]">I. TRẮC NGHIỆM</h4>
                    <div className="flex-1 h-[1px] bg-slate-100" />
                  </div>
                  <div className="space-y-8">
                    {questions
                      .filter(q => q.section === "MCQ" || (!q.section && (q.type === "single_choice" || q.type === "multiple_choice")))
                      .map((q) => (
                        <QuestionItem 
                          key={q.id} 
                          q={q} 
                          index={questions.indexOf(q)} 
                          removeQuestion={removeQuestion} 
                          updateQuestion={updateQuestion}
                          onDragEnd={onDragEnd}
                        />
                      ))}
                  </div>
                </div>
              )}

              {/* Essay Section */}
              {questions.some(q => q.section === "ESSAY" || (!q.section && q.type !== "single_choice" && q.type !== "multiple_choice")) && (
                <div className="space-y-6">
                  <div className="flex items-center gap-4 px-2">
                    <h4 className="text-sm font-black text-slate-800 uppercase tracking-[0.2em]">II. TỰ LUẬN</h4>
                    <div className="flex-1 h-[1px] bg-slate-100" />
                  </div>
                  <div className="space-y-8">
                    {questions
                      .filter(q => q.section === "ESSAY" || (!q.section && q.type !== "single_choice" && q.type !== "multiple_choice"))
                      .map((q) => (
                        <QuestionItem 
                          key={q.id} 
                          q={q} 
                          index={questions.indexOf(q)} 
                          removeQuestion={removeQuestion} 
                          updateQuestion={updateQuestion}
                          onDragEnd={onDragEnd}
                        />
                      ))}
                  </div>
                </div>
              )}

              {/* Floating Add Question Controls */}
              <div className="bg-[#F7F4EF]/50 p-6 rounded-[32px] border border-dashed border-[#E5E0D5] flex flex-wrap justify-center gap-6">
                <div className="flex flex-col items-center gap-3">
                  <span className="text-[10px] font-black uppercase text-[#9A9A8C]">Phần I. TRẮC NGHIỆM</span>
                  <div className="flex gap-2">
                    <button onClick={() => addQuestion("single_choice", "MCQ")} className="bg-white border border-[#E5E0D5] px-4 py-2 rounded-xl text-xs font-bold hover:border-[#5A634D] hover:text-[#5A634D] transition-all shadow-md">+ Chọn 1</button>
                    <button onClick={() => addQuestion("multiple_choice", "MCQ")} className="bg-white border border-[#E5E0D5] px-4 py-2 rounded-xl text-xs font-bold hover:border-[#5A634D] hover:text-[#5A634D] transition-all shadow-md">+ Chọn nhiều</button>
                  </div>
                </div>
                <div className="w-[1px] bg-slate-200 self-stretch mx-2" />
                <div className="flex flex-col items-center gap-3">
                  <span className="text-[10px] font-black uppercase text-[#9A9A8C]">Phần II. TỰ LUẬN (TL)</span>
                  <div className="flex gap-2">
                    <button onClick={() => addQuestion("matching", "ESSAY")} className="bg-white border border-[#E5E0D5] px-4 py-2 rounded-xl text-xs font-bold hover:border-[#5A634D] hover:text-[#5A634D] transition-all shadow-md">+ Nối vế</button>
                    <button onClick={() => addQuestion("drag_and_drop", "ESSAY")} className="bg-white border border-[#E5E0D5] px-4 py-2 rounded-xl text-xs font-bold hover:border-[#5A634D] hover:text-[#5A634D] transition-all shadow-md">+ Kéo thả</button>
                    <button onClick={() => addQuestion("reorder", "ESSAY")} className="bg-white border border-[#E5E0D5] px-4 py-2 rounded-xl text-xs font-bold hover:border-[#5A634D] hover:text-[#5A634D] transition-all shadow-md">+ Sắp xếp</button>
                    <button onClick={() => addQuestion("essay", "ESSAY")} className="bg-white border border-[#E5E0D5] px-4 py-2 rounded-xl text-xs font-bold hover:border-[#5A634D] hover:text-[#5A634D] transition-all shadow-md">+ Tự luận</button>
                    <button onClick={() => addQuestion("practice", "ESSAY")} className="bg-white border border-[#E5E0D5] px-4 py-2 rounded-xl text-xs font-bold hover:border-[#5A634D] hover:text-[#5A634D] transition-all shadow-md">+ Thực hành</button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {docxPreviewData && (
        <DocxImportModal
          fileName={docxPreviewData.fileName}
          initialQuestions={docxPreviewData.questions}
          warnings={docxPreviewData.warnings}
          existingQuestionCount={questions.length}
          onConfirm={handleConfirmDocxImport}
          onClose={() => setDocxPreviewData(null)}
        />
      )}
    </div>
  );
}
