import React, { useState, useEffect } from "react";
import { collection, query, where, getDocs, doc, getDoc, deleteDoc, updateDoc, onSnapshot, writeBatch } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth, OperationType, handleFirestoreError } from "../lib/firebase";
import { Exam, Submission, Class } from "../types";
import { BarChart3, Users, Clock, CheckCircle2, XCircle, ChevronRight, FileText, Trash2, Edit3, ChevronUp, ChevronDown, Save, RotateCcw, Check, Copy, Printer } from "lucide-react";
import { format } from "date-fns";
import { vi } from "date-fns/locale";
import { cn } from "../lib/utils";
import * as XLSX from "xlsx";
import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, AlignmentType, BorderStyle, HeadingLevel, VerticalAlign, PageOrientation } from "docx";
import { saveAs } from "file-saver";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
// @ts-ignore
import html2pdf from "html2pdf.js";
import CommentTemplateManager from "./CommentTemplateManager";
import { Sparkles, MessageSquare } from "lucide-react";
import { CommentTemplate } from "../types";
import { motion, AnimatePresence } from "motion/react";
import { useAcademicYear } from "../lib/AcademicYearContext";
import SubmissionReviewModal from "./SubmissionReviewModal";
import BulkPracticeGradeModal from "./BulkPracticeGradeModal";
import {
  buildSubmissionDocxChildren,
  buildSubmissionPDFHtml,
  calculateExamTotalPoints,
  calculateRawSubmissionScore,
  formatPoints,
  formatScore,
  roundScore,
} from "../lib/submissionExport";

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
  const [autoFeedbackNotice, setAutoFeedbackNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [isBulkCommenting, setIsBulkCommenting] = useState(false);
  const [mergedPdfProgress, setMergedPdfProgress] = useState<{ current: number; total: number } | null>(null);
  const [showBulkCommentConfirm, setShowBulkCommentConfirm] = useState(false);
  const [showBulkPracticeModal, setShowBulkPracticeModal] = useState(false);

  // Export Configuration States (persisted in localStorage)
  type PaperSizeOption = "a4" | "a5" | "a3" | "letter" | "legal";
  type OrientationOption = "portrait" | "landscape";
  const PAPER_SIZES: { value: PaperSizeOption; label: string; shortLabel: string; widthMm: number; heightMm: number }[] = [
    { value: "a4", label: "A4 (21 × 29.7 cm)", shortLabel: "A4", widthMm: 210, heightMm: 297 },
    { value: "a5", label: "A5 (14.8 × 21 cm)", shortLabel: "A5", widthMm: 148, heightMm: 210 },
    { value: "a3", label: "A3 (29.7 × 42 cm)", shortLabel: "A3", widthMm: 297, heightMm: 420 },
    { value: "letter", label: "Letter (21.6 × 27.9 cm)", shortLabel: "Letter", widthMm: 215.9, heightMm: 279.4 },
    { value: "legal", label: "Legal (21.6 × 35.6 cm)", shortLabel: "Legal", widthMm: 215.9, heightMm: 355.6 },
  ];
  const PDF_CONFIG_KEY = "pdf_export_config_v1";
  const DEFAULT_PDF_CONFIG = {
    schoolName: "",
    paperSize: "a4" as PaperSizeOption,
    orientation: "portrait" as OrientationOption,
    marginTop: 10,
    marginBottom: 10,
    marginLeft: 10,
    marginRight: 10,
    fontSizeBase: 14,
    fontSizeFeedback: 12,
  };
  const loadSavedPdfConfig = () => {
    try {
      const raw = localStorage.getItem(PDF_CONFIG_KEY);
      if (!raw) return DEFAULT_PDF_CONFIG;
      const parsed = JSON.parse(raw);
      const clamp = (val: unknown, min: number, max: number, fallback: number) => {
        const num = Number(val);
        return Number.isFinite(num) ? Math.min(max, Math.max(min, Math.round(num))) : fallback;
      };
      const validSizes: PaperSizeOption[] = ["a4", "a5", "a3", "letter", "legal"];
      const paperSize: PaperSizeOption = validSizes.includes(parsed.paperSize)
        ? parsed.paperSize
        : DEFAULT_PDF_CONFIG.paperSize;
      const orientation: OrientationOption =
        parsed.orientation === "landscape" || parsed.orientation === "portrait"
          ? parsed.orientation
          : DEFAULT_PDF_CONFIG.orientation;
      return {
        schoolName: typeof parsed.schoolName === "string" ? parsed.schoolName : DEFAULT_PDF_CONFIG.schoolName,
        paperSize,
        orientation,
        marginTop: clamp(parsed.marginTop, 0, 50, DEFAULT_PDF_CONFIG.marginTop),
        marginBottom: clamp(parsed.marginBottom, 0, 50, DEFAULT_PDF_CONFIG.marginBottom),
        marginLeft: clamp(parsed.marginLeft, 0, 50, DEFAULT_PDF_CONFIG.marginLeft),
        marginRight: clamp(parsed.marginRight, 0, 50, DEFAULT_PDF_CONFIG.marginRight),
        fontSizeBase: clamp(parsed.fontSizeBase, 8, 24, DEFAULT_PDF_CONFIG.fontSizeBase),
        fontSizeFeedback: clamp(parsed.fontSizeFeedback, 8, 20, DEFAULT_PDF_CONFIG.fontSizeFeedback),
      };
    } catch {
      return DEFAULT_PDF_CONFIG;
    }
  };
  const [initialPdfConfig] = useState(loadSavedPdfConfig);
  const [pdfSchoolName, setPdfSchoolName] = useState<string>(initialPdfConfig.schoolName);
  const [pdfPaperSize, setPdfPaperSize] = useState<PaperSizeOption>(initialPdfConfig.paperSize);
  const [pdfOrientation, setPdfOrientation] = useState<OrientationOption>(initialPdfConfig.orientation);
  const [pdfMarginTop, setPdfMarginTop] = useState(initialPdfConfig.marginTop);
  const [pdfMarginBottom, setPdfMarginBottom] = useState(initialPdfConfig.marginBottom);
  const [pdfMarginLeft, setPdfMarginLeft] = useState(initialPdfConfig.marginLeft);
  const [pdfMarginRight, setPdfMarginRight] = useState(initialPdfConfig.marginRight);
  const [pdfFontSizeBase, setPdfFontSizeBase] = useState(initialPdfConfig.fontSizeBase);
  const [pdfFontSizeFeedback, setPdfFontSizeFeedback] = useState(initialPdfConfig.fontSizeFeedback);
  const [pdfConfigSaved, setPdfConfigSaved] = useState(false);
  const [showPdfSettings, setShowPdfSettings] = useState(false);
  const [showMissingStudents, setShowMissingStudents] = useState(true);
  const [copiedMissing, setCopiedMissing] = useState(false);

  const getDocxPageProperties = () => {
    const mmToTwip = (mm: number) => Math.round(mm * 56.6929);
    const sizeInfo = PAPER_SIZES.find((p) => p.value === pdfPaperSize) || PAPER_SIZES[0];
    return {
      page: {
        size: {
          width: mmToTwip(sizeInfo.widthMm),
          height: mmToTwip(sizeInfo.heightMm),
          orientation: pdfOrientation === "landscape" ? PageOrientation.LANDSCAPE : PageOrientation.PORTRAIT,
        },
        margin: {
          top: mmToTwip(pdfMarginTop),
          bottom: mmToTwip(pdfMarginBottom),
          left: mmToTwip(pdfMarginLeft),
          right: mmToTwip(pdfMarginRight),
        },
      },
    };
  };

  const savePdfConfig = () => {
    try {
      localStorage.setItem(
        PDF_CONFIG_KEY,
        JSON.stringify({
          schoolName: pdfSchoolName.trim(),
          paperSize: pdfPaperSize,
          orientation: pdfOrientation,
          marginTop: pdfMarginTop,
          marginBottom: pdfMarginBottom,
          marginLeft: pdfMarginLeft,
          marginRight: pdfMarginRight,
          fontSizeBase: pdfFontSizeBase,
          fontSizeFeedback: pdfFontSizeFeedback,
        })
      );
      setPdfConfigSaved(true);
      setTimeout(() => setPdfConfigSaved(false), 2500);
    } catch (e) {
      console.error("Failed to save PDF config:", e);
    }
  };

  const resetPdfConfig = () => {
    setPdfSchoolName(DEFAULT_PDF_CONFIG.schoolName);
    setPdfPaperSize(DEFAULT_PDF_CONFIG.paperSize);
    setPdfOrientation(DEFAULT_PDF_CONFIG.orientation);
    setPdfMarginTop(DEFAULT_PDF_CONFIG.marginTop);
    setPdfMarginBottom(DEFAULT_PDF_CONFIG.marginBottom);
    setPdfMarginLeft(DEFAULT_PDF_CONFIG.marginLeft);
    setPdfMarginRight(DEFAULT_PDF_CONFIG.marginRight);
    setPdfFontSizeBase(DEFAULT_PDF_CONFIG.fontSizeBase);
    setPdfFontSizeFeedback(DEFAULT_PDF_CONFIG.fontSizeFeedback);
    try {
      localStorage.removeItem(PDF_CONFIG_KEY);
    } catch {
      // ignore storage errors
    }
    setPdfConfigSaved(false);
  };

  // Filter states
  const [filterGrade, setFilterGrade] = useState("all");
  const [filterSubject, setFilterSubject] = useState("all");

  useEffect(() => {
    let unsubscribeTemplates: (() => void) | null = null;

    const cleanupTemplates = () => {
      if (unsubscribeTemplates) {
        unsubscribeTemplates();
        unsubscribeTemplates = null;
      }
    };

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
      cleanupTemplates();

      if (user && currentYear) {
        fetchInitialData(user.uid);
        
        // Set up real-time listener for comment templates
        const q = query(
          collection(db, "comment_templates"),
          where("teacherId", "==", user.uid)
        );
        
        unsubscribeTemplates = onSnapshot(q, (querySnapshot) => {
          const templatesList: CommentTemplate[] = [];
          querySnapshot.forEach((doc) => {
            templatesList.push({ id: doc.id, ...doc.data() } as CommentTemplate);
          });
          // Sort by minScore to ensure consistent matching
          templatesList.sort((a, b) => a.minScore - b.minScore);
          setCommentTemplates(templatesList);
        }, (error) => {
          if (!auth.currentUser) {
            return;
          }
          handleFirestoreError(error, OperationType.LIST, "comment_templates");
        });
      } else {
        // Clear data if logged out or no year selected
        setExams([]);
        setClasses([]);
        setSubmissions([]);
        setCommentTemplates([]);
      }
    });

    return () => {
      cleanupTemplates();
      unsubscribeAuth();
    };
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

  const getStudentRosterIndex = (cls: Class | undefined, sub: Submission): number => {
    if (!cls || !Array.isArray(cls.students)) return -1;
    const byId = cls.students.findIndex((s) => s.id === sub.studentId);
    if (byId !== -1) return byId;
    const normalizedName = sub.studentName.trim().toLowerCase().replace(/\s+/g, " ");
    return cls.students.findIndex(
      (s) => s.name.trim().toLowerCase().replace(/\s+/g, " ") === normalizedName
    );
  };

  const sortedDisplaySubmissions = [...filteredSubmissions].sort((a, b) => {
    const classA = classes.find((c) => c.id === (selectedClassId !== "all" ? selectedClassId : a.classId));
    const classB = classes.find((c) => c.id === (selectedClassId !== "all" ? selectedClassId : b.classId));

    // When showing all classes, sort by class name first (natural numeric order: 5/2 before 5/10)
    if (selectedClassId === "all") {
      const classNameA = classA?.name || "";
      const classNameB = classB?.name || "";
      if (classNameA !== classNameB) {
        return classNameA.localeCompare(classNameB, "vi", { numeric: true });
      }
    }

    const indexA = getStudentRosterIndex(classA, a);
    const indexB = getStudentRosterIndex(classB, b);

    if (indexA !== -1 && indexB !== -1) {
      if (indexA !== indexB) return indexA - indexB;
    } else if (indexA !== -1) {
      return -1;
    } else if (indexB !== -1) {
      return 1;
    }

    // Fallback to Vietnamese name order only if student is not found in roster
    return a.studentName.localeCompare(b.studentName, "vi");
  });

  const getDisplayStt = (sub: Submission, fallbackIndex: number): number => {
    if (selectedClassId !== "all") {
      const targetClass = classes.find((c) => c.id === selectedClassId);
      const rosterIdx = getStudentRosterIndex(targetClass, sub);
      if (rosterIdx !== -1) return rosterIdx + 1;
    }
    return fallbackIndex + 1;
  };

  const getEffectiveScore = (sub: Submission): number =>
    selectedExam
      ? calculateRawSubmissionScore(selectedExam.questions, sub.answers, sub.manualGrades)
      : Number(sub.score || 0);

  // Stats calculation
  const averageScore = sortedDisplaySubmissions.length > 0 
    ? parseFloat((sortedDisplaySubmissions.reduce((acc, curr) => acc + getEffectiveScore(curr), 0) / sortedDisplaySubmissions.length).toFixed(2)) 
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

  const missingAttendance = (() => {
    if (!selectedExam) return { list: [] as { stt: number; studentId: string; studentName: string; classId: string; className: string }[], totalRoster: 0, byClass: [] as { classId: string; className: string; count: number }[] };
    const assignedIds =
      selectedExam.classIds && selectedExam.classIds.length > 0
        ? selectedExam.classIds
        : (selectedExam as any).classId
          ? [(selectedExam as any).classId]
          : [];
    const targetClassIds =
      selectedClassId === "all" ? assignedIds : [selectedClassId];

    const targetClasses = targetClassIds
      .map((id) => classes.find((c) => c.id === id))
      .filter((c): c is Class => Boolean(c))
      .sort((a, b) => a.name.localeCompare(b.name, "vi", { numeric: true }));

    const list: { stt: number; studentId: string; studentName: string; classId: string; className: string }[] = [];
    const byClass: { classId: string; className: string; count: number }[] = [];
    let totalRoster = 0;

    targetClasses.forEach((cls) => {
      const students = Array.isArray(cls.students) ? cls.students : [];
      totalRoster += students.length;
      const classSubs = submissions.filter((s) => s.classId === cls.id);
      const submittedIds = new Set(classSubs.map((s) => s.studentId));
      const submittedNames = new Set(
        classSubs.map((s) => s.studentName.trim().toLowerCase().replace(/\s+/g, " "))
      );

      let classMissingCount = 0;
      students.forEach((student, idx) => {
        const normalizedName = student.name.trim().toLowerCase().replace(/\s+/g, " ");
        const hasSubmitted = submittedIds.has(student.id) || submittedNames.has(normalizedName);
        if (!hasSubmitted) {
          classMissingCount += 1;
          list.push({
            stt: idx + 1,
            studentId: student.id,
            studentName: student.name,
            classId: cls.id,
            className: cls.name,
          });
        }
      });

      if (classMissingCount > 0) {
        byClass.push({ classId: cls.id, className: cls.name, count: classMissingCount });
      }
    });

    return { list, totalRoster, byClass };
  })();

  const handleCopyMissingStudents = async () => {
    if (!selectedExam || missingAttendance.list.length === 0) return;
    const header =
      selectedClassId === "all"
        ? `Danh sách học sinh chưa làm bài "${selectedExam.title}" (${missingAttendance.list.length} em):`
        : `Danh sách học sinh lớp ${classes.find((c) => c.id === selectedClassId)?.name || ""} chưa làm bài "${selectedExam.title}" (${missingAttendance.list.length} em):`;
    const lines = missingAttendance.list.map(
      (item, idx) => `${idx + 1}. ${item.studentName} - Lớp ${item.className}`
    );
    const text = [header, ...lines].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMissing(true);
      window.setTimeout(() => setCopiedMissing(false), 2000);
    } catch {
      showFeedbackNotice("Không thể sao chép danh sách. Vui lòng thử lại.");
    }
  };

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
                  <td style="border: 1px solid #ddd; padding: 8px;">${getDisplayStt(sub, index)}</td>
                  <td style="border: 1px solid #ddd; padding: 8px;">${pdfSchoolName.trim() || sub.schoolName || "N/A"}</td>
                  <td style="border: 1px solid #ddd; padding: 8px;">${sub.studentName}</td>
                  <td style="border: 1px solid #ddd; padding: 8px;">${cls ? cls.name : "N/A"}</td>
                  <td style="border: 1px solid #ddd; padding: 8px;">${formatScore(getEffectiveScore(sub))}</td>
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
      // html2pdf.js margin order: [top, left, bottom, right]
      margin: [pdfMarginTop, pdfMarginLeft, pdfMarginBottom, pdfMarginRight] as [number, number, number, number],
      filename: `Bao_cao_${selectedExam.title}_${selectedClassName}.pdf`.replace(/\s+/g, '_'),
      image: { type: 'jpeg' as const, quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, logging: false },
      jsPDF: { unit: 'mm' as const, format: pdfPaperSize, orientation: pdfOrientation },
      pagebreak: { mode: ['avoid-all', 'css', 'legacy'] }
    };

    html2pdf().set(opt).from(element).save();
  };

  const exportAllDetailedPDFs = async () => {
    if (!selectedExam || sortedDisplaySubmissions.length === 0) return;

    const zip = new JSZip();
    setLoading(true);

    try {
      if (typeof document !== "undefined" && document.fonts) {
        await document.fonts.load('400 24px "Great Vibes"');
        await document.fonts.ready;
      }
      for (let i = 0; i < sortedDisplaySubmissions.length; i++) {
        const sub = sortedDisplaySubmissions[i];
        const studentName = sub.studentName;
        const className = classes.find((c) => c.id === sub.classId)?.name || "...";
        const content = buildSubmissionPDFHtml({
          exam: selectedExam,
          submission: sub,
          classes,
          pdfFontSizeBase,
          pdfFontSizeFeedback,
          schoolName: pdfSchoolName,
          academicYearName: currentYear?.name,
        });

        const element = document.createElement("div");
        element.innerHTML = content;

        const opt = {
          // html2pdf.js margin order: [top, left, bottom, right]
          margin: [pdfMarginTop, pdfMarginLeft, pdfMarginBottom, pdfMarginRight] as [number, number, number, number],
          image: { type: "jpeg" as const, quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, logging: false, scrollX: 0, scrollY: 0 },
          jsPDF: { unit: "mm" as const, format: pdfPaperSize, orientation: pdfOrientation },
          pagebreak: { mode: ["css", "legacy"], avoid: [".pdf-question-card", "tr"] },
        };

        const blob = await html2pdf().set(opt).from(element).output("blob");
        const sttPrefix = String(getDisplayStt(sub, i)).padStart(2, "0");
        const fileName = `${sttPrefix}_${studentName}_${className}.pdf`.replace(/\s+/g, "_");
        zip.file(fileName, blob);
      }

      const zipContent = await zip.generateAsync({ type: "blob" });
      const zipFileName = `BaiLam_${selectedExam.title}.zip`.replace(/\s+/g, "_");
      saveAs(zipContent, zipFileName);
    } catch (error) {
      console.error("Error creating ZIP:", error);
      alert("Có lỗi xảy ra khi tạo tệp ZIP.");
    } finally {
      setLoading(false);
    }
  };

  const exportAllDetailedMergedPDF = async () => {
    if (!selectedExam || sortedDisplaySubmissions.length === 0 || mergedPdfProgress) return;

    const total = sortedDisplaySubmissions.length;
    setMergedPdfProgress({ current: 0, total });

    try {
      if (typeof document !== "undefined" && document.fonts) {
        await document.fonts.load('400 24px "Great Vibes"');
        await document.fonts.ready;
      }

      const mergedPdf = await PDFDocument.create();

      for (let i = 0; i < total; i++) {
        setMergedPdfProgress({ current: i + 1, total });
        const sub = sortedDisplaySubmissions[i];
        const content = buildSubmissionPDFHtml({
          exam: selectedExam,
          submission: sub,
          classes,
          pdfFontSizeBase,
          pdfFontSizeFeedback,
          schoolName: pdfSchoolName,
          academicYearName: currentYear?.name,
        });

        const element = document.createElement("div");
        element.innerHTML = content;

        const opt = {
          // html2pdf.js margin order: [top, left, bottom, right]
          margin: [pdfMarginTop, pdfMarginLeft, pdfMarginBottom, pdfMarginRight] as [number, number, number, number],
          image: { type: "jpeg" as const, quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, logging: false, scrollX: 0, scrollY: 0 },
          jsPDF: { unit: "mm" as const, format: pdfPaperSize, orientation: pdfOrientation },
          pagebreak: { mode: ["css", "legacy"], avoid: [".pdf-question-card", "tr"] },
        };

        const blob: Blob = await html2pdf().set(opt).from(element).output("blob");
        const pdfBytes = await blob.arrayBuffer();
        const studentPdf = await PDFDocument.load(pdfBytes);
        const copiedPages = await mergedPdf.copyPages(studentPdf, studentPdf.getPageIndices());
        copiedPages.forEach((page) => mergedPdf.addPage(page));
      }

      const mergedBytes = await mergedPdf.save();
      const mergedBlob = new Blob([new Uint8Array(mergedBytes)], { type: "application/pdf" });
      const selectedClassName =
        selectedClassId === "all"
          ? "TatCaLop"
          : classes.find((c) => c.id === selectedClassId)?.name || "LopDaXoa";
      const fileName = `TatCa_BaiLam_${selectedExam.title}_${selectedClassName}.pdf`.replace(
        /\s+/g,
        "_"
      );
      saveAs(mergedBlob, fileName);
    } catch (error) {
      console.error("Error merging PDFs:", error);
      alert("Có lỗi xảy ra khi gộp tệp PDF bài làm.");
    } finally {
      setMergedPdfProgress(null);
    }
  };

  const exportSingleSubmissionToPDF = async (targetSubmission?: Submission) => {
    const sub = targetSubmission || selectedSubmission;
    if (!sub || !selectedExam) return;

    const content = buildSubmissionPDFHtml({
      exam: selectedExam,
      submission: sub,
      classes,
      pdfFontSizeBase,
      pdfFontSizeFeedback,
      schoolName: pdfSchoolName,
      academicYearName: currentYear?.name,
    });

    const element = document.createElement("div");
    element.innerHTML = content;

    const opt = {
      // html2pdf.js margin order: [top, left, bottom, right]
      margin: [pdfMarginTop, pdfMarginLeft, pdfMarginBottom, pdfMarginRight] as [number, number, number, number],
      filename: `Bai_lam_${sub.studentName}_${selectedExam.title}.pdf`.replace(/\s+/g, "_"),
      image: { type: "jpeg" as const, quality: 0.98 },
      html2canvas: { scale: 2, useCORS: true, logging: false, scrollX: 0, scrollY: 0 },
      jsPDF: { unit: "mm" as const, format: pdfPaperSize, orientation: pdfOrientation },
      pagebreak: { mode: ["css", "legacy"], avoid: [".pdf-question-card", "tr"] },
    };

    if (typeof document !== "undefined" && document.fonts) {
      await document.fonts.load('400 24px "Great Vibes"');
      await document.fonts.ready;
    }

    await html2pdf().set(opt).from(element).save();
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
          new TableCell({ children: [new Paragraph({ text: getDisplayStt(sub, index).toString() })] }),
          new TableCell({ children: [new Paragraph({ text: pdfSchoolName.trim() || sub.schoolName || "N/A" })] }),
          new TableCell({ children: [new Paragraph({ text: sub.studentName })] }),
          new TableCell({ children: [new Paragraph({ text: className })] }),
          new TableCell({ children: [new Paragraph({ text: formatScore(getEffectiveScore(sub)) })] }),
          new TableCell({ children: [new Paragraph({ text: format(sub.submittedAt instanceof Date ? sub.submittedAt : (sub.submittedAt as any).toDate(), "dd/MM HH:mm") })] }),
        ],
      });
    });

    const doc = new Document({
      sections: [
        {
          properties: getDocxPageProperties(),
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

    const docChildren: (Paragraph | Table)[] = [];
    sortedDisplaySubmissions.forEach((sub, index) => {
      const addBreak = index < sortedDisplaySubmissions.length - 1;
      docChildren.push(...buildSubmissionDocxChildren(selectedExam, sub, classes, addBreak, pdfSchoolName, currentYear?.name));
    });

    const doc = new Document({
      sections: [{ properties: getDocxPageProperties(), children: docChildren }],
    });

    const blob = await Packer.toBlob(doc);
    const selectedClassName =
      selectedClassId === "all"
        ? "TatCaLop"
        : classes.find((c) => c.id === selectedClassId)?.name || "LopDaXoa";
    const fileName = `TatCa_BaiLam_${selectedExam.title}_${selectedClassName}.docx`.replace(
      /\s+/g,
      "_"
    );
    saveAs(blob, fileName);
  };

  const exportToExcel = () => {
    if (!selectedExam) return;

    const selectedClassName = selectedClassId === "all" 
      ? "Tất cả các lớp" 
      : (classes.find(c => c.id === selectedClassId)?.name || "Lớp đã xóa");

    const data = sortedDisplaySubmissions.map((sub, index) => ({
      "STT": getDisplayStt(sub, index),
      "Trường": pdfSchoolName.trim() || sub.schoolName || "N/A",
      "Học sinh": sub.studentName,
      "Lớp": classes.find(c => c.id === sub.classId)?.name || "N/A",
      "Điểm số": roundScore(getEffectiveScore(sub)),
      "Tổng điểm": calculateExamTotalPoints(selectedExam),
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

  const exportSingleSubmissionToDocx = async (targetSubmission?: Submission) => {
    const sub = targetSubmission || selectedSubmission;
    if (!sub || !selectedExam) return;

    const doc = new Document({
      sections: [
        {
          properties: getDocxPageProperties(),
          children: buildSubmissionDocxChildren(selectedExam, sub, classes, false, pdfSchoolName, currentYear?.name),
        },
      ],
    });

    const blob = await Packer.toBlob(doc);
    const fileName = `Bai_lam_${sub.studentName}_${selectedExam.title}.docx`.replace(/\s+/g, "_");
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
      // Recalculate exact score based on question points (no scaling to 10)
      const actualScore = calculateRawSubmissionScore(
        selectedExam.questions,
        editingAnswers,
        editingManualGrades
      );

      const submissionRef = doc(db, "submissions", selectedSubmission.id);
      await updateDoc(submissionRef, {
        answers: editingAnswers,
        manualGrades: editingManualGrades,
        score: actualScore,
        feedback: editingFeedback,
        updatedAt: new Date()
      });

      // Update local state
      const updatedSubmission = {
        ...selectedSubmission,
        answers: editingAnswers,
        manualGrades: editingManualGrades,
        score: actualScore,
        feedback: editingFeedback
      };
      
      setSubmissions(prev => prev.map(s => s.id === selectedSubmission.id ? updatedSubmission : s));
      setSelectedSubmission(updatedSubmission);
      setIsEditing(false);
      showFeedbackNotice("Đã cập nhật bài làm và tính lại điểm thành công.", "success");
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `submissions/${selectedSubmission.id}`);
    } finally {
      setIsSaving(false);
    }
  };

  const handleRecalculateDisplayedScores = async () => {
    if (!selectedExam || sortedDisplaySubmissions.length === 0) return;

    const updates = sortedDisplaySubmissions
      .map((sub) => {
        const actualScore = calculateRawSubmissionScore(
          selectedExam.questions,
          sub.answers,
          sub.manualGrades
        );
        const exactStored = Math.round(Number(sub.score || 0) * 100) / 100;
        return { id: sub.id, oldScore: exactStored, newScore: actualScore };
      })
      .filter((item) => item.oldScore !== item.newScore);

    if (updates.length === 0) {
      showFeedbackNotice("Tất cả điểm số đã khớp với tổng điểm thực tế.", "success");
      return;
    }

    setIsSaving(true);
    try {
      const BATCH_LIMIT = 450;
      const now = new Date();
      for (let i = 0; i < updates.length; i += BATCH_LIMIT) {
        const chunk = updates.slice(i, i + BATCH_LIMIT);
        const batch = writeBatch(db);
        chunk.forEach(({ id, newScore }) => {
          batch.update(doc(db, "submissions", id), { score: newScore, updatedAt: now });
        });
        await batch.commit();
      }

      const scoreMap = new Map(updates.map((u) => [u.id, u.newScore]));
      setSubmissions((prev) =>
        prev.map((s) => (scoreMap.has(s.id) ? { ...s, score: scoreMap.get(s.id)! } : s))
      );
      if (selectedSubmission && scoreMap.has(selectedSubmission.id)) {
        setSelectedSubmission({
          ...selectedSubmission,
          score: scoreMap.get(selectedSubmission.id)!,
        });
      }
      showFeedbackNotice(
        `Đã tính lại điểm đúng cho ${updates.length} bài làm theo thang điểm thực tế (${formatPoints(calculateExamTotalPoints(selectedExam))} điểm).`,
        "success"
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, "submissions");
      showFeedbackNotice("Không thể cập nhật lại điểm. Vui lòng thử lại.");
    } finally {
      setIsSaving(false);
    }
  };

  const startEditing = () => {
    if (!selectedSubmission) return;
    setEditingAnswers(JSON.parse(JSON.stringify(selectedSubmission.answers || {})));
    setEditingManualGrades({ ...(selectedSubmission.manualGrades || {}) });
    setEditingFeedback(selectedSubmission.feedback || "");
    setIsEditing(true);
  };

  const showFeedbackNotice = (text: string, type: "success" | "error" = "error") => {
    setAutoFeedbackNotice({ type, text });
    window.setTimeout(() => {
      setAutoFeedbackNotice((prev) => (prev?.text === text ? null : prev));
    }, 4000);
  };

  const generateAutoFeedback = () => {
    if (!selectedSubmission) return;
    const score = selectedExam
      ? calculateRawSubmissionScore(
          selectedExam.questions,
          isEditing ? editingAnswers : selectedSubmission.answers,
          isEditing ? editingManualGrades : selectedSubmission.manualGrades
        )
      : Number(selectedSubmission.score);

    if (commentTemplates.length === 0) {
      showFeedbackNotice("Chưa có mẫu nhận xét nào. Vui lòng thêm mẫu ở mục Quản lý mẫu nhận xét tự động.");
      return;
    }

    // Find all templates where score is between minScore and maxScore (inclusive)
    const matchingTemplates = commentTemplates.filter(t => score >= t.minScore && score <= t.maxScore);

    if (matchingTemplates.length === 0) {
      showFeedbackNotice(`Không tìm thấy mẫu nhận xét phù hợp với mức điểm ${score}.`);
      return;
    }

    // Avoid picking the exact same comment twice in a row when multiple templates match
    const candidates = matchingTemplates.length > 1
      ? matchingTemplates.filter(t => t.text !== editingFeedback)
      : matchingTemplates;
    const pool = candidates.length > 0 ? candidates : matchingTemplates;
    const chosen = pool[Math.floor(Math.random() * pool.length)];

    setEditingFeedback(chosen.text);
  };

  const runBulkAutoFeedback = async (overwriteExisting: boolean) => {
    setShowBulkCommentConfirm(false);
    if (sortedDisplaySubmissions.length === 0) return;

    if (commentTemplates.length === 0) {
      showFeedbackNotice("Chưa có mẫu nhận xét nào. Vui lòng thêm mẫu ở mục Quản lý mẫu nhận xét tự động.");
      return;
    }

    const shuffle = <T,>(arr: T[]): T[] => {
      const copy = [...arr];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    };

    // Draw randomly from a shuffled bag per matching template set so comments stay balanced & varied
    const bagMap = new Map<string, string[]>();
    const lastPickedMap = new Map<string, string>();
    const drawComment = (matching: CommentTemplate[]): string => {
      const uniqueTexts = Array.from(new Set(matching.map((t) => t.text.trim()).filter(Boolean)));
      const key = uniqueTexts.slice().sort().join("||");
      let bag = bagMap.get(key) || [];
      if (bag.length === 0) {
        bag = shuffle(uniqueTexts);
        const last = lastPickedMap.get(key);
        if (bag.length > 1 && last && bag[0] === last) {
          const swapIdx = 1 + Math.floor(Math.random() * (bag.length - 1));
          [bag[0], bag[swapIdx]] = [bag[swapIdx], bag[0]];
        }
      }
      const next = bag.shift()!;
      bagMap.set(key, bag);
      lastPickedMap.set(key, next);
      return next;
    };

    const updates: { id: string; feedback: string }[] = [];
    let skippedExisting = 0;
    let unmatchedCount = 0;

    sortedDisplaySubmissions.forEach((sub) => {
      if (!overwriteExisting && sub.feedback && sub.feedback.trim().length > 0) {
        skippedExisting += 1;
        return;
      }
      const score = getEffectiveScore(sub);
      const matching = commentTemplates.filter((t) => score >= t.minScore && score <= t.maxScore);
      if (matching.length === 0) {
        unmatchedCount += 1;
        return;
      }
      updates.push({ id: sub.id, feedback: drawComment(matching) });
    });

    if (updates.length === 0) {
      if (unmatchedCount > 0) {
        showFeedbackNotice(`Không có bài làm nào khớp với khung điểm trong mẫu nhận xét (${unmatchedCount} bài chưa khớp).`);
      } else {
        showFeedbackNotice("Tất cả bài làm đang hiển thị đều đã có nhận xét.", "success");
      }
      return;
    }

    setIsBulkCommenting(true);
    try {
      const BATCH_LIMIT = 450;
      const now = new Date();
      for (let i = 0; i < updates.length; i += BATCH_LIMIT) {
        const chunk = updates.slice(i, i + BATCH_LIMIT);
        const batch = writeBatch(db);
        chunk.forEach(({ id, feedback }) => {
          batch.update(doc(db, "submissions", id), { feedback, updatedAt: now });
        });
        await batch.commit();
      }

      const updateMap = new Map(updates.map((u) => [u.id, u.feedback]));
      setSubmissions((prev) =>
        prev.map((s) => (updateMap.has(s.id) ? { ...s, feedback: updateMap.get(s.id) } : s))
      );
      if (selectedSubmission && updateMap.has(selectedSubmission.id)) {
        const nextFeedback = updateMap.get(selectedSubmission.id)!;
        setSelectedSubmission({ ...selectedSubmission, feedback: nextFeedback });
        setEditingFeedback(nextFeedback);
      }

      const targetLabel =
        selectedClassId === "all"
          ? "tất cả lớp đang chọn"
          : classes.find((c) => c.id === selectedClassId)?.name || "lớp đang chọn";
      const extras: string[] = [];
      if (skippedExisting > 0) extras.push(`giữ nguyên ${skippedExisting} bài đã có`);
      if (unmatchedCount > 0) extras.push(`${unmatchedCount} bài không khớp khung điểm`);
      showFeedbackNotice(
        `Đã tự động nhận xét ${updates.length} bài của ${targetLabel}${extras.length ? ` (${extras.join(", ")})` : ""}.`,
        "success"
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, "submissions");
      showFeedbackNotice("Không thể lưu nhận xét tự động. Vui lòng thử lại.");
    } finally {
      setIsBulkCommenting(false);
    }
  };

  const handleBulkAutoFeedbackClick = () => {
    if (sortedDisplaySubmissions.length === 0) return;
    if (commentTemplates.length === 0) {
      showFeedbackNotice("Chưa có mẫu nhận xét nào. Vui lòng thêm mẫu ở mục Quản lý mẫu nhận xét tự động.");
      return;
    }
    const hasExisting = sortedDisplaySubmissions.some((s) => s.feedback && s.feedback.trim().length > 0);
    if (hasExisting) {
      setShowBulkCommentConfirm(true);
    } else {
      void runBulkAutoFeedback(true);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-700">
      {autoFeedbackNotice && (
        <div
          className={cn(
            "fixed top-5 left-1/2 -translate-x-1/2 z-[10000] px-4 py-2.5 rounded-xl text-white text-xs font-bold shadow-xl max-w-md text-center",
            autoFeedbackNotice.type === "success" ? "bg-emerald-600" : "bg-rose-600"
          )}
        >
          {autoFeedbackNotice.text}
        </div>
      )}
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
              <h3 className="font-semibold text-slate-900">Cấu hình xuất file PDF / Word</h3>
              <p className="text-xs text-slate-500">Tùy chỉnh tên trường, kiểu giấy, hướng giấy, lề trang và cỡ chữ cho bản in</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider bg-slate-100 px-2.5 py-1 rounded hidden sm:inline">
              {PAPER_SIZES.find((p) => p.value === pdfPaperSize)?.shortLabel || "A4"} {pdfOrientation === "landscape" ? "Ngang" : "Dọc"} | Lề: {pdfMarginTop / 10}/{pdfMarginBottom / 10}/{pdfMarginLeft / 10}/{pdfMarginRight / 10}cm | Font: {pdfFontSizeBase}pt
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
              <div className="p-6 bg-slate-50/50 space-y-6">
                {/* School Name */}
                <div className="space-y-2 pb-4 border-b border-slate-200/70">
                  <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider">
                    Tên trường (hiển thị trên phiếu bài làm & báo cáo)
                  </label>
                  <input
                    type="text"
                    value={pdfSchoolName}
                    onChange={(e) => {
                      setPdfSchoolName(e.target.value);
                      setPdfConfigSaved(false);
                    }}
                    placeholder="VD: TH Thạnh Yên 1"
                    className="w-full px-3.5 py-2.5 text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none"
                  />
                </div>

                {/* Paper Size & Orientation */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pb-4 border-b border-slate-200/70">
                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider">
                      Khổ giấy
                    </label>
                    <select
                      value={pdfPaperSize}
                      onChange={(e) => {
                        setPdfPaperSize(e.target.value as PaperSizeOption);
                        setPdfConfigSaved(false);
                      }}
                      className="w-full px-3 py-2 text-sm font-semibold text-slate-800 bg-white border border-slate-200 rounded-lg focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100 outline-none"
                    >
                      {PAPER_SIZES.map((p) => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2">
                    <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider">
                      Hướng giấy
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPdfOrientation("portrait");
                          setPdfConfigSaved(false);
                        }}
                        className={cn(
                          "px-3 py-2 rounded-lg text-xs font-bold border transition-colors",
                          pdfOrientation === "portrait"
                            ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                        )}
                      >
                        Khổ dọc
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setPdfOrientation("landscape");
                          setPdfConfigSaved(false);
                        }}
                        className={cn(
                          "px-3 py-2 rounded-lg text-xs font-bold border transition-colors",
                          pdfOrientation === "landscape"
                            ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                            : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                        )}
                      >
                        Khổ ngang
                      </button>
                    </div>
                  </div>
                </div>

                {/* 4 Independent Margins (cm) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                  {[
                    { label: "Lề trên", value: pdfMarginTop, setter: setPdfMarginTop },
                    { label: "Lề dưới", value: pdfMarginBottom, setter: setPdfMarginBottom },
                    { label: "Lề trái", value: pdfMarginLeft, setter: setPdfMarginLeft },
                    { label: "Lề phải", value: pdfMarginRight, setter: setPdfMarginRight },
                  ].map((item) => (
                    <div key={item.label} className="space-y-2">
                      <div className="flex justify-between items-center gap-2">
                        <label className="text-xs font-bold text-slate-600 uppercase tracking-wider whitespace-nowrap">{item.label}</label>
                        <div className="flex items-center gap-1 shrink-0">
                          <input
                            type="number"
                            min={0}
                            max={5}
                            step={0.1}
                            value={item.value / 10}
                            onChange={(e) => {
                              const cm = parseFloat(e.target.value);
                              const nextMm = Number.isFinite(cm)
                                ? Math.min(50, Math.max(0, Math.round(cm * 10)))
                                : 0;
                              item.setter(nextMm);
                              setPdfConfigSaved(false);
                            }}
                            className="w-14 px-1.5 py-0.5 text-center text-xs font-bold text-indigo-700 bg-white border border-slate-200 rounded focus:border-indigo-500 outline-none"
                          />
                          <span className="text-[11px] font-bold text-slate-400">cm</span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max="5"
                        step="0.1"
                        value={item.value / 10}
                        onChange={(e) => {
                          item.setter(Math.round(parseFloat(e.target.value) * 10));
                          setPdfConfigSaved(false);
                        }}
                        className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                      />
                      <div className="flex justify-between text-[10px] text-slate-400 font-medium">
                        <span>0cm</span>
                        <span>2.5cm</span>
                        <span>5cm</span>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Font Sizes */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-200/70">
                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Font chữ chung (pt)</label>
                      <span className="text-sm font-bold text-indigo-600">{pdfFontSizeBase}pt</span>
                    </div>
                    <input
                      type="range"
                      min="8"
                      max="24"
                      step="1"
                      value={pdfFontSizeBase}
                      onChange={(e) => {
                        setPdfFontSizeBase(Number(e.target.value));
                        setPdfConfigSaved(false);
                      }}
                      className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                    />
                    <div className="flex justify-between text-[10px] text-slate-400 font-medium">
                      <span>8pt</span>
                      <span>16pt</span>
                      <span>24pt</span>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Font nhận xét (pt)</label>
                      <span className="text-sm font-bold text-indigo-600">{pdfFontSizeFeedback}pt</span>
                    </div>
                    <input
                      type="range"
                      min="8"
                      max="20"
                      step="1"
                      value={pdfFontSizeFeedback}
                      onChange={(e) => {
                        setPdfFontSizeFeedback(Number(e.target.value));
                        setPdfConfigSaved(false);
                      }}
                      className="w-full h-2 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-indigo-600"
                    />
                    <div className="flex justify-between text-[10px] text-slate-400 font-medium">
                      <span>8pt</span>
                      <span>14pt</span>
                      <span>20pt</span>
                    </div>
                  </div>
                </div>

                {/* Action buttons: Save / Reset */}
                <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                  {pdfConfigSaved && (
                    <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-600 mr-1">
                      <Check size={14} strokeWidth={3} />
                      Đã lưu cấu hình
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={resetPdfConfig}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold text-slate-600 bg-white border border-slate-200 hover:bg-slate-100 transition-colors"
                  >
                    <RotateCcw size={13} />
                    Mặc định
                  </button>
                  <button
                    type="button"
                    onClick={savePdfConfig}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold text-white bg-indigo-600 hover:bg-indigo-700 transition-colors shadow-sm"
                  >
                    <Save size={13} />
                    Lưu cấu hình
                  </button>
                </div>
              </div>

              <div className="px-6 py-3.5 bg-indigo-50/50 border-t border-indigo-100 flex items-center gap-2">
                <Sparkles size={14} className="text-indigo-400 shrink-0" />
                <p className="text-[11px] text-indigo-700 font-medium">
                  <strong>Mẹo:</strong> Giảm kích thước phông chữ và lề trang nếu Thầy/Cô muốn bài thi hiển thị nhiều nội dung hơn trên một trang giấy. Bấm <strong>Lưu cấu hình</strong> để dùng lại cho những lần sau.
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

              {/* Missing Students Attendance Panel */}
              {selectedExam && missingAttendance.totalRoster > 0 && (
                missingAttendance.list.length === 0 ? (
                  <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-4 py-3 flex items-center gap-2.5 text-emerald-800 shadow-sm">
                    <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                    <p className="text-xs font-bold">
                      Tất cả {missingAttendance.totalRoster} học sinh{" "}
                      {selectedClassId === "all"
                        ? "các lớp được giao"
                        : `lớp ${classes.find((c) => c.id === selectedClassId)?.name || ""}`}{" "}
                      đã hoàn thành bài thi!
                    </p>
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl border border-rose-200/80 shadow-sm overflow-hidden relative">
                    <div className="absolute top-0 left-0 w-1 h-full bg-rose-500" />
                    <div className="px-4 sm:px-5 py-3 bg-rose-50/50 border-b border-rose-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="inline-flex items-center gap-1.5 text-xs font-black text-rose-700">
                          <XCircle size={15} className="shrink-0" />
                          Chưa làm bài: {missingAttendance.list.length} học sinh
                        </span>
                        {selectedClassId === "all" && missingAttendance.byClass.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {missingAttendance.byClass.map((group) => (
                              <span
                                key={group.classId}
                                className="text-[10px] font-bold text-rose-700 bg-white border border-rose-200 px-2 py-0.5 rounded-md"
                              >
                                Lớp {group.className}: {group.count}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleCopyMissingStudents()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-rose-200 text-rose-700 hover:bg-rose-100 text-[10px] font-bold transition-colors"
                          title="Sao chép danh sách học sinh chưa làm bài để gửi thông báo"
                        >
                          {copiedMissing ? <Check size={12} strokeWidth={3} /> : <Copy size={12} />}
                          {copiedMissing ? "Đã sao chép" : "Sao chép danh sách"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowMissingStudents((prev) => !prev)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-50 text-[10px] font-bold transition-colors"
                        >
                          {showMissingStudents ? (
                            <>
                              Ẩn <ChevronUp size={13} />
                            </>
                          ) : (
                            <>
                              Hiện <ChevronDown size={13} />
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                    {showMissingStudents && (
                      <div className="p-3 sm:p-4 max-h-60 overflow-y-auto custom-scrollbar">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {missingAttendance.list.map((item) => (
                            <div
                              key={`${item.classId}-${item.studentId}-${item.stt}`}
                              className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-rose-50/40 border border-rose-100 hover:border-rose-300 transition-colors"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="w-6 h-6 rounded-md bg-white border border-rose-200 text-rose-600 text-[10px] font-black flex items-center justify-center shrink-0 tabular-nums">
                                  {item.stt}
                                </span>
                                <span className="text-xs font-bold text-slate-800 truncate" title={item.studentName}>
                                  {item.studentName}
                                </span>
                              </div>
                              <span className="text-[10px] font-bold text-slate-600 bg-white border border-slate-200 px-2 py-0.5 rounded shrink-0">
                                {item.className}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )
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

                    <div className="flex flex-wrap items-center gap-1.5 border-l border-slate-100 pl-2">
                      <button
                        type="button"
                        onClick={handleBulkAutoFeedbackClick}
                        disabled={sortedDisplaySubmissions.length === 0 || isBulkCommenting || isSaving}
                        className="bg-violet-600 text-white px-3 py-1.5 rounded-lg text-[9px] font-bold hover:bg-violet-700 transition-all shadow-md flex items-center gap-1 disabled:opacity-50"
                        title="Tự động chọn ngẫu nhiên nhận xét phù hợp với điểm cho cả lớp đang hiển thị"
                      >
                        <Sparkles size={12} />
                        {isBulkCommenting ? "ĐANG NHẬN XÉT..." : "TỰ ĐỘNG NHẬN XÉT"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowBulkPracticeModal(true)}
                        disabled={!selectedExam || sortedDisplaySubmissions.length === 0 || isSaving}
                        className="bg-amber-600 text-white px-3 py-1.5 rounded-lg text-[9px] font-bold hover:bg-amber-700 transition-all shadow-md flex items-center gap-1 disabled:opacity-50"
                        title="Nhập điểm thực hành / tự luận cho nhiều học sinh cùng lúc"
                      >
                        <Edit3 size={12} />
                        NHẬP ĐIỂM THỰC HÀNH
                      </button>
                      <button
                        type="button"
                        onClick={exportAllDetailedMergedPDF}
                        disabled={sortedDisplaySubmissions.length === 0 || Boolean(mergedPdfProgress) || loading}
                        className="bg-teal-600 text-white px-3 py-1.5 rounded-lg text-[9px] font-bold hover:bg-teal-700 transition-all shadow-md flex items-center gap-1 disabled:opacity-50"
                        title="Gộp tất cả bài làm chi tiết đang hiển thị thành 1 file PDF duy nhất để tiện in ấn"
                      >
                        <Printer size={12} />
                        {mergedPdfProgress
                          ? `ĐANG GỘP (${mergedPdfProgress.current}/${mergedPdfProgress.total})...`
                          : "GỘP 1 FILE PDF"}
                      </button>
                      <button
                        onClick={exportAllDetailedPDFs}
                        disabled={sortedDisplaySubmissions.length === 0 || Boolean(mergedPdfProgress)}
                        className="bg-slate-800 text-white px-3 py-1.5 rounded-lg text-[9px] font-bold hover:bg-slate-900 transition-all shadow-md flex items-center gap-1 disabled:opacity-50"
                        title="Tải tất cả bài làm chi tiết dạng xem lại bài (PDF - ZIP)"
                      >
                        <FileText size={12} />
                        TẢI TẤT CẢ (ZIP)
                      </button>
                      <button
                        onClick={exportAllDetailedDocx}
                        disabled={sortedDisplaySubmissions.length === 0}
                        className="bg-indigo-600 text-white px-3 py-1.5 rounded-lg text-[9px] font-bold hover:bg-indigo-700 transition-all shadow-md flex items-center gap-1 disabled:opacity-50"
                        title="Tải tất cả bài làm chi tiết dạng xem lại bài (Word)"
                      >
                        <FileText size={12} />
                        WORD CHI TIẾT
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
                {(() => {
                  if (!selectedExam || sortedDisplaySubmissions.length === 0) return null;
                  const examTotal = calculateExamTotalPoints(selectedExam);
                  const mismatchCount = sortedDisplaySubmissions.filter(
                    (sub) =>
                      Math.round(Number(sub.score || 0) * 100) / 100 !==
                      calculateRawSubmissionScore(selectedExam.questions, sub.answers, sub.manualGrades)
                  ).length;
                  if (mismatchCount === 0) return null;
                  return (
                    <div className="px-6 py-2.5 bg-amber-50 border-b border-amber-200/80 flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold text-amber-800">
                        Phát hiện <span className="font-black">{mismatchCount}</span> bài làm đang lưu điểm cũ chưa khớp với thang điểm thực tế ({formatPoints(examTotal)} điểm, làm tròn số nguyên).
                      </p>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => void handleRecalculateDisplayedScores()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-600 text-white text-[10px] font-bold uppercase tracking-wider hover:bg-amber-700 transition-colors disabled:opacity-50"
                      >
                        <RotateCcw size={12} />
                        {isSaving ? "Đang tính lại..." : "Tính lại điểm đúng"}
                      </button>
                    </div>
                  );
                })()}
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 text-slate-600 border-b border-slate-100">
                        <th className="px-4 py-3 font-black text-[9px] uppercase tracking-widest opacity-80 text-center w-12">STT</th>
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
                          <td colSpan={6} className="px-6 py-12 text-center text-[#9A9A8C] text-xs italic bg-slate-50/50">Chưa có bài nộp.</td>
                        </tr>
                      ) : (
                        sortedDisplaySubmissions.map((sub, index) => (
                          <tr key={sub.id} className="border-b border-slate-50 hover:bg-blue-50/20 transition-colors group">
                            <td className="px-4 py-3.5 text-center text-[11px] font-black text-slate-500 tabular-nums">
                              {getDisplayStt(sub, index)}
                            </td>
                            <td className="px-6 py-3.5">
                              <div className="font-bold text-slate-800 text-xs">
                                {sub.studentName}
                              </div>
                              {sub.feedback && sub.feedback.trim() && (
                                <p
                                  className="font-handwriting-vn text-[18px] leading-snug text-[#1D4ED8] truncate max-w-[280px] mt-0.5"
                                  title={sub.feedback}
                                >
                                  {sub.feedback}
                                </p>
                              )}
                            </td>
                            <td className="px-6 py-3.5">
                              <span className="text-[10px] font-bold text-slate-500 bg-slate-100 px-1.5 py-0.5 rounded">
                                {classes.find(c => c.id === sub.classId)?.name || "N/A"}
                              </span>
                            </td>
                            <td className="px-6 py-3.5">
                              {(() => {
                                const examTotal = calculateExamTotalPoints(selectedExam);
                                const effectiveScore = getEffectiveScore(sub);
                                const ratio = examTotal > 0 ? effectiveScore / examTotal : 0;
                                return (
                                  <span className={cn(
                                    "px-2 py-0.5 rounded-full text-[10px] font-bold",
                                    ratio >= 0.8 ? "bg-emerald-100 text-emerald-700" : ratio >= 0.5 ? "bg-amber-100 text-amber-700" : "bg-rose-100 text-rose-700"
                                  )}>
                                    {formatScore(effectiveScore)}{examTotal > 0 && examTotal !== 10 ? ` / ${formatPoints(examTotal)}` : ""}
                                  </span>
                                );
                              })()}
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
                                  Xem bài
                                </button>
                                <button
                                  onClick={() => exportSingleSubmissionToPDF(sub)}
                                  className="bg-slate-800 text-white px-2.5 py-1.5 rounded-lg font-bold text-[9px] uppercase tracking-widest hover:bg-slate-900 transition-all shadow-sm flex items-center gap-1"
                                  title="Xuất PDF bài làm giống màn hình xem lại bài"
                                >
                                  <FileText size={12} />
                                  PDF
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


      {/* Bulk Auto-Comment Confirmation Modal */}
      {showBulkCommentConfirm && (() => {
        const total = sortedDisplaySubmissions.length;
        const alreadyCount = sortedDisplaySubmissions.filter((s) => s.feedback && s.feedback.trim().length > 0).length;
        const emptyCount = total - alreadyCount;
        const targetName =
          selectedClassId === "all"
            ? "tất cả lớp đang hiển thị"
            : classes.find((c) => c.id === selectedClassId)?.name || "lớp đang chọn";
        return (
          <div className="fixed inset-0 z-[9995] bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl border border-slate-100 shadow-2xl max-w-md w-full p-5 space-y-4">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-violet-50 text-violet-600 flex items-center justify-center shrink-0">
                  <Sparkles size={20} />
                </div>
                <div className="space-y-1">
                  <h3 className="font-serif text-base font-black text-slate-900">
                    Tự động nhận xét cho {targetName}
                  </h3>
                  <p className="text-xs text-slate-500 leading-relaxed">
                    Hiện có <span className="font-bold text-slate-800">{alreadyCount}/{total}</span> bài làm đã có nhận xét. Bạn muốn áp dụng như thế nào?
                  </p>
                </div>
              </div>
              <div className="space-y-2">
                {emptyCount > 0 && (
                  <button
                    type="button"
                    disabled={isBulkCommenting}
                    onClick={() => void runBulkAutoFeedback(false)}
                    className="w-full py-2.5 px-4 rounded-xl bg-violet-600 text-white text-xs font-bold hover:bg-violet-700 transition-colors disabled:opacity-50"
                  >
                    Chỉ nhận xét {emptyCount} bài chưa có nhận xét
                  </button>
                )}
                <button
                  type="button"
                  disabled={isBulkCommenting}
                  onClick={() => void runBulkAutoFeedback(true)}
                  className="w-full py-2.5 px-4 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800 transition-colors disabled:opacity-50"
                >
                  Ghi đè ngẫu nhiên cho cả {total} bài làm
                </button>
                <button
                  type="button"
                  onClick={() => setShowBulkCommentConfirm(false)}
                  className="w-full py-2 px-4 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 transition-colors"
                >
                  Hủy
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Bulk Practice Grade Entry Modal */}
      {showBulkPracticeModal && selectedExam && (
        <BulkPracticeGradeModal
          exam={selectedExam}
          submissions={sortedDisplaySubmissions}
          classes={classes}
          targetLabel={
            selectedClassId === "all"
              ? "Tất cả lớp"
              : classes.find((c) => c.id === selectedClassId)?.name || "Lớp đã chọn"
          }
          onClose={() => setShowBulkPracticeModal(false)}
          onSaved={(updates, modeLabel) => {
            const updateMap = new Map(updates.map((u) => [u.id, u]));
            setSubmissions((prev) =>
              prev.map((s) => {
                const u = updateMap.get(s.id);
                return u ? { ...s, manualGrades: u.manualGrades, score: u.score } : s;
              })
            );
            if (selectedSubmission && updateMap.has(selectedSubmission.id)) {
              const u = updateMap.get(selectedSubmission.id)!;
              setSelectedSubmission({
                ...selectedSubmission,
                manualGrades: u.manualGrades,
                score: u.score,
              });
            }
            setShowBulkPracticeModal(false);
            showFeedbackNotice(
              `Đã lưu ${modeLabel} và cập nhật tổng điểm cho ${updates.length} học sinh.`,
              "success"
            );
          }}
        />
      )}

      {/* Submission Detail Modal */}
      {selectedSubmission && (
        <SubmissionReviewModal
          selectedSubmission={selectedSubmission}
          selectedExam={selectedExam}
          classes={classes}
          isEditing={isEditing}
          editingAnswers={editingAnswers}
          setEditingAnswers={setEditingAnswers}
          editingManualGrades={editingManualGrades}
          setEditingManualGrades={setEditingManualGrades}
          editingFeedback={editingFeedback}
          setEditingFeedback={setEditingFeedback}
          isSaving={isSaving}
          onStartEditing={startEditing}
          onCancelEditing={() => setIsEditing(false)}
          onSaveEditing={handleUpdateSubmission}
          onGenerateAutoFeedback={generateAutoFeedback}
          onExportPDF={() => exportSingleSubmissionToPDF()}
          onExportDocx={() => exportSingleSubmissionToDocx()}
          onClose={() => {
            setSelectedSubmission(null);
            setIsEditing(false);
          }}
        />
      )}
    </div>
  );
}
