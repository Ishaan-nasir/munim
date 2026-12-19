/**
 * Feature: Multi-Tenant Users, Business Profile, Team Members & Audit Activity Store (`store/account-store.ts`)
 * Use Cases:
 * - Persists registered users (scrypt password hashes), workspace Business Profiles (Legal Name,
 *   GSTIN, auto-derived PAN & Home State, Financial Year, GST Filing Frequency, Opening Cash,
 *   Default Voice & Alert Preferences), Team/CA Memberships, and named Workspace Activity events.
 * - Uses Cloud Firestore in production with isolated in-memory storage during Vitest tests.
 */
import { randomUUID } from 'node:crypto';
import { Firestore } from '@google-cloud/firestore';
import {
  hashPassword,
  type MemberRole,
  verifyPassword,
} from '../auth/session.js';
import {
  computeGstinCheckDigit,
  isKnownStateCode,
  isValidGstinChecksum,
} from '../checks/gstin.js';
import { getEnv } from '../config/env.js';
import { logCall } from '../config/logger.js';
import { DEMO_WORKSPACE_DEFAULT, TIMEOUTS_MS } from '../config/models.js';
import { withTimeout } from '../gemini/client.js';
import { DEFAULT_OPENING_CASH_PAISE } from './workspace-data.js';

export interface UserAccountRecord {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  workspaceId: string;
  role: MemberRole;
  createdAt: string;
}

export interface AlertPreferences {
  highRiskBills: boolean;
  gstDueReminders: boolean;
  overdueReceivables: boolean;
}

export interface BusinessProfile {
  workspaceId: string;
  businessName: string;
  legalName: string;
  gstin: string;
  pan: string;
  homeStateCode: string;
  financialYear: string;
  filingFrequency: 'MONTHLY' | 'QRMP';
  msmeUdyamNumber: string;
  openingCashPaise: number;
  defaultLanguage: 'hinglish' | 'en' | 'hi';
  defaultVoiceId: string;
  caEmail: string;
  alertPreferences: AlertPreferences;
  onboardingCompleted?: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface WorkspaceMember {
  id: string;
  workspaceId: string;
  name: string;
  email: string;
  role: MemberRole;
  status: 'active' | 'invited';
  invitedBy: string;
  createdAt: string;
}

export interface WorkspaceActivityEvent {
  id: string;
  workspaceId: string;
  action: string;
  entityType: 'bill' | 'receivable' | 'gst' | 'brain' | 'profile' | 'member' | 'ingest';
  entityId: string;
  summary: string;
  actorName: string;
  actorRole: string;
  createdAt: string;
}

export interface PublicUserDto {
  id: string;
  email: string;
  name: string;
  role: MemberRole;
  workspaceId: string;
}

const memUsers = new Map<string, UserAccountRecord>();
const memProfiles = new Map<string, BusinessProfile>();
const memMembers = new Map<string, WorkspaceMember[]>();
const memActivity = new Map<string, WorkspaceActivityEvent[]>();

let sharedFs: Firestore | null = null;

function tryGetFirestore(): Firestore | null {
  const env = getEnv();
  if (env.nodeEnv === 'test' || !env.googleCloudProject) {
    return null;
  }
  if (!sharedFs) {
    sharedFs = new Firestore({
      projectId: env.googleCloudProject,
      databaseId: env.firestoreDatabaseId || '(default)',
      ignoreUndefinedProperties: true,
    });
  }
  return sharedFs;
}

function emailKey(email: string): string {
  return email.trim().toLowerCase();
}

export function toPublicUser(user: UserAccountRecord): PublicUserDto {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    workspaceId: user.workspaceId,
  };
}

function buildDefaultProfile(workspaceId: string): BusinessProfile {
  const validDemoGstin = `07AAACB5343E1Z${computeGstinCheckDigit('07AAACB5343E1Z')}`;
  return {
    workspaceId,
    businessName: workspaceId === DEMO_WORKSPACE_DEFAULT ? 'Kamal Hardware Store' : 'My Business',
    legalName:
      workspaceId === DEMO_WORKSPACE_DEFAULT
        ? 'Kamal Hardware & Electricals Proprietorship'
        : 'My Business Entity',
    gstin: validDemoGstin,
    pan: validDemoGstin.slice(2, 12),
    homeStateCode: validDemoGstin.slice(0, 2),
    financialYear: 'FY 2026-27',
    filingFrequency: 'MONTHLY',
    msmeUdyamNumber: 'UDYAM-DL-07-0041821',
    openingCashPaise: DEFAULT_OPENING_CASH_PAISE,
    defaultLanguage: 'hinglish',
    defaultVoiceId: 'en-in-advisor-3',
    caEmail: 'ca.meera@khannaca.in',
    alertPreferences: {
      highRiskBills: true,
      gstDueReminders: true,
      overdueReceivables: true,
    },
    onboardingCompleted: true,
    updatedAt: '2026-12-14T09:00:00.000Z',
    updatedBy: 'Kamal Sharma (owner)',
  };
}

function buildDefaultMembers(workspaceId: string, ownerName = 'Kamal Sharma', ownerEmail = 'kamal@kamalhardware.in'): WorkspaceMember[] {
  const members: WorkspaceMember[] = [
    {
      id: `mem_${workspaceId}_owner`,
      workspaceId,
      name: ownerName,
      email: ownerEmail,
      role: 'owner',
      status: 'active',
      invitedBy: ownerName,
      createdAt: '2026-11-01T09:00:00.000Z',
    },
  ];
  if (workspaceId === DEMO_WORKSPACE_DEFAULT) {
    members.push({
      id: `mem_${workspaceId}_ca`,
      workspaceId,
      name: 'CA Meera Jain',
      email: 'ca.meera@khannaca.in',
      role: 'ca',
      status: 'active',
      invitedBy: ownerName,
      createdAt: '2026-11-05T11:30:00.000Z',
    });
  }
  return members;
}

/**
 * Validates and normalizes an optional GSTIN; throws descriptive error if non-empty and invalid.
 */
export function validateOptionalGstin(raw: string): {
  gstin: string;
  stateCode?: string;
  pan?: string;
} {
  const clean = raw.trim().toUpperCase();
  if (!clean) return { gstin: '' };
  if (!isValidGstinChecksum(clean)) {
    throw new Error(`Invalid GSTIN "${clean}": failed 15-character format or mod-36 check digit.`);
  }
  if (!isKnownStateCode(clean)) {
    throw new Error(`Invalid GSTIN state code "${clean.slice(0, 2)}" on ${clean}.`);
  }
  return {
    gstin: clean,
    stateCode: clean.slice(0, 2),
    pan: clean.slice(2, 12),
  };
}

/**
 * Fetches workspace BusinessProfile (auto-seeding default profile on first read).
 */
export async function getBusinessProfile(workspaceId: string): Promise<BusinessProfile> {
  const fs = tryGetFirestore();
  if (!fs) {
    const existing = memProfiles.get(workspaceId);
    if (existing) return existing;
    const def = buildDefaultProfile(workspaceId);
    memProfiles.set(workspaceId, def);
    return def;
  }

  try {
    const ref = fs.collection('workspaces').doc(workspaceId).collection('settings').doc('profile');
    const snap = await withTimeout(ref.get(), TIMEOUTS_MS.firestoreOp, 'account.getProfile');
    if (snap.exists) {
      return snap.data() as BusinessProfile;
    }
    const def = buildDefaultProfile(workspaceId);
    await withTimeout(ref.set(def), TIMEOUTS_MS.firestoreOp, 'account.seedProfile');
    return def;
  } catch {
    return memProfiles.get(workspaceId) ?? buildDefaultProfile(workspaceId);
  }
}

/**
 * Updates BusinessProfile fields with server-side GSTIN validation and auto-derived state/PAN.
 */
export async function updateBusinessProfile(
  workspaceId: string,
  patch: Partial<Omit<BusinessProfile, 'workspaceId'>>,
  actorLabel: string,
): Promise<BusinessProfile> {
  const current = await getBusinessProfile(workspaceId);

  let nextGstin = current.gstin;
  let nextState = patch.homeStateCode?.trim() || current.homeStateCode;
  let nextPan = patch.pan?.trim().toUpperCase() || current.pan;

  if (patch.gstin !== undefined) {
    const checked = validateOptionalGstin(patch.gstin);
    nextGstin = checked.gstin;
    if (checked.stateCode) nextState = checked.stateCode;
    if (checked.pan) nextPan = checked.pan;
  }

  const updated: BusinessProfile = {
    ...current,
    ...(patch.businessName !== undefined ? { businessName: patch.businessName.trim() } : {}),
    ...(patch.legalName !== undefined ? { legalName: patch.legalName.trim() } : {}),
    gstin: nextGstin,
    pan: nextPan,
    homeStateCode: nextState,
    ...(patch.financialYear !== undefined ? { financialYear: patch.financialYear.trim() } : {}),
    ...(patch.filingFrequency !== undefined ? { filingFrequency: patch.filingFrequency } : {}),
    ...(patch.msmeUdyamNumber !== undefined ? { msmeUdyamNumber: patch.msmeUdyamNumber.trim().toUpperCase() } : {}),
    ...(patch.openingCashPaise !== undefined
      ? { openingCashPaise: Math.max(0, Math.round(patch.openingCashPaise)) }
      : {}),
    ...(patch.defaultLanguage !== undefined ? { defaultLanguage: patch.defaultLanguage } : {}),
    ...(patch.defaultVoiceId !== undefined ? { defaultVoiceId: patch.defaultVoiceId.trim() } : {}),
    ...(patch.caEmail !== undefined ? { caEmail: patch.caEmail.trim().toLowerCase() } : {}),
    ...(patch.alertPreferences !== undefined
      ? { alertPreferences: { ...current.alertPreferences, ...patch.alertPreferences } }
      : {}),
    ...(patch.onboardingCompleted !== undefined
      ? { onboardingCompleted: patch.onboardingCompleted }
      : {}),
    updatedAt: new Date().toISOString(),
    updatedBy: actorLabel,
  };

  const fs = tryGetFirestore();
  if (!fs) {
    memProfiles.set(workspaceId, updated);
    return updated;
  }

  await withTimeout(
    fs.collection('workspaces').doc(workspaceId).collection('settings').doc('profile').set(updated),
    TIMEOUTS_MS.firestoreOp,
    'account.updateProfile',
  );
  return updated;
}

/**
 * Lists active and invited members of a workspace.
 */
export async function listWorkspaceMembers(workspaceId: string): Promise<WorkspaceMember[]> {
  const fs = tryGetFirestore();
  if (!fs) {
    const existing = memMembers.get(workspaceId);
    if (existing) return [...existing];
    const def = buildDefaultMembers(workspaceId);
    memMembers.set(workspaceId, def);
    return [...def];
  }

  try {
    const col = fs.collection('workspaces').doc(workspaceId).collection('members');
    const snap = await withTimeout(col.get(), TIMEOUTS_MS.firestoreOp, 'account.listMembers');
    if (snap.empty) {
      const def = buildDefaultMembers(workspaceId);
      const batch = fs.batch();
      for (const m of def) {
        batch.set(col.doc(m.id), m);
      }
      await withTimeout(batch.commit(), TIMEOUTS_MS.firestoreOp, 'account.seedMembers');
      return def;
    }
    return snap.docs.map((d) => d.data() as WorkspaceMember);
  } catch {
    return memMembers.get(workspaceId) ?? buildDefaultMembers(workspaceId);
  }
}

/**
 * Invites a new member or read-only CA into the workspace.
 */
export async function inviteWorkspaceMember(input: {
  workspaceId: string;
  name: string;
  email: string;
  role: MemberRole;
  invitedBy: string;
}): Promise<WorkspaceMember> {
  const existing = await listWorkspaceMembers(input.workspaceId);
  const normEmail = emailKey(input.email);
  const dup = existing.find((m) => m.email.toLowerCase() === normEmail);
  if (dup) {
    throw new Error(`${normEmail} is already a member of this workspace.`);
  }

  const member: WorkspaceMember = {
    id: `mem_${randomUUID().slice(0, 8)}`,
    workspaceId: input.workspaceId,
    name: input.name.trim(),
    email: normEmail,
    role: input.role,
    status: 'invited',
    invitedBy: input.invitedBy,
    createdAt: new Date().toISOString(),
  };

  const fs = tryGetFirestore();
  if (!fs) {
    const list = memMembers.get(input.workspaceId) ?? buildDefaultMembers(input.workspaceId);
    memMembers.set(input.workspaceId, [...list, member]);
    return member;
  }

  await withTimeout(
    fs
      .collection('workspaces')
      .doc(input.workspaceId)
      .collection('members')
      .doc(member.id)
      .set(member),
    TIMEOUTS_MS.firestoreOp,
    'account.inviteMember',
  );
  return member;
}

/**
 * Removes a non-owner member from the workspace.
 */
export async function removeWorkspaceMember(
  workspaceId: string,
  memberId: string,
): Promise<boolean> {
  const list = await listWorkspaceMembers(workspaceId);
  const target = list.find((m) => m.id === memberId);
  if (!target) return false;
  if (target.role === 'owner' && list.filter((m) => m.role === 'owner').length <= 1) {
    throw new Error('Cannot remove the sole workspace owner.');
  }

  const fs = tryGetFirestore();
  if (!fs) {
    memMembers.set(
      workspaceId,
      list.filter((m) => m.id !== memberId),
    );
    return true;
  }

  await withTimeout(
    fs.collection('workspaces').doc(workspaceId).collection('members').doc(memberId).delete(),
    TIMEOUTS_MS.firestoreOp,
    'account.removeMember',
  );
  return true;
}

/**
 * Registers a brand-new user account and creates an isolated workspace + business profile.
 */
export async function registerUserAndWorkspace(input: {
  name: string;
  email: string;
  password: string;
  businessName: string;
  gstin?: string;
}): Promise<{ user: PublicUserDto; profile: BusinessProfile }> {
  const cleanEmail = emailKey(input.email);
  const checkedGstin = validateOptionalGstin(input.gstin ?? '');
  const slug = input.businessName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 18);
  const workspaceId = `ws_${slug || 'biz'}_${randomUUID().slice(0, 6)}`;
  const now = new Date().toISOString();

  const userRec: UserAccountRecord = {
    id: `usr_${randomUUID().slice(0, 10)}`,
    email: cleanEmail,
    name: input.name.trim(),
    passwordHash: hashPassword(input.password),
    workspaceId,
    role: 'owner',
    createdAt: now,
  };

  const fs = tryGetFirestore();
  if (!fs) {
    if (memUsers.has(cleanEmail)) {
      throw new Error(`An account with ${cleanEmail} already exists.`);
    }
    memUsers.set(cleanEmail, userRec);
  } else {
    const userRef = fs.collection('users').doc(cleanEmail);
    const snap = await withTimeout(userRef.get(), TIMEOUTS_MS.firestoreOp, 'account.checkUser');
    if (snap.exists) {
      throw new Error(`An account with ${cleanEmail} already exists.`);
    }
    await withTimeout(userRef.set(userRec), TIMEOUTS_MS.firestoreOp, 'account.createUser');
  }

  const baseProfile = buildDefaultProfile(workspaceId);
  const profile: BusinessProfile = {
    ...baseProfile,
    businessName: input.businessName.trim(),
    legalName: input.businessName.trim(),
    gstin: checkedGstin.gstin,
    pan: checkedGstin.pan ?? '',
    homeStateCode: checkedGstin.stateCode ?? '07',
    msmeUdyamNumber: '',
    caEmail: '',
    openingCashPaise: 0,
    onboardingCompleted: false,
    updatedAt: now,
    updatedBy: `${userRec.name} (owner)`,
  };

  const ownerMember: WorkspaceMember = {
    id: `mem_${workspaceId}_owner`,
    workspaceId,
    name: userRec.name,
    email: userRec.email,
    role: 'owner',
    status: 'active',
    invitedBy: userRec.name,
    createdAt: now,
  };

  if (!fs) {
    memProfiles.set(workspaceId, profile);
    memMembers.set(workspaceId, [ownerMember]);
  } else {
    await withTimeout(
      Promise.all([
        fs.collection('workspaces').doc(workspaceId).collection('settings').doc('profile').set(profile),
        fs.collection('workspaces').doc(workspaceId).collection('members').doc(ownerMember.id).set(ownerMember),
      ]),
      TIMEOUTS_MS.firestoreOp,
      'account.initWorkspace',
    );
  }

  logCall('registerUserAndWorkspace', { workspaceId, email: cleanEmail });
  return { user: toPublicUser(userRec), profile };
}

/**
 * Verifies user credentials and returns their public user DTO if valid.
 */
export async function authenticateUser(
  email: string,
  password: string,
): Promise<PublicUserDto | null> {
  const cleanEmail = emailKey(email);
  const fs = tryGetFirestore();
  let rec: UserAccountRecord | undefined;

  if (!fs) {
    rec = memUsers.get(cleanEmail);
  } else {
    const snap = await withTimeout(
      fs.collection('users').doc(cleanEmail).get(),
      TIMEOUTS_MS.firestoreOp,
      'account.findUser',
    );
    if (snap.exists) rec = snap.data() as UserAccountRecord;
  }

  if (!rec || !verifyPassword(password, rec.passwordHash)) {
    return null;
  }
  return toPublicUser(rec);
}

/**
 * Returns the demo business session user bound strictly to `demo-smb-01`.
 */
export async function getOrCreateDemoSessionUser(): Promise<PublicUserDto> {
  await Promise.all([
    getBusinessProfile(DEMO_WORKSPACE_DEFAULT),
    listWorkspaceMembers(DEMO_WORKSPACE_DEFAULT),
  ]);
  return {
    id: 'usr_demo_kamal',
    email: 'kamal@kamalhardware.in',
    name: 'Kamal Sharma',
    role: 'owner',
    workspaceId: DEMO_WORKSPACE_DEFAULT,
  };
}

/**
 * Records a named human or system action into the workspace activity timeline.
 */
export async function recordWorkspaceActivity(input: {
  workspaceId: string;
  action: string;
  entityType: WorkspaceActivityEvent['entityType'];
  entityId: string;
  summary: string;
  actorName: string;
  actorRole: string;
}): Promise<WorkspaceActivityEvent> {
  const evt: WorkspaceActivityEvent = {
    id: `act_${randomUUID().slice(0, 10)}`,
    workspaceId: input.workspaceId,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId,
    summary: input.summary,
    actorName: input.actorName,
    actorRole: input.actorRole,
    createdAt: new Date().toISOString(),
  };

  const fs = tryGetFirestore();
  if (!fs) {
    const list = memActivity.get(input.workspaceId) ?? [];
    list.unshift(evt);
    memActivity.set(input.workspaceId, list.slice(0, 100));
    return evt;
  }

  await withTimeout(
    fs
      .collection('workspaces')
      .doc(input.workspaceId)
      .collection('activity')
      .doc(evt.id)
      .set(evt),
    TIMEOUTS_MS.firestoreOp,
    'account.recordActivity',
  );
  return evt;
}

/**
 * Lists recent workspace activity events sorted newest-first.
 */
export async function listWorkspaceActivity(
  workspaceId: string,
  limit = 50,
): Promise<WorkspaceActivityEvent[]> {
  const fs = tryGetFirestore();
  if (!fs) {
    return (memActivity.get(workspaceId) ?? []).slice(0, limit);
  }
  try {
    const snap = await withTimeout(
      fs
        .collection('workspaces')
        .doc(workspaceId)
        .collection('activity')
        .limit(limit * 2)
        .get(),
      TIMEOUTS_MS.firestoreOp,
      'account.listActivity',
    );
    return snap.docs
      .map((d) => d.data() as WorkspaceActivityEvent)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .slice(0, limit);
  } catch {
    return (memActivity.get(workspaceId) ?? []).slice(0, limit);
  }
}
