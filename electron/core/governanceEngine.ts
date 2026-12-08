import { GovernanceEvent, MAX_OWNERS, SystemRole } from '../../shared/types/governance';
import { UserAccount } from '../../shared/types/user';
import { sha256Hex, verifySignature } from '../crypto/keys';

export interface GovernanceState {
  networkId: string;
  networkName: string;
  owners: string[];
  admins: string[];
  users: Record<string, UserAccount>;
  appliedEvents: GovernanceEvent[];
  currentHash: string;
}

export function sortEventsDeterministically(events: GovernanceEvent[]): GovernanceEvent[] {
  return [...events].sort((a, b) => {
    if (a.timestamp !== b.timestamp) {
      return a.timestamp - b.timestamp;
    }
    return a.id.localeCompare(b.id);
  });
}

export function computeGovernanceState(
  networkId: string,
  networkName: string,
  initialUsers: UserAccount[],
  events: GovernanceEvent[]
): GovernanceState {
  const owners = new Set<string>();
  const admins = new Set<string>();
  const usersMap: Record<string, UserAccount> = {};

  for (const user of initialUsers) {
    usersMap[user.pubKey] = {
      ...user,
      role: user.isVerified ? 'STUDENT' : 'PENDING',
      assignedSubjectIds: [],
    };
  }

  const sortedEvents = sortEventsDeterministically(events);
  const appliedEvents: GovernanceEvent[] = [];
  let currentHash = sha256Hex(networkId);

  for (const event of sortedEvents) {
    if (event.type === 'GENESIS_OWNER') {
      if (owners.size > 0) continue;
      const isValid = verifySignature(
        event as unknown as Record<string, unknown>,
        event.signature,
        event.targetPubKey
      );
      if (!isValid) continue;

      owners.add(event.targetPubKey);
      appliedEvents.push(event);
      currentHash = sha256Hex(currentHash + event.id);
      continue;
    }

    const isValidSig = verifySignature(
      event as unknown as Record<string, unknown>,
      event.signature,
      event.issuerPubKey
    );
    if (!isValidSig) continue;

    if (event.type === 'GRANT_OWNER') {
      const isIssuerOwner = owners.has(event.issuerPubKey);
      const isTargetAdmin = admins.has(event.targetAdminPubKey);
      const hasFreeSlot = owners.size < MAX_OWNERS;

      if (isIssuerOwner && isTargetAdmin && hasFreeSlot) {
        admins.delete(event.targetAdminPubKey);
        owners.add(event.targetAdminPubKey);
        appliedEvents.push(event);
        currentHash = sha256Hex(currentHash + event.id);
      }
    } else if (event.type === 'TRANSFER_OWNER') {
      const isIssuerOwner = owners.has(event.issuerPubKey);
      const isTargetAdmin = admins.has(event.targetAdminPubKey);

      if (isIssuerOwner && isTargetAdmin && event.issuerPubKey !== event.targetAdminPubKey) {
        owners.delete(event.issuerPubKey);
        admins.add(event.issuerPubKey);
        admins.delete(event.targetAdminPubKey);
        owners.add(event.targetAdminPubKey);
        appliedEvents.push(event);
        currentHash = sha256Hex(currentHash + event.id);
      }
    } else if (event.type === 'SET_ADMIN_STATUS') {
      const isIssuerOwner = owners.has(event.issuerPubKey);
      if (!isIssuerOwner || owners.has(event.targetUserPubKey)) continue;

      if (event.action === 'GRANT') {
        admins.add(event.targetUserPubKey);
      } else {
        admins.delete(event.targetUserPubKey);
      }
      appliedEvents.push(event);
      currentHash = sha256Hex(currentHash + event.id);
    } else if (event.type === 'ASSIGN_TEACHER_SUBJECT') {
      const canManageTeachers = owners.has(event.issuerPubKey) || admins.has(event.issuerPubKey);
      const targetUser = usersMap[event.targetUserPubKey];
      if (!canManageTeachers || !targetUser) continue;

      const subjects = new Set(targetUser.assignedSubjectIds);
      if (event.action === 'ASSIGN') {
        subjects.add(event.subjectId);
      } else {
        subjects.delete(event.subjectId);
      }
      targetUser.assignedSubjectIds = Array.from(subjects);
      appliedEvents.push(event);
      currentHash = sha256Hex(currentHash + event.id);
    }
  }

  for (const pubKey of Object.keys(usersMap)) {
    const user = usersMap[pubKey];
    if (!user) continue;

    let computedRole: SystemRole = user.isVerified ? 'STUDENT' : 'PENDING';
    if (owners.has(pubKey)) {
      computedRole = 'OWNER';
    } else if (admins.has(pubKey)) {
      computedRole = 'ADMIN';
    } else if (user.assignedSubjectIds.length > 0 && user.isVerified) {
      computedRole = 'TEACHER';
    }
    user.role = computedRole;
  }

  return {
    networkId,
    networkName,
    owners: Array.from(owners),
    admins: Array.from(admins),
    users: usersMap,
    appliedEvents,
    currentHash,
  };
}
