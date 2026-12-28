import React, { useState, useEffect } from "react";
import { collection, addDoc, query, where, getDocs, deleteDoc, doc, updateDoc, Timestamp } from "firebase/firestore";
import { db, auth, OperationType, handleFirestoreError } from "../lib/firebase";
import { Class, Student } from "../types";
import { Plus, Trash2, Users, Upload, X, Pencil, Check } from "lucide-react";
import Papa from "papaparse";
import { cn } from "../lib/utils";
import { useAcademicYear } from "../lib/AcademicYearContext";

export default function ClassManager() {
  const { currentYear } = useAcademicYear();
  const [classes, setClasses] = useState<Class[]>([]);
  const [newClassName, setNewClassName] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedClass, setSelectedClass] = useState<Class | null>(null);
  const [showAddClass, setShowAddClass] = useState(false);

  const [pastedNames, setPastedNames] = useState("");
  const [showPasteArea, setShowPasteArea] = useState(false);
  const [singleStudentName, setSingleStudentName] = useState("");
  const [isAddingSingle, setIsAddingSingle] = useState(false);

  const [editingClassId, setEditingClassId] = useState<string | null>(null);
  const [editingClassName, setEditingClassName] = useState("");
  const [isSavingClassName, setIsSavingClassName] = useState(false);
  const [editClassError, setEditClassError] = useState<string | null>(null);

  useEffect(() => {
    fetchClasses();
  }, []);

  const fetchClasses = async () => {
    if (!auth.currentUser || !currentYear) {
      setClasses([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const q = query(
        collection(db, "classes"), 
        where("teacherId", "==", auth.currentUser.uid),
        where("academicYearId", "==", currentYear.id)
      );
      const querySnapshot = await getDocs(q);
      const classesList: Class[] = [];
      querySnapshot.forEach((doc) => {
        const data = doc.data();
        classesList.push({
          id: doc.id,
          name: data.name,
          code: data.code || "",
          teacherId: data.teacherId,
          students: data.students || [],
          createdAt: data.createdAt?.toDate() || new Date(),
        });
      });
      setClasses(classesList);

      // Automatically migrate legacy class codes that contain letters/symbols to digits only
      const legacyClasses = classesList.filter((cls) => !/^\d+$/.test(cls.code));
      if (legacyClasses.length > 0 && auth.currentUser) {
        const updatedMap = new Map<string, string>();
        for (const cls of legacyClasses) {
          const digitsOnly = cls.code.replace(/\D/g, "");
          const preferred = digitsOnly.length >= 4 ? digitsOnly : undefined;
          try {
            const newCode = await generateUniqueCode(preferred);
            await updateDoc(doc(db, "classes", cls.id), { code: newCode });
            updatedMap.set(cls.id, newCode);
          } catch (err) {
            console.error(`Error migrating class code for ${cls.id}:`, err);
          }
        }
        if (updatedMap.size > 0) {
          setClasses((prev) =>
            prev.map((cls) =>
              updatedMap.has(cls.id) ? { ...cls, code: updatedMap.get(cls.id)! } : cls
            )
          );
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, "classes");
    } finally {
      setLoading(false);
    }
  };

  const generateUniqueCode = async (preferredCode?: string): Promise<string> => {
    const chars = "0123456789";

    if (preferredCode && /^\d+$/.test(preferredCode)) {
      const preferredQ = query(collection(db, "classes"), where("code", "==", preferredCode));
      const preferredSnap = await getDocs(preferredQ);
      if (preferredSnap.empty) {
        return preferredCode;
      }
    }

    let code = "";
    let isUnique = false;
    let attempts = 0;

    while (!isUnique) {
      const length = attempts >= 15 ? 6 : 4;
      code = "";
      for (let i = 0; i < length; i++) {
        code += chars.charAt(Math.floor(Math.random() * chars.length));
      }

      const q = query(collection(db, "classes"), where("code", "==", code));
      const snap = await getDocs(q);
      if (snap.empty) {
        isUnique = true;
      }
      attempts++;
    }
    return code;
  };

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName || !auth.currentUser || !currentYear) return;

    try {
      const code = await generateUniqueCode();
      await addDoc(collection(db, "classes"), {
        name: newClassName,
        code: code,
        teacherId: auth.currentUser.uid,
        academicYearId: currentYear.id,
        students: [],
        createdAt: Timestamp.now(),
      });
      setNewClassName("");
      setShowAddClass(false);
      fetchClasses();
    } catch (error) {
      console.error("Error creating class:", error);
    }
  };

  const handleDeleteClass = async (id: string) => {
    if (!confirm("Bạn có chắc chắn muốn xóa lớp này?")) return;
    try {
      await deleteDoc(doc(db, "classes", id));
      fetchClasses();
      if (selectedClass?.id === id) setSelectedClass(null);
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, `classes/${id}`);
    }
  };

  const startEditingClass = (cls: Class) => {
    setEditingClassId(cls.id);
    setEditingClassName(cls.name);
    setEditClassError(null);
  };

  const cancelEditingClass = () => {
    setEditingClassId(null);
    setEditingClassName("");
    setEditClassError(null);
  };

  const handleRenameClass = async (cls: Class) => {
    const trimmed = editingClassName.trim();
    if (!trimmed) {
      setEditClassError("Tên lớp không được để trống.");
      return;
    }
    if (trimmed.length > 100) {
      setEditClassError("Tên lớp tối đa 100 ký tự.");
      return;
    }
    if (trimmed === cls.name) {
      cancelEditingClass();
      return;
    }

    setIsSavingClassName(true);
    setEditClassError(null);
    try {
      await updateDoc(doc(db, "classes", cls.id), { name: trimmed });
      setClasses((prev) =>
        prev.map((item) => (item.id === cls.id ? { ...item, name: trimmed } : item))
      );
      if (selectedClass?.id === cls.id) {
        setSelectedClass({ ...selectedClass, name: trimmed });
      }
      cancelEditingClass();
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `classes/${cls.id}`);
      setEditClassError("Không thể cập nhật tên lớp. Vui lòng thử lại.");
    } finally {
      setIsSavingClassName(false);
    }
  };

  const handleAddSingleStudent = async (classId: string) => {
    if (!singleStudentName.trim() || !auth.currentUser) return;
    setIsAddingSingle(true);

    const newStudent: Student = {
      id: Math.random().toString(36).substr(2, 9),
      name: singleStudentName.trim()
    };

    const classRef = doc(db, "classes", classId);
    const currentClass = classes.find(c => c.id === classId);
    const updatedStudents = [...(currentClass?.students || []), newStudent];

    try {
      await updateDoc(classRef, { students: updatedStudents });
      setSingleStudentName("");
      fetchClasses();
      if (selectedClass?.id === classId) {
        setSelectedClass({ ...selectedClass, students: updatedStudents });
      }
    } catch (error) {
      console.error("Error adding student:", error);
    } finally {
      setIsAddingSingle(false);
    }
  };

  const handlePasteSubmit = async (classId: string) => {
    if (!pastedNames.trim()) return;

    const names = pastedNames
      .split("\n")
      .map(n => n.trim())
      .filter(n => n !== "");

    const newStudents: Student[] = names.map((name) => ({
      id: Math.random().toString(36).substr(2, 9),
      name: name
    }));

    const classRef = doc(db, "classes", classId);
    const currentClass = classes.find(c => c.id === classId);
    const updatedStudents = [...(currentClass?.students || []), ...newStudents];

    try {
      await updateDoc(classRef, { students: updatedStudents });
      setPastedNames("");
      setShowPasteArea(false);
      fetchClasses();
      if (selectedClass?.id === classId) {
        setSelectedClass({ ...selectedClass, students: updatedStudents });
      }
    } catch (error) {
      console.error("Error updating students:", error);
    }
  };

  const handleDeleteStudent = async (classId: string, studentId: string) => {
    if (!confirm("Bạn có chắc chắn muốn xóa học sinh này?")) return;
    
    const classRef = doc(db, "classes", classId);
    const currentClass = classes.find(c => c.id === classId);
    if (!currentClass) return;

    const updatedStudents = currentClass.students.filter(s => s.id !== studentId);

    try {
      await updateDoc(classRef, { students: updatedStudents });
      fetchClasses();
      if (selectedClass?.id === classId) {
        setSelectedClass({ ...selectedClass, students: updatedStudents });
      }
    } catch (error) {
      console.error("Error deleting student:", error);
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>, classId: string) => {
    const file = e.target.files?.[0];
    if (!file) return;

    Papa.parse(file, {
      complete: async (results) => {
        const studentNames: string[] = results.data
          .map((row: any) => (Array.isArray(row) ? row[0] : row.name || row.Name))
          .filter(name => name && typeof name === 'string' && name.trim() !== '');

        const newStudents: Student[] = studentNames.map((name, index) => ({
          id: Math.random().toString(36).substr(2, 9),
          name: name.trim()
        }));

        const classRef = doc(db, "classes", classId);
        const currentClass = classes.find(c => c.id === classId);
        const updatedStudents = [...(currentClass?.students || []), ...newStudents];

        await updateDoc(classRef, { students: updatedStudents });
        fetchClasses();
        if (selectedClass?.id === classId) {
          setSelectedClass({ ...selectedClass, students: updatedStudents });
        }
      },
      header: false
    });
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-700">
      <div className="flex justify-between items-center">
        <div className="flex flex-col">
          <h2 className="text-2xl font-serif text-[#2A2D24]">Quản lý Lớp học</h2>
          {currentYear && (
            <p className="text-[10px] font-black text-blue-600 uppercase tracking-widest mt-1">Năm học: {currentYear.name}</p>
          )}
        </div>
        <button
          onClick={() => setShowAddClass(true)}
          className="flex items-center gap-2 bg-blue-600 text-white px-5 py-2.5 rounded-xl hover:bg-blue-700 transition-all shadow-lg shadow-blue-500/20 font-bold text-sm"
        >
          <Plus size={18} />
          Thêm lớp mới
        </button>
      </div>

      {showAddClass && (
        <div className="bg-white p-6 rounded-[24px] border border-[#E5E0D5] shadow-sm animate-in fade-in slide-in-from-top-4">
          {!currentYear ? (
            <div className="text-center py-4 text-amber-600 font-bold text-xs">
              Vui lòng thiết lập Năm học mới trước khi thêm lớp.
            </div>
          ) : (
            <form onSubmit={handleCreateClass} className="flex gap-3">
            <input
              type="text"
              value={newClassName}
              onChange={(e) => setNewClassName(e.target.value)}
              placeholder="Nhập tên lớp (VD: 12A1)"
              className="flex-1 px-4 py-2.5 border border-[#E5E0D5] rounded-xl focus:ring-2 focus:ring-blue-600 outline-none bg-blue-50/30 text-sm"
              required
            />
            <button
              type="submit"
              className="bg-blue-600 text-white px-6 py-2.5 rounded-xl hover:bg-blue-700 transition-all font-bold text-sm"
            >
              Lưu lớp
            </button>
            <button
              type="button"
              onClick={() => setShowAddClass(false)}
              className="px-6 py-2.5 border border-[#E5E0D5] rounded-xl hover:bg-blue-50 transition-all text-[#6B6B5E] font-medium text-sm"
            >
              Hủy
            </button>
          </form>
          )}
        </div>
      )}

      <div className="flex flex-col gap-3">
        {loading ? (
          <div className="text-center py-12 text-slate-400 text-sm">Đang tải dữ liệu...</div>
        ) : classes.length === 0 ? (
          <div className="text-center py-12 text-slate-400 italic text-sm">Chưa có lớp học nào.</div>
        ) : (
          classes.map((cls) => (
            <div
              key={cls.id}
              className={cn(
                "rounded-[20px] border transition-all cursor-pointer group relative overflow-hidden",
                selectedClass?.id === cls.id 
                  ? "border-[#1E40AF] ring-4 ring-[#1E40AF]/5 bg-white shadow-xl" 
                  : "bg-gradient-to-r from-white via-white to-blue-50/40 border-[#E5E0D5] hover:border-[#1E40AF] hover:shadow-xl hover:shadow-blue-900/5"
              )}
              onClick={() => setSelectedClass(selectedClass?.id === cls.id ? null : cls)}
            >
              <div className="absolute top-0 left-0 w-1 h-full bg-[#1E40AF] opacity-0 group-hover:opacity-100 transition-all duration-300" />
              
              <div className="px-6 py-4 flex flex-col md:flex-row items-center gap-4 relative z-10">
                {/* Left: Icon */}
                <div className="flex items-center gap-4 min-w-fit">
                  <div className={cn(
                    "p-2.5 rounded-lg transition-all duration-300 shadow-sm border border-slate-100",
                    selectedClass?.id === cls.id ? "bg-[#1E40AF] text-white" : "bg-[#F8FAFC] text-[#1E40AF] group-hover:bg-[#1E40AF] group-hover:text-white"
                  )}>
                    <Users size={20} />
                  </div>
                </div>

                {/* Center: Class Info */}
                <div className="flex-1 min-w-0">
                  {editingClassId === cls.id ? (
                    <div
                      className="space-y-1 mb-1"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editingClassName}
                          onChange={(e) => {
                            setEditingClassName(e.target.value);
                            if (editClassError) setEditClassError(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              void handleRenameClass(cls);
                            } else if (e.key === "Escape") {
                              e.preventDefault();
                              cancelEditingClass();
                            }
                          }}
                          maxLength={100}
                          autoFocus
                          disabled={isSavingClassName}
                          placeholder="Nhập tên lớp mới..."
                          className="flex-1 min-w-0 px-3 py-1.5 border border-blue-400 rounded-lg focus:ring-2 focus:ring-blue-500/30 outline-none bg-white text-sm font-bold text-[#1E293B]"
                        />
                        <button
                          type="button"
                          onClick={() => void handleRenameClass(cls)}
                          disabled={isSavingClassName}
                          className="p-1.5 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition-all shrink-0"
                          title="Lưu tên lớp"
                        >
                          <Check size={16} />
                        </button>
                        <button
                          type="button"
                          onClick={cancelEditingClass}
                          disabled={isSavingClassName}
                          className="p-1.5 bg-slate-100 text-slate-600 rounded-lg hover:bg-slate-200 disabled:opacity-50 transition-all shrink-0"
                          title="Hủy"
                        >
                          <X size={16} />
                        </button>
                      </div>
                      {editClassError && (
                        <p className="text-[11px] font-bold text-rose-600">{editClassError}</p>
                      )}
                    </div>
                  ) : (
                    <h3 className="text-lg font-serif text-[#1E293B] truncate group-hover:text-[#1E40AF] transition-colors leading-tight mb-0.5">
                      {cls.name}
                    </h3>
                  )}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <div className="flex items-center gap-1.5 text-[#64748B] text-[10px] font-medium">
                      <Users size={12} className="opacity-70" />
                      <span>Sĩ số: <span className="text-[#334155] font-bold">{cls.students.length}</span></span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[#64748B] text-[10px] font-medium">
                      <span className="text-[9px] font-black uppercase tracking-widest text-[#1E40AF] bg-blue-50 px-2 py-0.5 rounded-md border border-blue-100">Mã: {cls.code}</span>
                    </div>
                  </div>
                </div>

                {/* Right: Actions */}
                <div className="flex items-center gap-2 min-w-fit">
                  {editingClassId !== cls.id && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        startEditingClass(cls);
                      }}
                      className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-all"
                      title="Sửa tên lớp học"
                    >
                      <Pencil size={16} />
                    </button>
                  )}
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteClass(cls.id);
                    }}
                    className="p-1.5 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded-lg transition-all"
                    title="Xóa lớp học"
                  >
                    <Trash2 size={18} />
                  </button>
                  <div className="text-slate-300">
                    <Plus size={18} className={cn("transition-transform duration-300", selectedClass?.id === cls.id ? "rotate-45" : "")} />
                  </div>
                </div>
              </div>

              {selectedClass?.id === cls.id && (
                <div className="px-6 pb-6 animate-in fade-in slide-in-from-top-2 duration-500">
                  <div className="pt-4 border-t border-slate-100 space-y-4">
                    <div className="flex justify-between items-center">
                      <h4 className="font-bold text-sm text-[#1E293B]">Học sinh</h4>
                      <div className="flex items-center gap-3">
                        <button 
                          onClick={(e) => {
                            e.stopPropagation();
                            setShowPasteArea(!showPasteArea);
                          }}
                          title="Sao chép danh sách học sinh từ Word, Excel hoặc tệp văn bản và dán vào đây."
                          className={cn(
                            "flex items-center gap-1.5 text-[10px] px-2.5 py-1 rounded-lg font-bold transition-all",
                            showPasteArea ? "bg-[#1E40AF] text-white" : "text-[#1E40AF] hover:bg-blue-50"
                          )}
                        >
                          <Plus size={12} />
                          Dán danh sách
                        </button>
                        <label 
                          title="Tải tệp CSV (mỗi dòng một tên học sinh) để nhập hàng loạt."
                          className="flex items-center gap-1.5 text-[10px] text-[#1E40AF] hover:bg-blue-50 px-2.5 py-1 rounded-lg font-bold transition-all cursor-pointer"
                        >
                          <Upload size={12} />
                          Tải CSV
                          <input
                            type="file"
                            accept=".csv"
                            className="hidden"
                            onChange={(e) => handleFileUpload(e, cls.id)}
                          />
                        </label>
                      </div>
                    </div>

                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={singleStudentName}
                        onChange={(e) => setSingleStudentName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddSingleStudent(cls.id);
                          }
                        }}
                        onClick={(e) => e.stopPropagation()}
                        placeholder="Nhập tên học sinh..."
                        className="flex-1 px-3 py-2 text-xs border border-slate-200 rounded-xl focus:ring-2 focus:ring-[#1E40AF] outline-none bg-slate-50"
                        disabled={isAddingSingle}
                      />
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleAddSingleStudent(cls.id);
                        }}
                        disabled={isAddingSingle}
                        className="bg-[#1E40AF] text-white px-4 py-2 rounded-xl text-[10px] font-bold hover:bg-blue-700 disabled:opacity-50"
                      >
                        {isAddingSingle ? "..." : "Thêm"}
                      </button>
                    </div>

                    {showPasteArea && (
                      <div 
                        className="space-y-2 animate-in fade-in slide-in-from-top-2 duration-300"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <textarea
                          value={pastedNames}
                          onChange={(e) => setPastedNames(e.target.value)}
                          placeholder="Mỗi dòng một tên..."
                          className="w-full h-24 p-3 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-[#1E40AF] outline-none text-xs font-medium placeholder-slate-400"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            onClick={() => {
                              setShowPasteArea(false);
                              setPastedNames("");
                            }}
                            className="px-3 py-1.5 text-[10px] font-bold text-slate-500 hover:text-slate-700"
                          >
                            Hủy
                          </button>
                          <button
                            onClick={() => handlePasteSubmit(cls.id)}
                            className="bg-[#1E40AF] text-white px-4 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-widest hover:bg-blue-700 shadow-lg"
                          >
                            Lưu danh sách
                          </button>
                        </div>
                      </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 max-h-48 overflow-y-auto pr-1.5 custom-scrollbar">
                      {cls.students.length === 0 ? (
                        <p className="col-span-full text-[10px] text-slate-400 italic text-center py-4 bg-slate-50 rounded-xl border border-dashed border-slate-200">
                          Trống.
                        </p>
                      ) : (
                        cls.students.map((student, idx) => (
                          <div key={idx} className="text-[11px] px-3 py-2 bg-white border border-slate-100 rounded-lg text-slate-700 font-medium flex justify-between items-center group/item hover:border-[#1E40AF] transition-all">
                            <span className="truncate flex-1">
                              <span className="text-slate-400 mr-1.5 text-[9px]">{idx + 1}</span>
                              {student.name}
                            </span>
                            <button 
                              onClick={(e) => {
                                e.stopPropagation();
                                handleDeleteStudent(cls.id, student.id);
                              }}
                              className="p-1 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded transition-all opacity-0 group-hover/item:opacity-100"
                            >
                              <X size={12} />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
