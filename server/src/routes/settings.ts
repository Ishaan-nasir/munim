/**
 * Feature: Workspace Settings, Business Profile, Team Members & Compliance Rules Routes (`routes/settings.ts`)
 * Use Cases:
 * - `GET /api/settings/profile`: Returns BusinessProfile, workspace members, and active dated compliance rules.
 * - `PATCH /api/settings/profile`: Server-validates GSTIN checksum, PAN, Home State, Financial Year,
 *   GST Filing Frequency, Opening Cash Balance, Default Voice/Language, and Alert Preferences.
 * - `POST /api/settings/members` & `DELETE /api/settings/members/:memberId`: Manage team & read-only CA access.
 */
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { buildWorkspaceFinancialSummary } from '../advisor/ledger-advisor.js';
import { logCall, logError } from '../config/logger.js';
import { GST_2_REFORM_DATE_ISO, RATE_LIMITS } from '../config/models.js';
import {
  createRateLimiter,
  getActorContext,
  getWorkspaceId,
} from '../middleware/security.js';
import {
  addWorkspaceBankAccount,
  listWorkspaceBankAccounts,
} from '../integrations/gmail-store.js';
import { seedDemoBankAlertsFast } from '../integrations/gmail-sync.js';
import {
  getBusinessProfile,
  inviteWorkspaceMember,
  listWorkspaceMembers,
  recordWorkspaceActivity,
  removeWorkspaceMember,
  updateBusinessProfile,
} from '../store/account-store.js';
import { getStore } from '../store/index.js';
import { resetWorkspaceBusinessData } from '../store/workspace-data.js';
import { loadWorkspaceBundle } from './advisor.js';

const updateProfileSchema = z.object({
  businessName: z.string().trim().min(2).max(100).optional(),
  legalName: z.string().trim().min(2).max(140).optional(),
  gstin: z.string().trim().max(15).optional(),
  homeStateCode: z.string().trim().regex(/^\d{2}$/).optional(),
  pan: z.string().trim().max(10).optional(),
  financialYear: z.string().trim().min(4).max(20).optional(),
  filingFrequency: z.enum(['MONTHLY', 'QRMP']).optional(),
  msmeUdyamNumber: z.string().trim().max(32).optional(),
  openingCashPaise: z.number().int().min(0).max(100_000_000_000).optional(),
  defaultLanguage: z.enum(['hinglish', 'en', 'hi']).optional(),
  defaultVoiceId: z.string().trim().max(48).optional(),
  caEmail: z.string().trim().email().max(120).or(z.literal('')).optional(),
  alertPreferences: z
    .object({
      highRiskBills: z.boolean().optional(),
      gstDueReminders: z.boolean().optional(),
      overdueReceivables: z.boolean().optional(),
    })
    .optional(),
  onboardingCompleted: z.boolean().optional(),
});

const onboardingSchema = z.object({
  businessName: z.string().trim().min(2).max(100).optional(),
  legalName: z.string().trim().min(2).max(140).optional(),
  gstin: z.string().trim().max(15).optional(),
  openingCashPaise: z.number().int().min(0).max(100_000_000_000).optional(),
  filingFrequency: z.enum(['MONTHLY', 'QRMP']).optional(),
  bankAccounts: z
    .array(
      z.object({
        bankName: z.string().trim().min(1).max(60),
        accountKind: z.enum(['bank', 'card']).default('bank'),
        last4: z.string().trim().regex(/^\d{4}$/),
        label: z.string().trim().max(60).optional(),
      }),
    )
    .max(6)
    .optional(),
  seedSampleData: z.boolean().optional(),
});

const inviteMemberSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  role: z.enum(['owner', 'accountant', 'ca', 'staff']),
});

function getEffectiveRulePacks() {
  return [
    {
      ruleKey: 'gst.slabs.from_2025_09_22',
      title: 'GST 2.0 Consolidated Rate Slabs',
      effectiveFrom: GST_2_REFORM_DATE_ISO,
      status: 'approved',
      value: '{0, 0.25, 3, 5, 18, 40}% (CBIC Notif. 09/2025)',
    },
    {
      ruleKey: 'gst.slabs.pre_2025_09_22',
      title: 'Legacy GST Rate Slabs',
      effectiveFrom: '2017-07-01',
      effectiveTo: GST_2_REFORM_DATE_ISO,
      status: 'approved',
      value: '{0, 0.25, 3, 5, 12, 18, 28}%',
    },
    {
      ruleKey: 'tds.sec_194c_194j',
      title: 'TDS Threshold Advisory (Sec 194C / 194J)',
      effectiveFrom: '2024-04-01',
      status: 'approved',
      value: '₹30,000 single invoice · ₹1,00,000 annual vendor spend',
    },
    {
      ruleKey: 'msmed.sec_16_interest',
      title: 'MSMED Act s.16 Late-Payment Interest',
      effectiveFrom: '2006-10-02',
      status: 'approved',
      value: '3× RBI Bank Rate (compounded monthly)',
    },
  ];
}

/**
 * Builds the Express router for `/api/settings/*`.
 */
export function buildSettingsRouter(): Router {
  const router = Router();
  const readLimiter = createRateLimiter('settings.read', RATE_LIMITS.defaultReadPerMin);
  const writeLimiter = createRateLimiter('settings.write', RATE_LIMITS.decisionPerMin);

  router.get('/profile', readLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    logCall('GET /api/settings/profile', { workspaceId });
    try {
      const [profile, members] = await Promise.all([
        getBusinessProfile(workspaceId),
        listWorkspaceMembers(workspaceId),
      ]);
      res.json({
        profile,
        members,
        rules: getEffectiveRulePacks(),
      });
    } catch (err) {
      logError('settings.get_profile_failed', err, { workspaceId });
      res.status(503).json({
        error: { code: 'SETTINGS_UNAVAILABLE', message: 'Could not load workspace settings.' },
      });
    }
  });

  router.patch('/profile', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const actor = getActorContext(req);
    if (actor.role === 'staff' || actor.role === 'ca') {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Only workspace owners or accountants can update settings.' },
      });
      return;
    }

    const parsed = updateProfileSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'INVALID_PROFILE_UPDATE',
          message: parsed.error.issues[0]?.message || 'Invalid business profile fields.',
        },
      });
      return;
    }

    logCall('PATCH /api/settings/profile', { workspaceId, actor: actor.label });
    try {
      const { alertPreferences, ...rest } = parsed.data;
      const profile = await updateBusinessProfile(
        workspaceId,
        {
          ...rest,
          ...(alertPreferences
            ? {
                alertPreferences: {
                  highRiskBills: alertPreferences.highRiskBills ?? true,
                  gstDueReminders: alertPreferences.gstDueReminders ?? true,
                  overdueReceivables: alertPreferences.overdueReceivables ?? true,
                },
              }
            : {}),
        },
        actor.label,
      );

      await recordWorkspaceActivity({
        workspaceId,
        action: 'PROFILE_UPDATED',
        entityType: 'profile',
        entityId: workspaceId,
        summary: `Updated business settings (${profile.businessName}, State ${profile.homeStateCode}, ${profile.filingFrequency})`,
        actorName: actor.name,
        actorRole: actor.role,
      });

      const b = await loadWorkspaceBundle(workspaceId);
      res.json({
        ok: true,
        profile,
        summary: buildWorkspaceFinancialSummary(
          b.invoices,
          b.receivables,
          b.filings,
          b.brainFacts,
          b.itcDecisions,
          b.chats,
          profile.openingCashPaise,
        ),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not update profile.';
      res.status(400).json({ error: { code: 'PROFILE_UPDATE_FAILED', message: msg } });
    }
  });

  router.post('/onboarding', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const actor = getActorContext(req);
    const parsed = onboardingSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: {
          code: 'INVALID_ONBOARDING',
          message: parsed.error.issues[0]?.message || 'Check your business onboarding details.',
        },
      });
      return;
    }

    logCall('POST /api/settings/onboarding', {
      workspaceId,
      seedSampleData: Boolean(parsed.data.seedSampleData),
    });

    try {
      const { bankAccounts: inputBanks, seedSampleData, ...profileFields } = parsed.data;
      const profile = await updateBusinessProfile(
        workspaceId,
        {
          ...profileFields,
          onboardingCompleted: true,
        },
        actor.label,
      );

      if (inputBanks?.length) {
        for (const ba of inputBanks) {
          await addWorkspaceBankAccount({
            workspaceId,
            bankName: ba.bankName,
            accountKind: ba.accountKind,
            last4: ba.last4,
            label: ba.label,
          });
        }
      }

      if (seedSampleData) {
        await getStore().seedDemoBaseline(workspaceId, true);
        await resetWorkspaceBusinessData(workspaceId);
        await seedDemoBankAlertsFast(workspaceId);
      }

      await recordWorkspaceActivity({
        workspaceId,
        action: 'ONBOARDING_COMPLETED',
        entityType: 'profile',
        entityId: workspaceId,
        summary: seedSampleData
          ? `Completed onboarding with sample SMB ledger (${profile.businessName})`
          : `Completed onboarding with clean workspace (${profile.businessName})`,
        actorName: actor.name,
        actorRole: actor.role,
      });

      const [bankAccounts, b] = await Promise.all([
        listWorkspaceBankAccounts(workspaceId),
        loadWorkspaceBundle(workspaceId),
      ]);

      res.json({
        ok: true,
        profile,
        bankAccounts,
        summary: buildWorkspaceFinancialSummary(
          b.invoices,
          b.receivables,
          b.filings,
          b.brainFacts,
          b.itcDecisions,
          b.chats,
          profile.openingCashPaise,
        ),
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Onboarding failed.';
      res.status(400).json({ error: { code: 'ONBOARDING_FAILED', message: msg } });
    }
  });

  router.post('/members', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const actor = getActorContext(req);
    if (actor.role !== 'owner') {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Only the workspace owner can invite members or CAs.' },
      });
      return;
    }

    const parsed = inviteMemberSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({
        error: { code: 'INVALID_MEMBER_INVITE', message: 'Provide name, valid email, and role.' },
      });
      return;
    }

    try {
      const member = await inviteWorkspaceMember({
        workspaceId,
        name: parsed.data.name,
        email: parsed.data.email,
        role: parsed.data.role,
        invitedBy: actor.name,
      });
      await recordWorkspaceActivity({
        workspaceId,
        action: 'MEMBER_INVITED',
        entityType: 'member',
        entityId: member.id,
        summary: `Invited ${member.name} (${member.email}) as ${member.role.toUpperCase()}`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      const members = await listWorkspaceMembers(workspaceId);
      res.status(201).json({ ok: true, member, members });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not invite member.';
      res.status(400).json({ error: { code: 'INVITE_FAILED', message: msg } });
    }
  });

  router.delete('/members/:memberId', writeLimiter, async (req: Request, res: Response) => {
    const workspaceId = getWorkspaceId(req);
    const actor = getActorContext(req);
    if (actor.role !== 'owner') {
      res.status(403).json({
        error: { code: 'FORBIDDEN', message: 'Only the workspace owner can remove members.' },
      });
      return;
    }

    const memberId = String(req.params.memberId ?? '');
    try {
      const removed = await removeWorkspaceMember(workspaceId, memberId);
      if (!removed) {
        res.status(404).json({ error: { code: 'MEMBER_NOT_FOUND', message: 'Member not found.' } });
        return;
      }
      await recordWorkspaceActivity({
        workspaceId,
        action: 'MEMBER_REMOVED',
        entityType: 'member',
        entityId: memberId,
        summary: `Removed workspace member ${memberId}`,
        actorName: actor.name,
        actorRole: actor.role,
      });
      const members = await listWorkspaceMembers(workspaceId);
      res.json({ ok: true, members });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not remove member.';
      res.status(400).json({ error: { code: 'REMOVE_MEMBER_FAILED', message: msg } });
    }
  });

  return router;
}
