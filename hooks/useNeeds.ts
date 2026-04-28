"use client";

import { useState, useEffect } from "react";
import {
  collection,
  query,
  where,
  getDocs,
  orderBy,
  limit,
  doc,
  getDoc,
} from "firebase/firestore";
import { db } from "@/lib/firebase";
import { Need } from "@/lib/types";

export function useNeeds(options?: {
  createdBy?: string;  // Filter by NGO uid
  status?: string;
  maxItems?: number;
}) {
  const [needs, setNeeds] = useState<Need[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const fetchNeeds = async () => {
      try {
        setLoading(true);
        const constraints: any[] = [orderBy("createdAt", "desc")];
        if (options?.createdBy) {
          constraints.unshift(where("createdBy", "==", options.createdBy));
        }
        if (options?.status) {
          constraints.unshift(where("status", "==", options.status));
        }
        if (options?.maxItems) {
          constraints.push(limit(options.maxItems));
        }

        const q = query(collection(db, "needs"), ...constraints);
        const snapshot = await getDocs(q);
        const fetchedNeeds: Need[] = [];
        snapshot.forEach(d => {
          fetchedNeeds.push({ id: d.id, ...d.data() } as Need);
        });
        setNeeds(fetchedNeeds);
      } catch (err: any) {
        console.error("useNeeds error:", err);
        setError(err.message);
      } finally {
        setLoading(false);
      }
    };

    fetchNeeds();
  }, [options?.createdBy, options?.status]);

  return { needs, loading, error, setNeeds };
}

export async function getNeedById(needId: string): Promise<Need | null> {
  try {
    const docRef = doc(db, "needs", needId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return { id: docSnap.id, ...docSnap.data() } as Need;
    }
    return null;
  } catch {
    return null;
  }
}
