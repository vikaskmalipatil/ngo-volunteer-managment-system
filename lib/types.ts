// ============================================================
// Shared Types for the Smart Resource Allocation Platform
// ============================================================

export type Severity = "low" | "medium" | "high" | "critical";
export type NeedCategory = "health" | "disaster" | "food" | "education" | "shelter" | "logistics" | "other";
export type NeedStatus = "open" | "in-progress" | "resolved";
export type TaskStatus = "open" | "in-progress" | "completed";
export type ApplicationStatus = "pending" | "accepted" | "rejected" | "in-progress" | "completed";

// ─── Task Update / Field Report ────────────────────────────
export interface TaskUpdate {
  id: string;
  taskId: string;
  needId?: string;
  volunteerId: string;
  volunteerName: string;
  message: string;
  imageUrl?: string;
  createdAt: any;
}

// ─── Task Message (bi-directional chat) ────────────────────
export type SenderRole = "volunteer" | "ngo";

export interface TaskMessage {
  id: string;
  taskId: string;
  needId?: string;
  senderId: string;
  senderRole: SenderRole;
  senderName: string;
  message: string;
  createdAt: any;
  readBy?: string[];   // array of uids who have read this message
}

// ─── Notification ───────────────────────────────────────────
export interface AppNotification {
  id: string;
  userId: string;      // recipient uid
  taskId: string;
  taskTitle?: string;
  fromName: string;
  fromRole: SenderRole;
  message: string;
  read: boolean;
  createdAt: any;
}

// ─── Enriched Application (with task + need info) ──────────
export interface ApplicationWithTask extends Application {
  task?: Task;
  needTitle?: string;
  needSeverity?: Severity;
}

// ─── Community Need ────────────────────────────────────────
export interface Need {
  id: string;
  title: string;
  description: string;
  location: string;
  severity: Severity;
  category: NeedCategory;
  status: NeedStatus;
  createdBy: string;       // NGO uid
  createdByName?: string;  // NGO display name
  createdAt: any;
  updatedAt?: any;
  // Aggregated from tasks (computed client-side or cached)
  totalTaskCount?: number;
  resolvedTaskCount?: number;
}

// ─── Task ──────────────────────────────────────────────────
export interface Task {
  id: string;
  title: string;
  description: string;
  skillsRequired: string[];
  location: string;
  date: string;
  status: TaskStatus;
  createdBy: string;       // NGO uid
  needId: string;          // Parent need
  needTitle?: string;      // Denormalized for display
  severity: Severity;      // Inherited from parent need
  volunteersRequired: number;
  volunteersAssigned: number;
  createdAt: any;
  // Computed client-side
  priorityScore?: number;
}

// ─── Application ───────────────────────────────────────────
export interface Application {
  id: string;
  taskId: string;
  taskTitle?: string;      // Denormalized for display
  needId?: string;
  volunteerId: string;
  volunteerName?: string;
  status: ApplicationStatus;
  appliedAt: any;
}

// ─── User ──────────────────────────────────────────────────
export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  role: "volunteer" | "ngo";
  skills?: string[];
  location?: string;
  createdAt?: any;
}

// ─── Severity Utilities ────────────────────────────────────
export const SEVERITY_CONFIG: Record<Severity, {
  label: string;
  color: string;
  bg: string;
  border: string;
  dot: string;
  score: number;
}> = {
  critical: {
    label: "CRITICAL",
    color: "text-red-700",
    bg: "bg-red-100",
    border: "border-red-500",
    dot: "bg-red-500",
    score: 100,
  },
  high: {
    label: "HIGH",
    color: "text-orange-700",
    bg: "bg-orange-100",
    border: "border-orange-400",
    dot: "bg-orange-400",
    score: 60,
  },
  medium: {
    label: "MEDIUM",
    color: "text-yellow-700",
    bg: "bg-yellow-100",
    border: "border-yellow-400",
    dot: "bg-yellow-400",
    score: 30,
  },
  low: {
    label: "LOW",
    color: "text-green-700",
    bg: "bg-green-100",
    border: "border-green-400",
    dot: "bg-green-400",
    score: 10,
  },
};

export const CATEGORY_CONFIG: Record<NeedCategory, { label: string; emoji: string }> = {
  health: { label: "Health & Medical", emoji: "🏥" },
  disaster: { label: "Disaster Relief", emoji: "🚨" },
  food: { label: "Food & Water", emoji: "🍞" },
  education: { label: "Education", emoji: "📚" },
  shelter: { label: "Shelter & Housing", emoji: "🏠" },
  logistics: { label: "Logistics & Transport", emoji: "🚚" },
  other: { label: "Other", emoji: "📋" },
};

// ─── Smart Prioritization Engine ──────────────────────────
export function calculatePriorityScore(
  task: Omit<Task, "id" | "priorityScore">,
  userSkills: string[] = []
): number {
  let score = 0;

  // 1. Severity weight
  score += SEVERITY_CONFIG[task.severity]?.score ?? 0;

  // 2. Unmet demand weight
  const unmet = task.volunteersRequired - task.volunteersAssigned;
  score += Math.max(0, unmet) * 8;

  // 3. Skill match weight
  const taskSkillsLower = task.skillsRequired.map(s => s.toLowerCase());
  const userSkillsLower = userSkills.map(s => s.toLowerCase());
  const matches = userSkillsLower.filter(s => taskSkillsLower.includes(s)).length;
  score += matches * 20;

  // 4. Date urgency weight — tasks coming up soon get higher score
  if (task.date) {
    const daysUntil = (new Date(task.date).getTime() - Date.now()) / (1000 * 60 * 60 * 24);
    if (daysUntil >= 0 && daysUntil <= 3) score += 40;
    else if (daysUntil > 3 && daysUntil <= 7) score += 20;
    else if (daysUntil > 7 && daysUntil <= 14) score += 10;
  }

  return score;
}
