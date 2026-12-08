export const MAX_OWNERS = 3 as const;

export type SystemRole = 'OWNER' | 'ADMIN' | 'TEACHER' | 'STUDENT' | 'PENDING';

interface BaseGovernanceEvent {
  id: string;
  timestamp: number;
  prevGovernanceHash: string;
  signature: string;
}

export interface GenesisOwnerEvent extends BaseGovernanceEvent {
  type: 'GENESIS_OWNER';
  targetPubKey: string;
}

export interface GrantOwnerEvent extends BaseGovernanceEvent {
  type: 'GRANT_OWNER';
  issuerPubKey: string;
  targetAdminPubKey: string;
}

export interface TransferOwnerEvent extends BaseGovernanceEvent {
  type: 'TRANSFER_OWNER';
  issuerPubKey: string;
  targetAdminPubKey: string;
}

export interface SetAdminStatusEvent extends BaseGovernanceEvent {
  type: 'SET_ADMIN_STATUS';
  issuerPubKey: string;
  targetUserPubKey: string;
  action: 'GRANT' | 'REVOKE';
}

export interface AssignTeacherSubjectEvent extends BaseGovernanceEvent {
  type: 'ASSIGN_TEACHER_SUBJECT';
  issuerPubKey: string;
  targetUserPubKey: string;
  subjectId: string;
  action: 'ASSIGN' | 'REMOVE';
}

export type GovernanceEvent =
  | GenesisOwnerEvent
  | GrantOwnerEvent
  | TransferOwnerEvent
  | SetAdminStatusEvent
  | AssignTeacherSubjectEvent;
