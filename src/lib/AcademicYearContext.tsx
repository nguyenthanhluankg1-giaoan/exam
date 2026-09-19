import React, { createContext, useContext, useState, useEffect } from "react";
import { collection, query, where, getDocs, onSnapshot, orderBy } from "firebase/firestore";
import { db, auth } from "./firebase";
import { AcademicYear } from "../types";

interface AcademicYearContextType {
  currentYear: AcademicYear | null;
  years: AcademicYear[];
  loading: boolean;
  setCurrentYearById: (id: string) => Promise<void>;
}

const AcademicYearContext = createContext<AcademicYearContextType | undefined>(undefined);

export function AcademicYearProvider({ children }: { children: React.ReactNode }) {
  const [currentYear, setCurrentYear] = useState<AcademicYear | null>(null);
  const [years, setYears] = useState<AcademicYear[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!auth.currentUser) {
      setLoading(false);
      return;
    }

    const q = query(
      collection(db, "academic_years"),
      where("teacherId", "==", auth.currentUser.uid),
      orderBy("createdAt", "desc")
    );

    const unsubscribe = onSnapshot(q, (snap) => {
      const yearsList: AcademicYear[] = [];
      snap.forEach(doc => {
        const data = doc.data();
        yearsList.push({
          id: doc.id,
          name: data.name,
          isCurrent: data.isCurrent,
          teacherId: data.teacherId,
          createdAt: data.createdAt?.toDate() || new Date(),
        });
      });
      
      setYears(yearsList);
      const active = yearsList.find(y => y.isCurrent) || yearsList[0] || null;
      setCurrentYear(active);
      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  const setCurrentYearById = async (id: string) => {
    const year = years.find(y => y.id === id);
    if (year) {
      setCurrentYear(year);
    }
  };

  return (
    <AcademicYearContext.Provider value={{ currentYear, years, loading, setCurrentYearById }}>
      {children}
    </AcademicYearContext.Provider>
  );
}

export function useAcademicYear() {
  const context = useContext(AcademicYearContext);
  if (context === undefined) {
    throw new Error("useAcademicYear must be used within an AcademicYearProvider");
  }
  return context;
}
