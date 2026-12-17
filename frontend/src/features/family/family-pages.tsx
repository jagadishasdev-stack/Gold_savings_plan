import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Users, ArrowRight, Gem } from 'lucide-react';
import { PageHeader } from '@/components/common/page';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/api/errors';
import { Family, FamilyPlan, PendingInvitation, Reward, Page, familyTypeLabel, useFamilyMutation, useFamilyQuery, inr } from './api';
export const fieldClass='w-full rounded-md border border-line bg-surface px-3 py-2 text-sm text-ink';
export function FamilySummary(){
  const q=useFamilyQuery<Page<Family>>('/family?limit=3');
  if(q.isPending)return <CardSkeleton/>;
  if(q.isError)return <ErrorState error={q.error} onRetry={()=>q.refetch()}/>;
  return <section className="border border-line bg-surface p-6"><p className="eyebrow">Together, for tomorrow</p><h2 className="my-2 font-display text-3xl">Family Gold</h2><p className="text-sm text-muted">A shared goal. Every contribution remembered.</p><div className="my-5 space-y-2">{q.data.items.map(g=><Link key={g.id} to={`/family/${g.id}`} className="flex justify-between border-b border-line py-2"><span>{g.name}</span><strong>{inr(g.balance)}</strong></Link>)}</div><Button asChild variant="outline"><Link to="/family">Explore family savings <ArrowRight/></Link></Button></section>;
}
function PendingInvitations(){
  const q=useFamilyQuery<PendingInvitation[]>('/family/invitations/pending');const m=useFamilyMutation<{groupId?:string}>();const navigate=useNavigate();const [error,setError]=useState('');
  async function respond(id:string,action:'ACCEPT'|'REJECT'){setError('');try{const r=await m.mutateAsync({url:`/family/invitations/${id}/respond`,data:{action}});if(action==='ACCEPT'&&r.groupId)navigate(`/family/${r.groupId}`);}catch(e){setError(errorMessage(e));}}
  if(!q.data?.length)return null;
  return <section aria-label="Family invitations" className="mb-8 space-y-3">{q.data.map(inv=><div key={inv.id} className="flex flex-col gap-4 border border-brand/40 bg-brand-soft/40 p-5 sm:flex-row sm:items-center sm:justify-between">
    <div><p className="eyebrow">Invitation received</p><p className="mt-1 font-display text-2xl">Join {inv.group.name}</p><p className="text-sm text-muted">{inv.group.owner.fullName} invited you · {familyTypeLabel(inv.group.familyType)} · {inv.group.plan.name} · expires {new Date(inv.expiresAt).toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</p></div>
    <div className="flex gap-2"><Button disabled={m.isPending} onClick={()=>void respond(inv.id,'ACCEPT')}>Accept</Button><Button variant="outline" disabled={m.isPending} onClick={()=>void respond(inv.id,'REJECT')}>Decline</Button></div>
  </div>)}{error&&<p role="alert" className="text-danger">{error}</p>}</section>;
}
export default function FamilyListPage(){
  const [page,setPage]=useState(1);const q=useFamilyQuery<Page<Family>>(`/family?page=${page}`);
  return <div><PageHeader eyebrow="Together, for tomorrow" title="Family Gold" description="Build something precious, together. Keep your individual savings and your family's shared journey side by side." actions={<Button asChild><Link to="/family/new"><Users/> Start family savings</Link></Button>}/>
  <PendingInvitations/>
  {q.isPending?<CardSkeleton/>:q.isError?<ErrorState error={q.error} onRetry={()=>q.refetch()}/>:q.data.items.length?<><div className="grid gap-5 md:grid-cols-2">{q.data.items.map(g=><Link key={g.id} to={`/family/${g.id}`} className="border border-line bg-surface p-6 transition-colors hover:border-brand"><p className="eyebrow">{g.code}</p><h2 className="my-3 font-display text-3xl">{g.name}</h2><p className="text-sm text-muted">{familyTypeLabel(g.familyType)} · {g.status.toLowerCase()}</p><p className="mt-6 text-2xl font-semibold">{inr(g.balance)}</p><span className="mt-4 inline-flex items-center gap-2 text-sm text-brand-ink">View your family <ArrowRight className="size-4"/></span></Link>)}</div><div className="mt-5 flex gap-3"><Button variant="outline" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</Button><span>{page} / {q.data.meta.totalPages}</span><Button variant="outline" disabled={page>=q.data.meta.totalPages} onClick={()=>setPage(page+1)}>Next</Button></div></>:<EmptyState icon={Users} title="Your shared gold journey starts here" description="Start a Family Gold Savings Plan and save together."/>}</div>;
}
const FAMILY_TYPES=[
  {value:'JOINT',title:'Joint family',description:'Grandparents, parents, siblings and their families saving together under one roof or across homes.'},
  {value:'IMMEDIATE',title:'Immediate family',description:'You, your spouse and your children, or the close family you live with.'},
];
const STEPS=['Family type','Family name','Choose plan','Review'];
export function CreateFamilyPage(){
  const plans=useFamilyQuery<FamilyPlan[]>('/family/plans');const branches=useFamilyQuery<{branches:{id:string;name:string}[]}>('/public/config');
  const mutation=useFamilyMutation<Family>();const navigate=useNavigate();const [step,setStep]=useState(0);const [planId,setPlanId]=useState('');const [name,setName]=useState('');const [type,setType]=useState('');const [branch,setBranch]=useState('');const [accept,setAccept]=useState(false);
  const plan=plans.data?.find(p=>p.id===planId);const showrooms=branches.data?.branches.filter(b=>!plan?.branchIds.length||plan.branchIds.includes(b.id))??[];
  const canNext=[!!type,name.trim().length>=3,!!plan&&!!branch,!!plan&&accept][step];
  async function submit(){if(!plan)return;try{const g=await mutation.mutateAsync({url:'/family',data:{planId,name:name.trim(),familyType:type,branchId:branch,acceptTerms:accept,planVersion:plan.updatedAt}});navigate(`/family/${g.id}`,{state:{created:true}});}catch{/* mutation exposes the error */}}
  return <div className="mx-auto max-w-2xl"><PageHeader back="/family" eyebrow="Family Gold" title="Start a family savings plan" description="Save together as a family. Every member's contribution is recorded in their name."/>
    {plans.isPending||branches.isPending?<CardSkeleton/>:plans.isError||branches.isError?<ErrorState error={plans.error??branches.error} onRetry={()=>{void plans.refetch();void branches.refetch();}}/>:!plans.data.length?<EmptyState icon={Gem} title="Family plans are coming soon" description="Your showroom has not published a family savings plan yet."/>:<div className="space-y-6">
      <ol aria-label="Steps" className="grid grid-cols-4 gap-2">{STEPS.map((label,i)=><li key={label} aria-current={i===step?'step':undefined} className={`border-t-2 pt-2 text-xs ${i<=step?'border-brand text-ink':'border-line text-muted'}`}>{label}</li>)}</ol>
      <form onSubmit={e=>{e.preventDefault();if(!canNext)return;if(step<3)setStep(step+1);else void submit();}} className="space-y-5 border border-line bg-surface p-6">
        {step===0&&<fieldset className="space-y-3"><legend className="mb-1 font-display text-2xl">Select family type</legend><p className="text-sm text-muted">Choose the family type that best describes your savings group. This is a display category, not a legal identity.</p>
          {FAMILY_TYPES.map(t=><label key={t.value} className={`flex cursor-pointer gap-4 border p-5 transition-colors ${type===t.value?'border-brand bg-brand-soft/40':'border-line hover:border-brand/60'}`}><input type="radio" name="familyType" className="mt-1.5 accent-[var(--brand)]" checked={type===t.value} onChange={()=>setType(t.value)}/><span><span className="block font-medium">{t.title}</span><span className="text-sm text-muted">{t.description}</span></span></label>)}</fieldset>}
        {step===1&&<label className="block space-y-2"><span className="font-display text-2xl">Name your family group</span><p className="text-sm text-muted">Shown to your family members, for example "Sharma Family Gold Savings". It is for display only.</p><Input autoFocus required minLength={3} maxLength={160} value={name} onChange={e=>setName(e.target.value)} placeholder="Your family name"/></label>}
        {step===2&&<div className="space-y-4"><h2 className="font-display text-2xl">Choose a family plan</h2>
          <div className="space-y-3">{plans.data.map(p=><label key={p.id} className={`flex cursor-pointer gap-4 border p-5 ${planId===p.id?'border-brand bg-brand-soft/40':'border-line hover:border-brand/60'}`}><input type="radio" name="plan" className="mt-1.5" checked={planId===p.id} onChange={()=>{setPlanId(p.id);setAccept(false);setBranch('');}}/><span><span className="block font-medium">{p.name}</span><span className="text-sm text-muted">{p.durationMonths} months · {p.minMembers}–{p.maxMembers} members · contribute {inr(p.minimumAmount)}–{inr(p.maximumAmount)} at a time</span></span></label>)}</div>
          {plan&&<label className="block space-y-2"><span>Showroom</span><select required className={fieldClass} value={branch} onChange={e=>setBranch(e.target.value)}><option value="">Choose a showroom</option>{showrooms.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}</div>}
        {step===3&&plan&&<div className="space-y-3"><h2 className="font-display text-2xl">Review your plan</h2>
          <dl className="grid gap-2 text-sm">{([['Family',`${name.trim()} · ${familyTypeLabel(type)}`],['Plan',plan.name],['Duration',`${plan.durationMonths} months`],['Members',`${plan.minMembers} to ${plan.maxMembers}; contributions open once ${plan.minMembers} members have joined`],['Contributions',`${inr(plan.minimumAmount)} to ${inr(plan.maximumAmount)} each time, whenever you choose`],['Savings held as',plan.accountingMode==='MONEY_SAVINGS'?'Money':`Gold (${plan.purity}) at the rate quoted for each payment`],['Redemption consent',plan.redemptionMode.replaceAll('_',' ').toLowerCase()],['Showroom',showrooms.find(b=>b.id===branch)?.name??'']] as [string,string][]).map(([k,v])=><div key={k} className="flex justify-between gap-4 border-b border-line/60 pb-2"><dt className="text-muted">{k}</dt><dd className="text-right">{v}</dd></div>)}</dl>
          <p className="whitespace-pre-wrap border border-line bg-surface-2 p-4 text-sm text-muted">{plan.terms}</p>
          <p className="text-sm"><Link className="text-brand-ink underline" to="/profile/policies/family-terms" target="_blank">Read the general family scheme terms</Link></p><label className="flex gap-3 text-sm"><input type="checkbox" required checked={accept} onChange={e=>setAccept(e.target.checked)}/>I have reviewed and accept these plan terms.</label></div>}
        {mutation.error&&<p role="alert" className="text-danger">{errorMessage(mutation.error)}</p>}
        <div className="flex gap-3">{step>0&&<Button type="button" variant="outline" onClick={()=>setStep(step-1)}>Back</Button>}<Button className="flex-1" loading={mutation.isPending} disabled={!canNext}>{step<3?'Continue':'Create family'}</Button></div>
      </form>
    </div>}
  </div>;
}
export function FamilyInvitationPage(){
  const [params]=useSearchParams();const token=params.get('token')??'';const m=useFamilyMutation<{name?:string;code?:string;terms?:string;groupId?:string;rejected?:boolean}>();const navigate=useNavigate();const [preview,setPreview]=useState<{name?:string;code?:string;terms?:string}|null>(null);const [rejected,setRejected]=useState(false);
  async function act(action:string){try{const result=await m.mutateAsync({url:'/family/invitation',data:{token,action}});if(result.groupId)navigate(`/family/${result.groupId}`);else if(action==='REJECT')setRejected(true);else setPreview(result);}catch{/* rendered below */}}
  return <div className="mx-auto max-w-xl"><PageHeader title="An invitation to save together" description="Join your family's shared gold savings journey."/>{rejected?<p>Invitation declined.</p>:<div className="space-y-5 border border-line bg-surface p-6">{!preview?<Button loading={m.isPending} onClick={()=>void act('PREVIEW')}>View invitation</Button>:<><h2 className="font-display text-3xl">{preview.name}</h2><p className="eyebrow">{preview.code}</p><p className="whitespace-pre-wrap text-sm">{preview.terms}</p><p className="text-sm text-muted">By accepting, you agree to the group terms. Contributions become part of the shared family savings.</p><div className="flex gap-3"><Button loading={m.isPending} onClick={()=>void act('ACCEPT')}>Accept invitation</Button><Button variant="outline" disabled={m.isPending} onClick={()=>void act('REJECT')}>Decline</Button></div></>}{m.error&&<p role="alert" className="text-danger">{errorMessage(m.error)}</p>}</div>}</div>;
}

export function FamilyRewardsPage(){
  const [page,setPage]=useState(1);const q=useFamilyQuery<Page<Reward&{group:{id:string;name:string}}>>(`/family/rewards?page=${page}`);
  return <div><PageHeader back="/family" title="Family rewards" description="The gifts and benefits you have earned together."/>{q.isPending?<CardSkeleton/>:q.isError?<ErrorState error={q.error} onRetry={()=>q.refetch()}/>:<>{!q.data.items.length?<EmptyState title="Your rewards are yet to bloom" description="Your family rewards will appear here when you earn them."/>:<div className="grid gap-5 md:grid-cols-2">{q.data.items.map(r=><Link key={r.id} to={`/family/${r.group.id}`} className="space-y-3 border border-line bg-surface p-6"><p className="eyebrow">{r.status}</p><h2 className="font-display text-3xl">{r.giftSnapshot.name}</h2><p>{r.group.name}</p><p className="text-sm text-muted">{r.reason}</p></Link>)}</div>}<div className="mt-5 flex gap-3"><Button variant="outline" disabled={page===1} onClick={()=>setPage(page-1)}>Previous</Button><Button variant="outline" disabled={page>=q.data.meta.totalPages} onClick={()=>setPage(page+1)}>Next</Button></div></>}</div>;
}
