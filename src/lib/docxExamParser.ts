import JSZip from "jszip";
import { Question } from "../types";

export interface ParsedDocxQuestion extends Question {
  originalNumber?: number;
  answerAutoDetected: boolean;
  answerSource?: "star" | "answer_key" | "underline" | "highlight" | "color" | "bold";
}

export interface DocxParseResult {
  questions: ParsedDocxQuestion[];
  warnings: string[];
}

interface TextRunMeta {
  text: string;
  bold: boolean;
  underline: boolean;
  highlight: boolean;
  colored: boolean;
}

interface ParsedParagraph {
  text: string;
  runs: TextRunMeta[];
  bold: boolean;
  underline: boolean;
  highlight: boolean;
  colored: boolean;
}

interface DraftOption {
  letter: string;
  text: string;
  starMarked: boolean;
  underline: boolean;
  highlight: boolean;
  colored: boolean;
  bold: boolean;
}

interface DraftQuestion {
  originalNumber?: number;
  text: string;
  points: number;
  pointsExplicit: boolean;
  options: DraftOption[];
}

const getLocalName = (el: Element): string => el.localName || el.nodeName.replace(/^.*:/, "");

const getChildrenByLocalName = (parent: Element, localName: string): Element[] => {
  const result: Element[] = [];
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (getLocalName(child) === localName) {
      result.push(child);
    }
  }
  return result;
};

const findFirstChild = (parent: Element, localName: string): Element | null => {
  for (let i = 0; i < parent.children.length; i++) {
    const child = parent.children[i];
    if (getLocalName(child) === localName) return child;
  }
  return null;
};

const isTrueToggle = (el: Element | null): boolean => {
  if (!el) return false;
  const val = el.getAttribute("w:val") ?? el.getAttribute("val");
  if (val === null) return true;
  return val !== "0" && val.toLowerCase() !== "false" && val.toLowerCase() !== "none";
};

const isAccentColor = (hex: string | null): boolean => {
  if (!hex) return false;
  const clean = hex.replace("#", "").trim().toLowerCase();
  if (clean === "auto" || clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if ([r, g, b].some((n) => Number.isNaN(n))) return false;
  // Ignore black, near-black, white, and neutral dark grays
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max < 80) return false;
  if (max - min < 35) return false;
  return true;
};

const extractRunStyle = (rPr: Element | null) => {
  if (!rPr) {
    return { bold: false, underline: false, highlight: false, colored: false };
  }
  const bEl = findFirstChild(rPr, "b");
  const uEl = findFirstChild(rPr, "u");
  const hlEl = findFirstChild(rPr, "highlight");
  const shdEl = findFirstChild(rPr, "shd");
  const colorEl = findFirstChild(rPr, "color");

  const bold = isTrueToggle(bEl);
  const underline = isTrueToggle(uEl);
  const hlVal = hlEl?.getAttribute("w:val") ?? hlEl?.getAttribute("val") ?? null;
  const shdFill = shdEl?.getAttribute("w:fill") ?? shdEl?.getAttribute("fill") ?? null;
  const highlight =
    (hlVal !== null && hlVal.toLowerCase() !== "none") ||
    (shdFill !== null &&
      shdFill.toLowerCase() !== "auto" &&
      shdFill.toLowerCase() !== "ffffff" &&
      shdFill.toLowerCase() !== "clear");
  const colorVal = colorEl?.getAttribute("w:val") ?? colorEl?.getAttribute("val") ?? null;
  const colored = isAccentColor(colorVal);

  return { bold, underline, highlight, colored };
};

const extractParagraphsFromElement = (container: Element, out: ParsedParagraph[]) => {
  for (let i = 0; i < container.children.length; i++) {
    const child = container.children[i];
    const name = getLocalName(child);
    if (name === "p") {
      const runs: TextRunMeta[] = [];
      let fullText = "";

      const walkRunContainer = (node: Element) => {
        for (let j = 0; j < node.children.length; j++) {
          const item = node.children[j];
          const itemName = getLocalName(item);
          if (itemName === "r") {
            const style = extractRunStyle(findFirstChild(item, "rPr"));
            let runText = "";
            for (let k = 0; k < item.children.length; k++) {
              const part = item.children[k];
              const partName = getLocalName(part);
              if (partName === "t") {
                runText += part.textContent || "";
              } else if (partName === "tab") {
                runText += "\t";
              } else if (partName === "br" || partName === "cr") {
                runText += "\n";
              }
            }
            if (runText.length > 0) {
              runs.push({ text: runText, ...style });
              fullText += runText;
            }
          } else if (itemName === "hyperlink" || itemName === "ins" || itemName === "smartTag" || itemName === "sdt" || itemName === "sdtContent") {
            walkRunContainer(item);
          }
        }
      };

      walkRunContainer(child);

      // Split paragraphs containing explicit manual line breaks into separate logical lines
      if (fullText.includes("\n")) {
        let currentText = "";
        let currentRuns: TextRunMeta[] = [];
        const flushLine = () => {
          const nonSpace = currentRuns.filter((r) => r.text.trim().length > 0);
          out.push({
            text: currentText,
            runs: currentRuns,
            bold: nonSpace.length > 0 && nonSpace.some((r) => r.bold),
            underline: nonSpace.some((r) => r.underline),
            highlight: nonSpace.some((r) => r.highlight),
            colored: nonSpace.some((r) => r.colored),
          });
          currentText = "";
          currentRuns = [];
        };

        runs.forEach((run) => {
          const parts = run.text.split("\n");
          parts.forEach((part, idx) => {
            if (idx > 0) flushLine();
            if (part.length > 0) {
              currentText += part;
              currentRuns.push({ ...run, text: part });
            }
          });
        });
        flushLine();
      } else {
        const nonSpace = runs.filter((r) => r.text.trim().length > 0);
        out.push({
          text: fullText,
          runs,
          bold: nonSpace.length > 0 && nonSpace.some((r) => r.bold),
          underline: nonSpace.some((r) => r.underline),
          highlight: nonSpace.some((r) => r.highlight),
          colored: nonSpace.some((r) => r.colored),
        });
      }
    } else if (name === "tbl") {
      const rows = getChildrenByLocalName(child, "tr");
      rows.forEach((tr) => {
        const cells = getChildrenByLocalName(tr, "tc");
        cells.forEach((tc) => extractParagraphsFromElement(tc, out));
      });
    } else if (name === "sdt" || name === "sdtContent") {
      extractParagraphsFromElement(child, out);
    }
  }
};

const getSliceStyle = (runs: TextRunMeta[], startIdx: number, endIdx: number) => {
  let cursor = 0;
  let hasAnyNonSpace = false;
  let underline = false;
  let highlight = false;
  let colored = false;
  let boldNonSpaceChars = 0;
  let totalNonSpaceChars = 0;

  for (const run of runs) {
    const runStart = cursor;
    const runEnd = cursor + run.text.length;
    cursor = runEnd;

    const overlapStart = Math.max(startIdx, runStart);
    const overlapEnd = Math.min(endIdx, runEnd);
    if (overlapEnd <= overlapStart) continue;

    const segment = run.text.slice(overlapStart - runStart, overlapEnd - runStart);
    const nonSpaceLen = segment.replace(/\s/g, "").length;
    if (nonSpaceLen === 0) continue;

    hasAnyNonSpace = true;
    totalNonSpaceChars += nonSpaceLen;
    if (run.bold) boldNonSpaceChars += nonSpaceLen;
    if (run.underline) underline = true;
    if (run.highlight) highlight = true;
    if (run.colored) colored = true;
  }

  return {
    underline: hasAnyNonSpace && underline,
    highlight: hasAnyNonSpace && highlight,
    colored: hasAnyNonSpace && colored,
    bold: hasAnyNonSpace && totalNonSpaceChars > 0 && boldNonSpaceChars / totalNonSpaceChars >= 0.7,
  };
};

const extractPoints = (text: string, defaultPoints: number): { cleanText: string; points: number; explicit: boolean } => {
  const patterns = [
    /[\(\[]\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ|diem|pts?|points?)\s*[\)\]]\s*$/i,
    /[\(\[]\s*(\d+(?:[.,]\d+)?)\s*(?:điểm|đ|diem|pts?|points?)\s*[\)\]]/i,
  ];
  for (const re of patterns) {
    const match = text.match(re);
    if (match) {
      const value = Number(match[1].replace(",", "."));
      if (Number.isFinite(value) && value >= 0) {
        const cleanText = text.replace(match[0], "").replace(/\s{2,}/g, " ").trim();
        return { cleanText, points: Math.round(value * 100) / 100, explicit: true };
      }
    }
  }
  return { cleanText: text.trim(), points: defaultPoints, explicit: false };
};

const isSectionHeaderLine = (line: string): boolean => {
  const t = line.trim();
  if (!t) return false;
  return /^(?:PHẦN|PART)\s+[IVX0-9]+/i.test(t) ||
    /^[IVX]+\s*[.)]\s*(?:PHẦN\s+)?(?:TRẮC NGHIỆM|TỰ LUẬN|THỰC HÀNH|LÝ THUYẾT|ĐỀ THI)/i.test(t) ||
    /^(?:---+|===+)\s*(?:HẾT|END)?\s*(?:---+|===+)$/i.test(t) ||
    /^HẾT\.?$/i.test(t);
};

const isAnswerKeyHeading = (line: string): boolean => {
  const t = line.trim();
  return /^(?:ĐÁP\s*ÁN|HƯỚNG\s*DẪN\s*CHẤM|BẢNG\s*ĐÁP\s*ÁN)(?:\s*[:\-–].*)?$/i.test(t);
};

// Matches one or more options inside a single line (e.g. "A. ...  B. ...  C. ...  D. ...")
const splitOptionsInLine = (
  p: ParsedParagraph
): { matches: { start: number; end: number; starMarked: boolean; letter: string; text: string }[] } => {
  const text = p.text;
  // Option marker at start of line, or preceded by a tab or 2+ spaces
  const markerRegex = /(?:^|\t|\s{2,})(\*?)([A-Fa-f])(\*?)\s*[.)]\s+/g;
  const rawMarkers: { markerStart: number; textStart: number; starMarked: boolean; letter: string }[] = [];

  let m: RegExpExecArray | null;
  while ((m = markerRegex.exec(text)) !== null) {
    const fullPrefix = m[0];
    const leadingWhitespaceLen = fullPrefix.length - fullPrefix.replace(/^\s+/, "").length;
    const markerStart = m.index + leadingWhitespaceLen;
    rawMarkers.push({
      markerStart,
      textStart: m.index + fullPrefix.length,
      starMarked: Boolean(m[1] || m[3]),
      letter: m[2].toUpperCase(),
    });
  }

  // Must start with an option at the beginning of the trimmed line to avoid false matches inside prose
  const firstTrimmedStart = text.search(/\S/);
  if (rawMarkers.length === 0 || rawMarkers[0].markerStart !== firstTrimmedStart) {
    return { matches: [] };
  }

  const matches = rawMarkers.map((item, idx) => {
    const end = idx + 1 < rawMarkers.length ? rawMarkers[idx + 1].markerStart : text.length;
    const optText = text.slice(item.textStart, end).trim();
    return {
      start: item.markerStart,
      end,
      starMarked: item.starMarked,
      letter: item.letter,
      text: optText,
    };
  });

  return { matches };
};

export async function parseDocxExamFile(
  file: File,
  defaultPoints = 0.5
): Promise<DocxParseResult> {
  const arrayBuffer = await file.arrayBuffer();
  const zip = await JSZip.loadAsync(arrayBuffer);
  const docXmlFile = zip.file("word/document.xml");

  if (!docXmlFile) {
    throw new Error("Tệp không phải định dạng Word (.docx) hợp lệ.");
  }

  const xmlText = await docXmlFile.async("text");
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, "application/xml");

  const parserError = xmlDoc.getElementsByTagName("parsererror")[0];
  if (parserError) {
    throw new Error("Không thể đọc nội dung XML bên trong tệp Word.");
  }

  const body = Array.from(xmlDoc.documentElement.children).find(
    (el) => getLocalName(el) === "body"
  );
  if (!body) {
    throw new Error("Không tìm thấy nội dung văn bản trong tệp Word.");
  }

  const paragraphs: ParsedParagraph[] = [];
  extractParagraphsFromElement(body, paragraphs);

  const drafts: DraftQuestion[] = [];
  const answerKey = new Map<number, string>();
  const warnings: string[] = [];

  let current: DraftQuestion | null = null;
  let inAnswerKey = false;

  const flushCurrent = () => {
    if (current) {
      if (current.text.trim().length > 0 || current.options.length > 0) {
        drafts.push(current);
      }
      current = null;
    }
  };

  for (const p of paragraphs) {
    const trimmed = p.text.trim();
    if (!trimmed) continue;

    if (isAnswerKeyHeading(trimmed)) {
      flushCurrent();
      inAnswerKey = true;
      continue;
    }

    if (inAnswerKey) {
      const pairRegex = /(?:Câu|Bài)?\s*(\d+)\s*[-.:)\s]\s*([A-Fa-f])(?![a-zA-Z0-9])/gi;
      let match: RegExpExecArray | null;
      while ((match = pairRegex.exec(trimmed)) !== null) {
        answerKey.set(Number(match[1]), match[2].toUpperCase());
      }
      continue;
    }

    if (isSectionHeaderLine(trimmed)) {
      flushCurrent();
      continue;
    }

    // Check if paragraph starts a new question: "Câu 6. ..." or "Bài 1: ..."
    const qMatch = trimmed.match(/^(?:Câu|Bài)\s*(\d+)\s*[.:)\-–]\s*(.*)$/i);
    if (qMatch) {
      flushCurrent();
      const origNum = Number(qMatch[1]);
      const rest = qMatch[2].trim();
      const { cleanText, points, explicit } = extractPoints(rest, defaultPoints);
      current = {
        originalNumber: origNum,
        text: cleanText,
        points,
        pointsExplicit: explicit,
        options: [],
      };
      continue;
    }

    // Check for inline answer hint right below question options, e.g., "Đáp án: C"
    const inlineAnsMatch = trimmed.match(/^Đáp\s*án\s*[:\-–]\s*([A-Fa-f])(?:\b|$)/i);
    if (inlineAnsMatch && current && current.originalNumber !== undefined) {
      answerKey.set(current.originalNumber, inlineAnsMatch[1].toUpperCase());
      continue;
    }

    if (!current) continue;

    // Check if line contains one or more options (A. / B. / C. / D.)
    const { matches: optMatches } = splitOptionsInLine(p);
    if (optMatches.length > 0) {
      optMatches.forEach((om) => {
        const style = getSliceStyle(p.runs, om.start, om.end);
        current!.options.push({
          letter: om.letter,
          text: om.text,
          starMarked: om.starMarked,
          ...style,
        });
      });
      continue;
    }

    // Continuation line: attach to last option if options started, otherwise to question text
    if (current.options.length > 0) {
      const lastOpt = current.options[current.options.length - 1];
      lastOpt.text = `${lastOpt.text} ${trimmed}`.trim();
    } else {
      const combined = `${current.text} ${trimmed}`.trim();
      if (!current.pointsExplicit) {
        const extracted = extractPoints(combined, defaultPoints);
        current.text = extracted.cleanText;
        current.points = extracted.points;
        current.pointsExplicit = extracted.explicit;
      } else {
        current.text = combined;
      }
    }
  }

  flushCurrent();

  if (drafts.length === 0) {
    warnings.push(
      "Không tìm thấy câu hỏi nào đúng định dạng (ví dụ: \"Câu 1. Nội dung câu hỏi? (0.5 điểm)\" theo sau là A., B., C., D.)."
    );
    return { questions: [], warnings };
  }

  const questions: ParsedDocxQuestion[] = drafts.map((d, idx) => {
    const id = `docx_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 7)}`;

    if (d.options.length >= 2) {
      let correctIdx = 0;
      let answerAutoDetected = false;
      let answerSource: ParsedDocxQuestion["answerSource"];

      // Priority 1: Star-marked option (*C. or C*.)
      const starIdx = d.options.findIndex((o) => o.starMarked);
      if (starIdx !== -1) {
        correctIdx = starIdx;
        answerAutoDetected = true;
        answerSource = "star";
      }

      // Priority 2: Answer key section / inline "Đáp án: C"
      if (!answerAutoDetected && d.originalNumber !== undefined && answerKey.has(d.originalNumber)) {
        const keyLetter = answerKey.get(d.originalNumber)!;
        const foundIdx = d.options.findIndex((o) => o.letter === keyLetter);
        if (foundIdx !== -1) {
          correctIdx = foundIdx;
          answerAutoDetected = true;
          answerSource = "answer_key";
        }
      }

      // Priority 3: Highlighted / shaded option (when strictly fewer than all are highlighted)
      if (!answerAutoDetected) {
        const hlIndices = d.options.map((o, i) => (o.highlight ? i : -1)).filter((i) => i !== -1);
        if (hlIndices.length === 1) {
          correctIdx = hlIndices[0];
          answerAutoDetected = true;
          answerSource = "highlight";
        }
      }

      // Priority 4: Underlined option (only 1 underlined)
      if (!answerAutoDetected) {
        const uIndices = d.options.map((o, i) => (o.underline ? i : -1)).filter((i) => i !== -1);
        if (uIndices.length === 1) {
          correctIdx = uIndices[0];
          answerAutoDetected = true;
          answerSource = "underline";
        }
      }

      // Priority 5: Colored text option (e.g. red answer, only 1 colored)
      if (!answerAutoDetected) {
        const cIndices = d.options.map((o, i) => (o.colored ? i : -1)).filter((i) => i !== -1);
        if (cIndices.length === 1) {
          correctIdx = cIndices[0];
          answerAutoDetected = true;
          answerSource = "color";
        }
      }

      // Priority 6: Bold option (only 1 bold)
      if (!answerAutoDetected) {
        const bIndices = d.options.map((o, i) => (o.bold ? i : -1)).filter((i) => i !== -1);
        if (bIndices.length === 1) {
          correctIdx = bIndices[0];
          answerAutoDetected = true;
          answerSource = "bold";
        }
      }

      return {
        id,
        originalNumber: d.originalNumber,
        type: "single_choice",
        section: "MCQ",
        text: d.text,
        options: d.options.map((o) => o.text),
        correctAnswer: correctIdx,
        points: d.points,
        answerAutoDetected,
        answerSource,
      };
    }

    // No A/B/C/D options -> practice or essay
    const isPractice = /thực\s*hành/i.test(d.text);
    return {
      id,
      originalNumber: d.originalNumber,
      type: isPractice ? "practice" : "essay",
      section: "ESSAY",
      text: d.text,
      options: [],
      correctAnswer: "",
      points: d.points,
      answerAutoDetected: true,
    };
  });

  const missingAnswerCount = questions.filter(
    (q) => q.type === "single_choice" && !q.answerAutoDetected
  ).length;
  if (missingAnswerCount > 0) {
    warnings.push(
      `Có ${missingAnswerCount} câu trắc nghiệm chưa nhận diện được đáp án đúng tự động. Bạn có thể chọn nhanh ngay bên dưới trước khi nhập vào đề.`
    );
  }

  return { questions, warnings };
}
