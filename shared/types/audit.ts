export type AuditActionType =
  | 'NETWORK_CREATED'
  | 'USER_REGISTERED'
  | 'USER_VERIFIED'
  | 'ROLE_CHANGED'
  | 'MATERIAL_PUBLISHED'
  | 'PROPOSAL_CREATED'
  | 'PROPOSAL_REVIEWED'
  | 'TEST_COMPLETED';

export interface AuditLogEntry {
  id: string;
  timestamp: number;
  actorPubKey: string;
  action: AuditActionType;
  targetId: string;
  details: string;
}
