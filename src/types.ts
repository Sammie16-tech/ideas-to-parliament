export type UserRole =
  | "super_admin"
  | "platform_admin"
  | "moderator"
  | "researcher"
  | "verification_officer"
  | "citizen";

export interface User {
  id: string;
  email: string;
  fullName: string;
  publicName: string | null;
  county: string;
  constituency: string | null;
  role: UserRole;
  emailVerifiedAt: string | null;
}

export interface Idea {
  id: string;
  trackingCode: string;
  slug: string;
  title: string;
  problem: string;
  solution: string;
  whyItMatters?: string;
  expectedImpact?: string;
  department?: string | null;
  institution?: string | null;
  county: string;
  category: string;
  status: string;
  verification?: string;
  supportCount?: number;
  createdAt: string;
  publishedAt: string | null;
  authorId?: string;
}

export interface LegislativeMilestone {
  id: string;
  stage: string;
  title: string;
  description: string;
  occurredAt: string | null;
  sourceUrl: string | null;
  verification: string;
  verifiedAt: string | null;
}

export interface LegislativeAction {
  id: string;
  actionType: string;
  title: string;
  referenceNumber: string | null;
  chamber?: string | null;
  status: string;
  introducedAt: string | null;
  officialDocumentUrl: string | null;
  hansardUrl: string | null;
  kenyaLawUrl: string | null;
  sponsorName: string | null;
}

export interface IdeaDetails {
  idea: Idea;
  supportCount: number;
  saved?: boolean;
  legislativeConnections: Array<{
    actionId?: string;
    action?: LegislativeAction;
    actionType?: string;
    title?: string;
    referenceNumber?: string | null;
    status?: string;
    introducedAt?: string | null;
    officialDocumentUrl?: string | null;
    hansardUrl?: string | null;
    kenyaLawUrl?: string | null;
    sponsorName?: string | null;
    relationship: string;
    evidenceSummary: string;
  }>;
  milestones: LegislativeMilestone[];
  evidence?: Array<{
    id: string;
    title: string;
    sourceUrl: string | null;
    publicationDate: string | null;
    verifiedAt: string | null;
  }>;
}

export interface Legislator {
  id: string;
  fullName: string;
  position: string;
  chamber: string;
  county: string | null;
  constituency: string | null;
  ward: string | null;
  officeLocation: string | null;
  party: string | null;
  photoUrl: string | null;
  officialProfileUrl: string | null;
  contactUrl: string | null;
}

export interface Consultation {
  id: string;
  title: string;
  summary: string;
  description?: string;
  organizer: string;
  county: string | null;
  location: string | null;
  onlineUrl: string | null;
  sourceUrl: string;
  startsAt: string;
  deadlineAt: string | null;
  status?: string;
  verification?: string;
  verifiedAt?: string | null;
  subscriberCount?: number;
  createdAt?: string;
}

export interface ReportSummary {
  generatedAt: string;
  reportingPeriod: string;
  period: "all_time" | "current_quarter" | "last_quarter";
  periodStart: string | null;
  periodEnd: string | null;
  ideasSubmitted: number;
  ideas: number;
  supporters: number;
  ideasWithAttention: number;
  verifiedLegislativeConnections: number;
  verifiedMilestones: number;
  enactedIdeas: number;
  unresolvedIdeas: number;
  byCategory: Array<{ category: string; count: number }>;
  byStatus: Array<{ status: string; count: number }>;
}

export interface Comment {
  id: string;
  parentId: string | null;
  body: string;
  createdAt: string;
  authorName: string;
}
