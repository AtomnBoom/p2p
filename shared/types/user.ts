import { SystemRole } from './governance';

export interface UserProfileData {
  fullName: string;
  groupOrDepartment: string;
  rankOrPosition: string;
  additionalInfo?: string;
}

export interface UserAccount {
  pubKey: string;
  role: SystemRole;
  profile: UserProfileData;
  isVerified: boolean;
  verifiedByPubKey: string | null;
  assignedSubjectIds: string[];
  createdAt: number;
  updatedAt: number;
}
