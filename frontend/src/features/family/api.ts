import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customerApi, staffApi, request } from '@/api/client';
import { useSession } from '@/store/session.store';
export interface FamilyPlan {
  id:string;name:string;schemeId:string;enabled:boolean;minMembers:number;maxMembers:number;minimumAmount:string;maximumAmount:string;durationMonths:number;
  targetAmount:string|null;accountingMode:string;purity:string|null;redemptionMode:string;approvalPercent:number;giftsEnabled:boolean;milestones:string[];branchIds:string[];terms:string;updatedAt:string;
}
export interface Member {id:string;role:string;status:string;joinedAt:string;customer:{fullName:string}}
export interface Contribution {id:string;memberId:string;amount:string;goldWeight:string|null;goldRate:string|null;goldPurity:string|null;rateTimestamp:string|null;receiptNumber:string;createdAt:string;member?:{customer:{fullName:string}}}
export interface Reward {id:string;status:string;reason:string;earnedAt:string;giftSnapshot:{name:string;description:string;value:string;type:string;terms:string};fulfillments:{status:string;notes:string;reference:string|null;createdAt:string}[]}
export interface Redemption {id:string;status:string;amount:string;goldWeight:string;approvalCustomerIds:string[];requiredApprovals:number;createdAt:string}
export interface Family {id:string;name:string;code:string;familyType:string;status:string;balance:string;goldBalance:string;maturityDate:string;rulesSnapshot:FamilyPlan;membership?:{id:string;role:string;status:string};members:Member[];contributions:Contribution[];ledger:{id:string;type:string;amount:string;goldWeight:string;balanceAfter:string;createdAt:string;reason:string}[];rewards:Reward[];redemptions:Redemption[];nextMilestone:string|null;reachedMilestones?:string[];nextMilestoneReward?:string|null;totals?:{_sum:{amount:string|null;goldWeight?:string|null};_count:number};schemeName?:string|null;plan?:{name:string}}
export interface Page<T>{items:T[];meta:{page:number;totalPages:number;total:number}}
export interface PendingInvitation {id:string;expiresAt:string;createdAt:string;group:{id:string;name:string;code:string;familyType:string;plan:{name:string};owner:{fullName:string}}}
export const familyTypeLabel=(type:string)=>type==='JOINT'?'Joint family':'Immediate family';
export function useFamilyQuery<T>(path:string,admin=false,enabled=true){
  const tenant=useSession(s=>s.tenantOverride ?? s.staff.profile?.tenantId);
  return useQuery({queryKey:['family',admin?'admin':'customer',admin?tenant:undefined,path],queryFn:()=>request<T>(admin?staffApi:customerApi,{url:path}),enabled});
}
export function useFamilyMutation<T=unknown>(admin=false){
  const qc=useQueryClient();return useMutation({mutationFn:(v:{url:string;data?:unknown;method?:'POST'|'PATCH'})=>request<T>(admin?staffApi:customerApi,{method:v.method??'POST',url:v.url,data:v.data}),onSuccess:()=>qc.invalidateQueries({queryKey:['family']})});
}
export const inr=(amount:string|number|null|undefined)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',maximumFractionDigits:2}).format(Number(amount??0));
export const day=(date:string)=>new Date(date).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
