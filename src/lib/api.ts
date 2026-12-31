/**
 * The backend API (/api/v1). Every response is { success, data } or
 * { success: false, message, code }.
 *
 * Ported from Vega_rey_ui/src/lib/api.ts. Every type and every endpoint is the
 * same; only four things changed, and they are all in this file:
 *
 *   1. call()        absolute URL + Authorization: Bearer, in place of the
 *                    relative path and the httpOnly cookie
 *   2. readStream()  expo/fetch, because React Native's built-in fetch has no
 *                    streaming body
 *   3. newKey()      crypto.randomUUID is not guaranteed on Hermes
 *   4. fileToBase64  takes a uri, not a DOM File
 *
 * Keep the rest in step with the web file: when a shape changes there, copy it
 * across rather than reworking it here.
 */
import { fetch as streamingFetch } from "expo/fetch";
import { File as FsFile } from "expo-file-system";
import { API_ROOT, API_SOURCE } from "./config";
import { getSession, reportUnauthorized } from "./session";

export type ModelChoice = "VEGA_AGENT" | "VEGA_REY" | "CLAUDE" | "CHATGPT";

export interface Me {
  id: string;
  loginId: string;
  fullName: string;
  company: { id: string; name: string; industry: { id: string; name: string } | null };
  primaryDepartmentId: string;
  departments: { id: string; name: string; parentId: string | null }[];
  designation: { name: string; rank: number };
  roles: { role: string; scopeType: string; scopeId: string | null }[];
  isFounder: boolean;
  isLeader: boolean;
  isAccounts?: boolean;
  mustChangePassword: boolean;
  pages: { chat: boolean; myWork: boolean; requests: boolean; organization: boolean; manageOrganization: boolean; tokens: boolean; vegaControl: boolean; agent?: boolean; routed?: boolean; projects?: boolean; tasks?: boolean; proposals?: boolean; userWallet?: boolean; approvals?: boolean; leaderDashboard?: boolean; monitoring?: boolean; chatProjects?: boolean; mentions?: boolean; freelance?: boolean; freelancers?: boolean; payouts?: boolean };
}

export interface Choice { choice: ModelChoice; label: string; description: string; available: boolean; mentions: boolean; models: { id: string; label: string }[]; defaultModel?: string }
export interface RoutedPerson { id: string; fullName: string; designation: string; department: string }
export interface RoutedItem {
  id: string; ref: string; question: string; asker: RoutedPerson | null; engine: string;
  department: { id: string; name: string | null } | null; lead: RoutedPerson | null;
  decidedBy: string; decidedByName: string | null; reason: string | null;
  routingStatus: RoutingStatus; requestStatus: string;
  sentAt: string; decidedAt: string | null; repliedAt: string | null; took: string | null; reply: string | null;
  classification?: Classification | null;
  approvals?: { approver: string; kind: ApprovalKind; industry: string | null; status: ApprovalStatus }[];
}
export type RoutingStatus = "TRIAGE" | "WITH_LEAD" | "UNASSIGNED" | "REPLIED" | "CANCELLED" | "AWAITING_APPROVAL" | "REJECTED";
export type EngineId = "VEGA" | "SHELIAK" | "DELTA" | "EPSILON" | "ZETA" | "SULAFAT";
export type ApprovalKind = "INDUSTRY" | "BUDGET";
export type ApprovalStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
/** What the agents (in the AI service) made of a request: its industries, intent, budget and the engines with work in it. */
export interface Classification {
  primaryIndustry: string | null;
  industries: { name: string; confidence: number; reason: string }[];
  intent: "ACTION" | "QUESTION" | "SMALL_TALK";
  actionKinds: string[];
  budget: { amount: number; currency: string; text: string | null } | null;
  engines: { id: EngineId; reason: string }[];
  summary: string | null;
  requiresApproval: boolean;
  decidedBy: "MODEL" | "RULES" | "UNAVAILABLE";
  model: string | null;
  confidence: number | null;
  latencyMs: number | null;
  fallbackReason: string | null;
}
export interface ApprovalItem {
  requestId: string; ref: string; question: string; askedAt: string;
  asker: { id: string; fullName: string; designation: string } | null;
  classification: Classification | null;
  mine: { kind: ApprovalKind; industry: string | null; reason: string }[];
  /** OPEN: offered to me, nobody accepted it yet. MINE: I accepted it, so I decide it. TAKEN: another minister accepted it. */
  claim: "OPEN" | "MINE" | "TAKEN";
  /** Who accepted it (TAKEN). */
  acceptedBy: string | null;
  myStatus: ApprovalStatus; myNote: string | null; decidedAt: string | null;
  /** Each sign-off; `name` is null until a minister accepts it (`candidates` ministers were offered it). */
  approvers: { name: string | null; designation: string | null; kind: ApprovalKind; industry: string | null; status: ApprovalStatus; note: string | null; me: boolean; candidates: number }[];
  routingStatus: RoutingStatus | null; requestStatus: string;
  /** What VEGA wrote for the asker: read it, then approve (as written or edited), send it back, or reject. */
  result: ApprovalResult | null;
  /** VEGA's plan: the job tokens each engine does, their prompts, and SHELIAK's check of the result. */
  plan: PlanView | null;
  /** I own the industry sign-off, so I approve the job prompts before the engines start. */
  promptOwner: boolean;
}
export type JobTokenStatus = "DRAFT" | "READY" | "ACTIVE" | "BLOCKED" | "IN_REVIEW" | "ACCEPTED" | "REJECTED" | "REVISED";
export interface JobTokenView {
  id: string; kind: "TASK" | "COMPOSE" | "CHECK"; engine: string; engineLabel: string; title: string;
  instructions: string | null; prompt: string | null; status: JobTokenStatus; output: string | null; model: string | null;
  error: string | null; latencyMs: number | null; promptEdited: boolean; promptApprovedAt: string | null;
}
export interface PlanView {
  goal: string; status: JobTokenStatus; model: string | null; tokens: JobTokenView[];
  check: { status: JobTokenStatus; verdict: "PASS" | "CONCERNS" | null; findings: string[]; model: string | null; error: string | null } | null;
}
export interface ApprovalResult {
  status: "PLANNING" | "PLANNED" | "GENERATING" | "READY" | "FAILED" | "DELIVERED" | "DISCARDED";
  body: string | null; version: number; model: string | null; error: string | null;
  /** "max_tokens" when the result was cut off. */
  stopReason: string | null; feedback: string | null; edited: boolean; generatedAt: string | null;
}
export type ReviewDecision = { decision: "APPROVE"; note?: string; body?: string } | { decision: "REJECT"; note: string } | { decision: "REVISE"; note?: string };
/** Amounts by currency: INR and AED are never added together. */
export type Money = Record<string, number>;
export type ApprovalState = "WAITING" | "APPROVED" | "REJECTED" | "CANCELLED" | null;
export interface LeaderDashboard {
  days: number; leads: string | null;
  me: { waiting: number; approved: number; rejected: number; avgDecisionSeconds: number | null };
  industries: { industryId: string; name: string; requests: number; held: number; waiting: number; approved: number; rejected: number; budgetRequested: Money; budgetApproved: Money }[];
  recent: { requestId: string; ref: string; question: string; asker: string | null; at: string; routingStatus: RoutingStatus | null; approvalState: ApprovalState; industries: string[]; budget: { amount: number; currency: string } | null; engines: EngineId[] }[];
}
export interface MonitoringDashboard {
  days: number; scope: string;
  service: {
    connected: boolean; up: boolean; mode: "model" | "rules" | null; model: string | null; version: string | null;
    live: { uptimeSeconds: number; classified: number; errors: number; p50: number | null; p95: number | null; fallbacks: Record<string, number>; tokens: { input: number; output: number } } | null;
  };
  totals: { classified: number; byModel: number; byRules: number; unavailable: number; fallbackRate: number | null; heldForApproval: number; unclassified: number; lowConfidence: number; avgConfidence: number | null; avgLatencyMs: number | null; p95LatencyMs: number | null };
  byIndustry: { industryId: string | null; name: string; count: number; held: number; budget: Money }[];
  byEngine: { id: EngineId; count: number; work: { tokens: number; accepted: number; blocked: number; avgLatencyMs: number | null; modelTokens: number; costUsd: number | null } }[];
  byIntent: { intent: string; count: number }[];
  daily: { day: string; industry: string; count: number }[];
  approvals: { pending: number; approved: number; rejected: number; cancelled: number; avgDecisionSeconds: number | null };
  recent: (Classification & { requestId: string; ref: string; question: string; asker: string | null; at: string; requestStatus: string; routingStatus: RoutingStatus | null; approvalState: ApprovalState })[];
}
export interface EngineInfo { id: string; label: string; role: string; status: "ACTIVE" | "NOT_CONNECTED"; detail?: string }
export interface AgentDashboard {
  stats: { triage: number; withLead: number; unassigned: number; replied: number; cancelled: number; awaitingApproval?: number; rejected?: number; avgReply: string | null };
  items: RoutedItem[]; engines: EngineInfo[];
}
export interface RoutedDetail {
  item: RoutedItem;
  messages: { id: string; senderType: string; senderName?: string | null; body: string; createdAt: string }[];
  timeline: { to: string; by: string | null; note: string | null; at: string }[];
  canAssign: boolean; canReply: boolean; canAgentReply: boolean;
  /** Which AI writers are connected for draft replies (Claude, ChatGPT). */
  drafters: ('CLAUDE' | 'OPENAI')[];
}
export interface Conversation { id: string; title: string; modelChoice: ModelChoice; modelId: string | null; kind: string; updatedAt: string }
export type CardStatus = "pending" | "done" | "cancelled";
export type ChatCard =
  | { type: "route_request"; summary: string; department: string; employeId: string; employeName: string; status: CardStatus }
  | { type: "update_task"; taskId: string; title: string; status: "IN_PROGRESS" | "BLOCKED" | "COMPLETED" | "CANCELLED"; note?: string; state: CardStatus }
  | { type: "add_person"; fullName: string; loginId: string; departmentId: string; department: string; designationId: string; designation: string; status: CardStatus }
  | { type: "add_owner"; ownerType: "individual" | "business"; name: string; industryId: string; industryName: string; email?: string; phone?: string; country?: string; source?: string; status: CardStatus }
  | { type: "add_company"; name: string; industryId: string; industryName: string; ownerId: string | null; ownerName: string | null; country?: string; plan?: string; status: CardStatus }
  | { type: "tracker"; label: string; title: string; summary: { label: string; value: string }[]; request: { method: string; path: string }; body: Record<string, unknown>; status: CardStatus }
  | AssignTaskCard;
/** "@Ravi fix login by fri", written out as a task. The giver can change it, then Assign creates it (taskId). */
export interface AssignTaskCard {
  type: "assign_task";
  assigneeId: string;
  assigneeName: string;
  title: string;
  description: string;
  steps: string[];
  acceptanceCriteria: string[];
  /** UTC ISO, or null. */
  dueAt: string | null;
  /** Item 2: the day it should start (UTC ISO), or null. */
  startAt?: string | null;
  /** 1 high, 2 normal, 3 low. */
  priority: 1 | 2 | 3;
  projectId: string | null;
  projectName: string | null;
  taskId?: string;
  status: CardStatus;
}
export interface TrackerNotification { id: string; kind: string; title: string; body: string | null; link: string | null; actorName: string | null; read: boolean; createdAt: string }
export interface Message { id: string; requestId: string | null; senderType: "USER" | "AI" | "EMPLOYE" | "SYSTEM"; senderName: string | null; aiModel: string | null; feedback?: "UP" | "DOWN" | null; bookmarked?: boolean; body: string; createdAt: string; cards?: ChatCard[]; card?: { cards?: ChatCard[] } | null; attachments?: Attachment[] }
export interface Attachment { kind: "image" | "text"; name: string; size: number; mediaType?: string; data?: string }
export interface RequestSummary { id: string; ref: string; status: string; statusLabel: string; statusDetail: string; requestType: string; assignedModel: string | null; assignedEmployeName?: string | null; answeredWithAi: string | null; responseMs: number | null }
export interface Candidate { id: string; fullName: string; designation: string; departments: string[]; sameDepartment: boolean; group?: "department" | "leader" | "company" | "designation" }
export interface RequestRow {
  id: string; ref: string; description: string; requestType: string; modelChoice: ModelChoice; status: string; statusLabel: string; statusDetail: string;
  asker: { id: string; fullName: string; designation: string; department: string } | null;
  allocatedTo: { kind: string | null; label: string };
  sentAt: string; firstResponseAt: string | null; repliedAt: string | null; took: string | null; tokensTotal: number; costUsd: number | null;
}
export interface Assignment {
  id: string; status: string; offeredAt: string; acceptedAt: string | null; answeredAt: string | null; note: string | null;
  request: { id: string; ref: string; question: string; status: string; createdAt: string };
  asker: { id: string; fullName: string; designation: string } | null;
  answer: { body: string; usedAi: string | null; at: string } | null;
}

export interface ProjectSummary {
  id: string; name: string; description: string | null; owner: { id: string; fullName: string }; myRole: string | null; manages: boolean;
  memberCount: number; tasks: { open: number; done: number }; createdAt: string;
}
export interface ProjectMember {
  id: string; fullName: string; designation: string; departments: string[]; skills: string[]; hasResume: boolean; resumeFileName: string | null;
  openTasks: number; isActive: boolean; role: string; roleKey: "OWNER" | "EDITOR" | "VIEWER";
}
export interface Project { id: string; name: string; description: string | null; owner: { id: string; fullName: string }; myRole: string | null; manages: boolean; createdAt: string; members: ProjectMember[] }
export interface Task {
  timers?: { fullName: string; startedAt: string }[];
  id: string; ref: string | null; title: string; description: string | null; status: string; statusLabel: string; priority: number;
  dueAt: string | null; createdAt: string; completedAt: string | null;
  project: { id: string; name: string
} | null; owner: { id: string; fullName: string };
  assignee: { id: string; fullName: string; since: string } | null; matchReason: string | null;
  lastUpdate: { body: string; at: string } | null;
  startAt?: string | null; progress?: number;
}
/** A file on a task, or on one entry of its thread. */
export interface TaskFile { id: string; name: string; mime: string; size: number; createdAt: string; uploadedBy: string }
/** Stars given by the people who gave the work out, once it is done. */
export interface TaskRating { mine: number | null; average: number | null; count: number; canRate: boolean }
export interface TaskDetail extends Task {
  canManage: boolean; isAssignee: boolean; timerRunning?: boolean; timers?: { fullName: string; startedAt: string; mine?: boolean }[]; loggedSeconds?: number;
  doneRequested?: boolean; canApprove?: boolean;
  pendingChange?: Record<string, unknown> | null; canApproveEdit?: boolean;
  thread: { id: string; kind: string; body: string; at: string; by: { id: string; fullName: string } | null; files?: TaskFile[] }[];
  files?: TaskFile[];
  rating?: TaskRating;
  /** How it finished: the note, the day it was really done, why it was late. */
  completion?: { completedOn: string | null; note: string | null; delayReason: string | null; requestedAt: string | null; approvedAt: string | null } | null;
  /** Whether the assignee took it, and their reason if they did not. */
  acceptance?: { fullName: string; state: string; reason: string | null; at: string } | null;
  head?: { id: string; fullName: string } | null;
  pillar?: string | null; plannedMinutes?: number | null; slaAt?: string | null;
  department?: string | null;
}
export interface Match { id: string; fullName: string; score: number; reason: string }
export interface Profile { employeId: string; fullName: string; skills: string[]; resumeFileName: string | null; hasResume: boolean; resumeText: string | null; updatedAt: string | null; canEdit: boolean; skillsFound?: string[] }
export interface Notification { id: string; title: string; body: string | null; link: string | null; readAt: string | null; createdAt: string }
export interface Stat { label?: string; fullName?: string | null; withAi?: number; count: number; avg: string | null; p95: string | null; tokens: number; costUsd: number }

export interface Owner { id: string; ownerType: "individual" | "business"; name: string; email: string | null; phone: string | null; country: string | null; source: string | null; industryId: string | null; industryName: string | null; companies: { id: string; name: string }[] }
export interface Industry { id: string; name: string; isActive: boolean; companyCount: number; ministerCount?: number }
export interface IndustryBreakdownMinister {
  id: string; fullName: string; loginId: string; email: string | null;
  designation: { id: string; name: string; rank: number };
  companyId: string; companyName: string;
  primaryDepartment: { id: string; name: string };
}
export interface IndustryBreakdownPosition {
  designationId: string; designationName: string; rank: number;
  people: {
    id: string; fullName: string; loginId: string; email: string | null;
    primaryDepartment: { id: string; name: string };
    roles: { role: string; scopeName: string | null }[];
    isActive: boolean;
  }[];
}
export interface IndustryBreakdownTeamPerson {
  id: string;
  fullName: string;
  loginId: string;
  email: string | null;
  designationName: string;
  rank: number;
  primaryDepartment: { id: string; name: string };
  roles: { role: string; scopeName: string | null }[];
  isActive: boolean;
}
export interface IndustryBreakdownTeam {
  departmentId: string;
  departmentName: string;
  leader: IndustryBreakdownTeamPerson | null;
  members: IndustryBreakdownTeamPerson[];
  /** Members grouped by sub-department; subDepartmentName is null for people directly under the department. */
  subGroups?: { subDepartmentName: string | null; people: IndustryBreakdownTeamPerson[] }[];
}
export interface IndustryBreakdownCompany {
  id: string; name: string; industryId: string; ownerName: string | null; country: string | null; plan: string | null;
  isActive: boolean; departmentCount: number; employeCount: number; canManage: boolean;
  ministers?: { id: string; fullName: string; designationName: string }[];
  teams?: IndustryBreakdownTeam[];
  positions: IndustryBreakdownPosition[];
}
export interface EmployeeFullDetails {
  employee: Person & { phone: string | null; createdAt: string | null };
  profile: {
    resumeFileName: string | null;
    resumeText: string | null;
    skills: string[];
    salary: number | null;
    salaryCurrency: string | null;
    bankAccountHolder: string | null;
    bankName: string | null;
    bankAccountNumber: string | null;
    bankIfscOrSwift: string | null;
    upiId: string | null;
    panOrTaxId: string | null;
    cvFileName: string | null;
    cvData: string | null;
    salarySlipFileName: string | null;
    salarySlipData: string | null;
    joiningDate: string | null;
    address: string | null;
    emergencyContact: string | null;
    notes: string | null;
  };
  wallet: {
    balance: number;
    currency: string;
    transactions: { id: string; amount: number; type: string; description: string; createdAt: string }[];
  } | null;
  canSeePrivate: boolean;
  canEdit: boolean;
  /** How this person was hired, when they came in through a hiring request.
   *  Absent for anybody added by hand, and for every account that predates
   *  hiring requests — so it is read, never assumed. */
  hire?: HiringRecord | null;
}

/** The hire as it is kept afterwards: the terms agreed, the papers filed, and
 *  what it cost. Read-only — changing any of it means hiring again. */
export interface HiringRecord {
  id: string;
  ref: string;
  position: string;
  reportingManager: string | null;
  employmentType: EmploymentType;
  employmentStatus: EmploymentStatus;
  agreedSalary: number;
  salaryFrequency: SalaryFrequency;
  joiningBonus: number | null;
  otherCompensation: number | null;
  offerDate: string;
  joiningDate: string;
  probationMonths: number | null;
  noticeDays: number | null;
  dateOfBirth: string | null;
  gender: Gender | null;
  permanentAddress: string | null;
  currentAddress: string | null;
  city: string | null;
  state: string | null;
  country: string | null;
  hometown: string | null;
  highestQualification: string | null;
  previousCompany: string | null;
  previousExperience: string | null;
  hiredBy: string | null;
  hiredAt: string;
  money: {
    approvedBudget: number;
    totalCost: number;
    walletUsed: number | null;
    unused: number | null;
    notes: string | null;
  } | null;
  /** PHOTO is the profile picture; the rest are the papers. */
  documents: { id: string; kind: "PHOTO" | "RESUME" | "DOCUMENT"; name: string; mime?: string | null }[];
}
export interface IndustryBreakdown {
  industry: { id: string; name: string; isActive: boolean };
  ministers: IndustryBreakdownMinister[];
  companies: IndustryBreakdownCompany[];
}

export type ProposalStatus = "SUBMITTED" | "NEGOTIATING" | "PENDING_VERIFICATION" | "VERIFIED_AND_CREDITED" | "REJECTED";
export interface ProposalNegotiation {
  id: string; side: "FOUNDER" | "PROPOSER"; offeredBudget: number; expectedRoi: string | null; timeline: string | null; message: string;
  by: { id: string; fullName: string; designation: string }; createdAt: string;
}
export interface Proposal {
  id: string; ref: string; companyId: string; companyName: string;
  title: string; projectName: string; relatedWork: string;
  budget: number; approvedBudget: number | null; currentOfferBudget: number; currency: string;
  expectedRoi: string; timeline: string | null; deliverables: string | null;
  proposerPosition: string; isFreelancer: boolean;
  bankDetails: { accountHolder: string; bankName: string; accountNumber: string; ifscOrSwift: string; upiId: string | null; panOrTaxId: string | null };
  documents: { salarySlipFileName: string | null; hasSalarySlip: boolean; salarySlipData?: string | null; cvFileName: string | null; hasCv: boolean; cvData?: string | null; portfolioUrl: string | null };
  status: ProposalStatus; founderNote: string | null;
  approvedById: string | null; approvedAt: string | null;
  verifiedById: string | null; verifiedAt: string | null; verificationNotes: string | null; creditedAt: string | null;
  createdAt: string; updatedAt: string;
  createdBy: { id: string; fullName: string; loginId: string; email: string | null; phone: string | null; designation: string; department: string };
  negotiations: ProposalNegotiation[];
  /** Whose move it is, decided by the server. On the list only, not the detail. */
  needsMe?: boolean;
}
export interface UserWalletInfo { id: string; employeId: string; currency: string; balance: number; status: "ACTIVE" | "FROZEN"; updatedAt: string }
export interface UserWalletTransaction {
  id: string; type: "CREDIT" | "DEBIT"; amount: number; balanceAfter: number; note: string | null;
  proposal: { id: string; ref: string; title: string; projectName: string } | null; createdAt: string;
}
export interface UserWalletSummary {
  id: string; employeId: string; fullName: string; loginId: string; designation: string; companyName: string;
  currency: string; balance: number; status: "ACTIVE" | "FROZEN"; transactionCount: number; updatedAt: string;
}
/* ------------------------------------------------------------------ *
 * Freelancer access
 *
 * Two audiences, two namespaces. The staff side is /freelancers on the
 * ordinary /api/v1 router, so a leader manages outside people with the
 * session they already hold. The freelancer's own app is
 * /api/v1/freelancer/*, behind a separate login, and nothing under it is
 * reachable with a staff token.
 *
 * Ported shape for shape from the web, as api.ts is meant to be.
 * ------------------------------------------------------------------ */
export type FreelancerStatus = "PENDING" | "APPROVED" | "SUSPENDED";
export type InviteStatus = "OPEN" | "USED" | "REVOKED" | "EXPIRED";

/** A ticket this person won, and where it sits. */
export interface FreelancerWork {
  ticketId: string;
  title: string;
  status: string;
  project: { id: string; name: string } | null;
  task: { id: string; title: string } | null;
}

export interface Freelancer {
  id: string;
  fullName: string;
  email: string | null;
  companyId: string;
  status: FreelancerStatus;
  bio: string | null;
  skills: string[];
  /** What they asked to work on. Read this before approving. */
  requestedCategories: string[];
  /** What they may bid on. Empty until someone approves them. */
  categories: string[];
  portfolioUrl: string | null;
  phone: string | null;
  headline: string | null;
  location: string | null;
  experienceYears: number | null;
  languages: string[];
  linkedinUrl: string | null;
  githubUrl: string | null;
  hourlyRate: number | null;
  rateCurrency: string | null;
  resume: { fileName: string; mime: string | null; size: number | null; uploadedAt: string | null } | null;
  joinedVia: "INVITE" | "SIGNUP";
  mfaEnabled: boolean;
  agreement: { version: string | null; acceptedAt: string | null; current: boolean };
  approvedBy: string | null;
  approvedAt: string | null;
  suspendedAt: string | null;
  suspendedReason: string | null;
  invitedBy: string | null;
  lastSeenAt: string | null;
  createdAt: string;
  work: FreelancerWork[];
}

export interface FreelancerInvite {
  id: string;
  email: string;
  fullName: string | null;
  status: InviteStatus;
  invitedBy: string | null;
  expiresAt: string;
  usedAt: string | null;
  createdAt: string;
}

export type ListingStatus =
  | "DRAFT"
  | "OPEN"
  | "BUDGET_PENDING"
  | "AWARDED"
  | "IN_PROGRESS"
  | "SUBMITTED"
  | "ACCEPTED"
  | "PAID"
  | "CANCELLED";

export type BidStatus =
  | "SUBMITTED"
  | "SHORTLISTED"
  | "PICKED"
  | "AWARDED"
  | "ACCEPTED"
  | "REJECTED"
  | "WITHDRAWN"
  | "DECLINED";

export type DeliveryStatus = "SUBMITTED" | "ACCEPTED" | "CHANGES_REQUESTED";

/** What every ticket carries, in a list and on its own screen. */
export interface TicketCore {
  id: string;
  title: string;
  brief: string;
  status: ListingStatus;
  categories: string[];
  budget: { min: number | null; max: number | null; currency: string; fixed: boolean };
  dueAt: string | null;
  /** The project the work belongs to. "Application" on the web. */
  application: { id: string; name: string | null } | null;
  openedAt: string | null;
  closesAt: string | null;
  createdAt: string;
  /** The running task this ticket hires help for. */
  parentTask: { id: string; title: string | null } | null;
  /** Set when only one freelancer may see the ticket. */
  assignedFreelancer: { id: string; fullName: string | null; declined: boolean; declineReason: string | null } | null;
  /** Whoever is doing the work, once a bid was accepted. */
  freelancer: { id: string; fullName: string | null } | null;
  taskId: string;
  taskStatus: string;
  owner: string | null;
  /** The owner was deactivated: nobody can review or pay until it is handed on. */
  ownerLeft: boolean;
}

export interface Ticket extends TicketCore {
  unansweredQuestions: number;
}

export interface TicketFile {
  id: string;
  name: string;
  mime: string;
  size: number;
  /** Whether freelancers on the board may download it. */
  shareable: boolean;
  createdAt: string;
}

export interface TicketQuestion {
  id: string;
  freelancer: string | null;
  question: string;
  answer: string | null;
  answeredBy: string | null;
  answeredAt: string | null;
  createdAt: string;
}

export interface TicketDetail extends TicketCore {
  ownerId: string;
  canManage: boolean;
  cancelReason: string | null;
  awardExpiresAt: string | null;
  questions: TicketQuestion[];
  files: TicketFile[];
  declines: { freelancer: string | null; reason: string | null; createdAt: string }[];
}

/** One round of a negotiation: what we offered, or what they did. */
export interface BidOffer {
  id: string;
  side: string;
  by: string | null;
  amount: number;
  timelineDays: number;
  message: string | null;
  createdAt: string;
}

export interface Bid {
  id: string;
  freelancer: {
    id: string;
    fullName: string | null;
    skills: string[];
    portfolioUrl: string | null;
    bio: string | null;
    headline: string | null;
    location: string | null;
    hourlyRate: number | null;
    rateCurrency: string | null;
    /** Their record here: tickets paid, how many on time, the owners' average
     *  stars. Optional on purpose: the bid *writes* (pick, shortlist, counter,
     *  reject) answer with a leaner freelancer than the ticket itself does, and
     *  a screen that assumes it is always there crashes the moment one of them
     *  lands. Read it with `b.freelancer.record?.`, never bare. */
    record?: { completed: number; onTime: number; rating: number | null };
  };
  amount: number | null;
  currency: string;
  timelineDays: number;
  plan: string;
  status: BidStatus;
  pickedBy: string | null;
  pickedAt: string | null;
  approval: { status: string; approver: string | null; note: string | null; decidedAt: string | null } | null;
  offers: BidOffer[];
  createdAt: string;
}

export interface Delivery {
  id: string;
  version: number;
  note: string;
  links: string[];
  status: DeliveryStatus;
  reviewNote: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  files: { id: string; name: string; mime: string; size: number }[];
  createdAt: string;
}

/** Everything one ticket's screen needs, in a single request. */
export interface TicketView {
  ticket: TicketDetail;
  canPick: boolean;
  bids: Bid[];
  deliveries: Delivery[];
  revisionsLeft: number;
}

/** A pick above the agreed budget, waiting for someone to sign it off. */
export interface BudgetApproval {
  id: string;
  bidId: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  reason: string | null;
  note: string | null;
  approver: string | null;
  decidedAt: string | null;
  createdAt: string;
  ticket: {
    id: string;
    title: string;
    brief: string;
    budget: { min: number | null; max: number | null; currency: string };
    dueAt: string | null;
    owner: string | null;
  };
  bid: {
    amount: number;
    currency: string;
    timelineDays: number;
    plan: string;
    freelancer: string | null;
    pickedBy: string | null;
    offers: number;
  };
}

/** What this company has paid for work like this before. Null without categories. */
export interface BudgetHint {
  count: number;
  low: number | null;
  typical: number | null;
  high: number | null;
  typicalDays: number | null;
}

export type WithdrawalStatus = "REQUESTED" | "PAID" | "REJECTED" | "CANCELLED";

/**
 * A freelancer asking for money out, as Accounts sees it.
 *
 * The bank details are decrypted for the row only while it is still
 * REQUESTED; once it is handled the server hands back the last four digits
 * and nothing else, which is why `payout` is the looser shape.
 */
export interface Withdrawal {
  id: string;
  person: { id: string; fullName: string | null; email: string | null };
  amount: number;
  currency: string;
  status: WithdrawalStatus;
  payout: {
    method: "BANK" | "UPI";
    name: string;
    accountNumber?: string;
    ifsc?: string;
    upi?: string;
  };
  /** The bank's reference for the transfer (a UTR), once it is paid. */
  reference: string | null;
  note: string | null;
  receipt: { name: string; mime: string } | null;
  processedBy: string | null;
  processedAt: string | null;
  createdAt: string;
}

/** A project of chats: a name, instructions every chat inside it follows,
 *  and the chats themselves. Not the same thing as a work Project — that one
 *  has members, tasks and a budget. This one only groups conversations. */
export interface ChatProject {
  id: string;
  name: string;
  description: string | null;
  instructions: string | null;
  chats: number;
  createdAt: string;
  updatedAt: string;
}

/** One line of a company's org sheet. A SEAT is a position the sheet names,
 *  filled or not; an ACCOUNT is somebody who signs in. The two are listed
 *  together because the question people have is "who is in this company",
 *  and half the answer is in each. */
export interface OrgMember {
  id: string;
  kind: "SEAT" | "ACCOUNT";
  name: string | null;
  isAssigned: boolean;
  title: string;
  departmentId: string | null;
  subDepartmentId: string | null;
  /** Appointed, To confirm, To hire, Open or Agent; null for an account with no position. */
  status: string | null;
  level: string | null;
  reportsTo: string | null;
  engagement: string | null;
  isAi: boolean | null;
  note: string | null;
  account: { id: string; loginId: string; fullName: string; designationName: string; canOpen: boolean } | null;
  /** The hiring request against this seat, if one was ever raised. Only a
   *  SEAT has one; an ACCOUNT never does. */
  hire?: HireRequest | null;
}

/* ── Hiring ─────────────────────────────────────────────────────────── *
 *
 * A seat nobody fills goes through four hands, and the money is why:
 *
 *   1. a manager raises a request, with what the job is and what it costs
 *   2. the Founder approves it — possibly for less — and the approved budget
 *      is credited to a Minister's wallet there and then
 *   3. a Minister opens the position, which is when it becomes recruitment
 *   4. whoever fills it registers the person, and the real cost comes out of
 *      that same wallet
 *
 * So no step is a formality: each one moves money or makes it spendable. The
 * screens say which hand it is waiting on rather than showing four buttons
 * and letting the server refuse three of them.
 * -------------------------------------------------------------------- */

export type HireStatus = "PENDING" | "REJECTED" | "APPROVED";
export type EmploymentType = "PERMANENT" | "CONTRACT" | "PART_TIME";
export type WorkMode = "OFFICE" | "HYBRID" | "REMOTE";
export type SalaryFrequency = "MONTHLY" | "ANNUALLY";
export type EmploymentStatus = "OFFER_ACCEPTED" | "JOINED" | "ON_PROBATION" | "CONFIRMED";
export type Gender = "FEMALE" | "MALE" | "OTHER" | "NOT_STATED";

/** The request as asked, plus what has happened to it since. Every money
 *  field is null until the step that sets it. */
export interface HireDetails {
  reportingManager: string | null;
  headcount: number | null;
  employmentType: EmploymentType | null;
  workMode: WorkMode | null;
  summary: string | null;
  responsibilities: string | null;
  qualifications: string | null;
  experience: string | null;
  skills: string[];
  expertise: string | null;
  industryExperience: string | null;
  otherCriteria: string | null;
  salaryFrequency: SalaryFrequency | null;
  salaryMin: number | null;
  salaryMax: number | null;
  proposedSalary: number | null;
  benefits: string | null;
  budgetMonths: number | null;
  recruitmentExpenses: number | null;
  otherExpenses: number | null;
  monthlySalaryBudget: number | null;
  salaryBudget: number | null;
  requestedBudget: number | null;
  approvedBudget: number | null;
  creditedTo: string | null;
  rejectionReason: string | null;
  /** Set once somebody has been hired against it. */
  spent: number | null;
  spentFromBalance: number;
  unused: number | null;
}

export interface HireRequest {
  id: string;
  ref: string;
  status: HireStatus;
  jobTitle: string;
  headcount: number;
  requestedBy: string | null;
  requestedAt: string;
  decidedBy: string | null;
  decidedAt: string | null;
  publishedAt: string | null;
  publishedBy: string | null;
  /** Whether this session may register somebody against it. */
  canHire: boolean;
  hired: { employeId: string; fullName: string; joiningDate: string }[];
  details: HireDetails | null;
}

/** What the request form sends. Numbers as numbers: the server's schema
 *  refuses the strings a text field would hand it. */
export interface HireRequestBody {
  jobTitle: string;
  reportingManager: string;
  headcount: number;
  employmentType: EmploymentType;
  workMode: WorkMode;
  summary: string;
  responsibilities: string;
  qualifications: string;
  experience: string;
  skills: string[];
  expertise: string;
  industryExperience: string;
  otherCriteria: string;
  salaryFrequency: SalaryFrequency;
  salaryMin: number;
  salaryMax: number;
  proposedSalary: number;
  benefits: string;
  budgetMonths: number;
  recruitmentExpenses: number;
  otherExpenses: number;
}

/** Read before registering somebody: what the budget has left, what the
 *  wallet holds, and whether a department still has to be picked. */
export interface HireFormInfo {
  department: string | null;
  needsDepartment: boolean;
  /** How many months of salary the approved budget covers. */
  salaryMonths: number;
  headcount: number;
  hired: number;
  approvedBudget: number;
  budgetLeft: number;
  recruitmentBudget: number;
  walletBalance: number;
  /** Wallet money not tied to any approved budget. */
  freeBalance: number;
  reportingManager: string | null;
  employmentType: EmploymentType | null;
  salaryFrequency: SalaryFrequency | null;
}

/** A file on the way up: base64, as every other upload in this API. */
export interface HireFile {
  name: string;
  data: string;
}

export interface HireEmployeeBody {
  /** Made once per attempt and sent with it, so a retry after a timeout
   *  cannot hire the same person twice. */
  submissionId: string;
  fullName: string;
  email: string;
  phone: string;
  dateOfBirth: string;
  gender: Gender;
  permanentAddress: string;
  currentAddress: string;
  city: string;
  state: string;
  country: string;
  hometown: string;
  departmentId?: string;
  reportingManager: string;
  employmentType: EmploymentType;
  highestQualification: string;
  previousCompany: string;
  previousExperience: string;
  skills: string[];
  agreedSalary: number;
  salaryFrequency: SalaryFrequency;
  joiningBonus: number;
  otherCompensation: number;
  hiringExpenses: number;
  offerDate: string;
  joiningDate: string;
  employmentStatus: EmploymentStatus;
  probationMonths?: number;
  noticeDays?: number;
  notes: string;
  photo?: HireFile;
  resume: HireFile;
  documents: HireFile[];
}

/** What the money did, once it is done. */
export interface HireResult {
  seatStatus: string;
  totalCost: number;
  walletUsed: number;
  unused: number;
  balanceAfter: number;
}

/* The sheet's own summary, and it is data rather than layout.
 *
 * The labels differ company by company — "Regulator key-function seats" and
 * "B2C-only seats (licensed entity)" belong to one company and nowhere else —
 * so the server sends label/value pairs and the screen prints what it is
 * given. Nothing here is computed on this side; a count that disagreed with
 * the sheet it sits above would be worse than no count.
 *
 * `block` is which of the three columns a fact sat in on the website: 1 is
 * the wide descriptive pairs, 2 and 3 are the figures. A phone has one
 * column, so the blocks become three groups down the page in that order.
 */
export interface CompanyAbout {
  facts: { block: number; label: string; value: string }[];
  /** How to read the sheet, in the company's own words. */
  notes: string[];
}

export interface CompanyMembers {
  company: { id: string; name: string; isActive: boolean; industry: { id: string; name: string } };
  canManage: boolean;
  departments: { id: string; name: string; parentId: string | null }[];
  members: OrgMember[];
  /* Who this session is, in hiring terms. Three different hands, and the
     server decides each: asking, deciding and opening are rarely the same
     person. Optional because an older server sends none of them, and a
     missing permission must read as "no", never as "yes". */
  canRequestHire?: boolean;
  canDecideHire?: boolean;
  canPublishHire?: boolean;
  /** Whose wallet an approved budget may be credited to. */
  hireMinisters?: { id: string; fullName: string }[];
  /** Absent for a company that has no sheet summary written for it. */
  about?: CompanyAbout | null;
}

/** The fixed vocabulary a ticket and a freelancer are matched on. */
export interface FreelanceCatalog {
  categories: { id: string; label: string }[];
  currencies: string[];
  rateCurrencies: string[];
  agreement: { version: string; title: string; sections: { heading: string; body: string }[] };
}

export interface Company { id: string; name: string; industryId: string; industryName: string; ownerName?: string | null; country?: string | null; plan?: string | null; isActive: boolean; departmentCount: number; employeCount: number; canManage: boolean }
export interface Dept {
  id: string; companyId: string; parentId: string | null; parentName: string | null; level: "DEPARTMENT" | "SUB_DEPARTMENT"; name: string; isActive: boolean;
  subDepartmentCount: number; activeEmployeCount: number; heads: { id?: string; fullName: string }[]; wallet: { balance: number; status: string } | null; canManage?: boolean;
}
export interface Person {
  id: string; loginId: string; fullName: string; email: string | null; companyId: string; companyName: string;
  primaryDepartment: { id: string; name: string } | null;
  departments: { id: string; name: string; parentId: string | null; isHead: boolean }[];
  designation: { id: string; name: string; rank: number };
  roles: { id: string; role: string; scopeType: string; scopeId: string | null; scopeName: string | null }[];
  isActive: boolean; lastSeenAt: string | null;
}
export interface Structure {
  company: { id: string; name: string; industry: { id: string; name: string } };
  canManage: boolean;
  counts: { departments: number; subDepartments: number; employees: number };
  departments: (Dept & { subDepartments: Dept[] })[];
  employees: Person[];
}
export interface Wallet {
  departmentId: string; departmentName: string; parentId: string | null; companyId: string; companyName: string; mine: boolean; canGrant: boolean;
  walletId: string; status: "ACTIVE" | "FROZEN"; balance: number; held: number; used30d: number; requests30d: number; lowBalanceAlert: number;
}
export interface LedgerEntry { id: string; entryType: "GRANT" | "HOLD" | "RELEASE" | "DEBIT" | "REVERSAL"; tokens: number; note: string | null; requestId: string | null; at: string }
export interface KnowledgeDoc { id: string; title: string; source: string; audience: "EVERYONE" | "LEADERS"; status: "PROPOSED" | "APPROVED" | "RETIRED"; version: number; chunks: number; departmentId: string | null; createdAt: string }
export interface Trace {
  id: string; requestId: string | null; employe: string | null; outcome: string; guard: string | null; intent: string | null; route: string | null; model: string | null;
  cacheHit: boolean; sources: string[]; tools: string[]; redactions: number; tokens: number; totalMs: number; createdAt: string;
  steps?: { layer: string; ms: number; detail: Record<string, unknown> }[];
}
export interface EvalCase { id: string; question: string; expect: "ANSWER" | "REFUSE" | "DONT_KNOW"; mustInclude: string[]; mustNotInclude: string[] }
export interface EvalRun { id: string; model: string; passed: number; total: number; createdAt: string; results?: { caseId: string; question: string; expect: string; pass: boolean; why: string; reply: string }[] }
export interface VegaSettings { strongModel: string | null; smallModel: string | null; effective: { strong: string; small: string }; updatedAt: string; models: { id: string; label: string }[] }

/** The body of a chat send. Named because the offline send mutation stores
 *  it as its variables and has to type them. */
export interface SendBody {
  body: string;
  modelChoice: ModelChoice;
  modelId?: string;
  mentionEmployeId?: string;
  idempotencyKey: string;
  attachments?: { name: string; data: string }[];
  timeZone?: string;
}

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}
export const errorText = (e: unknown, fallback = "Something went wrong.") => (e instanceof ApiError ? e.message : fallback);

/** Offline, DNS failure, server unreachable — anything fetch rejects outright on. */
function authHeaders(): Record<string, string> {
  const { token } = getSession();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

/* ── Creating an account ────────────────────────────────────────────────── *
 *
 * Two kinds, one endpoint. The server's zod schema is the contract:
 * accounts.routes.ts takes kind PERSONAL or ORGANIZATION, and reads
 * organizationName, field and customField only for the second.
 * ------------------------------------------------------------------------ */

export type AccountKind = "PERSONAL" | "ORGANIZATION";

/** A field an organization can say it works in. `recommendations` is what the
 *  onboarding offers afterwards; the sign-up form needs only key and label. */
export type OrgField = { key: string; label: string; recommendations: string[] };

export type AccountOptions = {
  workKinds: { key: string; label: string; hint: string }[];
  fields: OrgField[];
  signupOpen: boolean;
};

/** What the account is for, so answers can fit it. Filled in after signing
 *  up, and skippable: `onboarded` goes true either way, which is how the app
 *  knows not to ask again. */
export type AccountProfile = {
  kind: AccountKind;
  usage: "work" | "general" | null;
  workKind: string | null;
  fields: string[];
  focusAreas: string[];
  onboarded: boolean;
};

export type SignupBody = {
  kind: AccountKind;
  fullName: string;
  email: string;
  phone?: string;
  password: string;
  organizationName?: string;
  /** One of AccountOptions.fields[].key. An organization must send either
   *  this or customField — the server refuses one with neither. */
  field?: string;
  /** A field of their own, in their words, when none of the list fits. */
  customField?: string;
};

/* ── A freelancer's own account ─────────────────────────────────────────── *
 *
 * Their own endpoints, under /freelancer, and their own two-step way in: the
 * account is made first and is unusable until an authenticator is enrolled.
 * The server will not start a session before that step, which is why signing
 * up answers with an enrollment rather than a token.
 * ------------------------------------------------------------------------ */

export type FreelancerSignupBody = { fullName: string; email: string; phone: string; password: string };

/** Everything a freelancer may change about themselves. Every field optional:
 *  the server takes a patch, so a screen sends only what it owns and two
 *  screens editing one account never overwrite each other's fields. */
/** What the server read out of a résumé, for the freelancer to check and
 *  apply. Nothing here is saved by the upload: `extractResume()` runs on the
 *  text and hands the findings back, and it is the PATCH that follows which
 *  decides what sticks. Anything it could not find comes back null. */
export interface ResumeFields {
  fullName: string | null;
  email: string | null;
  phone: string | null;
  headline: string | null;
  location: string | null;
  experienceYears: number | null;
  skills: string[];
  /** Work category ids — match them against the catalog for their names. */
  categories: string[];
  languages: string[];
  linkedinUrl: string | null;
  githubUrl: string | null;
  portfolioUrl: string | null;
  bio: string | null;
}

export type FreelancerProfileBody = {
  fullName?: string;
  headline?: string | null;
  bio?: string | null;
  location?: string | null;
  phone?: string;
  experienceYears?: number | null;
  languages?: string[];
  skills?: string[];
  requestedCategories?: string[];
  portfolioUrl?: string | null;
  linkedinUrl?: string | null;
  githubUrl?: string | null;
  /** The server refuses one without the other, and refuses to approve an
   *  account that has neither. */
  hourlyRate?: number;
  rateCurrency?: string;
};

/** What signing up answers with. `secret` is the authenticator's own secret,
 *  to be typed in by hand; `otpauthUri` is the same thing as a link the
 *  authenticator app can take directly. */
export type EnrollStep = { step: "enroll"; enrollToken: string; secret: string; otpauthUri: string };

/** A freelancer who already has an authenticator: the code comes next. */
export type MfaStep = { step: "mfa"; mfaToken: string };

/** What a freelancer gets instead of a session, from either sign-in door. */
export type SignInStep = MfaStep | EnrollStep;

/** The freelancer reading their own account: the staff DTO, plus whose
 *  company they signed up under and whether the ticket board is open to them. */
export type FreelancerMe = Freelancer & { company: string | null; boardOpen: boolean };

/* ── The freelancer's own side: board, bids, wallet ─────────────────────── *
 *
 * Deliberately not the staff types above. A freelancer sees a reduced ticket
 * (no bids but their own, no internal approval steps) and the server says so
 * in the shape: PICKED comes back as UNDER_REVIEW, SHORTLISTED as SUBMITTED,
 * because which rung of a team's ladder a bid sits on is the team's business.
 * ------------------------------------------------------------------------ */

/** A ticket as the board shows it. `forYou` means it was offered to nobody else. */
export type BoardTicket = TicketCore & { forYou: boolean };

export type Board = {
  tickets: BoardTicket[];
  /** Each open ticket's project. "Application" on the web. */
  applications: { id: string; name: string | null }[];
  /** What this freelancer was approved for — the board is already filtered to it. */
  categories: string[];
};

export type Offer = { id: string; side: "FREELANCER" | "TEAM"; amount: number; timelineDays: number; message: string | null; createdAt: string };

/** My bid on one ticket. */
export interface MyBid {
  id: string;
  listingId: string;
  amount: number;
  currency: string;
  timelineDays: number;
  plan: string;
  status: string;
  /** The team's last word, when it was theirs. Answer it or let it stand. */
  counterOffer: { amount: number; timelineDays: number; message: string | null; createdAt: string } | null;
  /** Set only while the ticket is yours to take, and only until it expires. */
  award: { expiresAt: string | null } | null;
  offers: Offer[];
  createdAt: string;
  updatedAt: string;
}

/** The same, on the "My bids" list, which carries the ticket's name with it. */
export type MyBidListed = MyBid & { title: string; listingStatus: string };

export type FreelancerTicket = TicketCore & {
  forYou: boolean;
  files: { id: string; name: string; mime: string | null; size: number | null }[];
  /** Only the questions I asked, with their answers. Never anyone else's. */
  questions: { id: string; question: string; answer: string | null; answeredAt: string | null; createdAt: string }[];
  /** What the work is part of — only once I have accepted the award. */
  context: { project: { name: string; description: string | null } | null; task: { title: string; description: string | null; status: string; dueAt: string | null } | null } | null;
};

/** A file uploaded towards a delivery but not handed in yet. Nobody on the
 *  team can see one until the delivery that carries it is sent. */
export interface WorkFile {
  id: string;
  name: string;
  mime: string;
  size: number;
}

/** The freelancer's side of one ticket: what they have handed in, what is
 *  staged to hand in next, and how many more times the team may ask for
 *  changes. Null until the ticket is theirs.
 *
 *  Not `FreelancerWork` above, which is the team's view — a ticket somebody
 *  won, listed on their card. This one is the person's own. */
export interface MyWork {
  deliveries: Delivery[];
  pendingFiles: WorkFile[];
  revisionsLeft: number;
}

export type FreelancerTicketView = { ticket: FreelancerTicket; bid: MyBid | null; work: MyWork | null };

export interface WalletTxn {
  id: string;
  type: string;
  amount: number;
  balanceAfter: number;
  note: string | null;
  ticket: { id: string; title: string } | null;
  createdAt: string;
}

export interface MyWithdrawal {
  id: string;
  amount: number;
  status: WithdrawalStatus;
  reference: string | null;
  note: string | null;
  hasReceipt: boolean;
  receipt: { name: string; mime: string } | null;
  processedAt: string | null;
  createdAt: string;
}

export type OtpChannel = "EMAIL" | "SMS";

/** Where payouts go, on the way in. What comes back is masked instead: the
 *  server never sends a whole account number back, not even to its owner. */
export type PayoutDetails =
  | { method: "BANK"; name: string; accountNumber: string; ifsc: string }
  | { method: "UPI"; name: string; upi: string };

/** A freelancer's money. Not the staff `Wallet` above, which counts an
 *  organization's tokens: this one is rupees someone has earned. */
export interface FreelancerWallet {
  balance: number;
  currency: string;
  minWithdrawal: number;
  /** Masked: the last four digits only, and never the whole account. */
  payout: { method: string; name: string; account: string | null; ifsc: string | null; upi: string | null; updatedAt: string | null; holdUntil: string | null } | null;
  transactions: WalletTxn[];
  withdrawals: MyWithdrawal[];
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_ROOT}${path}`, {
      ...init,
      /* Staff ride on the bearer above. A freelancer has no bearer to ride on:
         their sign-in ends with the token in a cookie and not in the body, so
         the session is the cookie. React Native keeps one in the platform's own
         store and sends it without being asked; this line is what makes the
         same code work in a browser, where the request is cross-origin and the
         cookie is dropped unless it is asked for. The server allows it
         (app.ts: `cors({ ..., credentials: true })`). */
      credentials: "include",
      headers: { "Content-Type": "application/json", ...authHeaders(), ...init?.headers },
    });
  } catch {
    // fetch only rejects when the request never reached a server. Status 0
    // tells react-query's offlineFirst mode to pause rather than fail.
    //
    // The URL is in the message on purpose: the usual cause is not a dead
    // network but the wrong host — "localhost" from a phone means the phone.
    throw new ApiError(
      0,
      "OFFLINE",
      __DEV__
        ? `Could not reach ${API_ROOT} (from ${API_SOURCE}).`
        : "No connection. This will be sent when you are back online.",
    );
  }
  const body = await res.json().catch(() => ({}));
  if (res.status === 401) {
    reportUnauthorized();
    throw new ApiError(401, body?.code ?? "UNAUTHORIZED", body?.message ?? "Please sign in again.");
  }
  if (!res.ok || body?.success === false) throw new ApiError(res.status, body?.code ?? "ERROR", body?.message ?? "Something went wrong.");
  return body.data as T;
}
const send = (method: string, body?: unknown): RequestInit => ({ method, body: JSON.stringify(body ?? {}) });
const post = (body?: unknown) => send("POST", body);
const qs = (q: Record<string, string | undefined>) => {
  const s = new URLSearchParams(Object.entries(q).filter((e): e is [string, string] => !!e[1])).toString();
  return s ? `?${s}` : "";
};

export const api = {
  /** `token` is the one addition to the web shape. The backend already returns
   *  it alongside the cookie (auth.routes.ts: `res.json(ok({ token, me }))`);
   *  the web client simply ignores it and lets the cookie do the work. */
  /** One door, two kinds of account. A staff login answers with a session; a
   *  freelancer's is recognised and handed back as the next step of their own
   *  sign-in instead (auth.service.ts: `return { freelancer: ... }`). */
  login: (loginId: string, password: string) =>
    call<{ me: Me; token: string } | { freelancer: SignInStep }>("/auth/login", post({ loginId, password })),
  logout: () => call("/auth/logout", post()),

  /** The choices on the sign-up form. `signupOpen` is the server's own
   *  switch (accounts.service.ts refuses every signup when it is off), so the
   *  form reads it rather than letting someone fill in four fields and be
   *  turned away at the end. */
  myAccount: () => call<{ profile: AccountProfile | null; options: AccountOptions }>("/me/account"),
  updateAccount: (body: { usage?: "work" | "general" | null; workKind?: string | null; fields?: string[]; focusAreas?: string[]; skip?: boolean }) =>
    call<{ profile: AccountProfile; options: AccountOptions }>("/me/account", send("PUT", body)),
  accountOptions: () => call<AccountOptions>("/auth/account-options"),

  /** Creating an account signs you in: the server starts the session itself
   *  and answers 201 with the same `{ token, me }` pair as /auth/login. */
  signup: (body: SignupBody) => call<{ me: Me; token: string }>("/auth/signup", post(body)),
  me: () => call<{ me: Me }>("/me"),
  changePassword: (currentPassword: string, newPassword: string) => call("/me/password", post({ currentPassword, newPassword })),
  models: () => call<{ choices: Choice[]; default: ModelChoice }>("/models"),

  /** `archived` is the server's own switch: one list or the other, never both. */
  conversations: (kind = "CHAT", archived = false) =>
    call<{ conversations: Conversation[] }>(`/conversations${qs({ kind, archived: archived ? "true" : "false" })}`),
  newConversation: (modelChoice: ModelChoice, modelId?: string) => call<{ conversation: Conversation }>("/conversations", post({ modelChoice, ...(modelId && { modelId }) })),
  /** Archive, or put back. The same PATCH both ways: `archivedAt` is set or
   *  cleared, nothing is deleted, and an archived chat refuses new messages
   *  with "This chat is archived. Restore it or start a new chat." */
  archive: (id: string, archived = true) =>
    call<{ conversation: Conversation }>(`/conversations/${id}`, send("PATCH", { archived })),
  messages: (id: string) => call<{ conversation: Conversation; messages: Message[]; requests: RequestSummary[] }>(`/conversations/${id}/messages`),
  setFeedback: (id: string, messageId: string, body: { feedback?: "UP" | "DOWN" | null; bookmarked?: boolean }) => call<{ message: Message }>(`/conversations/${id}/messages/${messageId}/feedback`, send("PATCH", body)),
  stop: (id: string, requestId: string) => call<{ stopping: boolean }>(`/conversations/${id}/requests/${requestId}/stop`, post({})),
  retry: (id: string, messageId: string, signal?: AbortSignal) => call<({ request: RequestSummary; streamUrl: string; removedMessageId: string }) | ({ picture: true; messages: Message[]; removedMessageId: string })>(`/conversations/${id}/messages/${messageId}/retry`, { ...post({}), signal }),
  makeImage: (id: string, prompt: string, provider: "OPENAI" | "CLAUDE") => call<{ messages: Message[] }>(`/conversations/${id}/images`, post({ prompt, provider })),
  send: (id: string, body: SendBody, signal?: AbortSignal) =>
    call<{ message: Message; request: RequestSummary; streamUrl: string | null } | { picture: true; messages: Message[] } | { taskDraft: true; messages: Message[] }>(`/conversations/${id}/messages`, { ...post(body), signal }),
  /** A spoken message as text (base64 audio from the recorder). */
  transcribe: (mediaType: string, data: string) => call<{ text: string }>(`/conversations/transcribe`, post({ mediaType, data })),

  agentDashboard: (q: Record<string, string | undefined>) => call<AgentDashboard>(`/agent/requests${qs(q)}`),

  approvals: (status: "pending" | "decided" | "all" = "pending") => call<{ items: ApprovalItem[]; waiting: number }>(`/approvals${qs({ status })}`),
  approval: (requestId: string) => call<ApprovalItem>(`/approvals/${requestId}`),
  approvePrompts: (requestId: string, tokens: { id: string; prompt: string }[] = []) => call<ApprovalItem>(`/approvals/${requestId}/prompts`, post({ tokens })),
  acceptApproval: (requestId: string) => call<ApprovalItem>(`/approvals/${requestId}/accept`, post({})),
  decide: (requestId: string, d: ReviewDecision) => call<ApprovalItem>(`/approvals/${requestId}/decision`, post(d)),
  leaderDashboard: (days: number) => call<LeaderDashboard>(`/dashboards/leader${qs({ days: String(days) })}`),
  monitoring: (days: number) => call<MonitoringDashboard>(`/dashboards/monitoring${qs({ days: String(days) })}`),
  agentRequest: (id: string) => call<RoutedDetail>(`/agent/requests/${id}`),
  agentPeople: (q?: string) => call<{ people: RoutedPerson[] }>(`/agent/people${qs({ q })}`),
  agentReply: (id: string, body: string) => call<RoutedDetail>(`/agent/requests/${id}/reply`, post({ body })),
  agentDraft: (id: string, provider: 'CLAUDE' | 'OPENAI') => call<{ draft: string }>(`/agent/requests/${id}/draft`, post({ provider })),
  agentAssign: (id: string, employeId: string, note?: string) => call<RoutedDetail>(`/agent/requests/${id}/assign`, post({ employeId, ...(note && { note }) })),
  routed: (open: boolean) => call<{ items: RoutedItem[] }>(`/routed${qs({ open: open ? "true" : "false" })}`),
  routedRequest: (id: string) => call<RoutedDetail>(`/routed/${id}`),
  routedForward: (id: string, employeId: string, note?: string) => call<{ forwardedTo: string }>(`/routed/${id}/forward`, post({ employeId, ...(note && { note }) })),
  routedReply: (id: string, body: string) => call(`/routed/${id}/reply`, post({ body })),
  routedClose: (id: string) => call(`/routed/${id}/close`, post({})),
  routedDraft: (id: string, provider: 'CLAUDE' | 'OPENAI') => call<{ draft: string }>(`/routed/${id}/draft`, post({ provider })),

  trackerStatus: () => call<{ connected: boolean; allowed: boolean }>("/tracker/status"),
  trackerDepartments: () => call<{ departments: { id: string; name: string; companyName: string | null }[] }>("/tracker/departments"),
  trackerNotifications: () => call<{ unread: number; notifications: TrackerNotification[] }>("/tracker/notifications"),
  trackerRead: (ids?: string[]) => call("/tracker/notifications/read", post(ids ? { ids } : {})),
  decideCard: (conversationId: string, messageId: string, index: number, body: { decision: "confirm" | "cancel"; password?: string; body?: Record<string, unknown> }) =>
    call<{ cards: ChatCard[]; task?: Task }>(`/conversations/${conversationId}/messages/${messageId}/cards/${index}`, post(body)),

  mentions: (q: string) => call<{ people: Candidate[]; searchedBy: string }>(`/mentions${qs({ q })}`),
  withdraw: (requestId: string) => call(`/requests/${requestId}/withdraw`, post()),
  assignments: (open: boolean) => call<{ assignments: Assignment[] }>(`/assignments?open=${open}`),
  accept: (id: string) => call(`/assignments/${id}/accept`, post()),
  decline: (id: string, note?: string) => call(`/assignments/${id}/decline`, post(note ? { note } : {})),
  answer: (id: string, body: string, usedAi?: string) => call(`/assignments/${id}/answer`, post({ body, ...(usedAi && { usedAi }) })),
  assist: (id: string, modelChoice: ModelChoice) => call<{ streamUrl: string; request: RequestSummary }>(`/assignments/${id}/assist`, post({ modelChoice })),

  requests: (q: Record<string, string | undefined>) => call<{ requests: RequestRow[]; total: number; summary: Record<string, number> }>(`/requests${qs(q)}`),
  request: (id: string) =>
    call<{
      request: RequestRow;
      timeline: { to: string; label: string; by: string | null; note: string | null; at: string }[];
      messages: Message[];
      /** One row per model call. The in/out split, and the cost, come from here
       *  rather than from the request's rolled-up totals. */
      usage: {
        provider: string;
        model: string;
        inputTokens: number;
        outputTokens: number;
        cacheReadTokens: number;
        cacheWriteTokens: number;
        costUsd: number | null;
        durationMs: number | null;
        at: string;
      }[];
      trace: { route: string | null; model: string | null; outcome: string; sources: string[]; tools: string[]; totalMs: number } | null;
    }>(`/requests/${id}`),
  stats: () => call<{ total: Stat; byModel: Stat[]; byPerson: Stat[] }>("/requests/stats"),
  notifications: () => call<{ unreadCount: number; notifications: Notification[] }>("/notifications"),
  readAll: () => call("/notifications/read", post()),
  /** One row, the moment it is opened — the same call with ids on it.
   *  The website does this on every click, which is why a notification
   *  you have acted on stops being unread there. */
  readNotifications: (ids: string[]) => call("/notifications/read", post({ ids })),

  industries: () => call<{ industries: Industry[] }>("/org/industries"),
  industryBreakdown: (id: string) => call<IndustryBreakdown>(`/org/industries/${id}/breakdown`),
  addIndustry: (name: string) => call("/org/industries", post({ name })),
  owners: (q?: string) => call<{ owners: Owner[] }>(`/org/owners${q ? `?q=${encodeURIComponent(q)}` : ""}`),
  addOwner: (o: { ownerType: "individual" | "business"; name: string; industryId: string; email?: string; phone?: string; country?: string; source?: string }) => call("/org/owners", post(o)),
  updateIndustry: (id: string, body: { name?: string; isActive?: boolean }) => call(`/org/industries/${id}`, send("PATCH", body)),
  companies: (industryId?: string) => call<{ companies: Company[] }>(`/org/companies${qs({ industryId })}`),
  addCompany: (industryId: string, name: string, ownerId?: string, ministerIds?: string[]) =>
    call("/org/companies", post({ industryId, name, ...(ownerId && { ownerId }), ...(ministerIds?.length ? { ministerIds } : {}) })),
  updateCompany: (id: string, body: { name?: string; isActive?: boolean }) => call(`/org/companies/${id}`, send("PATCH", body)),
  /* Chats grouped into a project, each project carrying instructions that
     every chat inside it follows. */
  chatProjects: () => call<{ projects: ChatProject[] }>("/chat-projects"),
  chatProject: (id: string) =>
    call<{ project: ChatProject; chats: { id: string; title: string; updatedAt: string }[] }>(`/chat-projects/${id}`),
  createChatProject: (body: { name: string; description?: string; instructions?: string }) =>
    call<{ project: ChatProject }>("/chat-projects", post(body)),
  updateChatProject: (id: string, body: { name?: string; description?: string | null; instructions?: string | null }) =>
    call<{ project: ChatProject }>(`/chat-projects/${id}`, send("PATCH", body)),
  deleteChatProject: (id: string) => call<{ deleted: boolean }>(`/chat-projects/${id}`, send("DELETE")),

  companyMembers: (companyId: string) => call<CompanyMembers>(`/org/companies/${companyId}/members`),

  /* Hiring, in the order it happens. Each one answers with nothing useful of
     its own — the members list is re-read after, which is also what tells the
     screen which hand it is waiting on now. */

  /** Raise one against an empty seat. The Founder sees it next. */
  requestHire: (companyId: string, seatId: string, body: HireRequestBody) =>
    call(`/org/companies/${companyId}/seats/${seatId}/hire-requests`, post(body)),
  /** The Founder's yes. `approvedBudget` may be less than was asked for but
   *  never more, and the money lands in that Minister's wallet at once. */
  approveHire: (companyId: string, hireId: string, body: { approvedBudget: number; ministerId: string }) =>
    call(`/org/companies/${companyId}/hire-requests/${hireId}/approve`, post(body)),
  /** The Founder's no, with a reason the asker reads. */
  rejectHire: (companyId: string, hireId: string, reason: string) =>
    call(`/org/companies/${companyId}/hire-requests/${hireId}/reject`, post({ reason })),
  /** A Minister opening the position: approved becomes recruiting. */
  publishHire: (companyId: string, hireId: string) =>
    call(`/org/companies/${companyId}/hire-requests/${hireId}/publish`, post({})),
  /** What is left of the budget, before registering anybody against it. */
  hireForm: (companyId: string, hireId: string) =>
    call<HireFormInfo>(`/org/companies/${companyId}/hire-requests/${hireId}/hire`),
  /** The person, their papers, and the cost coming out of the wallet. */
  hireEmployee: (companyId: string, hireId: string, body: HireEmployeeBody) =>
    call<HireResult>(`/org/companies/${companyId}/hire-requests/${hireId}/hire`, post(body)),
  structure: (companyId: string) => call<Structure>(`/org/companies/${companyId}/structure`),
  /** All 47 at once, flat, each carrying parentId, level and its wallet. */
  allDepartments: () => call<{ departments: Dept[] }>("/org/departments"),
  addDepartment: (body: { companyId?: string; parentId?: string; name: string }) =>
    call<{ department: Dept }>("/org/departments", post(body)),
  updateDepartment: (id: string, body: { name?: string; isActive?: boolean }) => call(`/org/departments/${id}`, send("PATCH", body)),
  designations: (companyId?: string) => call<{ designations: { id: string; name: string; rank: number }[] }>(`/org/designations${qs({ companyId })}`),
  /** Rank 0–100, and it is what the approval rules compare — not a job title. */
  addDesignation: (name: string, rank: number, companyId?: string) =>
    call<{ designation: { id: string; name: string; rank: number } }>("/org/designations", post({ name, rank, ...(companyId && { companyId }) })),
  addPerson: (body: { loginId: string; fullName: string; password: string; primaryDepartmentId: string; designationId: string; email?: string }) => call<{ employee: Person }>("/org/employe", post(body)),
  employeeDetails: (id: string) => call<EmployeeFullDetails>(`/org/employe/${id}/details`),
  updateEmployeeDetails: (
    id: string,
    body: {
      email?: string | null;
      phone?: string | null;
      salary?: number | null;
      salaryCurrency?: string | null;
      bankAccountHolder?: string | null;
      bankName?: string | null;
      bankAccountNumber?: string | null;
      bankIfscOrSwift?: string | null;
      upiId?: string | null;
      panOrTaxId?: string | null;
      cvFileName?: string | null;
      cvData?: string | null;
      salarySlipFileName?: string | null;
      salarySlipData?: string | null;
      joiningDate?: string | null;
      address?: string | null;
      emergencyContact?: string | null;
      notes?: string | null;
    },
  ) => call<EmployeeFullDetails>(`/org/employe/${id}/details`, send("PATCH", body)),
  updatePerson: (id: string, body: Record<string, unknown>) => call(`/org/employe/${id}`, send("PATCH", body)),
  addRole: (id: string, body: { role: string; scopeType: string; scopeId?: string }) => call<{ employee: Person }>(`/org/employe/${id}/scopes`, post(body)),
  removeRole: (id: string, scopeId: string) => call(`/org/employe/${id}/scopes/${scopeId}`, { method: "DELETE" }),

  wallets: () => call<{ wallets: Wallet[] }>("/tokens/wallets"),
  grant: (departmentId: string, tokens: number, note?: string) => call(`/tokens/wallets/${departmentId}/grant`, post({ tokens, ...(note && { note }) })),
  updateWallet: (departmentId: string, body: { status?: "ACTIVE" | "FROZEN"; lowBalanceAlert?: number }) => call(`/tokens/wallets/${departmentId}`, send("PATCH", body)),
  ledger: (departmentId: string) => call<{ balance: number; status: string; entries: LedgerEntry[] }>(`/tokens/wallets/${departmentId}/ledger`),

  docs: () => call<{ documents: KnowledgeDoc[] }>("/vega/knowledge"),
  addDoc: (body: { title: string; text: string; audience: "EVERYONE" | "LEADERS"; departmentId?: string }) => call("/vega/knowledge", post(body)),
  setDocStatus: (id: string, status: "APPROVED" | "RETIRED") => call(`/vega/knowledge/${id}`, send("PATCH", { status })),
  traces: () => call<{ traces: Trace[] }>("/vega/traces"),
  trace: (id: string) => call<{ trace: Trace }>(`/vega/traces/${id}`),
  evalCases: () => call<{ cases: EvalCase[] }>("/vega/evals/cases"),
  addEvalCase: (body: { question: string; expect: EvalCase["expect"]; mustInclude: string[]; mustNotInclude: string[] }) => call("/vega/evals/cases", post(body)),
  runEval: (model: string) => call<{ run: EvalRun }>("/vega/evals/runs", post({ model })),
  evalRuns: () => call<{ runs: EvalRun[] }>("/vega/evals/runs"),
  settings: () => call<{ settings: VegaSettings }>("/vega/settings"),
  saveSettings: (body: { strongModel: string | null; smallModel: string | null }) => call<{ settings: VegaSettings }>("/vega/settings", send("PUT", body)),

  projects: () => call<{ projects: ProjectSummary[] }>("/projects"),
  addProject: (body: { name: string; description?: string; memberIds?: string[] }) => call<{ project: Project }>("/projects", post(body)),
  project: (id: string) => call<{ project: Project }>(`/projects/${id}`),
  addable: (id: string, q?: string) => call<{ people: { id: string; fullName: string; designation: string; department: string; skills: string[] }[] }>(`/projects/${id}/addable${qs({ q })}`),
  addMember: (id: string, employeId: string, role: "EDITOR" | "VIEWER") => call<{ project: Project }>(`/projects/${id}/members`, post({ employeId, role })),
  setMemberRole: (id: string, employeId: string, role: "EDITOR" | "VIEWER") => call<{ project: Project }>(`/projects/${id}/members/${employeId}`, send("PATCH", { role })),
  removeMember: (id: string, employeId: string) => call<{ project: Project }>(`/projects/${id}/members/${employeId}`, { method: "DELETE" }),
  projectTasks: (id: string) => call<{ manages: boolean; tasks: Task[] }>(`/projects/${id}/tasks`),
  suggest: (id: string, body: { title: string; description?: string }) => call<{ matches: Match[] }>(`/projects/${id}/tasks/suggest`, post(body)),
  addTask: (id: string, body: { title: string; description?: string; dueAt?: string; priority?: number; assigneeId?: string }) => call<{ task: TaskDetail }>(`/projects/${id}/tasks`, post(body)),
  myApprovals: () => call<{ tasks: Task[] }>(`/tasks?open=true&approvals=true`),
  myTasks: (open: boolean, given = false, all = false) => call<{ tasks: Task[] }>(`/tasks?open=${open}${given ? "&given=true" : ""}${all ? "&all=true" : ""}`),
  task: (id: string) => call<{ task: TaskDetail }>(`/tasks/${id}`),
  taskStatus: (id: string, status: "IN_PROGRESS" | "BLOCKED" | "COMPLETED" | "CANCELLED", note?: string) => call<{ task: TaskDetail }>(`/tasks/${id}/status`, post({ status, ...(note && { note }) })),
  timerStart: (id: string) => call<{ task: TaskDetail }>(`/tasks/${id}/timer/start`, post({})),
  timerDiscard: (id: string) => call<{ task: TaskDetail }>(`/tasks/${id}/timer/discard`, post({})),
  timerStop: (id: string, minutes?: number, comment?: string) => call<{ task: TaskDetail }>(`/tasks/${id}/timer/stop`, post({ ...(minutes && { minutes }), ...(comment && { comment }) })),
  teamLive: () => call<{ people: LivePerson[] }>(`/team-live`),
  acceptTask: (id: string) => call<{ task: TaskDetail }>(`/tasks/${id}/accept`, post({})),
  declineTask: (id: string, reason: string) => call<{ task: TaskDetail }>(`/tasks/${id}/decline`, post({ reason })),
  setProgress: (id: string, progress: number) => call<{ task: TaskDetail }>(`/tasks/${id}/progress`, post({ progress })),
  decideDone: (id: string, approve: boolean, note?: string) => call<{ task: TaskDetail }>(`/tasks/${id}/done-decision`, post({ approve, ...(note && { note }) })),
  /* Changing a task after it is out. PATCH applies the change when you own the
     task or manage its project, and otherwise parks it in task.pendingChange
     for the owner to decide — same call, two outcomes, which is why the screen
     reads canManage before it writes the button's label. The server also takes
     pillar, plannedMinutes, slaAt and headEmployeId; none has a field on the
     phone yet, so none is sent. */
  editTask: (
    id: string,
    body: { title?: string; description?: string | null; startAt?: string | null; dueAt?: string | null; priority?: number },
  ) => call<{ task: TaskDetail }>(`/tasks/${id}/edit`, send("PATCH", body)),
  decideEdit: (id: string, approve: boolean, note?: string) =>
    call<{ task: TaskDetail }>(`/tasks/${id}/edit-decision`, post({ approve, ...(note && { note }) })),
  /** No assigneeId means "you choose": the server ranks the members and writes
   *  the reason onto the assignment. Managers only, and only while it is open. */
  reassign: (id: string, assigneeId?: string) =>
    call<{ task: TaskDetail }>(`/tasks/${id}/reassign`, post(assigneeId ? { assigneeId } : {})),
  taskComment: (id: string, body: string, mentionIds: string[] = [], fileIds: string[] = []) =>
    call<{ task: TaskDetail }>(`/tasks/${id}/comments`, post({ body, ...(mentionIds.length && { mentionIds }), ...(fileIds.length && { fileIds }) })),
  /** 1–5, from whoever gave the work out, once it is COMPLETED. */
  rateTask: (id: string, stars: number) => call<{ task: TaskDetail }>(`/tasks/${id}/rating`, post({ stars })),
  taskSummary: (id: string) => call<{ summary: string }>(`/tasks/${id}/summary`, post({})),
  taskAsk: (id: string, question: string, history: { role: "user" | "assistant"; content: string }[] = []) =>
    call<{ answer: string }>(`/tasks/${id}/ask`, post({ question, ...(history.length && { history }) })),
  removeTaskFile: (id: string, fileId: string) => call<{ task: TaskDetail }>(`/tasks/${id}/files/${fileId}`, { method: "DELETE" }),
  profile: (employeId: string) => call<{ profile: Profile }>(`/profiles/${employeId}`),
  uploadResume: (employeId: string, fileName: string, data: string) => call<{ profile: Profile }>(`/profiles/${employeId}/resume`, send("PUT", { fileName, data })),
  setSkills: (employeId: string, skills: string[]) => call<{ profile: Profile }>(`/profiles/${employeId}/skills`, send("PUT", { skills })),

  proposals: (status?: ProposalStatus) => call<{ canCreate: boolean; canReviewAsFounder: boolean; canVerify: boolean; waiting: number; proposals: Proposal[] }>(`/proposals${qs({ status })}`),
  proposal: (id: string) => call<{ proposal: Proposal; permissions: { canFounderReview: boolean; canProposerCounter: boolean; canVerify: boolean } }>(`/proposals/${id}`),
  createProposal: (body: Record<string, unknown>) => call<{ proposal: Proposal }>("/proposals", post(body)),
  negotiateProposal: (id: string, body: { offeredBudget: number; expectedRoi?: string; timeline?: string; message: string }) => call<{ proposal: Proposal }>(`/proposals/${id}/negotiate`, post(body)),
  acceptProposalOffer: (id: string) => call<{ proposal: Proposal }>(`/proposals/${id}/accept-offer`, post({})),
  approveProposal: (id: string, body: { approvedBudget?: number; founderNote?: string }) => call<{ proposal: Proposal }>(`/proposals/${id}/approve`, post(body)),
  rejectProposal: (id: string, note: string) => call<{ proposal: Proposal }>(`/proposals/${id}/reject`, post({ note })),
  verifyProposal: (id: string, body: { approved: boolean; verificationNotes?: string }) => call<{ proposal: Proposal; walletBalance: number | null }>(`/proposals/${id}/verify`, post(body)),
  myWallet: () => call<{ wallet: UserWalletInfo; transactions: UserWalletTransaction[] }>("/user-wallets/me"),
  allUserWallets: () => call<{ wallets: UserWalletSummary[] }>("/user-wallets"),

  /* Freelancers, our side of it. Every one of these is a flat 403 without a
     reach that leads something, which is what me.pages.freelancers reports,
     so the row into the screen is gated on that same flag. */
  freelanceCatalog: () => call<FreelanceCatalog>("/freelancer/catalog"),

  /* A freelancer signing themselves up. Nothing here needs a session, and
     none of it touches the staff endpoints above. */

  /** Makes the account. Answers with the authenticator to set up, not a
     session: the account cannot be used until that is done. */
  /* Forgotten passwords. The two kinds of account have their own doors and
     their own stores, so there is no one call that covers both: the screen
     asks which, rather than guessing and sending a code to nobody.

     Both answer with an otpId rather than anything secret, and the code goes
     to the address or number already on the account. */
  forgotPassword: (login: string, channel: "EMAIL" | "SMS") =>
    call<{ otpId: string; sentTo: string | null; expiresAt: string }>("/auth/forgot-password", post({ login, channel })),
  resetPassword: (otpId: string, code: string, password: string) =>
    call<{ reset: boolean }>("/auth/reset-password", post({ otpId, code, password })),
  freelancerForgot: (login: string, channel: "EMAIL" | "SMS") =>
    call<{ otpId: string; sentTo: string | null; expiresAt: string }>("/freelancer/auth/forgot", post({ login, channel })),
  freelancerReset: (otpId: string, code: string, password: string) =>
    call<{ reset: boolean }>("/freelancer/auth/reset", post({ otpId, code, password })),

  /** An invite, read before it is taken up: who it is for and from which
   *  company, so nobody makes an account without knowing whose it is. */
  inviteInfo: (token: string) =>
    call<{ email: string; fullName: string | null; company: string; expiresAt: string }>(`/freelancer/invites/${token}`),
  /** Takes the invite and makes the account. Answers like a sign-up does:
   *  the next step is the authenticator. */
  acceptInvite: (token: string, body: { fullName: string; password: string }) =>
    call<EnrollStep>(`/freelancer/invites/${token}/accept`, post(body)),

  freelancerSignup: (body: FreelancerSignupBody) => call<EnrollStep>("/freelancer/auth/signup", post(body)),

  /** Turns the authenticator on, which starts the session.
   *
   *  The token is set as a cookie and is NOT in the body — unlike
   *  /auth/login and /auth/signup, which hand it over as well
   *  (accounts.routes.ts: `res.json(ok({ me }))`, having just called
   *  setCookie). React Native's fetch keeps cookies in the platform's own
   *  store and sends them back, so the session works; what the app cannot do
   *  is put a bearer in the keychain the way it does for staff. */
  freelancerEnroll: (enrollToken: string, code: string) =>
    call<{ me: FreelancerMe }>("/freelancer/auth/enroll", post({ enrollToken, code })),

  /** The freelancer's own account, by the session the enrolment started. */
  /** Their sign-in, step one. Answers with the code to ask for — or, for an
   *  account that never finished setting up, the authenticator to enrol.
   *
   *  Not called: /auth/login recognises a freelancer by their login and hands
   *  back the same next step, so sign-in is one door for both kinds and this
   *  is the door nobody walks through. Left here because it is the route the
   *  web still uses, and a divergence is worth being able to see. */
  freelancerLogin: (login: string, password: string) =>
    call<SignInStep>("/freelancer/auth/login", post({ login, password })),

  /** The code. Starts the session; the token is a cookie, as with enrol. */
  freelancerMfa: (mfaToken: string, code: string) =>
    call<{ me: FreelancerMe }>("/freelancer/auth/mfa", post({ mfaToken, code })),

  freelancerMe: () => call<{ me: FreelancerMe }>("/freelancer/me"),

  /* A freelancer's own bell. A second feed, not a view of the first:
     /notifications is staff-only and 401s for them, and everything a
     freelancer is told — a bid picked, an award to answer, work sent
     back, money paid — is written here instead. Same three calls and
     the same row shape, under /freelancer. */
  freelancerNotifications: () =>
    call<{ unreadCount: number; notifications: Notification[] }>("/freelancer/notifications"),
  freelancerReadAll: () => call("/freelancer/notifications/read", post()),
  freelancerReadNotifications: (ids: string[]) =>
    call("/freelancer/notifications/read", post({ ids })),

  /** A patch, not a put: send the fields this screen owns and nothing else. */
  freelancerUpdateProfile: (body: FreelancerProfileBody) =>
    call<{ me: FreelancerMe }>("/freelancer/me", send("PATCH", body)),

  /** The résumé, as base64 in JSON. Up to 5 MB — the server says so in
   *  its own words if it is bigger. */
  /* It answers with two things, not one. `me` is the account with the file
     now on it; `extracted` is what the server read out of the text — name,
     mobile, skills, links, the lot. That second half is the whole point of
     the upload for the person doing it, and it is offered, never applied:
     the server saves none of it. */
  freelancerUploadResume: (fileName: string, data: string) =>
    call<{ me: FreelancerMe; extracted: ResumeFields }>("/freelancer/me/resume", post({ fileName, data })),

  freelancerChangePassword: (currentPassword: string, newPassword: string) =>
    call("/freelancer/me/password", post({ currentPassword, newPassword })),

  /** Accepting the current version. A new version asks again, and until it is
   *  accepted a leader cannot approve the account. */
  freelancerAcceptAgreement: (version: string) => call("/freelancer/me/agreement", post({ version })),

  /** Needs a live code from the authenticator, because a new set makes every
   *  old one useless. Shown once and never again. */
  freelancerBackupCodes: (code: string) => call<{ codes: string[] }>("/freelancer/me/backup-codes", post({ code })),
  freelancerLogout: () => call("/freelancer/auth/logout", post()),

  /* The board and everything behind it. Every one of these needs an approved
     freelancer — the server gates /tickets and /bids on it
     (freelance.routes.ts: `r.use(['/tickets', '/bids'], requireApprovedFreelancer)`).
     The wallet does not: money already earned stays reachable even while an
     account is stopped. */
  freelancerBoard: (q: { category?: string; projectId?: string; q?: string; minBudget?: string } = {}) =>
    call<Board>(`/freelancer/tickets${qs(q)}`),
  freelancerTicket: (id: string) => call<FreelancerTicketView>(`/freelancer/tickets/${id}`),
  freelancerMyBids: () => call<{ bids: MyBidListed[] }>("/freelancer/bids"),

  /** Plan is required and must be ten characters or more: a bare number is
   *  not a bid, and the server says so rather than taking it. */
  freelancerBid: (id: string, body: { amount: number; timelineDays: number; plan: string }) =>
    call<{ bid: MyBid }>(`/freelancer/tickets/${id}/bid`, post(body)),
  freelancerReviseBid: (id: string, body: { amount: number; timelineDays: number; plan?: string; message?: string }) =>
    call<{ bid: MyBid }>(`/freelancer/tickets/${id}/bid`, send("PATCH", body)),
  freelancerAcceptCounter: (id: string) => call<{ bid: MyBid }>(`/freelancer/tickets/${id}/bid/accept-counter`, post()),
  freelancerWithdrawBid: (id: string) => call<{ bid: MyBid }>(`/freelancer/tickets/${id}/bid/withdraw`, post()),

  /** Take the ticket, or hand it back. There is a clock on it either way. */
  freelancerAward: (id: string, accept: boolean, reason?: string) =>
    call(`/freelancer/tickets/${id}/award`, post({ accept, ...(reason && { reason }) })),
  freelancerAsk: (id: string, question: string) => call(`/freelancer/tickets/${id}/questions`, post({ question })),

  /* Handing the work in, and the staging that comes before it.
     Files go up one at a time to `delivery/files` as raw bytes (see
     uploadDeliveryFile below) and sit there, seen by nobody, until a delivery
     names them. So the order is always: upload, then deliver with their ids. */

  /** Hand in what is staged. `note` is what the team reads first; `links` must
   *  each start with http:// or https://; `fileIds` are the pending files to
   *  send, which is usually all of them. */
  freelancerDeliver: (id: string, body: { note: string; links: string[]; fileIds: string[] }) =>
    call<{ work: MyWork }>(`/freelancer/tickets/${id}/deliveries`, post(body)),
  /** Take a staged file back off. Nothing handed in can be removed this way. */
  freelancerRemoveWorkFile: (id: string, fileId: string) =>
    call<{ work: MyWork }>(`/freelancer/tickets/${id}/delivery/files/${fileId}`, { method: "DELETE" }),
  /** Give the ticket up. Unpaid, and it goes back on the board for someone
   *  else — the server does not undo this, so the screen asks twice. */
  freelancerDropWork: (id: string, reason: string) =>
    call(`/freelancer/tickets/${id}/drop`, post({ reason })),

  freelancerWallet: () => call<{ wallet: FreelancerWallet }>("/freelancer/wallet"),

  /* Where the money goes, in two steps.
   *
   * Nothing is saved by the first call: it only sends a code. The details ride
   * along with it and the server holds them against the otpId, so the second
   * call carries no account number at all — which is why a wrong code loses
   * the whole attempt rather than half-saving it.
   *
   * `devCode` comes back only on a deployment with no mail or SMS set up; it
   * is the code itself, so it is shown and never logged. */
  freelancerPayoutCode: (body: PayoutDetails & { channel: OtpChannel }) =>
    call<{ otpId: string; sentTo: string | null; devCode?: string; expiresAt?: string }>(
      "/freelancer/me/payout/otp",
      post(body),
    ),
  /** The code, and with it the details the first call put aside. Answers with
   *  the wallet, whose payout block is masked as ever. */
  freelancerSetPayout: (otpId: string, code: string) =>
    call<{ wallet: FreelancerWallet }>("/freelancer/me/payout", send("PUT", { otpId, code })),
  freelancerWithdraw: (amount: number) => call(`/freelancer/wallet/withdrawals`, post({ amount })),
  freelancerCancelWithdrawal: (id: string) => call(`/freelancer/wallet/withdrawals/${id}/cancel`, post()),
  freelancers: (status?: FreelancerStatus) => call<{ freelancers: Freelancer[] }>(`/freelancers${qs({ status })}`),
  /** Kept for the shape, not called: /freelancers already answers with the
   *  whole Freelancer, so the sheet that shows one has it in hand and a
   *  second request would fetch what it is already displaying. */
  freelancerDetail: (id: string) => call<{ freelancer: Freelancer }>(`/freelancers/${id}`),
  /** At least one category, or the server refuses: an approval with nothing to bid on is not one. */
  approveFreelancer: (id: string, categories: string[]) =>
    call<{ freelancer: Freelancer }>(`/freelancers/${id}/approve`, post({ categories })),
  setFreelancerCategories: (id: string, categories: string[]) =>
    call<{ freelancer: Freelancer }>(`/freelancers/${id}/categories`, send("PUT", { categories })),
  /** Keeps their history, hides their open bids, and takes back an award they had not accepted. */
  suspendFreelancer: (id: string, reason: string) =>
    call<{ freelancer: Freelancer }>(`/freelancers/${id}/suspend`, post({ reason })),
  reinstateFreelancer: (id: string) => call<{ freelancer: Freelancer }>(`/freelancers/${id}/reinstate`, post({})),
  freelancerInvites: () => call<{ invites: FreelancerInvite[] }>("/freelancers/invites"),
  /** Answers with the link to pass on: the server stores the invite, it does not send the mail. */
  inviteFreelancer: (email: string, fullName?: string) =>
    call<{ invite: FreelancerInvite; link: string }>(
      "/freelancers/invites",
      post({ email, ...(fullName?.trim() ? { fullName: fullName.trim() } : {}) }),
    ),
  revokeFreelancerInvite: (id: string) => call<{ invite: FreelancerInvite }>(`/freelancers/invites/${id}/revoke`, post({})),

  /* Payouts. The Founder and Accounts only — everyone else gets a 403, which
     me.pages.payouts reports ahead of time. Every write answers with the
     waiting queue as it now stands, so one call both acts and refreshes. */
  payouts: (status?: WithdrawalStatus) => call<{ withdrawals: Withdrawal[] }>(`/payouts${qs({ status })}`),
  payoutCount: () => call<{ count: number }>("/payouts/count"),
  /** The UTR read off a receipt image, to fill the reference. Saves nothing. */
  readReceipt: (fileName: string, data: string) =>
    call<{ utr: string | null; reason?: string }>("/payouts/receipt/read", post({ fileName, data })),
  markPayoutPaid: (id: string, body: { reference: string; note?: string; receipt: { fileName: string; data: string } }) =>
    call<{ withdrawals: Withdrawal[] }>(`/payouts/${id}/paid`, post(body)),
  /** Could not be paid: the amount goes back to the freelancer's wallet. */
  rejectPayout: (id: string, note: string) => call<{ withdrawals: Withdrawal[] }>(`/payouts/${id}/reject`, post({ note })),

  /* Tickets and bids, our side. Gated on me.pages.freelance; every write
     answers with the part of the screen it changed, so one call acts and
     refreshes. */
  tickets: (status?: ListingStatus) => call<{ tickets: Ticket[] }>(`/freelance/tickets${qs({ status })}`),
  /** The ticket, its bids and its deliveries in one request, as the web does it. */
  ticket: (id: string) => call<TicketView>(`/freelance/tickets/${id}`),
  createTicket: (body: Record<string, unknown>) => call<{ ticket: TicketDetail }>("/freelance/tickets", post(body)),
  /** The model writes the brief from the title, and suggests categories when
   *  none are picked yet. Nothing is saved: it answers with a draft to put in
   *  the field, which is still edited and sent by hand. */
  draftBrief: (body: { title: string; notes?: string; projectId?: string | null }) =>
    call<{ draft: { brief: string; categories: string[] } }>("/freelance/tickets/draft-brief", post(body)),
  ticketFromTask: (taskId: string, body: Record<string, unknown>) =>
    call<{ ticket: TicketDetail }>(`/freelance/tasks/${taskId}/ticket`, post(body)),
  updateTicket: (id: string, body: Record<string, unknown>) =>
    call<{ ticket: TicketDetail }>(`/freelance/tickets/${id}`, send("PATCH", body)),
  openTicket: (id: string) => call<{ ticket: TicketDetail }>(`/freelance/tickets/${id}/open`, post({})),
  unpublishTicket: (id: string) => call<{ ticket: TicketDetail }>(`/freelance/tickets/${id}/unpublish`, post({})),
  cancelTicket: (id: string, reason: string) => call<{ ticket: TicketDetail }>(`/freelance/tickets/${id}/cancel`, post({ reason })),
  answerTicketQuestion: (id: string, questionId: string, answer: string) =>
    call<{ ticket: TicketDetail }>(`/freelance/tickets/${id}/questions/${questionId}/answer`, post({ answer })),
  /** Whether freelancers on the board may download one of our files. */
  shareTicketFile: (id: string, fileId: string, shareable: boolean) =>
    call<{ ticket: TicketDetail }>(`/freelance/tickets/${id}/files/${fileId}/shareable`, send("PUT", { shareable })),
  shortlistBid: (bidId: string, on: boolean) =>
    call<{ canPick: boolean; bids: Bid[] }>(`/freelance/bids/${bidId}/shortlist`, post({ on })),
  counterBid: (bidId: string, body: { amount: number; timelineDays: number; message?: string }) =>
    call<{ canPick: boolean; bids: Bid[] }>(`/freelance/bids/${bidId}/counter`, post(body)),
  rejectBid: (bidId: string, note?: string) =>
    call<{ canPick: boolean; bids: Bid[] }>(`/freelance/bids/${bidId}/reject`, post(note?.trim() ? { note: note.trim() } : {})),
  /** Picking above the agreed budget sends it to BUDGET approvals first. */
  pickBid: (bidId: string) => call<{ canPick: boolean; bids: Bid[] }>(`/freelance/bids/${bidId}/pick`, post({})),
  budgetApprovals: (filter: "pending" | "decided" | "all" = "pending") =>
    call<{ approvals: BudgetApproval[] }>(`/freelance/approvals${qs({ filter })}`),
  budgetApprovalCount: () => call<{ count: number }>("/freelance/approvals/count"),
  decideBudget: (id: string, approve: boolean, note?: string) =>
    call<{ approval: BudgetApproval }>(`/freelance/approvals/${id}/decide`, post({ approve, ...(note?.trim() ? { note: note.trim() } : {}) })),
  reviewDelivery: (ticketId: string, deliveryId: string, body: { accept: boolean; note?: string; stars?: number }) =>
    call<{ deliveries: Delivery[]; revisionsLeft: number }>(`/freelance/tickets/${ticketId}/deliveries/${deliveryId}/review`, post(body)),
  ticketOwnerCandidates: (id: string) =>
    call<{ people: { id: string; fullName: string; designation: string }[] }>(`/freelance/tickets/${id}/owner-candidates`),
  setTicketOwner: (id: string, employeId: string) =>
    call<{ ticket: TicketDetail }>(`/freelance/tickets/${id}/owner`, send("PUT", { employeId })),
  /** What this company has paid for work in these categories, over the last year. */
  budgetHint: (categories: string[]) =>
    call<{ hint: BudgetHint | null }>(`/freelance/budget-hint?${categories.map((c) => `categories=${encodeURIComponent(c)}`).join("&")}`),
  freelancerOptions: () =>
    call<{ freelancers: { id: string; fullName: string; categories: string[] }[] }>("/freelance/freelancer-options"),
};

/**
 * A task file, up and down.
 *
 * Not part of `api` above because neither end of it is JSON: the server reads
 * the request body as raw bytes and takes the file's name from an
 * `x-file-name` header, and sends the file back as bytes with a
 * Content-Disposition. Measured against the route, not guessed —
 * projects.routes.ts reads `req.body` as a Buffer and `content-type` as the
 * file's own mime, so setting the usual application/json here would store
 * every upload as JSON.
 */
export async function uploadTaskFile(
  taskId: string,
  file: { name: string; mime: string; body: Blob | ArrayBuffer },
  opts?: { forComment?: boolean },
): Promise<{ task: TaskDetail }> {
  const res = await fetch(`${API_ROOT}/tasks/${taskId}/files`, {
    method: "POST",
    headers: {
      ...authHeaders(),
      "Content-Type": file.mime || "application/octet-stream",
      // encodeURIComponent, because a header cannot carry a non-ASCII name and
      // the server decodes it the same way.
      "x-file-name": encodeURIComponent(file.name),
      ...(opts?.forComment ? { "x-for-comment": "1" } : {}),
    },
    body: file.body as BodyInit,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body?.success === false) {
    throw new ApiError(res.status, body?.code ?? "ERROR", body?.message ?? "The file could not be sent.");
  }
  return body.data as { task: TaskDetail };
}

/**
 * A file towards a delivery: raw bytes, like a task file, and the same
 * `x-file-name` header — the freelance route reads the body as a Buffer and
 * the content-type as the file's own mime.
 *
 * `credentials: "include"` and not just the bearer: a freelancer's session is
 * a cookie, so an upload that only carried the header would be a 401 for
 * every one of them.
 *
 * One file a call. The server counts the ticket's total as they arrive, so
 * sending them one after another is also what lets it stop at 500 MB with a
 * message rather than part way through a batch.
 */
export async function uploadDeliveryFile(
  ticketId: string,
  file: { name: string; mime: string; body: Blob | ArrayBuffer },
): Promise<{ work: MyWork }> {
  const res = await fetch(`${API_ROOT}/freelancer/tickets/${ticketId}/delivery/files`, {
    method: "POST",
    credentials: "include",
    headers: {
      ...authHeaders(),
      "Content-Type": file.mime || "application/octet-stream",
      "x-file-name": encodeURIComponent(file.name),
    },
    body: file.body as BodyInit,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body?.success === false) {
    throw new ApiError(res.status, body?.code ?? "ERROR", body?.message ?? "The file could not be sent.");
  }
  return body.data as { work: MyWork };
}

/** The bytes back, for saving or sharing. The caller decides what to do with them. */
export async function fetchTaskFile(taskId: string, fileId: string): Promise<Blob> {
  const res = await fetch(`${API_ROOT}/tasks/${taskId}/files/${fileId}`, { headers: authHeaders() });
  if (!res.ok) throw new ApiError(res.status, "ERROR", "The file could not be opened.");
  return res.blob();
}

/** A payout's transfer receipt, for Accounts: the bytes, not JSON. */
export async function fetchPayoutReceipt(id: string): Promise<Blob> {
  const res = await fetch(`${API_ROOT}/payouts/${id}/receipt`, { headers: authHeaders() });
  if (!res.ok) throw new ApiError(res.status, "ERROR", "That receipt could not be opened.");
  return res.blob();
}

/**
 * A CSV export, for the books. Returns the text, which the caller writes
 * wherever the phone can open it.
 *
 * `which` is the path under /payouts: export.csv is the withdrawals,
 * ledger.csv is every movement behind them.
 */
export async function fetchPayoutCsv(which: "export.csv" | "ledger.csv", query: Record<string, string | undefined> = {}): Promise<string> {
  const res = await fetch(`${API_ROOT}/payouts/${which}${qs(query)}`, { headers: authHeaders() });
  if (!res.ok) throw new ApiError(res.status, "ERROR", "That export could not be made.");
  return res.text();
}

/**
 * A file on a ticket, for the freelancer working on it: one the team shared,
 * or one that went in with a delivery. Both live behind the same route.
 *
 * Rides on the freelancer cookie, hence `credentials: "include"`.
 */
export async function fetchTicketFile(ticketId: string, fileId: string): Promise<Blob> {
  const res = await fetch(`${API_ROOT}/freelancer/tickets/${ticketId}/files/${fileId}`, {
    credentials: "include",
    headers: authHeaders(),
  });
  if (!res.ok) throw new ApiError(res.status, "ERROR", "That file could not be opened.");
  return res.blob();
}

/** The transfer receipt for money already sent: the freelancer's own proof it
 *  left, the same image Accounts uploaded when they marked it paid. */
export async function fetchMyPayoutReceipt(withdrawalId: string): Promise<Blob> {
  const res = await fetch(`${API_ROOT}/freelancer/wallet/withdrawals/${withdrawalId}/receipt`, {
    credentials: "include",
    headers: authHeaders(),
  });
  if (!res.ok) throw new ApiError(res.status, "ERROR", "That receipt could not be opened.");
  return res.blob();
}

/** A document filed against a hire — the papers, and the profile photo. */
export async function fetchHireDocument(hireId: string, documentId: string): Promise<Blob> {
  const res = await fetch(`${API_ROOT}/org/hires/${hireId}/documents/${documentId}`, { headers: authHeaders() });
  if (!res.ok) throw new ApiError(res.status, "ERROR", "That document could not be opened.");
  return res.blob();
}

/** A freelancer's resume, as the staff side serves it: the bytes, not JSON. */
/** My own résumé back, to open or share. Rides on the freelancer cookie. */
export async function fetchMyResume(): Promise<Blob> {
  const res = await fetch(`${API_ROOT}/freelancer/me/resume`, { credentials: "include", headers: authHeaders() });
  if (!res.ok) throw new ApiError(res.status, "ERROR", "That r\u00e9sum\u00e9 could not be opened.");
  return res.blob();
}

export async function fetchFreelancerResume(id: string): Promise<Blob> {
  const res = await fetch(`${API_ROOT}/freelancers/${id}/resume`, { headers: authHeaders() });
  if (!res.ok) throw new ApiError(res.status, "ERROR", "That resume could not be opened.");
  return res.blob();
}

/** Reads a Server-Sent Events stream (answer text, status, done) until it ends or `signal` aborts. */
export async function readStream(url: string, on: (event: string, data: Record<string, unknown>) => void, signal?: AbortSignal): Promise<void> {
  const res = await streamingFetch(url.startsWith("http") ? url : `${API_ROOT}${url.replace(/^\/api\/v1/, "")}`, {
    signal,
    headers: { Accept: "text/event-stream", ...authHeaders() },
  });
  if (!res.ok || !res.body) throw new ApiError(res.status, "STREAM", "The answer could not be loaded.");
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += decoder.decode(value, { stream: true });
    let cut;
    while ((cut = buffer.indexOf("\n\n")) >= 0) {
      const block = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      const event = /^event: (.*)$/m.exec(block)?.[1];
      const data = /^data: (.*)$/m.exec(block)?.[1];
      if (event && data) on(event, JSON.parse(data));
    }
  }
}

export const newKey = () =>
  typeof globalThis.crypto?.randomUUID === "function"
    ? globalThis.crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** "Dec 10, 12:07 AM" (the year only when it isn't this year). */
export const fmtTime = (s: string | null) => {
  if (!s) return "—";
  const d = new Date(s);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return d.toLocaleString([], { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }), hour: "numeric", minute: "2-digit" });
};
export const fmtNum = (n: number) => n.toLocaleString();

/** A question's first line, as a title.
 *
 * People paste markdown into the ask box — a request whose body starts
 * "## Quarter in brief" was rendering in the list as a title with the hashes
 * still on it, over a second line that was nothing but "...". A row title is
 * one line of plain text, so take the first line that has words in it and
 * strip the syntax that would otherwise show through. The body keeps its
 * markdown; only the list title is flattened. */
export const plainTitle = (text: string) => {
  const line =
    text
      .split("\n")
      .map((l) => l.replace(/^\s*(#{1,6}|[-*+]|>|\d+[.)])\s+/, "").trim())
      .find((l) => /[\p{L}\p{N}]/u.test(l)) ?? text.trim();
  return line
    .replace(/[*_`~]+/g, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
};

/** "claude-sonnet-5-5" → "Claude Sonnet 5.5"; other ids (gpt-4.1-mini) as they are. */
export const modelName = (id: string | null | undefined) => {
  if (!id) return "";
  if (id === "CENTRAL_AGENT") return "Central Agent";
  const m = /^claude-([a-z]+)-(\d+)-(\d+)$/.exec(id);
  return m ? `Claude ${m[1]!.charAt(0).toUpperCase()}${m[1]!.slice(1)} ${m[2]}.${m[3]}` : id;
};

/** A file as base64 (no "data:" prefix), for uploads sent as JSON.
 *  Takes a uri from expo-image-picker or expo-document-picker. */
export const fileToBase64 = async (uri: string) => {
  try {
    return await new FsFile(uri).base64();
  } catch {
    throw new Error("The file could not be read.");
  }
};

/** "Today", "Tomorrow", "Dec 20" — for due dates. */
export const fmtDay = (s: string | null) => {
  if (!s) return "";
  const d = new Date(s);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(d) - day(new Date())) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  return d.toLocaleDateString([], { month: "short", day: "numeric", ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
};

/** Team Live: one open work timer, who is working on which task. */
export type LivePerson = { timerId: string; taskId: string; taskTitle: string; dueAt: string | null; employeId: string; fullName: string; startedAt: string; seconds: number };

/* ------------------------------------------------------------------ *
 * Added for the native app — not in the web file
 * ------------------------------------------------------------------ */

/** Amounts in different currencies are listed side by side, never summed.
 *  Matches the en-IN grouping Classification.tsx uses on the web. */
export const fmtMoney = (n: number, currency = "INR") =>
  new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 0,
  }).format(n);

/** mm:ss, or h:mm:ss past an hour — for a running work timer. */
export const fmtDuration = (seconds: number) => {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const pad = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
};

/** Request and task statuses that are still running, so a stream is followed
 *  and a row shows as live. Same list as components/Chat.tsx. */
export const OPEN_STATUSES = ["PENDING", "ASSIGNED", "IN_PROGRESS", "WAITING_EMPLOYE", "WAITING_AI"];
