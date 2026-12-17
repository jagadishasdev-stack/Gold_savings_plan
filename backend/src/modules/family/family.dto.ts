import { IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto';
const amount = /^\d{1,12}(\.\d{1,2})?$/;
export class FamilyQuery extends PaginationQueryDto {
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsUUID() planId?: string;
  @IsOptional() @IsIn(['JOINT','IMMEDIATE']) familyType?: string;
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}
export class FamilyPlanDto {
  @IsUUID() schemeId: string;
  @IsString() @MinLength(3) @MaxLength(160) name: string;
  @IsBoolean() enabled: boolean;
  @IsInt() @Min(2) @Max(1000) minMembers: number;
  @IsInt() @Min(2) @Max(1000) maxMembers: number;
  @Matches(amount) minimumAmount: string;
  @Matches(amount) maximumAmount: string;
  @IsInt() @Min(1) @Max(120) durationMonths: number;
  @IsOptional() @Matches(amount) targetAmount?: string;
  @IsIn(['MONEY_SAVINGS','GOLD_WEIGHT_ACCUMULATION']) accountingMode: string;
  @IsOptional() @IsIn(['K18','K22','K24']) purity?: 'K18'|'K22'|'K24';
  @IsIn(['OWNER_ONLY','ALL_MEMBERS','ADMIN_APPROVAL','CONFIGURABLE']) redemptionMode: string;
  @IsInt() @Min(1) @Max(100) approvalPercent: number;
  @IsBoolean() giftsEnabled: boolean;
  @IsArray() @Matches(amount,{each:true}) milestones: string[];
  @IsArray() @IsUUID('all',{each:true}) branchIds: string[];
  @IsString() @MinLength(10) @MaxLength(10000) terms: string;
}
export class CreateFamilyDto {
  @IsUUID() planId: string;
  @IsUUID() branchId: string;
  @IsString() @MinLength(3) @MaxLength(160) name: string;
  @IsIn(['JOINT','IMMEDIATE']) familyType: string;
  @IsIn([true]) acceptTerms: boolean;
  @IsDateString() planVersion: string;
}
export class InviteDto {
  @IsOptional() @Matches(/^[6-9]\d{9}$/) mobile?: string;
}
export class AcceptInvitationDto {
  @Matches(/^[A-Za-z0-9_-]{43}$/) token: string;
  @IsIn(['ACCEPT','REJECT','PREVIEW']) action: 'ACCEPT'|'REJECT'|'PREVIEW';
}
export class FamilyPaymentDto {
  @Matches(amount) amount: string;
  @Matches(/^[\w-]{8,100}$/) idempotencyKey: string;
}
export class FamilyUpdateDto {
  @IsString() @MinLength(3) @MaxLength(160) name: string;
}
export class GiftDto {
  @IsString() @MinLength(2) @MaxLength(160) name: string;
  @IsString() @MaxLength(3000) description: string;
  @IsIn(['PHYSICAL_GIFT','DIGITAL_COUPON','DISCOUNT','JEWELLERY_BENEFIT','BONUS_BENEFIT','CUSTOM_REWARD']) type: string;
  @Matches(amount) value: string;
  @IsOptional() @Matches(/^(https:\/\/|\/uploads\/)/) @MaxLength(500) imageUrl?: string;
  @IsOptional() @IsString() @MaxLength(60) sku?: string;
  @IsInt() @Min(0) @Max(1000000) stock: number;
  @IsBoolean() allowBackorder: boolean;
  @IsBoolean() enabled: boolean;
  @IsString() @MaxLength(10000) terms: string;
  @IsOptional() @IsUUID() branchId?: string;
  @IsOptional() @IsDateString() startsAt?: string;
  @IsOptional() @IsDateString() endsAt?: string;
}
export class RewardRuleDto {
  @IsUUID() planId: string;
  @IsUUID() giftId: string;
  @IsString() @MinLength(3) @MaxLength(160) name: string;
  @IsIn(['CONTRIBUTION','MILESTONE','MONTHLY','MATURITY','FESTIVAL','ANNIVERSARY']) trigger: string;
  @Matches(amount) minimumAmount: string;
  @IsInt() @Min(1) @Max(1000) requiredContributions: number;
  @IsInt() @Min(1) @Max(1000) requiredMembers: number;
  @IsInt() @Min(1) @Max(120) consecutiveMonths: number;
  @IsDateString() startsAt: string;
  @IsDateString() endsAt: string;
  @IsBoolean() enabled: boolean;
}
export class RewardStatusDto {
  @IsIn(['PENDING','APPROVED','PREPARED','DELIVERED','FULFILLED','EXPIRED','CANCELLED']) status: string;
  @IsString() @MinLength(5) @MaxLength(500) notes: string;
  @IsOptional() @IsString() @MaxLength(160) reference?: string;
}
export class RedemptionReviewDto {
  @IsIn(['APPROVED','REJECTED','COMPLETED']) status: string;
  @IsString() @MinLength(5) @MaxLength(500) notes: string;
  @IsOptional() @IsString() @MaxLength(160) reference?: string;
}
export interface PlanSnapshot {
  name: string; schemeId: string; minMembers: number; maxMembers: number; minimumAmount: string; maximumAmount: string;
  durationMonths: number; targetAmount: string | null; accountingMode: string; purity: 'K18'|'K22'|'K24'|null;
  redemptionMode: string; approvalPercent: number; milestones: string[]; terms: string;
}
export class FamilyStatusDto {
  @IsIn(['ACTIVE','PAUSED','CANCELLED','EXPIRED']) status: string;
  @IsString() @MinLength(5) @MaxLength(500) reason: string;
}
export class FamilyExportQuery extends FamilyQuery {
  @IsIn(['csv','xlsx']) format: 'csv'|'xlsx';
}
export class FamilyEntriesQuery extends FamilyQuery {
  @IsOptional() @IsUUID() memberId?: string;
}
export class FamilyAdminListQuery extends FamilyQuery {
  @IsOptional() @IsIn(['EARNED','PENDING','APPROVED','PREPARED','DELIVERED','FULFILLED','EXPIRED','CANCELLED','REQUESTED','REJECTED','COMPLETED']) status?: string;
}
export class RespondInvitationDto {
  @IsIn(['ACCEPT','REJECT']) action: 'ACCEPT'|'REJECT';
}
export class MemberRoleDto {
  @IsIn(['MEMBER','MANAGER']) role: 'MEMBER'|'MANAGER';
}
