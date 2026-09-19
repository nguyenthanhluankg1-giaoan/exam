import React, { useState, useEffect } from "react";
import { collection, query, where, getDocs, doc, getDoc, deleteDoc, updateDoc, onSnapshot } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth, OperationType, handleFirestoreError } from "../lib/firebase";
import { Exam, Submission, Class } from "../types";
import { BarChart3, Users, Clock, CheckCircle2, XCircle, ChevronRight, FileText, Trash2, Edit3, ChevronUp, ChevronDown } from "lucide-react";
import { format } from "date-fns";
import { vi } from "date-fns/locale";
import { cn } from "../lib/utils";
import * as XLSX from "xlsx";
import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle, HeadingLevel, VerticalAlign } from "docx";
import { saveAs } from "file-saver";
import JSZip from "jszip";
// @ts-ignore
import html2pdf from "html2pdf.js";
import CommentTemplateManager from "./CommentTemplateManager";
import { Sparkles, MessageSquare } from "lucide-react";
import { CommentTemplate } from "../types";
import { motion, AnimatePresence } from "motion/react";
import { useAcademicYear } from "../lib/AcademicYearContext";

export default function SubmissionViewer() {
  const { currentYear } = useAcademicYear();
  const [exams, setExams] = useState<Exam[]>([]);
  const [classes, setClasses] = useState<Class[]>([]);
  const [selectedExamId, setSelectedExamId] = useState("");
  const [selectedClassId, setSelectedClassId] = useState("all");
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedSubmission, setSelectedSubmission] = useState<Submission | null>(null);
  const [isEditing, setIsEditing] = useState(false);
  const [editingAnswers, setEditingAnswers] = useState<Record<string, any>>({});
  const [editingManualGrades, setEditingManualGrades] = useState<Record<string, number>>({});
  const [editingFeedback, setEditingFeedback] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [commentTemplates, setCommentTemplates] = useState<CommentTemplate[]>([]);

  // PDF Configuration States
  const [pdfMargin, setPdfMargin] = useState(10);
  const [pdfFontSizeBase, setPdfFontSizeBase] = useState(14);
  const [pdfFontSizeFeedback, setPdfFontSizeFeedback] = useState(12);
  const [showPdfSettings, setShowPdfSettings] = useState(false);

  // Filter states
  const [filterGrade, setFilterGrade] = useState("all");
  const [filterSubject, setFilterSubject] = useState("all");

  useEffect(() => {
    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      if (user && currentYear) {
        fetchInitialData(user.uid);
        
        // Set up real-time listener for comment templates
        const q = query(
          collection(db, "comment_templates"),
          where("teacherId", "==", user.uid)
        );
        
        const unsubscribeTemplates = onSnapshot(q, (querySnapshot) => {
          const templatesList: CommentTemplate[] = [];
          querySnapshot.forEach((doc) => {
            templatesList.push({ id: doc.id, ...doc.data() } as CommentTemplate);
          });
          // Sort by minScore to ensure consistent matching
          templatesList.sort((a, b) => a.minScore - b.minScore);
          setCommentTemplates(templatesList);
        }, (error) => {
          handleFirestoreError(error, OperationType.LIST, "comment_templates");
        });

        return () => {
          unsubscribeTemplates();
        };
      } else {
        // Clear data if logged out or no year selected
        setExams([]);
        setClasses([]);
        setSubmissions([]);
        setCommentTemplates([]);
      }
    });

    return () => unsubscribeAuth();
  }, [currentYear]);

  const fetchInitialData = async (userId: string) => {
    if (!currentYear) return;
    try {
      // Fetch classes with full data
      const classQ = query(
        collection(db, "classes"), 
        where("teacherId", "==", userId),
        where("academicYearId", "==", currentYear.id)
      );
      const classSnap = await getDocs(classQ).catch(err => handleFirestoreError(err, OperationType.LIST, "classes"));
      const classesList: Class[] = [];
      if (classSnap) {
        classSnap.forEach(doc => {
          classesList.push({ id: doc.id, ...doc.data() } as Class);
        });
      }
      setClasses(classesList);

      const q = query(
        collection(db, "exams"), 
        where("teacherId", "==", userId),
        where("academicYearId", "==", currentYear.id)
      );
      const querySnapshot = await getDocs(q).catch(err => handleFirestoreError(err, OperationType.LIST, "exams"));
      const examsList: Exam[] = [];
      if (querySnapshot) {
        querySnapshot.forEach((doc) => {
          examsList.push({ id: doc.id, ...doc.data() } as Exam);
        });
      }
      setExams(examsList);
    } catch (error) {
      console.error("Error fetching initial data:", error);
    }
  };

  const fetchSubmissions = async (examId: string) => {
    setLoading(true);
    setSelectedExamId(examId);
    setSelectedClassId("all");
    const q = query(collection(db, "submissions"), where("examId", "==", examId));
    try {
      const querySnapshot = await getDocs(q);
      const submissionsList: Submission[] = [];
      querySnapshot.forEach((doc) => {
        submissionsList.push({ id: doc.id, ...doc.data() } as Submission);
      });
      setSubmissions(submissionsList);
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, "submissions");
    } finally {
      setLoading(false);
    }
  };

  const selectedExam = exams.find(e => e.id === selectedExamId);
  
  // Derived data for filters
  const grades = Array.from(new Set(exams.map(e => e.grade))).sort();
  const subjects = Array.from(new Set(exams.map(e => e.subject))).sort();

  const filteredExams = exams.filter(e => {
    const matchGrade = filterGrade === "all" || e.grade === filterGrade;
    const matchSubject = filterSubject === "all" || e.subject === filterSubject;
    return matchGrade && matchSubject;
  });

  const filteredSubmissions = selectedClassId === "all" 
    ? submissions 
    : submissions.filter(s => s.classId === selectedClassId);

  const sortedDisplaySubmissions = [...filteredSubmissions].sort((a, b) => {
    // If a specific class is selected, sort by student order in that class
    if (selectedClassId !== "all") {
      const targetClass = classes.find(c => c.id === selectedClassId);
      if (targetClass) {
        const indexA = targetClass.students.findIndex(s => s.id === a.studentId);
        const indexB = targetClass.students.findIndex(s => s.id === b.studentId);
        if (indexA !== -1 && indexB !== -1) return indexA - indexB;
      }
    } else {
      // If all classes are selected, sort by class name first, then student order in that class
      const classA = classes.find(c => c.id === a.classId);
      const classB = classes.find(c => c.id === b.classId);
      const classNameA = classA?.name || "";
      const classNameB = classB?.name || "";
      
      if (classNameA !== classNameB) return classNameA.localeCompare(classNameB);
      
      if (classA && classB && classA.id === classB.id) {
        const indexA = classA.students.findIndex(s => s.id === a.studentId);
        const indexB = classB.students.findIndex(s => s.id === b.studentId);
        if (indexA !== -1 && indexB !== -1) return indexA - indexB;
      }
    }
    // Fallback to name sorting if indices not found
    return a.studentName.localeCompare(b.studentName);
  });

  // Stats calculation
  const averageScore = sortedDisplaySubmissions.length > 0 
    ? parseFloat((sortedDisplaySubmissions.reduce((acc, curr) => acc + curr.score, 0) / sortedDisplaySubmissions.length).toFixed(2)) 
    : 0;

  const getCompletionStats = () => {
    if (!selectedExam || selectedClassId === "all") return null;
    const targetClass = classes.find(c => c.id === selectedClassId);
    if (!targetClass) return null;
    
    const totalStudents = targetClass.students.length;
    const completedCount = submissions.filter(s => s.classId === selectedClassId).length;
    const percent = totalStudents > 0 ? Math.round((completedCount / totalStudents) * 100) : 0;
    
    return { completedCount, totalStudents, percent };
  };

  const stats = getCompletionStats();

  const removeAccents = (str: string) => {
    return str.normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd').replace(/Đ/g, 'D');
  };

  const exportToPDF = async () => {
    if (!selectedExam) return;
    
    const selectedClassName = selectedClassId === "all" 
      ? "Tất cả các lớp" 
      : (classes.find(c => c.id === selectedClassId)?.name || "Lớp đã xóa");

    const content = `
      <div style="padding: 40px; font-family: 'Times New Roman', serif; color: #333; line-height: 1.6;">
        <h1 style="text-align: center; font-size: 20pt; margin-bottom: 20px; font-weight: bold;">BÁO CÁO KẾT QUẢ: ${selectedExam.title.toUpperCase()}</h1>
        <div style="margin-bottom: 20px;">
          <p><strong>Môn:</strong> ${selectedExam.subject} - <strong>Khối:</strong> ${selectedExam.grade}</p>
          <p><strong>Phạm vi:</strong> ${selectedClassName}</p>
          <p><strong>Điểm trung bình:</strong> ${averageScore}</p>
          <p><strong>Ngày xuất:</strong> ${format(new Date(), "dd/MM/yyyy")}</p>
        </div>
        <table style="width: 100%; border-collapse: collapse; margin-top: 20px;">
          <thead>
            <tr style="background-color: #f8fafc;">
              <th style="border: 1px solid #ddd; padding: 8px; text-align: left;">STT</th>
              <th style="border: 1px solid #ddd; padding: 8px; text-align: left;">Trường</th>
              <th style="border: 1px solid #ddd; padding: 8px; text-align: left;">Học sinh</th>
              <th style="border: 1px solid #ddd; padding: 8px; text-align: left;">Lớp</th>
              <th style="border: 1px solid #ddd; padding: 8px; text-align: left;">Điểm</th>
              <th style="border: 1px solid #ddd; padding: 8px; text-align: left;">Thời gian</th>
            </tr>
          </thead>
          <tbody>
            ${sortedDisplaySubmissions.map((sub, index) => {
              const cls = classes.find(c => c.id === sub.classId);
              return `
                <tr>
                  <td style="border: 1px solid #ddd; padding: 8px;">${index + 1}</td>
                  <td style="border: 1px solid #ddd; padding: 8px;">${sub.schoolName || "N/A"}</td>
                  <td style="border: 1px solid #ddd; padding: 8px;">${sub.studentName}</td>
                  <td style="border: 1px solid #ddd; padding: 8px;">${cls ? cls.name : "N/A"}</td>
                  <td style="border: 1px solid #ddd; padding: 8px;">${Math.round(sub.score)}</td>
                  <td style="border: 1px solid #ddd; padding: 8px;">${format(sub.submittedAt instanceof Date ? sub.submittedAt : (sub.submittedAt as any).toDate(), "dd/MM HH:mm")}</td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;

    const element = document.createElement("div");
    element.innerHTML = content;
    
    const opt = {
      margin: [10, 10, 10, 10] as [number, number, number, number],
      filename: `Bao_cao_${selectedExam.title}_${selectedClassName}.pdf`.replace(/\s+/g, '_'),
      image: { type: 'jpeg' as const, quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, logging: false },
      jsPDF: { unit: 'mm' as const, format: 'a4' as const, orientation: 'portrait' as const },
      pagebreak: { mode: ['avoid-all', 'css', 'legacy'] }
    };

    html2pdf().set(opt).from(element).save();
  };

  const exportAllDetailedPDFs = async () => {
    if (!selectedExam || sortedDisplaySubmissions.length === 0) return;
    
    const zip = new JSZip();
    const totalPoints = parseFloat(selectedExam.questions.reduce((a, b) => a + b.points, 0).toFixed(2));
    
    setLoading(true);
    
    try {
      for (const sub of sortedDisplaySubmissions) {
        const studentName = sub.studentName;
        const schoolName = sub.schoolName || "...";
        const className = classes.find(c => c.id === sub.classId)?.name || "...";
        const examTitle = selectedExam.title;
        
        // Calculate split scores
        let scoreLTRaw = 0;
        let scoreTHRaw = 0;
        selectedExam.questions.forEach(q => {
          const answer = sub.answers[q.id];
          const manualGrade = sub.manualGrades?.[q.id];
          const isCorrect = manualGrade !== undefined ? manualGrade === q.points : JSON.stringify(answer) === JSON.stringify(q.correctAnswer);
          if (isCorrect) {
            // Updated logic: Only single/multiple choice go to LT (Theory)
            // Matching, Reorder, Drag & Drop, and Essay go to TH (Practical)
            if (q.section === 'MCQ' || (q.type === 'single_choice' || q.type === 'multiple_choice')) {
              scoreLTRaw += q.points;
            } else {
              scoreTHRaw += q.points;
            }
          }
        });
        const scoreLT = Math.round(scoreLTRaw);
        const scoreTH = Math.round(scoreTHRaw);

        const submittedAtDateOnly = format(sub.submittedAt instanceof Date ? sub.submittedAt : (sub.submittedAt as any).toDate(), "dd/MM/yyyy");

        const content = `
          <div style="padding: ${pdfMargin}px; font-family: 'Times New Roman', serif; color: #000; line-height: 1.4;">
            <table style="width: 100%; border-collapse: collapse; margin-bottom: 15px;">
              <tr>
                <td style="width: 45%; vertical-align: top; padding: 10px 12px;">
                  <p style="margin: 4px 0; font-size: ${pdfFontSizeBase}pt;">Trường: ${schoolName}</p>
                  <p style="margin: 4px 0; font-size: ${pdfFontSizeBase}pt;">Lớp: ${className}</p>
                  <p style="margin: 4px 0; font-size: ${pdfFontSizeBase}pt;">Họ và tên: ${studentName}</p>
                </td>
                <td style="width: 55%; vertical-align: top; padding: 10px 12px;">
                  <p style="margin: 4px 0; font-size: ${pdfFontSizeBase}pt;">Đề: ${examTitle}</p>
                  <p style="margin: 4px 0; font-size: ${pdfFontSizeBase}pt;">Môn: ${selectedExam.subject}</p>
                  <p style="margin: 4px 0; font-size: ${pdfFontSizeBase}pt;">Lớp: ${selectedExam.grade} &nbsp;&nbsp;&nbsp;&nbsp; Ngày kiểm tra: ${submittedAtDateOnly}</p>
                </td>
              </tr>
              <tr>
                <td style="width: 30%; padding: 0; vertical-align: top; border: 1.5px solid #000;">
                  <table style="width: 100%; border-collapse: collapse;">
                    <tr>
                      <td style="padding: 8px; text-align: center; font-weight: bold; font-size: ${pdfFontSizeBase}pt; border-bottom: 1.5px solid #000;">Điểm</td>
                    </tr>
                    <tr>
                      <td style="height: 110px; text-align: center; vertical-align: middle; font-size: 32pt; font-weight: bold; line-height: 110px; padding: 0;">${Math.round(sub.score) || (sub.score === 0 ? "0" : "&nbsp;")}</td>
                    </tr>
                  </table>
                </td>
                <td style="width: 70%; vertical-align: top; padding: 0; border: 1.5px solid #000; border-left: none;">
                  <table style="width: 100%; border-collapse: collapse; height: 100%;">
                    <tr>
                      <td style="padding: 8px; text-align: center; font-weight: bold; font-size: ${pdfFontSizeBase}pt; border-bottom: 1.5px solid #000;">Nhận xét của giáo viên</td>
                    </tr>
                    <tr>
                      <td style="height: 110px; padding: 10px; vertical-align: top; font-size: ${pdfFontSizeFeedback}pt;">${sub.feedback || "&nbsp;"}</td>
                    </tr>
                  </table>
                </td>
              </tr>
            </table>

            <div style="margin-top: 15px;">
              ${(() => {
                const mcqQuestions = selectedExam.questions.filter(q => q.section === 'MCQ' || (!q.section && (q.type === 'single_choice' || q.type === 'multiple_choice')));
                const essayQuestions = selectedExam.questions.filter(q => q.section === 'ESSAY' || (!q.section && q.type !== 'single_choice' && q.type !== 'multiple_choice'));
                
                let html = '';
                
                if (mcqQuestions.length > 0) {
                  html += `<p style="margin: 15px 0 10px 0; font-size: ${pdfFontSizeBase}pt; font-weight: bold; border-bottom: 1px solid #eee; padding-bottom: 5px;">I. TRẮC NGHIỆM</p>`;
                  html += mcqQuestions.map((q) => {
                    const idx = selectedExam.questions.findIndex(question => question.id === q.id);
                    const answer = sub.answers[q.id];
                    const manualGrade = sub.manualGrades?.[q.id];
                    const isCorrect = manualGrade !== undefined ? manualGrade === q.points : JSON.stringify(answer) === JSON.stringify(q.correctAnswer);
                    
                    const studentAnswerText = q.type === 'practice'
                      ? "Học sinh thực hành trực tiếp"
                      : (q.type === 'single_choice' || q.type === 'multiple_choice' 
                        ? (Array.isArray(answer) ? answer.map(i => q.options?.[i]).join(", ") : (q.options?.[answer as number] || "Chưa trả lời"))
                        : (answer as string || "Chưa trả lời"));

                    const correctAnswerText = q.type === 'single_choice' || q.type === 'multiple_choice' 
                      ? (Array.isArray(q.correctAnswer) ? (q.correctAnswer as number[]).map(i => q.options?.[i]).join(", ") : q.options?.[q.correctAnswer as number])
                      : (q.correctAnswer as string);

                    return `
                      <div style="margin-bottom: 12px; border: 1px solid #eee; padding: 8px; border-radius: 4px; background-color: ${isCorrect ? '#f0fdf4' : '#fef2f2'}; page-break-inside: avoid;">
                        <p style="margin: 0 0 6px 0; font-size: ${pdfFontSizeBase - 2}pt;"><strong>Câu ${idx + 1}:</strong> ${q.text} <span style="float: right; font-weight: bold; color: ${isCorrect ? '#16a34a' : '#dc2626'}">${isCorrect ? '[ ĐÚNG ]' : '[ SAI ]'}</span></p>
                        <div style="margin-left: 10px; font-size: ${pdfFontSizeBase - 4}pt;">
                          <p style="margin: 2px 0;"><strong>Học sinh trả lời:</strong> ${studentAnswerText}</p>
                          <p style="margin: 2px 0; color: #16a34a;"><strong>Đáp án đúng:</strong> ${correctAnswerText}</p>
                        </div>
                      </div>
                    `;
                  }).join("");
                }
                
                if (essayQuestions.length > 0) {
                  html += `<p style="margin: 20px 0 10px 0; font-size: ${pdfFontSizeBase}pt; font-weight: bold; border-bottom: 1px solid #eee; padding-bottom: 5px;">II. TỰ LUẬN</p>`;
                  html += essayQuestions.map((q) => {
                    const idx = selectedExam.questions.findIndex(question => question.id === q.id);
                    const answer = sub.answers[q.id];
                    const manualGrade = sub.manualGrades?.[q.id];
                    const isEssayOrPractice = q.type === 'essay' || q.type === 'practice';
                    const isCorrect = manualGrade !== undefined ? manualGrade === q.points : JSON.stringify(answer) === JSON.stringify(q.correctAnswer);
                    
                    const studentAnswerText = q.type === 'practice'
                      ? "Học sinh thực hành trực tiếp"
                      : (q.type === 'single_choice' || q.type === 'multiple_choice' 
                        ? (Array.isArray(answer) ? answer.map(i => q.options?.[i]).join(", ") : (q.options?.[answer as number] || "Chưa trả lời"))
                        : (answer as string || "Chưa trả lời"));

                    const statusLabel = isEssayOrPractice 
                      ? (manualGrade !== undefined ? `[ ĐIỂM: ${manualGrade} ]` : `[ CHƯA CHẤM ]`)
                      : (isCorrect ? '[ ĐÚNG ]' : '[ SAI ]');
                    
                    const statusColor = isEssayOrPractice ? '#64748b' : (isCorrect ? '#16a34a' : '#dc2626');
                    const bgColor = isEssayOrPractice ? '#f8fafc' : (isCorrect ? '#f0fdf4' : '#fef2f2');

                    return `
                      <div style="margin-bottom: 12px; border: 1px solid #eee; padding: 8px; border-radius: 4px; background-color: ${bgColor}; page-break-inside: avoid;">
                        <p style="margin: 0 0 6px 0; font-size: ${pdfFontSizeBase - 2}pt;"><strong>Câu ${idx + 1}:</strong> ${q.text} <span style="float: right; font-weight: bold; color: ${statusColor}">${statusLabel}</span></p>
                        <div style="margin-left: 10px; font-size: ${pdfFontSizeBase - 4}pt;">
                          <p style="margin: 2px 0;"><strong>Học sinh trả lời:</strong> ${studentAnswerText}</p>
                          ${!isEssayOrPractice ? `<p style="margin: 2px 0; color: #16a34a;"><strong>Đáp án đúng:</strong> ${q.correctAnswer}</p>` : ''}
                        </div>
                      </div>
                    `;
                  }).join("");
                }
                
                return html;
              })()}
            </div>
          </div>
        `;

        const element = document.createElement("div");
        element.innerHTML = content;
        
        const opt = {
          margin: [pdfMargin, pdfMargin, pdfMargin, pdfMargin] as [number, number, number, number],
          image: { type: 'jpeg' as const, quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, logging: false },
          jsPDF: { unit: 'mm' as const, format: 'a4' as const, orientation: 'portrait' as const },
          pagebreak: { mode: ['avoid-all', 'css', 'legacy'] }
        };

        const blob = await html2pdf().set(opt).from(element).output('blob');
        const fileName = `${studentName}_${className}.pdf`.replace(/\s+/g, '_');
        zip.file(fileName, blob);
      }

      const zipContent = await zip.generateAsync({ type: "blob" });
      const zipFileName = `BaiLam_${selectedExam.title}.zip`.replace(/\s+/g, '_');
      saveAs(zipContent, zipFileName);
    } catch (error) {
      console.error("Error creating ZIP:", error);
      alert("Có lỗi xảy ra khi tạo tệp ZIP.");
    } finally {
      setLoading(false);
    }
  };

  const exportSingleSubmissionToPDF = async () => {
    if (!selectedSubmission || !selectedExam) return;

    const studentName = selectedSubmission.studentName;
    const schoolName = selectedSubmission.schoolName || "...";
    const className = classes.find(c => c.id === selectedSubmission.classId)?.name || "...";
    const examTitle = selectedExam.title;
    
    // Calculate split scores
    let scoreLTRaw = 0;
    let scoreTHRaw = 0;
    selectedExam.questions.forEach(q => {
      const answer = selectedSubmission.answers[q.id];
      const manualGrade = selectedSubmission.manualGrades?.[q.id];
      const isCorrect = manualGrade !== undefined ? manualGrade === q.points : JSON.stringify(answer) === JSON.stringify(q.correctAnswer);
      if (isCorrect) {
        // Updated logic: Only single/multiple choice go to LT (Theory)
        // Matching, Reorder, Drag & Drop, and Essay go to TH (Practical)
        if (q.section === 'MCQ' || (q.type === 'single_choice' || q.type === 'multiple_choice')) {
          scoreLTRaw += q.points;
        } else {
          scoreTHRaw += q.points;
        }
      }
    });
    const scoreLT = Math.round(scoreLTRaw);
    const scoreTH = Math.round(scoreTHRaw);

    const totalPoints = parseFloat(selectedExam.questions.reduce((a, b) => a + b.points, 0).toFixed(2));
    const submittedAtDateOnly = format(selectedSubmission.submittedAt instanceof Date ? selectedSubmission.submittedAt : (selectedSubmission.submittedAt as any).toDate(), "dd/MM/yyyy");

    const content = `
      <div style="padding: ${pdfMargin}px; font-family: 'Times New Roman', serif; color: #000; line-height: 1.4;">
        <table style="width: 100%; border-collapse: collapse; margin-bottom: 15px;">
          <tr>
            <td style="width: 45%; vertical-align: top; padding: 10px 12px;">
              <p style="margin: 4px 0; font-size: ${pdfFontSizeBase}pt;">Trường: ${schoolName}</p>
              <p style="margin: 4px 0; font-size: ${pdfFontSizeBase}pt;">Lớp: ${className}</p>
              <p style="margin: 4px 0; font-size: ${pdfFontSizeBase}pt;">Họ và tên: ${studentName}</p>
            </td>
            <td style="width: 55%; vertical-align: top; padding: 10px 12px;">
              <p style="margin: 4px 0; font-size: ${pdfFontSizeBase}pt;">Đề: ${examTitle}</p>
              <p style="margin: 4px 0; font-size: ${pdfFontSizeBase}pt;">Môn: ${selectedExam.subject}</p>
              <p style="margin: 4px 0; font-size: ${pdfFontSizeBase}pt;">Lớp: ${selectedExam.grade} &nbsp;&nbsp;&nbsp;&nbsp; Ngày kiểm tra: ${submittedAtDateOnly}</p>
            </td>
          </tr>
          <tr>
            <td style="width: 30%; padding: 0; vertical-align: top; border: 1.5px solid #000;">
              <table style="width: 100%; border-collapse: collapse;">
                <tr>
                  <td style="padding: 8px; text-align: center; font-weight: bold; font-size: ${pdfFontSizeBase}pt; border-bottom: 1.5px solid #000;">Điểm</td>
                </tr>
                <tr>
                  <td style="height: 110px; text-align: center; vertical-align: middle; font-size: 32pt; font-weight: bold; line-height: 110px; padding: 0;">${Math.round(selectedSubmission.score) || (selectedSubmission.score === 0 ? "0" : "&nbsp;")}</td>
                </tr>
              </table>
            </td>
            <td style="width: 70%; vertical-align: top; padding: 0; border: 1.5px solid #000; border-left: none;">
              <table style="width: 100%; border-collapse: collapse; height: 100%;">
                <tr>
                  <td style="padding: 8px; text-align: center; font-weight: bold; font-size: ${pdfFontSizeBase}pt; border-bottom: 1.5px solid #000;">Nhận xét của giáo viên</td>
                </tr>
                <tr>
                  <td style="height: 110px; padding: 10px; vertical-align: top; font-size: ${pdfFontSizeFeedback}pt;">${selectedSubmission.feedback || "&nbsp;"}</td>
                </tr>
              </table>
            </td>
          </tr>
        </table>

        <div style="margin-top: 15px;">
          ${(() => {
            const mcqQuestions = selectedExam.questions.filter(q => q.section === 'MCQ' || (!q.section && (q.type === 'single_choice' || q.type === 'multiple_choice')));
            const essayQuestions = selectedExam.questions.filter(q => q.section === 'ESSAY' || (!q.section && q.type !== 'single_choice' && q.type !== 'multiple_choice'));
            
            let html = '';
            
            if (mcqQuestions.length > 0) {
              html += `<p style="margin: 15px 0 10px 0; font-size: ${pdfFontSizeBase}pt; font-weight: bold; border-bottom: 1px solid #eee; padding-bottom: 5px;">I. TRẮC NGHIỆM</p>`;
              html += mcqQuestions.map((q) => {
                const idx = selectedExam.questions.findIndex(question => question.id === q.id);
                const answer = selectedSubmission.answers[q.id];
                const manualGrade = selectedSubmission.manualGrades?.[q.id];
                const isCorrect = manualGrade !== undefined ? manualGrade === q.points : JSON.stringify(answer) === JSON.stringify(q.correctAnswer);
                
                const studentAnswerText = q.type === 'practice'
                  ? "Học sinh thực hành trực tiếp"
                  : (q.type === 'single_choice' || q.type === 'multiple_choice' 
                    ? (Array.isArray(answer) ? answer.map(i => q.options?.[i]).join(", ") : (q.options?.[answer as number] || "Chưa trả lời"))
                    : (answer as string || "Chưa trả lời"));

                const correctAnswerText = q.type === 'single_choice' || q.type === 'multiple_choice' 
                  ? (Array.isArray(q.correctAnswer) ? (q.correctAnswer as number[]).map(i => q.options?.[i]).join(", ") : q.options?.[q.correctAnswer as number])
                  : (q.correctAnswer as string);

                return `
                  <div style="margin-bottom: 12px; border: 1px solid #eee; padding: 8px; border-radius: 4px; background-color: ${isCorrect ? '#f0fdf4' : '#fef2f2'}; page-break-inside: avoid;">
                    <p style="margin: 0 0 6px 0; font-size: ${pdfFontSizeBase - 2}pt;"><strong>Câu ${idx + 1}:</strong> ${q.text} <span style="float: right; font-weight: bold; color: ${isCorrect ? '#16a34a' : '#dc2626'}">${isCorrect ? '[ ĐÚNG ]' : '[ SAI ]'}</span></p>
                    <div style="margin-left: 10px; font-size: ${pdfFontSizeBase - 4}pt;">
                      <p style="margin: 2px 0;"><strong>Học sinh trả lời:</strong> ${studentAnswerText}</p>
                      <p style="margin: 2px 0; color: #16a34a;"><strong>Đáp án đúng:</strong> ${correctAnswerText}</p>
                    </div>
                  </div>
                `;
              }).join("");
            }
            
            if (essayQuestions.length > 0) {
              html += `<p style="margin: 20px 0 10px 0; font-size: 12pt; font-weight: bold; border-bottom: 1px solid #eee; padding-bottom: 5px;">II. TỰ LUẬN</p>`;
              html += essayQuestions.map((q) => {
                const idx = selectedExam.questions.findIndex(question => question.id === q.id);
                const answer = selectedSubmission.answers[q.id];
                const manualGrade = selectedSubmission.manualGrades?.[q.id];
                const isEssayOrPractice = q.type === 'essay' || q.type === 'practice';
                const isCorrect = manualGrade !== undefined ? manualGrade === q.points : JSON.stringify(answer) === JSON.stringify(q.correctAnswer);
                
                const studentAnswerText = q.type === 'practice'
                  ? "Học sinh thực hành trực tiếp"
                  : (q.type === 'single_choice' || q.type === 'multiple_choice' 
                    ? (Array.isArray(answer) ? answer.map(i => q.options?.[i]).join(", ") : (q.options?.[answer as number] || "Chưa trả lời"))
                    : (answer as string || "Chưa trả lời"));

                const statusLabel = isEssayOrPractice 
                  ? (manualGrade !== undefined ? `[ ĐIỂM: ${manualGrade} ]` : `[ CHƯA CHẤM ]`)
                  : (isCorrect ? '[ ĐÚNG ]' : '[ SAI ]');
                
                const statusColor = isEssayOrPractice ? '#64748b' : (isCorrect ? '#16a34a' : '#dc2626');
                const bgColor = isEssayOrPractice ? '#f8fafc' : (isCorrect ? '#f0fdf4' : '#fef2f2');

                return `
                  <div style="margin-bottom: 12px; border: 1px solid #eee; padding: 8px; border-radius: 4px; background-color: ${bgColor}; page-break-inside: avoid;">
                    <p style="margin: 0 0 6px 0; font-size: ${pdfFontSizeBase - 2}pt;"><strong>Câu ${idx + 1}:</strong> ${q.text} <span style="float: right; font-weight: bold; color: ${statusColor}">${statusLabel}</span></p>
                    <div style="margin-left: 10px; font-size: ${pdfFontSizeBase - 4}pt;">
                      <p style="margin: 2px 0;"><strong>Học sinh trả lời:</strong> ${studentAnswerText}</p>
                      ${!isEssayOrPractice ? `<p style="margin: 2px 0; color: #16a34a;"><strong>Đáp án đúng:</strong> ${q.correctAnswer}</p>` : ''}
                    </div>
                  </div>
                `;
              }).join("");
            }
            
            return html;
          })()}
        </div>
      </div>
    `;

    const element = document.createElement("div");
    element.innerHTML = content;
    
    const opt = {
      margin: [pdfMargin, pdfMargin, pdfMargin, pdfMargin] as [number, number, number, number],
      filename: `Bai_lam_${studentName}_${examTitle}.pdf`.replace(/\s+/g, '_'),
      image: { type: 'jpeg' as const, quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, logging: false },
      jsPDF: { unit: 'mm' as const, format: 'a4' as const, orientation: 'portrait' as const },
      pagebreak: { mode: ['avoid-all', 'css', 'legacy'] }
    };

    html2pdf().set(opt).from(element).save();
  };

  const exportToDocx = async () => {
    if (!selectedExam) return;
    
    const selectedClassName = selectedClassId === "all" 
      ? "Tất cả các lớp" 
      : (classes.find(c => c.id === selectedClassId)?.name || "Lớp đã xóa");

    const tableHeader = new TableRow({
      children: [
        new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: "STT", bold: true })] })] }),
        new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: "Trường", bold: true })] })] }),
        new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: "Học sinh", bold: true })] })] }),
        new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: "Lớp", bold: true })] })] }),
        new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: "Điểm", bold: true })] })] }),
        new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: "Thời gian", bold: true })] })] }),
      ],
    });

    const tableRows = sortedDisplaySubmissions.map((sub, index) => {
      const cls = classes.find(c => c.id === sub.classId);
      const className = cls ? cls.name : "N/A";
      return new TableRow({
        children: [
          new TableCell({ children: [new Paragraph({ text: (index + 1).toString() })] }),
          new TableCell({ children: [new Paragraph({ text: sub.schoolName || "N/A" })] }),
          new TableCell({ children: [new Paragraph({ text: sub.studentName })] }),
          new TableCell({ children: [new Paragraph({ text: className })] }),
          new TableCell({ children: [new Paragraph({ text: Math.round(sub.score).toString() })] }),
          new TableCell({ children: [new Paragraph({ text: format(sub.submittedAt instanceof Date ? sub.submittedAt : (sub.submittedAt as any).toDate(), "dd/MM HH:mm") })] }),
        ],
      });
    });

    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({
              text: `BÁO CÁO KẾT QUẢ: ${selectedExam.title.toUpperCase()}`,
              heading: HeadingLevel.HEADING_1,
              alignment: AlignmentType.CENTER,
            }),
            new Paragraph({ text: "" }),
            new Paragraph({
              children: [
                new TextRun({ text: `Môn: ${selectedExam.subject} - Khối: ${selectedExam.grade}`, bold: true }),
              ],
            }),
            new Paragraph({ text: `Phạm vi: ${selectedClassName}` }),
            new Paragraph({ text: `Điểm trung bình: ${averageScore}` }),
            new Paragraph({ text: `Ngày xuất: ${format(new Date(), "dd/MM/yyyy")}` }),
            new Paragraph({ text: "" }),
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: [tableHeader, ...tableRows],
            }),
          ],
        },
      ],
    });

    const blob = await Packer.toBlob(doc);
    const fileName = `Bao_cao_${selectedExam.title}_${selectedClassName}.docx`.replace(/\s+/g, '_');
    saveAs(blob, fileName);
  };

  const exportAllDetailedDocx = async () => {
    if (!selectedExam || sortedDisplaySubmissions.length === 0) return;
    
    const totalPoints = parseFloat(selectedExam.questions.reduce((a, b) => a + b.points, 0).toFixed(2));
    
    const docChildren: any[] = [];

    sortedDisplaySubmissions.forEach((sub, index) => {
      const studentName = sub.studentName;
      const schoolName = sub.schoolName || "N/A";
      const className = classes.find(c => c.id === sub.classId)?.name || "N/A";
      const examTitle = selectedExam.title;
      const score = Math.round(sub.score);
      const submittedAt = format(sub.submittedAt instanceof Date ? sub.submittedAt : (sub.submittedAt as any).toDate(), "dd/MM/yyyy HH:mm");

      docChildren.push(
        new Paragraph({
          children: [new TextRun({ text: "CHI TIẾT BÀI LÀM", bold: true })],
          heading: HeadingLevel.HEADING_1,
          alignment: AlignmentType.CENTER,
        }),
        new Paragraph({ text: "" }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          borders: {
            top: { style: BorderStyle.NONE },
            bottom: { style: BorderStyle.NONE },
            left: { style: BorderStyle.NONE },
            right: { style: BorderStyle.NONE },
            insideHorizontal: { style: BorderStyle.NONE },
            insideVertical: { style: BorderStyle.NONE },
          },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 45, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({ children: [new TextRun({ text: `Trường: ${schoolName}`, bold: true })] }),
                    new Paragraph({ children: [new TextRun({ text: `Học sinh: ${studentName}`, bold: true })] }),
                    new Paragraph({ children: [new TextRun({ text: `Lớp: ${className}`, bold: true })] }),
                  ],
                }),
                new TableCell({
                  width: { size: 55, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({ children: [new TextRun({ text: `Đề thi: ${examTitle}`, bold: true })] }),
                    new Paragraph({ children: [new TextRun({ text: `Môn: ${selectedExam.subject}`, bold: true })] }),
                    new Paragraph({ 
                      children: [
                        new TextRun({ text: `Lớp: ${selectedExam.grade}`, bold: true }),
                        new TextRun({ text: `    Ngày nộp: ${submittedAt}`, bold: true })
                      ] 
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ text: "" }),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 30, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({ children: [new TextRun({ text: "Điểm", bold: true })], alignment: AlignmentType.CENTER }),
                  ],
                }),
                new TableCell({
                  width: { size: 70, type: WidthType.PERCENTAGE },
                  children: [
                    new Paragraph({ children: [new TextRun({ text: "Nhận xét của giáo viên", bold: true })], alignment: AlignmentType.CENTER }),
                  ],
                }),
              ],
            }),
            new TableRow({
              children: [
                new TableCell({
                  width: { size: 30, type: WidthType.PERCENTAGE },
                  verticalAlign: VerticalAlign.CENTER,
                  children: [
                    new Paragraph({ children: [new TextRun({ text: score.toString(), bold: true, size: 64 })], alignment: AlignmentType.CENTER }),
                  ],
                }),
                new TableCell({
                  children: [
                    new Paragraph({ text: selectedSubmission.feedback || "" }),
                  ],
                }),
              ],
            }),
          ],
        }),
        new Paragraph({ text: "" }),
      );

      const tableRows: TableRow[] = [
        new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: "Câu hỏi", bold: true })] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: "Kết quả", bold: true })] })] }),
          ],
        }),
      ];

      selectedExam.questions.forEach((q, idx) => {
        const answer = sub.answers[q.id];
        const manualGrade = sub.manualGrades?.[q.id];
        const isCorrect = manualGrade !== undefined ? manualGrade === q.points : JSON.stringify(answer) === JSON.stringify(q.correctAnswer);
        
        const studentAnswerText = q.type === 'practice'
          ? "Học sinh thực hành trực tiếp"
          : (q.type === 'single_choice' || q.type === 'multiple_choice' 
            ? (Array.isArray(answer) ? answer.map(i => q.options?.[i]).join(", ") : (q.options?.[answer as number] || "Chưa trả lời"))
            : (answer as string || "Chưa trả lời"));

        const correctAnswerText = q.type === 'single_choice' || q.type === 'multiple_choice' 
          ? (Array.isArray(q.correctAnswer) ? (q.correctAnswer as number[]).map(i => q.options?.[i]).join(", ") : q.options?.[q.correctAnswer as number])
          : (q.correctAnswer as string);

        tableRows.push(new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: `Câu ${idx + 1}: ${q.text}`, bold: true })] })] }),
            new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: isCorrect ? "ĐÚNG" : "SAI", bold: true })] })] }),
          ],
        }));

        if ((q.type === 'single_choice' || q.type === 'multiple_choice') && q.options) {
          q.options.forEach((opt, optIdx) => {
            const isSelected = Array.isArray(answer) 
              ? (answer as number[]).includes(optIdx)
              : answer === optIdx;
            
            tableRows.push(new TableRow({
              children: [
                new TableCell({ 
                  children: [new Paragraph({ text: `   ${String.fromCharCode(65 + optIdx)}. ${opt}${isSelected ? ' (Đã chọn)' : ''}` })],
                  columnSpan: 2
                }),
              ],
            }));
          });
        }

        tableRows.push(new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ text: `Kết quả học sinh: ${studentAnswerText}` })] }),
            new TableCell({ children: [new Paragraph({ text: `Đáp án đúng: ${correctAnswerText}` })] }),
          ],
        }));
        
        // Spacer row
        tableRows.push(new TableRow({
          children: [
            new TableCell({ children: [new Paragraph({ text: "" })], columnSpan: 2 }),
          ],
        }));
      });

      docChildren.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: tableRows,
        }),
        new Paragraph({ text: "", pageBreakBefore: true })
      );
    });

    const doc = new Document({
      sections: [{ children: docChildren }],
    });

    const blob = await Packer.toBlob(doc);
    const selectedClassName = selectedClassId === "all" ? "TatCaLop" : (classes.find(c => c.id === selectedClassId)?.name || "LopDaXoa");
    const fileName = `TatCa_BaiLam_${selectedExam.title}_${selectedClassName}.docx`.replace(/\s+/g, '_');
    saveAs(blob, fileName);
  };

  const exportToExcel = () => {
    if (!selectedExam) return;

    const selectedClassName = selectedClassId === "all" 
      ? "Tất cả các lớp" 
      : (classes.find(c => c.id === selectedClassId)?.name || "Lớp đã xóa");

    const data = sortedDisplaySubmissions.map((sub, index) => ({
      "STT": index + 1,
      "Trường": sub.schoolName || "N/A",
      "Học sinh": sub.studentName,
      "Lớp": classes.find(c => c.id === sub.classId)?.name || "N/A",
      "Điểm số": Math.round(sub.score),
      "Tổng điểm": parseFloat(selectedExam.questions.reduce((a, b) => a + b.points, 0).toFixed(2)),
      "Thời gian nộp": format(sub.submittedAt instanceof Date ? sub.submittedAt : (sub.submittedAt as any).toDate(), "dd/MM/yyyy HH:mm")
    }));

    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Kết quả");
    
    // Set column widths
    const wscols = [
      { wch: 5 },  // STT
      { wch: 30 }, // Trường
      { wch: 25 }, // Học sinh
      { wch: 15 }, // Lớp
      { wch: 10 }, // Điểm số
      { wch: 10 }, // Tổng điểm
      { wch: 20 }  // Thời gian nộp
    ];
    worksheet['!cols'] = wscols;

    const excelBuffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([excelBuffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;charset=UTF-8' });
    
    const fileName = `Bao_cao_${selectedExam.title}_${selectedClassName}.xlsx`.replace(/\s+/g, '_');
    saveAs(blob, fileName);
  };

  const exportSingleSubmissionToDocx = async () => {
    if (!selectedSubmission || !selectedExam) return;

    const studentName = selectedSubmission.studentName;
    const schoolName = selectedSubmission.schoolName || "N/A";
    const className = classes.find(c => c.id === selectedSubmission.classId)?.name || "N/A";
    const examTitle = selectedExam.title;
    const score = Math.round(selectedSubmission.score);
    const totalPoints = parseFloat(selectedExam.questions.reduce((a, b) => a + b.points, 0).toFixed(2));
    const submittedAt = format(selectedSubmission.submittedAt instanceof Date ? selectedSubmission.submittedAt : (selectedSubmission.submittedAt as any).toDate(), "dd/MM/yyyy HH:mm");

    const tableRows: TableRow[] = [
      new TableRow({
        children: [
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: "Câu hỏi", bold: true })] })] }),
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: "Kết quả", bold: true })] })] }),
        ],
      }),
    ];

    selectedExam.questions.forEach((q, idx) => {
      const answer = selectedSubmission.answers[q.id];
      const manualGrade = selectedSubmission.manualGrades?.[q.id];
      const isEssayOrPractice = q.type === 'essay' || q.type === 'practice';
      const isCorrect = manualGrade !== undefined ? manualGrade === q.points : JSON.stringify(answer) === JSON.stringify(q.correctAnswer);
      
      const statusText = isEssayOrPractice 
        ? (manualGrade !== undefined ? `Đã chấm: ${manualGrade}` : `Chưa chấm`)
        : (isCorrect ? "ĐÚNG" : "SAI");

      const studentAnswerText = q.type === 'practice'
        ? "Học sinh thực hành trực tiếp"
        : (q.type === 'single_choice' || q.type === 'multiple_choice' 
          ? (Array.isArray(answer) ? answer.map(i => q.options?.[i]).join(", ") : (q.options?.[answer as number] || "Chưa trả lời"))
          : (answer as string || "Chưa trả lời"));

      tableRows.push(new TableRow({
        children: [
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: `Câu ${idx + 1}: ${q.text}`, bold: true })] })] }),
          new TableCell({ children: [new Paragraph({ children: [new TextRun({ text: statusText, bold: true })] })] }),
        ],
      }));

      if ((q.type === 'single_choice' || q.type === 'multiple_choice') && q.options) {
        q.options.forEach((opt, optIdx) => {
          const isSelected = Array.isArray(answer) 
            ? (answer as number[]).includes(optIdx)
            : answer === optIdx;
          
          tableRows.push(new TableRow({
            children: [
              new TableCell({ 
                children: [new Paragraph({ text: `   ${String.fromCharCode(65 + optIdx)}. ${opt}${isSelected ? ' (Đã chọn)' : ''}` })],
                columnSpan: 2
              }),
            ],
          }));
        });
      }

      const correctAnswerText = q.type === 'single_choice' || q.type === 'multiple_choice' 
        ? (Array.isArray(q.correctAnswer) ? (q.correctAnswer as number[]).map(i => q.options?.[i]).join(", ") : q.options?.[q.correctAnswer as number])
        : (q.correctAnswer as string);

      tableRows.push(new TableRow({
        children: [
          new TableCell({ children: [new Paragraph({ text: `Kết quả học sinh: ${studentAnswerText}` })] }),
          new TableCell({ children: [new Paragraph({ text: !isEssayOrPractice ? `Đáp án đúng: ${correctAnswerText}` : '' })] }),
        ],
      }));
      
      // Spacer row
      tableRows.push(new TableRow({
        children: [
          new TableCell({ children: [new Paragraph({ text: "" })], columnSpan: 2 }),
        ],
      }));
    });

    const doc = new Document({
      sections: [
        {
          children: [
            new Paragraph({
              text: "CHI TIẾT BÀI LÀM",
              heading: HeadingLevel.HEADING_1,
              alignment: AlignmentType.CENTER,
            }),
            new Paragraph({ text: "" }),
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              borders: {
                top: { style: BorderStyle.NONE },
                bottom: { style: BorderStyle.NONE },
                left: { style: BorderStyle.NONE },
                right: { style: BorderStyle.NONE },
                insideHorizontal: { style: BorderStyle.NONE },
                insideVertical: { style: BorderStyle.NONE },
              },
              rows: [
                new TableRow({
                  children: [
                    new TableCell({
                      width: { size: 45, type: WidthType.PERCENTAGE },
                      children: [
                        new Paragraph({ children: [new TextRun({ text: `Trường: ${schoolName}`, bold: true })] }),
                        new Paragraph({ children: [new TextRun({ text: `Học sinh: ${studentName}`, bold: true })] }),
                        new Paragraph({ children: [new TextRun({ text: `Lớp: ${className}`, bold: true })] }),
                      ],
                    }),
                    new TableCell({
                      width: { size: 55, type: WidthType.PERCENTAGE },
                      children: [
                        new Paragraph({ children: [new TextRun({ text: `Đề thi: ${examTitle}`, bold: true })] }),
                        new Paragraph({ children: [new TextRun({ text: `Môn: ${selectedExam.subject}`, bold: true })] }),
                        new Paragraph({ 
                          children: [
                            new TextRun({ text: `Lớp: ${selectedExam.grade}`, bold: true }),
                            new TextRun({ text: `    Ngày nộp: ${submittedAt}`, bold: true })
                          ] 
                        }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
            new Paragraph({ text: "" }),
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: [
                new TableRow({
                  children: [
                    new TableCell({
                      width: { size: 30, type: WidthType.PERCENTAGE },
                      children: [
                        new Paragraph({ children: [new TextRun({ text: "Điểm", bold: true })], alignment: AlignmentType.CENTER }),
                      ],
                    }),
                    new TableCell({
                      width: { size: 70, type: WidthType.PERCENTAGE },
                      children: [
                        new Paragraph({ children: [new TextRun({ text: "Nhận xét của giáo viên", bold: true })], alignment: AlignmentType.CENTER }),
                      ],
                    }),
                  ],
                }),
                new TableRow({
                  children: [
                    new TableCell({
                      width: { size: 30, type: WidthType.PERCENTAGE },
                      verticalAlign: VerticalAlign.CENTER,
                      children: [
                        new Paragraph({ children: [new TextRun({ text: score.toString(), bold: true, size: 64 })], alignment: AlignmentType.CENTER }),
                      ],
                    }),
                    new TableCell({
                      children: [
                        new Paragraph({ text: selectedSubmission.feedback || "" }),
                      ],
                    }),
                  ],
                }),
              ],
            }),
            new Paragraph({ text: "" }),
            new Table({
              width: { size: 100, type: WidthType.PERCENTAGE },
              rows: tableRows,
            }),
          ],
        },
      ],
    });

    const blob = await Packer.toBlob(doc);
    const fileName = `Bai_lam_${studentName}_${examTitle}.docx`.replace(/\s+/g, '_');
    saveAs(blob, fileName);
  };

  const handleDeleteExam = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!confirm("Bạn có chắc chắn muốn xóa đề thi này? Hành động này sẽ xóa vĩnh viễn đề thi và tất cả kết quả bài làm liên quan.")) return;
    try {
      await deleteDoc(doc(db, "exams", id));
      setExams(prev => prev.filter(e => e.id !== id));
      if (selectedExamId === id) {
        setSelectedExamId("");
        setSubmissions([]);
      }
      alert("Đã xóa đề thi thành công.");
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `exams/${id}`);
    }
  };

  const handleDeleteSubmission = async (submissionId: string, studentName: string) => {
    if (!window.confirm(`Bạn có chắc chắn muốn xóa kết quả bài làm của học sinh "${studentName}"? Hành động này không thể hoàn tác.`)) {
      return;
    }

    try {
      await deleteDoc(doc(db, "submissions", submissionId));
      setSubmissions(prev => prev.filter(s => s.id !== submissionId));
      alert("Đã xóa kết quả bài làm thành công.");
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `submissions/${submissionId}`);
    }
  };

  const handleDeleteAllSubmissions = async () => {
    if (sortedDisplaySubmissions.length === 0) return;
    
    const confirmMessage = selectedClassId === "all" 
      ? `Bạn có chắc chắn muốn xóa TẤT CẢ ${sortedDisplaySubmissions.length} kết quả bài làm của đề thi này? Hành động này không thể hoàn tác.`
      : `Bạn có chắc chắn muốn xóa tất cả kết quả bài làm của lớp đang chọn? Hành động này không thể hoàn tác.`;

    if (!window.confirm(confirmMessage)) {
      return;
    }

    setIsSaving(true);
    try {
      const deletePromises = sortedDisplaySubmissions.map(sub => 
        deleteDoc(doc(db, "submissions", sub.id))
      );
      await Promise.all(deletePromises);
      
      const deletedIds = new Set(sortedDisplaySubmissions.map(s => s.id));
      setSubmissions(prev => prev.filter(s => !deletedIds.has(s.id)));
      alert("Đã xóa tất cả kết quả bài làm thành công.");
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, "submissions/multiple");
    } finally {
      setIsSaving(false);
    }
  };

  const handleUpdateSubmission = async () => {
    if (!selectedSubmission || !selectedExam) return;
    
    setIsSaving(true);
    try {
      // Recalculate score based on adjusted answers
      let rawScore = 0;
      selectedExam.questions.forEach(q => {
        const studentAnswer = editingAnswers[q.id];
        
        // Use manual grade if it exists for this question
        if (editingManualGrades[q.id] !== undefined) {
          rawScore += editingManualGrades[q.id];
          return;
        }

        if (q.type === 'single_choice' || q.type === 'multiple_choice') {
          if (JSON.stringify(studentAnswer) === JSON.stringify(q.correctAnswer)) {
            rawScore += q.points;
          }
        } else if (q.type === 'matching') {
          let allCorrect = true;
          q.options?.forEach((opt, idx) => {
            if (studentAnswer?.[opt] !== q.matchingOptions?.[idx]) {
              allCorrect = false;
            }
          });
          if (allCorrect && Object.keys(studentAnswer || {}).length === (q.options?.length || 0)) {
            rawScore += q.points;
          }
        } else if (q.type === 'reorder') {
          if (JSON.stringify(studentAnswer) === JSON.stringify(q.options)) {
            rawScore += q.points;
          }
        } else if (q.type === 'drag_and_drop') {
          let allCorrect = true;
          Object.keys(q.correctAnswer || {}).forEach((key) => {
            if (String(studentAnswer?.[key]).trim().toLowerCase() !== String(q.correctAnswer[key]).trim().toLowerCase()) {
              allCorrect = false;
            }
          });
          if (allCorrect) rawScore += q.points;
        } else if (q.type === 'essay') {
          // For essay, we might want to check if the teacher marked it as correct
          // Since there's no "correctness" flag for essay yet, we'll assume exact match or teacher manually adjusted answer to match correctAnswer if they want to give points
          if (String(studentAnswer).trim().toLowerCase() === String(q.correctAnswer).trim().toLowerCase()) {
            rawScore += q.points;
          }
        }
      });

      // Normalize score to 10 if total points != 10
      const totalPoints = selectedExam.questions.reduce((a, b) => a + b.points, 0);
      let normalizedScore = rawScore;
      if (totalPoints > 0 && totalPoints !== 10) {
        normalizedScore = (rawScore / totalPoints) * 10;
      }
      
      normalizedScore = Math.round(normalizedScore);

      const submissionRef = doc(db, "submissions", selectedSubmission.id);
      await updateDoc(submissionRef, {
        answers: editingAnswers,
        manualGrades: editingManualGrades,
        score: normalizedScore,
        feedback: editingFeedback,
        updatedAt: new Date()
      });

      // Update local state
      const updatedSubmission = {
        ...selectedSubmission,
        answers: editingAnswers,
        manualGrades: editingManualGrades,
        score: normalizedScore,
        feedback: editingFeedback
      };
      
      setSubmissions(prev => prev.map(s => s.id === selectedSubmission.id ? updatedSubmission : s));
      setSelectedSubmission(updatedSubmission);
      setIsEditing(false);
      alert("Đã cập nhật bài làm và tính lại điểm thành công.");
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `submissions/${selectedSubmission.id}`);
    } finally {
      setIsSaving(false);
    }
  };

  const startEditing = () => {
    if (!selectedSubmission) return;
    setEditingAnswers(selectedSubmission.answers);
    setEditingManualGrades(selectedSubmission.manualGrades || {});
    setEditingFeedback(selectedSubmission.feedback || "");
    setIsEditing(true);
  };

  const generateAutoFeedback = () => {
    if (!selectedSubmission) return;
    const score = Number(selectedSubmission.score);
    
    if (commentTemplates.length === 0) {
      alert("Chưa có mẫu nhận xét nào được nạp. Vui lòng nạp dữ liệu mẫu nhận xét ở mục Quản lý mẫu nhận xét.");
      return;
    }

    // Find the template where score is between minScore and maxScore (inclusive)
    const template = commentTemplates.find(t => score >= t.minScore && score <= t.maxScore);
    
    if (template) {
      setEditingFeedback(template.text);
    } else {
      alert(`Không tìm thấy mẫu nhận xét phù hợp với mức điểm ${score}. Vui lòng kiểm tra lại khung điểm trong các mẫu nhận xét.`);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-700">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
        <div className="flex flex-col">
          <h2 className="text-2xl font-serif text-[#2A2D24] italic">Báo cáo & Kết quả</h2>
          {currentYear && (
            <p className="text-blue-600 text-[10px] font-black uppercase tracking-widest mt-1">Năm học: {currentYear.name}</p>
          )}
        </div>
        
        <div className="flex flex-wrap items-center gap-2 bg-gradient-to-r from-slate-50 to-white p-1.5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-2 px-2.5 border-r border-slate-200">
            <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">Khối:</span>
            <select 
              value={filterGrade}
              onChange={(e) => setFilterGrade(e.target.value)}
              className="text-xs font-bold text-blue-600 bg-transparent outline-none cursor-pointer"
            >
              <option value="all">Tất cả</option>
              {grades.map(g => <option key={g} value={g}>{g}</option>)}
            </select>
          </div>
          <div className="flex items-center gap-2 px-2.5">
            <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">Môn:</span>
            <select 
              value={filterSubject}
              onChange={(e) => setFilterSubject(e.target.value)}
              className="text-xs font-bold text-indigo-600 bg-transparent outline-none cursor-pointer"
            >
              <option value="all">Tất cả</option>
              {subjects.map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        {/* Exams List Sidebar */}
        <div className="lg:col-span-1 space-y-3">
          <h3 className="text-[9px] font-black uppercase tracking-widest text-slate-400 px-2 flex items-center justify-between">
            Bài thi 
            <span className="bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">{filteredExams.length}</span>
          </h3>
          <div className="space-y-2 max-h-[calc(100vh-280px)] overflow-y-auto pr-2 custom-scrollbar">
            {filteredExams.length === 0 ? (
              <p className="text-xs text-slate-400 italic p-3 text-center bg-white rounded-xl border border-dashed border-slate-200">Không tìm thấy</p>
            ) : (
              filteredExams.map((exam) => (
                <div
                  key={exam.id}
                  onClick={() => fetchSubmissions(exam.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      fetchSubmissions(exam.id);
                    }
                  }}
                  className={cn(
                    "w-full text-left p-4 rounded-2xl border transition-all relative overflow-hidden group flex justify-between items-center cursor-pointer",
                    selectedExamId === exam.id 
                      ? "bg-slate-900 border-slate-900 text-white shadow-lg" 
                      : "bg-white border-slate-200 text-slate-700 hover:border-blue-400"
                  )}
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-bold text-sm truncate mb-1">{exam.title}</div>
                    <div className="flex items-center gap-2">
                      <span className={cn(
                        "text-[8px] px-1.5 py-0.5 rounded-full font-bold uppercase tracking-wider", 
                        selectedExamId === exam.id ? "bg-white/20 text-white" : "bg-blue-50 text-blue-600"
                      )}>
                        {exam.grade}
                      </span>
                      <span className={cn(
                        "text-[8px] font-bold uppercase tracking-widest", 
                        selectedExamId === exam.id ? "text-slate-400" : "text-slate-400"
                      )}>
                        {exam.subject}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={(e) => handleDeleteExam(e, exam.id)}
                    className={cn(
                      "p-2 rounded-lg transition-all opacity-0 group-hover:opacity-100 shrink-0",
                      selectedExamId === exam.id 
                        ? "text-white/40 hover:text-white hover:bg-white/10" 
                        : "text-slate-300 hover:text-red-500 hover:bg-red-50"
                    )}
                    title="Xóa đề thi"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Results Main Area */}
        <div className="lg:col-span-3">
          {/* Comment Templates Section */}
      <CommentTemplateManager />

      {/* PDF Configuration Settings */}
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden mb-6">
        <button
          onClick={() => setShowPdfSettings(!showPdfSettings)}
          className="w-full px-6 py-4 flex items-center justify-between hover:bg-slate-50 transition-colors"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-full bg-indigo-100 flex items-center justify-center text-indigo-600">
              <FileText size={20} />
            </div>
            <div className="text-left">
              <h3 className="font-semibold text-slate-900">Cấu hình xuất file PDF</h3>
              <p className="text-xs text-slate-500">Tùy chỉnh lề trang và kích thước phông chữ cho bản in</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest bg-slate-100 px-2 py-1 rounded">
              Lề: {pdfMargin}mm | Font: {pdfFontSizeBase}pt
            </span>
            {showPdfSettings ? <ChevronUp className="text-slate-400" /> : <ChevronDown className="text-slate-400" />}
          </div>
        </button>

        <AnimatePresence>
          {showPdfSettings && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.3 }}
              className="border-t border-slate-100"
            >
              <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-8 bg-slate-50/50">
                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Lề trang (mm)</label>
                    <span className="text-sm font-bold text-indigo-600">{pdfMargin}mm</span>
                  </div>
                  <input
                    type="range"
                    min="0"
                    max="50"
                    step="1"
                    value={pdfMargin}
                    onChange={(e) => setPdfMargin(Number(e.target.value))}
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 font-medium">
                    <span>0mm</span>
                    <span>25mm</span>
                    <span>50mm</span>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Font chữ chung (pt)</label>
                    <span className="text-sm font-bold text-indigo-600">{pdfFontSizeBase}pt</span>
                  </div>
                  <input
                    type="range"
                    min="8"
                    max="24"
                    step="1"
                    value={pdfFontSizeBase}
                    onChange={(e) => setPdfFontSizeBase(Number(e.target.value))}
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 font-medium">
                    <span>8pt</span>
                    <span>16pt</span>
                    <span>24pt</span>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex justify-between items-center">
                    <label className="text-xs font-bold text-slate-500 uppercase tracking-wider">Font nhận xét (pt)</label>
                    <span className="text-sm font-bold text-indigo-600">{pdfFontSizeFeedback}pt</span>
                  </div>
                  <input
                    type="range"
                    min="8"
                    max="20"
                    step="1"
                    value={pdfFontSizeFeedback}
                    onChange={(e) => setPdfFontSizeFeedback(Number(e.target.value))}
                    className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                  />
                  <div className="flex justify-between text-[10px] text-slate-400 font-medium">
                    <span>8pt</span>
                    <span>14pt</span>
                    <span>20pt</span>
                  </div>
                </div>
              </div>
              
              <div className="px-6 py-4 bg-indigo-50/50 border-t border-indigo-100 flex items-center gap-2">
                <Sparkles size={14} className="text-indigo-400" />
                <p className="text-[10px] text-indigo-600 font-medium">
                  <strong>Mẹo:</strong> Giảm kích thước phông chữ và lề trang nếu Thầy/Cô muốn bài thi hiển thị nhiều nội dung hơn trên một trang giấy.
                </p>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Main Stats Header */}
      {!selectedExamId ? (
            <div className="bg-white border border-[#E5E0D5] rounded-[32px] p-12 text-center flex flex-col items-center justify-center space-y-4 shadow-sm h-full">
              <div className="p-4 bg-[#F7F4EF] rounded-full text-[#9A9A8C]">
                <BarChart3 size={48} />
              </div>
              <div>
                <p className="text-xl font-serif text-[#2A2D24] mb-1 italic">Chưa chọn bài thi</p>
                <p className="text-[#6B6B5E] text-sm">Chọn bài thi bên trái để xem kết quả.</p>
              </div>
            </div>
          ) : (
            <div className="space-y-5 animate-in fade-in duration-500">
              {/* Summary Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-white p-4 rounded-2xl border border-blue-100 shadow-sm flex items-center gap-3">
                  <div className="p-2.5 bg-blue-50 text-blue-600 rounded-lg">
                    <Users size={20} />
                  </div>
                  <div>
                    <p className="text-[8px] font-black uppercase tracking-widest text-slate-400">Đã nộp</p>
                    <p className="text-xl font-serif text-blue-900">{submissions.length}</p>
                  </div>
                </div>
                <div className="bg-slate-900 p-4 rounded-2xl text-white shadow-lg flex items-center gap-3">
                  <div className="p-2.5 bg-white/10 rounded-lg backdrop-blur-sm">
                    <CheckCircle2 size={20} />
                  </div>
                  <div>
                    <p className="text-[8px] font-black uppercase tracking-widest text-slate-400">Điểm TB</p>
                    <p className="text-xl font-serif">{averageScore}</p>
                  </div>
                </div>
                <div className="bg-white p-4 rounded-2xl border border-indigo-100 shadow-sm flex items-center gap-3">
                  <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-lg">
                    <Clock size={20} />
                  </div>
                  <div>
                    <p className="text-[8px] font-black uppercase tracking-widest text-slate-400">Mới nhất</p>
                    <p className="text-xl font-serif text-indigo-900">
                      {submissions.length > 0 ? format(submissions[0].submittedAt instanceof Date ? submissions[0].submittedAt : (submissions[0].submittedAt as any).toDate(), "HH:mm") : "--:--"}
                    </p>
                  </div>
                </div>
              </div>

              {/* Completion Stats Bar */}
              {stats && (
                <div className="bg-white p-4 rounded-2xl border border-emerald-100 shadow-sm overflow-hidden relative">
                  <div className="absolute top-0 left-0 w-1 h-full bg-emerald-500" />
                  <div className="flex justify-between items-end mb-2">
                    <div>
                      <h4 className="text-xs font-bold text-slate-800 flex items-center gap-2">
                        Hoàn thành lớp {classes.find(c => c.id === selectedClassId)?.name}
                      </h4>
                      <p className="text-[10px] text-slate-500 mt-0.5">Sĩ số: {stats.completedCount} / {stats.totalStudents}</p>
                    </div>
                    <span className="text-base font-serif text-emerald-600 font-bold">{stats.percent}%</span>
                  </div>
                  <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-emerald-500 transition-all duration-1000 ease-out" 
                      style={{ width: `${stats.percent}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Submissions Table */}
              <div className="bg-white rounded-[24px] border border-[#E5E0D5] shadow-sm overflow-hidden">
                <div className="px-6 py-4 border-b border-[#F7F4EF] flex flex-col md:flex-row justify-between items-start md:items-center gap-3">
                  <h3 className="font-serif text-lg text-[#2A2D24] italic">Danh sách học sinh</h3>
                  
                  <div className="flex flex-wrap items-center gap-2">
                    <select 
                      value={selectedClassId}
                      onChange={(e) => setSelectedClassId(e.target.value)}
                      className="bg-blue-50 border border-blue-100 rounded-lg px-3 py-1.5 text-[10px] font-bold text-blue-600 outline-none"
                    >
                      <option value="all">Tất cả lớp</option>
                      {selectedExam?.classIds?.map(id => {
                        const cls = classes.find(c => c.id === id);
                        return <option key={id} value={id}>{cls ? cls.name : "Lớp đã xóa"}</option>;
                      })}
                    </select>

                    <div className="flex items-center gap-1.5 border-l border-slate-100 pl-2">
                      <button
                        onClick={exportAllDetailedPDFs}
                        disabled={sortedDisplaySubmissions.length === 0}
                        className="bg-slate-800 text-white px-3 py-1.5 rounded-lg text-[9px] font-bold hover:bg-slate-900 transition-all shadow-md flex items-center gap-1 disabled:opacity-50"
                        title="Tải tất cả bài làm chi tiết (Từng file riêng biệt - ZIP)"
                      >
                        <FileText size={12} />
                        TẢI TẤT CẢ (ZIP)
                      </button>
                      <button
                        onClick={handleDeleteAllSubmissions}
                        disabled={sortedDisplaySubmissions.length === 0 || isSaving}
                        className="bg-rose-50 text-rose-600 px-3 py-1.5 rounded-lg text-[9px] font-bold hover:bg-rose-100 transition-all border border-rose-100 flex items-center gap-1 disabled:opacity-50"
                        title="Xóa tất cả kết quả bài làm đang hiển thị"
                      >
                        <Trash2 size={12} />
                        XÓA TẤT CẢ
                      </button>
                      <button
                        onClick={exportToPDF}
                        className="bg-rose-600 text-white px-3 py-1.5 rounded-lg text-[9px] font-bold hover:bg-rose-700 transition-all shadow-md"
                        title="Tải bảng tổng hợp điểm (PDF)"
                      >
                        PDF TỔNG HỢP
                      </button>
                      <button
                        onClick={exportToDocx}
                        className="bg-blue-600 text-white px-3 py-1.5 rounded-lg text-[9px] font-bold hover:bg-blue-700 transition-all shadow-md"
                        title="Tải bảng tổng hợp điểm (Word)"
                      >
                        WORD
                      </button>
                      <button
                        onClick={exportToExcel}
                        className="bg-emerald-600 text-white px-3 py-1.5 rounded-lg text-[9px] font-bold hover:bg-emerald-700 transition-all shadow-md"
                        title="Tải tệp Excel"
                      >
                        EXCEL
                      </button>
                    </div>
                  </div>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600 border-b border-slate-100">
                        <th className="px-6 py-3 font-black text-[9px] uppercase tracking-widest opacity-80">Học sinh</th>
                        <th className="px-6 py-3 font-black text-[9px] uppercase tracking-widest opacity-80">Lớp</th>
                        <th className="px-6 py-3 font-black text-[9px] uppercase tracking-widest opacity-80">Điểm</th>
                        <th className="px-6 py-3 font-black text-[9px] uppercase tracking-widest opacity-80">Thời gian</th>
                        <th className="px-6 py-3 font-black text-[9px] uppercase tracking-widest opacity-80 text-right">Chi tiết</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sortedDisplaySubmissions.length === 0 ? (
                        <tr>
                          <td colSpan={5} className="px-6 py-12 text-center text-[#9A9A8C] text-xs italic bg-slate-50/50">Chưa có bài nộp.</td>
                        </tr>
                      ) : (
                        sortedDisplaySubmissions.map((sub) => (
                          <tr key={sub.id} className="border-b border-slate-50 hover:bg-blue-50/20 transition-colors group">
                            <td className="px-6 py-3.5">
                              <div className="font-bold text-slate-800 text-xs">
                                {sub.studentName}
                              </div>
                            </td>
                            <td className="px-6 py-3.5">
                              <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                {classes.find(c => c.id === sub.classId)?.name || "N/A"}
                              </span>
                            </td>
                            <td className="px-6 py-3.5">
                              <span className={cn(
                                "px-2 py-0.5 rounded-full text-[10px] font-bold",
                                sub.score >= 8 ? "bg-emerald-100 text-emerald-700" : sub.score >= 5 ? "bg-amber-100 text-amber-700" : "bg-rose-100 text-rose-700"
                              )}>
                                {Math.round(sub.score)}
                              </span>
                            </td>
                            <td className="px-6 py-3.5 text-slate-400 text-[10px]">
                              {format(sub.submittedAt instanceof Date ? sub.submittedAt : (sub.submittedAt as any).toDate(), "dd/MM HH:mm")}
                            </td>
                            <td className="px-6 py-3.5 text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <button
                                  onClick={() => setSelectedSubmission(sub)}
                                  className="bg-indigo-600 text-white px-3 py-1.5 rounded-lg font-bold text-[9px] uppercase tracking-widest hover:bg-indigo-700 transition-all shadow-md"
                                >
                                  Xem
                                </button>
                                <button
                                  onClick={() => handleDeleteSubmission(sub.id, sub.studentName)}
                                  className="p-1.5 text-slate-300 hover:text-rose-500 transition-all"
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>


      {/* Submission Detail Modal */}
      {selectedSubmission && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 backdrop-blur-sm p-4">
          <div className="bg-white rounded-[24px] shadow-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden animate-in zoom-in-95 duration-300">
            <div className="px-6 py-4 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
              <div>
                <h3 className="font-serif text-xl text-slate-800 italic">{selectedSubmission.studentName}</h3>
                <p className="text-slate-400 text-[10px] mt-0.5 truncate max-w-[400px]">{selectedExam?.title}</p>
              </div>
              <div className="flex items-center gap-2">
                {!isEditing ? (
                  <button
                    onClick={startEditing}
                    className="flex items-center gap-1.5 bg-blue-50 text-blue-600 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest hover:bg-blue-100 transition-all border border-blue-100"
                  >
                    <Edit3 size={12} />
                    Điều chỉnh
                  </button>
                ) : (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={handleUpdateSubmission}
                      disabled={isSaving}
                      className="bg-emerald-600 text-white px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest hover:bg-emerald-700 transition-all shadow-md disabled:opacity-50"
                    >
                      {isSaving ? "Đang lưu..." : "Lưu thay đổi"}
                    </button>
                    <button
                      onClick={() => setIsEditing(false)}
                      className="bg-slate-200 text-slate-600 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest hover:bg-slate-300 transition-all"
                    >
                      Hủy
                    </button>
                  </div>
                )}
                <button 
                  onClick={() => {
                    setSelectedSubmission(null);
                    setIsEditing(false);
                  }} 
                  className="p-2 text-slate-400 hover:text-rose-500 transition-all"
                >
                  <XCircle size={22} />
                </button>
              </div>
            </div>
            
            <div className="flex-1 overflow-y-auto p-6 space-y-5 custom-scrollbar">
              {selectedExam?.questions.map((q, idx) => {
                const answer = isEditing ? editingAnswers[q.id] : selectedSubmission.answers[q.id];
                const manualGrade = isEditing ? editingManualGrades[q.id] : selectedSubmission.manualGrades?.[q.id];
                const isEssayOrPractice = q.type === 'essay' || q.type === 'practice';
                const isCorrect = manualGrade !== undefined ? manualGrade === q.points : JSON.stringify(answer) === JSON.stringify(q.correctAnswer);
                
                return (
                  <div key={q.id} className={cn(
                    "p-5 rounded-2xl border transition-all",
                    isEditing ? "border-blue-100 bg-blue-50/10" : 
                    (isEssayOrPractice ? "border-slate-100 bg-slate-50/30" : 
                    (isCorrect ? "border-emerald-100 bg-emerald-50/20" : "border-rose-100 bg-rose-50/20"))
                  )}>
                    <div className="flex justify-between items-start gap-4 mb-4">
                      <div className="space-y-1">
                        <p className="text-sm font-bold text-slate-800 leading-snug">
                          <span className="text-slate-400 mr-1.5">Câu {idx + 1}:</span>
                          {q.text}
                        </p>
                        {q.type === 'practice' && (
                          <span className="inline-block px-2 py-0.5 rounded-md bg-blue-100 text-blue-600 text-[8px] font-black uppercase tracking-widest">Yêu cầu thực hành trên máy</span>
                        )}
                        {q.type === 'essay' && (
                          <span className="inline-block px-2 py-0.5 rounded-md bg-amber-100 text-amber-600 text-[8px] font-black uppercase tracking-widest">Câu hỏi tự luận</span>
                        )}
                      </div>
                      {!isEditing && (
                        <div className="flex flex-col items-end gap-1">
                          {!isEssayOrPractice && (
                            <div className={cn(
                              "px-2 py-0.5 rounded-full text-[8px] font-black uppercase tracking-widest flex items-center gap-1",
                              isCorrect ? "bg-emerald-100 text-emerald-700" : "bg-rose-100 text-rose-700"
                            )}>
                              {isCorrect ? <CheckCircle2 size={12} /> : <XCircle size={12} />}
                              {isCorrect ? "Đúng" : "Sai"}
                            </div>
                          )}
                          {manualGrade !== undefined && (
                            <div className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-600 text-[8px] font-black uppercase tracking-widest border border-blue-100">
                              Đã chấm: {manualGrade}đ
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Practice/Essay Grading UI in edit mode */}
                    {isEditing && (q.type === 'practice' || q.type === 'essay') && (
                      <div className="mb-4 p-4 bg-white border border-blue-100 rounded-xl space-y-3">
                        <div className="flex items-center justify-between">
                          <p className="text-[10px] font-black uppercase tracking-widest text-blue-600">Nhập điểm thủ công:</p>
                          <p className="text-[10px] font-bold text-slate-400">Tối đa: {q.points}đ</p>
                        </div>
                        <div className="flex items-center gap-3">
                          <input
                            type="number"
                            min="0"
                            max={q.points}
                            step="0.25"
                            value={editingManualGrades[q.id] ?? ""}
                            onChange={(e) => {
                              const val = e.target.value === "" ? 0 : parseFloat(e.target.value);
                              const cappedVal = Math.min(Math.max(0, val), q.points);
                              setEditingManualGrades(prev => ({ ...prev, [q.id]: cappedVal }));
                            }}
                            className="flex-1 px-4 py-2 rounded-lg text-sm font-bold border-2 border-slate-100 focus:border-blue-500 outline-none transition-all"
                            placeholder="Nhập số điểm..."
                          />
                          <div className="px-4 py-2 bg-slate-50 rounded-lg text-xs font-bold text-slate-500 border border-slate-100">
                            /{q.points}đ
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Options / Editing UI */}
                    {(q.type === 'single_choice' || q.type === 'multiple_choice') && q.options && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mb-4">
                        {q.options.map((opt, optIdx) => {
                          const isSelected = Array.isArray(answer) 
                            ? (answer as number[]).includes(optIdx)
                            : answer === optIdx;

                          if (isEditing) {
                            return (
                              <button
                                key={optIdx}
                                onClick={() => {
                                  if (q.type === 'single_choice') {
                                    setEditingAnswers(prev => ({ ...prev, [q.id]: optIdx }));
                                  } else {
                                    const current = Array.isArray(answer) ? [...answer] : [];
                                    const next = current.includes(optIdx) 
                                      ? current.filter(i => i !== optIdx) 
                                      : [...current, optIdx];
                                    setEditingAnswers(prev => ({ ...prev, [q.id]: next }));
                                  }
                                }}
                                className={cn(
                                  "px-3 py-2 rounded-xl border text-xs transition-all flex items-center gap-2.5",
                                  isSelected 
                                    ? "bg-blue-600 border-blue-600 text-white shadow-md font-bold" 
                                    : "bg-white border-slate-100 text-slate-500 hover:border-blue-300"
                                )}
                              >
                                <div className={cn(
                                  "w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-black shrink-0",
                                  isSelected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-400"
                                )}>
                                  {String.fromCharCode(65 + optIdx)}
                                </div>
                                <span className="flex-1 truncate text-left">{opt}</span>
                              </button>
                            );
                          }

                          return (
                            <div 
                              key={optIdx} 
                              className={cn(
                                "px-3 py-2 rounded-xl border text-xs transition-all flex items-center gap-2.5",
                                isSelected 
                                  ? "bg-blue-600 border-blue-600 text-white shadow-md font-bold" 
                                  : "bg-white border-slate-100 text-slate-500"
                              )}
                            >
                              <div className={cn(
                                "w-5 h-5 rounded-full flex items-center justify-center text-[9px] font-black shrink-0",
                                isSelected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-400"
                              )}>
                                {String.fromCharCode(65 + optIdx)}
                              </div>
                              <span className="flex-1 truncate">{opt}</span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1 p-3 bg-white/60 rounded-xl border border-white shadow-sm">
                        <span className="text-[8px] font-black uppercase tracking-widest text-slate-400">
                          {isEditing ? "Điều chỉnh câu trả lời" : "Học sinh trả lời"}
                        </span>
                        {isEditing && (q.type !== 'single_choice' && q.type !== 'multiple_choice') ? (
                          <textarea
                            value={answer || ""}
                            onChange={(e) => setEditingAnswers(prev => ({ ...prev, [q.id]: e.target.value }))}
                            className="w-full bg-blue-50/50 border border-blue-100 rounded-lg p-2 text-xs focus:ring-1 focus:ring-blue-400 outline-none"
                            rows={2}
                            placeholder="Nhập câu trả lời điều chỉnh..."
                          />
                        ) : (
                          <div className={cn("font-bold text-xs", !isEditing && (isCorrect ? "text-emerald-600" : "text-rose-600"))}>
                            {q.type === 'practice' 
                              ? "Học sinh thực hành trực tiếp trên máy" 
                              : (q.type === 'single_choice' || q.type === 'multiple_choice' 
                                ? (Array.isArray(answer) ? answer.map(i => q.options?.[i]).join(", ") : (q.options?.[answer as number] || "N/A"))
                                : (answer as string || "N/A"))}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-col gap-1 p-3 bg-emerald-50 rounded-xl border border-emerald-100 shadow-sm">
                        <span className="text-[8px] font-black uppercase tracking-widest text-emerald-600">Đáp án đúng</span>
                        <div className="text-emerald-700 font-bold text-xs italic">
                          {q.type === 'single_choice' || q.type === 'multiple_choice' 
                            ? (Array.isArray(q.correctAnswer) ? (q.correctAnswer as number[]).map(i => q.options?.[i]).join(", ") : q.options?.[q.correctAnswer as number])
                            : (q.correctAnswer as string)}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Feedback Section */}
              <div className="p-5 rounded-2xl border border-slate-200 bg-slate-50/50 mt-6">
                <div className="flex justify-between items-center mb-4">
                  <div className="flex items-center gap-2">
                    <MessageSquare size={18} className="text-indigo-600" />
                    <h4 className="font-bold text-slate-800 text-sm">Nhận xét của giáo viên</h4>
                  </div>
                  {isEditing && (
                    <button
                      onClick={generateAutoFeedback}
                      className="flex items-center gap-1.5 bg-indigo-50 text-indigo-600 px-3 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest hover:bg-indigo-100 transition-all border border-indigo-100"
                    >
                      <Sparkles size={12} />
                      Nhận xét tự động
                    </button>
                  )}
                </div>
                
                {isEditing ? (
                  <textarea
                    value={editingFeedback}
                    onChange={(e) => setEditingFeedback(e.target.value)}
                    placeholder="Nhập nhận xét của giáo viên tại đây..."
                    className="w-full h-32 px-4 py-3 rounded-xl border border-slate-200 focus:ring-2 focus:ring-indigo-500 focus:border-indigo-500 transition-all outline-none text-sm text-slate-700 resize-none bg-white"
                  />
                ) : (
                  <div className="min-h-[80px] p-4 rounded-xl bg-white border border-slate-100 text-sm text-slate-600 italic">
                    {selectedSubmission.feedback || "Chưa có nhận xét cho bài làm này."}
                  </div>
                )}
              </div>
            </div>
            
            <div className="px-6 py-4 border-t border-slate-100 bg-slate-50/50 flex justify-between items-center">
              <div>
                <span className="text-slate-400 font-black uppercase tracking-widest text-[8px]">Điểm số</span>
                <div className="flex items-baseline gap-1 mt-0.5">
                  <span className="text-2xl font-serif text-slate-800 italic">
                    {Math.round(selectedSubmission.score)}
                  </span>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={exportSingleSubmissionToPDF}
                  className="bg-slate-900 text-white px-4 py-2.5 rounded-xl font-bold uppercase tracking-widest text-[9px] hover:bg-slate-800 transition-all shadow-lg flex items-center gap-1.5"
                >
                  <FileText size={14} />
                  Xuất PDF
                </button>
                <button
                  onClick={exportSingleSubmissionToDocx}
                  className="bg-white border border-slate-200 text-slate-600 px-4 py-2.5 rounded-xl font-bold uppercase tracking-widest text-[9px] hover:bg-slate-50 transition-all flex items-center gap-1.5 shadow-sm"
                >
                  <FileText size={14} />
                  Xuất Word
                </button>
                <button
                  onClick={() => setSelectedSubmission(null)}
                  className="p-2 text-slate-400 hover:text-slate-600 transition-all"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
