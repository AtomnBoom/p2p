export interface Subject {
  id: string;
  title: string;
  description: string;
  createdByPubKey: string;
  createdAt: number;
}

export interface AttachmentMeta {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  sha256Hash: string;
}

export interface StudyMaterial {
  id: string;
  subjectId: string;
  title: string;
  contentMarkdown: string;
  bookPdf: AttachmentMeta | null;
  attachments: AttachmentMeta[];
  authorPubKey: string;
  lastModifiedByPubKey: string;
  updatedAt: number;
  signature?: string;
}

export type ProposalStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export interface MaterialProposal {
  id: string;
  materialId: string | null;
  subjectId: string;
  proposedByAdminPubKey: string;
  proposedTitle: string;
  proposedContentMarkdown: string;
  proposedBookPdf: AttachmentMeta | null;
  proposedAttachments: AttachmentMeta[];
  status: ProposalStatus;
  reviewedByOwnerPubKey: string | null;
  reviewComment?: string;
  createdAt: number;
  reviewedAt: number | null;
}

export interface TestQuestion {
  id: string;
  text: string;
  image?: AttachmentMeta | null;
  options: string[];
  correctOptionIndices: number[];
  explanation: string;
}

export interface MaterialTest {
  id: string;
  materialId: string;
  subjectId: string;
  title: string;
  questions: TestQuestion[];
  authorPubKey: string;
  updatedAt: number;
  signature?: string;
}

export interface TestProposal {
  id: string;
  materialId: string;
  subjectId: string;
  proposedByAdminPubKey: string;
  proposedTitle: string;
  proposedQuestions: TestQuestion[];
  status: ProposalStatus;
  reviewedByOwnerPubKey: string | null;
  createdAt: number;
  reviewedAt: number | null;
}
