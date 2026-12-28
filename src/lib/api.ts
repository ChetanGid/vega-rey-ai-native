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
  pages: { chat: boolean; myWork: boolean; requests: boolean; organization: boolean; manageOrganization: boolean; tokens: boolean; vegaControl: boolean; agent?: boolean; routed?: boolean; projects?: boolean; tasks?: boolean; proposals?: boolean; userWallet?: boolean; approvals?: boolean; leaderDashboard?: boolean; monitoring?: boolean };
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

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_ROOT}${path}`, {
      ...init,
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
  login: (loginId: string, password: string) => call<{ me: Me; token: string }>("/auth/login", post({ loginId, password })),
  logout: () => call("/auth/logout", post()),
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

/** The bytes back, for saving or sharing. The caller decides what to do with them. */
export async function fetchTaskFile(taskId: string, fileId: string): Promise<Blob> {
  const res = await fetch(`${API_ROOT}/tasks/${taskId}/files/${fileId}`, { headers: authHeaders() });
  if (!res.ok) throw new ApiError(res.status, "ERROR", "The file could not be opened.");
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
