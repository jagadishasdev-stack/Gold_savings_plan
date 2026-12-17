import { Injectable } from '@nestjs/common';
import { AppFeature, AppFeatureOverride, FeatureVisibility, HomepageSection, Prisma } from '@prisma/client';
import { StaffActor } from '../../common/context/actor';
import { AppException } from '../../common/errors/app.exception';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditService } from '../audit-logs/audit.service';
import { FEATURE_CATALOG, HOMEPAGE_CATALOG, NavPlacement } from './feature-catalog';

type FeatureRow = AppFeature & { overrides: AppFeatureOverride[] };
interface Snapshot {
  features: FeatureRow[];
  sections: HomepageSection[];
  expires: number;
}

const CACHE_MS = 30_000;
const byKey = new Map(FEATURE_CATALOG.map((f) => [f.key, f]));

/**
 * Source of truth for what the customer app shows. Reads are cached per tenant
 * for a short time (and invalidated on every admin change on this instance), so
 * the feature guard adds no query to most requests.
 */
@Injectable()
export class AppConfigService {
  private cache = new Map<string, Snapshot>();

  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  // ─── Loading ─────────────────────────────────────────────────────────────

  /** Creates any catalogue rows a tenant is missing (new tenant, or a feature added in a release). */
  async ensureDefaults(tenantId: string) {
    await this.prisma.appFeature.createMany({
      data: FEATURE_CATALOG.map((f, i) => ({
        tenantId, featureKey: f.key, featureName: f.name, description: f.description, visibility: f.visibility ?? 'VISIBLE', isCore: !!f.isCore,
        displayOrder: i, icon: f.icon, route: f.route, navPlacement: f.navPlacement,
      })),
      skipDuplicates: true,
    });
    await this.prisma.homepageSection.createMany({
      data: HOMEPAGE_CATALOG.map((s, i) => ({ tenantId, key: s.key, title: s.title, enabled: s.enabled ?? true, sortOrder: i })),
      skipDuplicates: true,
    });
  }

  private async load(tenantId: string): Promise<Snapshot> {
    const hit = this.cache.get(tenantId);
    if (hit && hit.expires > Date.now()) return hit;
    let [features, sections] = await this.read(tenantId);
    if (features.length < FEATURE_CATALOG.length || sections.length < HOMEPAGE_CATALOG.length) {
      await this.ensureDefaults(tenantId);
      [features, sections] = await this.read(tenantId);
    }
    const snap = { features, sections, expires: Date.now() + CACHE_MS };
    this.cache.set(tenantId, snap);
    return snap;
  }

  private read(tenantId: string) {
    return Promise.all([
      this.prisma.appFeature.findMany({ where: { tenantId }, include: { overrides: true }, orderBy: { displayOrder: 'asc' } }),
      this.prisma.homepageSection.findMany({ where: { tenantId }, orderBy: { sortOrder: 'asc' } }),
    ]);
  }

  invalidate(tenantId: string) {
    this.cache.delete(tenantId);
  }

  // ─── Effective (customer-facing) view ────────────────────────────────────

  private visibilityOf(f: FeatureRow, branchId: string | null | undefined): FeatureVisibility {
    if (f.isCore) return 'VISIBLE';
    const o = branchId ? f.overrides.find((x) => x.branchId === branchId) : undefined;
    return o?.visibility ?? f.visibility;
  }

  async effective(tenantId: string, branchId?: string | null) {
    const { features } = await this.load(tenantId);
    const family=features.find(f=>f.featureKey==='FAMILY_SAVINGS');
    const familyDisabled=family&&this.visibilityOf(family,branchId)==='DISABLED';
    return features.map((f) => ({ key: f.featureKey, visibility: familyDisabled&&f.featureKey==='REWARDS'?'DISABLED' as const:this.visibilityOf(f, branchId), row: f }));
  }

  async isEnabled(tenantId: string, featureKey: string, branchId?: string | null) {
    const f = (await this.effective(tenantId, branchId)).find((x) => x.key === featureKey);
    // Fail closed for unregistered feature keys.
    return !!f && f.visibility !== 'DISABLED';
  }

  /** `{ home: true, shop: false, … }` — the shape the customer app builds its UI from. */
  async featureMap(tenantId: string, branchId?: string | null) {
    const list = await this.effective(tenantId, branchId);
    return Object.fromEntries(list.map((f) => [byKey.get(f.key)?.clientKey ?? f.key.toLowerCase(), f.visibility !== 'DISABLED']));
  }

  async navigation(tenantId: string, branchId?: string | null) {
    const list = await this.effective(tenantId, branchId);
    return list
      .filter((f) => f.visibility === 'VISIBLE' && f.row.navPlacement !== 'NONE' && f.row.route)
      .map((f) => ({
        key: f.key,
        clientKey: byKey.get(f.key)?.clientKey ?? f.key.toLowerCase(),
        label: f.row.navLabel || f.row.featureName,
        icon: f.row.icon,
        route: f.row.route,
        placement: f.row.navPlacement as NavPlacement,
        order: f.row.displayOrder,
      }));
  }

  async homepage(tenantId: string, branchId?: string | null) {
    const [{ sections }, list] = await Promise.all([this.load(tenantId), this.effective(tenantId, branchId)]);
    const disabled = new Set(list.filter((f) => f.visibility === 'DISABLED').map((f) => f.key));
    const dependsOn = new Map(HOMEPAGE_CATALOG.map((s) => [s.key, s.feature]));
    return sections
      .filter((s) => s.enabled && !disabled.has(dependsOn.get(s.key) ?? ''))
      .map((s) => ({ key: s.key, title: s.title, sortOrder: s.sortOrder, config: s.config }));
  }

  // ─── Admin ───────────────────────────────────────────────────────────────

  async adminFeatures(tenantId: string) {
    const { features } = await this.load(tenantId);
    return features.map(({ overrides, ...f }) => ({
      ...f,
      clientKey: byKey.get(f.featureKey)?.clientKey,
      enabled: f.visibility !== 'DISABLED',
      overrides: overrides.map((o) => ({ branchId: o.branchId, visibility: o.visibility })),
    }));
  }

  private async featureOrThrow(tenantId: string, featureKey: string) {
    await this.load(tenantId);
    const f = await this.prisma.appFeature.findUnique({ where: { tenantId_featureKey: { tenantId, featureKey } } });
    if (!f) throw AppException.notFound('Feature');
    return f;
  }

  async updateFeature(actor: StaffActor, featureKey: string, dto: { visibility?: FeatureVisibility; featureName?: string; description?: string }) {
    const before = await this.featureOrThrow(actor.tenantId, featureKey);
    if (before.isCore && dto.visibility && dto.visibility !== 'VISIBLE') {
      throw AppException.unprocessable('CORE_FEATURE', `${before.featureName} is part of the core app and cannot be hidden or disabled.`);
    }
    const after = await this.prisma.runInTransaction(async (tx) => {
      const f = await tx.appFeature.update({ where: { id: before.id }, data: dto });
      await this.audit.record(tx, {
        tenantId: actor.tenantId, actor, action: dto.visibility === 'DISABLED' ? 'APP_FEATURE_DISABLED' : dto.visibility && before.visibility === 'DISABLED' ? 'APP_FEATURE_ENABLED' : 'APP_FEATURE_UPDATED',
        entityType: 'AppFeature', entityId: featureKey,
        oldValue: { visibility: before.visibility, featureName: before.featureName }, newValue: dto,
      });
      return f;
    });
    this.invalidate(actor.tenantId);
    return after;
  }

  async setBranchOverride(actor: StaffActor, featureKey: string, branchId: string, visibility: FeatureVisibility | null) {
    const feature = await this.featureOrThrow(actor.tenantId, featureKey);
    if (feature.isCore) throw AppException.unprocessable('CORE_FEATURE', `${feature.featureName} cannot be overridden per branch.`);
    const branch = await this.prisma.branch.findFirst({ where: { id: branchId, tenantId: actor.tenantId, deletedAt: null } });
    if (!branch) throw AppException.notFound('Branch');
    await this.prisma.runInTransaction(async (tx) => {
      const before = await tx.appFeatureOverride.findUnique({ where: { featureId_branchId: { featureId: feature.id, branchId } } });
      if (visibility) {
        await tx.appFeatureOverride.upsert({
          where: { featureId_branchId: { featureId: feature.id, branchId } },
          create: { tenantId: actor.tenantId, featureId: feature.id, branchId, visibility },
          update: { visibility },
        });
      } else if (before) {
        await tx.appFeatureOverride.delete({ where: { id: before.id } });
      }
      await this.audit.record(tx, {
        tenantId: actor.tenantId, actor, action: 'APP_FEATURE_BRANCH_OVERRIDE', entityType: 'AppFeature', entityId: featureKey,
        oldValue: { branch: branch.name, visibility: before?.visibility ?? 'inherit' }, newValue: { branch: branch.name, visibility: visibility ?? 'inherit' },
      });
    });
    this.invalidate(actor.tenantId);
    return this.adminFeatures(actor.tenantId);
  }

  async updateNavigation(actor: StaffActor, items: { featureKey: string; navPlacement?: NavPlacement; navLabel?: string | null; displayOrder?: number }[]) {
    await this.load(actor.tenantId);
    const bottom = new Set<string>();
    const current = await this.prisma.appFeature.findMany({ where: { tenantId: actor.tenantId } });
    for (const f of current) {
      const patch = items.find((i) => i.featureKey === f.featureKey);
      if ((patch?.navPlacement ?? f.navPlacement) === 'BOTTOM') bottom.add(f.featureKey);
    }
    if (bottom.size > 5) throw AppException.unprocessable('TOO_MANY_BOTTOM_ITEMS', 'The bottom bar can hold at most 5 items.');
    const unknown = items.filter((i) => !current.some((f) => f.featureKey === i.featureKey));
    if (unknown.length) throw AppException.unprocessable('UNKNOWN_FEATURE', `Unknown feature: ${unknown.map((u) => u.featureKey).join(', ')}`);
    await this.prisma.runInTransaction(async (tx) => {
      for (const i of items) {
        await tx.appFeature.update({
          where: { tenantId_featureKey: { tenantId: actor.tenantId, featureKey: i.featureKey } },
          data: { navPlacement: i.navPlacement, navLabel: i.navLabel === undefined ? undefined : i.navLabel || null, displayOrder: i.displayOrder },
        });
      }
      await this.audit.record(tx, {
        tenantId: actor.tenantId, actor, action: 'APP_NAVIGATION_UPDATED', entityType: 'AppNavigation',
        oldValue: current.map((f) => ({ featureKey: f.featureKey, navPlacement: f.navPlacement, navLabel: f.navLabel, displayOrder: f.displayOrder })),
        newValue: items,
      });
    });
    this.invalidate(actor.tenantId);
    return this.adminFeatures(actor.tenantId);
  }

  async adminHomepage(tenantId: string) {
    const { sections } = await this.load(tenantId);
    const meta = new Map(HOMEPAGE_CATALOG.map((s) => [s.key, s]));
    return sections.map((s) => ({ ...s, dependsOn: meta.get(s.key)?.feature ?? null }));
  }

  async updateHomepage(actor: StaffActor, items: { key: string; enabled?: boolean; sortOrder?: number; title?: string; config?: Record<string, unknown> }[]) {
    const { sections } = await this.load(actor.tenantId);
    const unknown = items.filter((i) => !sections.some((s) => s.key === i.key));
    if (unknown.length) throw AppException.unprocessable('UNKNOWN_SECTION', `Unknown section: ${unknown.map((u) => u.key).join(', ')}`);
    await this.prisma.runInTransaction(async (tx) => {
      for (const i of items) {
        await tx.homepageSection.update({
          where: { tenantId_key: { tenantId: actor.tenantId, key: i.key } },
          data: { enabled: i.enabled, sortOrder: i.sortOrder, title: i.title, config: i.config as Prisma.InputJsonValue | undefined },
        });
      }
      await this.audit.record(tx, {
        tenantId: actor.tenantId, actor, action: 'HOMEPAGE_SECTIONS_UPDATED', entityType: 'HomepageSection',
        oldValue: sections.map((s) => ({ key: s.key, enabled: s.enabled, sortOrder: s.sortOrder, title: s.title })), newValue: items,
      });
    });
    this.invalidate(actor.tenantId);
    return this.adminHomepage(actor.tenantId);
  }
}
