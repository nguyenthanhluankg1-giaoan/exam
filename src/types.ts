export type QuestionType = "single_choice" | "multiple_choice" | "matching" | "drag_and_drop" | "reorder" | "essay" | "practice";

export interface Question {
  id: string;
  type: QuestionType;
  section?: "MCQ" | "ESSAY";
  text: string;
  options?: string[]; // Used for choices in single/multiple, or left side in matching, or items in reorder
  matchingOptions?: string[]; // Used for right side in matching
  correctAnswer: any; // index (number), array of indices (number[]), mapping (Record<string, string>), or ordered array (string[])
  points: number;
}

export interface Student {
  id: string;
  name: string;
}

export interface Class {
  id: string;
  name: string;
  code: string;
  teacherId: string;
  academicYearId?: string;
  students: Student[];
  createdAt: Date;
}

export interface Exam {
  id: string;
  title: string;
  teacherId: string;
  academicYearId?: string;
  grade: string;
  subject: string;
  classIds: string[];
  questions: Question[];
  createdAt: Date;
  isActive: boolean;
  shuffle?: boolean;
  duration?: number; // Duration in minutes
}

export interface Submission {
  id: string;
  examId: string;
  studentId: string;
  studentName: string;
  schoolName?: string;
  classId: string;
  academicYearId?: string;
  answers: Record<string, any>;
  manualGrades?: Record<string, number>; // Points awarded manually for essay/practice
  score: number;
  feedback?: string;
  submittedAt: Date;
}

export interface AcademicYear {
  id: string;
  name: string;
  isCurrent: boolean;
  teacherId: string;
  createdAt: Date;
}

export interface Teacher {
  uid: string;
  email: string;
  displayName: string;
  role: "teacher";
}

export interface CommentTemplate {
  id: string;
  teacherId: string;
  minScore: number;
  maxScore: number;
  text: string;
}
