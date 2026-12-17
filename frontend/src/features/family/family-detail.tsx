import { FamilyHistory } from './family-history';
import { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Gift, Share2, Sparkles, X } from 'lucide-react';
import QRCode from 'qrcode';
import { PageHeader } from '@/components/common/page';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/common/states';
import { ConfirmationDialog } from '@/components/common/confirm-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { errorMessage } from '@/api/errors';
import { useCan } from '@/routes/guards';
import { useAppConfig } from '@/features/app-config/api';
import { Family, familyTypeLabel, useFamilyMutation, useFamilyQuery, inr, day } from './api';
import { FamilyPayment } from './family-payment';

const MILESTONE_SEEN = (id: string) => `family-milestone-seen:${id}`;

export default function FamilyDetail({admin=false}:{admin?:boolean}){
  const {id}=useParams();const created=(useLocation().state as {created?:boolean}|null)?.created===true;const base=admin?'/admin/family':'/family';const q=useFamilyQuery<Family>(`${base}/${id}`,admin);const m=useFamilyMutation(admin);const can=useCan();const config=useAppConfig();const [tab,setTab]=useState('Overview');const [note,setNote]=useState('');const [reference,setReference]=useState('');const [leaving,setLeaving]=useState<{id:string;self:boolean}|null>(null);
  async function act(url:string,data?:unknown){try{await m.mutateAsync({url,data});return true;}catch{return false;/* rendered below */}}
  if(q.isPending)return <CardSkeleton/>;if(q.isError)return <ErrorState error={q.error} onRetry={()=>q.refetch()}/>;
  const g=q.data;const active=admin||g.membership?.status==='ACTIVE';const owner=g.membership?.role==='OWNER';const inviter=owner||g.membership?.role==='MANAGER';const gold=g.rulesSnapshot.accountingMode==='GOLD_WEIGHT_ACCUMULATION';
  const contributing=!admin&&active&&g.status==='ACTIVE'&&new Date(g.maturityDate)>new Date();
  const tabs=[...(admin&&can('payments.read')?['Payments']:[]),'Overview','Members','Contributions','Ledger',...((admin||config.data?.features.rewards!==false)?['Rewards']:[]),'Redemption',...(admin?['Notifications']:[]),...(admin&&can('audit_logs.read')?['Audit']:[])];
  const activeMembers=g.members.filter(x=>x.status==='ACTIVE');

  return <div className="space-y-6"><PageHeader back={base} eyebrow={g.code} title={g.name} description={`${familyTypeLabel(g.familyType)} · ${g.status.toLowerCase()} · Matures ${day(g.maturityDate)}`}/>
    {!admin&&active&&<MilestoneCelebration family={g}/>}
    {created&&owner&&activeMembers.length<g.rulesSnapshot.minMembers&&<div role="status" className="flex flex-col gap-3 border border-brand/40 bg-brand-soft/40 p-5 sm:flex-row sm:items-center sm:justify-between"><div><p className="eyebrow">Family group created</p><p className="mt-1">Your family ID is <span className="font-mono">{g.code}</span>. Invite at least {g.rulesSnapshot.minMembers-activeMembers.length} more member{g.rulesSnapshot.minMembers-activeMembers.length>1?'s':''} to start contributing.</p></div><Button onClick={()=>setTab('Members')}><Share2/> Invite members</Button></div>}
    {!active&&<p className="border border-line p-4">You have left this family. Your contribution history is preserved below.</p>}
    {g.status==='COMPLETED'&&active&&<div className="border border-brand/30 bg-brand-soft/40 p-5"><p className="eyebrow">Family savings completed</p><p className="mt-2 font-display text-2xl">{inr(g.totals?._sum.amount)} saved together across {g.totals?._count??0} contributions</p><p className="mt-1 text-sm text-muted">Review your rewards and redemption options below.</p></div>}
    {active&&<div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      <Metric label="Total family savings" value={inr(g.balance)}/>
      {gold?<Metric label={`Gold accumulated (${g.rulesSnapshot.purity})`} value={`${g.goldBalance} g`}/>:<Metric label="Contributions" value={String(g.totals?._count??0)}/>}
      <Metric label="Active members" value={`${activeMembers.length} of ${g.rulesSnapshot.maxMembers}`}/>
      <Metric label="Last contribution" value={g.contributions[0]?day(g.contributions[0].createdAt):'—'}/>
    </div>}
    {!admin&&active&&<div className="flex flex-wrap gap-3">
      {contributing&&<Button variant="gold" onClick={()=>{setTab('Overview');setTimeout(()=>document.getElementById('contribute')?.scrollIntoView({behavior:'smooth'}),0);}}>Contribute now</Button>}
      <Button variant="outline" onClick={()=>setTab('Ledger')}>View family ledger</Button>
      <Button variant="outline" onClick={()=>setTab('Members')}>{owner?'Manage family':'Family members'}</Button>
      {inviter&&g.status==='ACTIVE'&&<Button variant="ghost" onClick={()=>setTab('Members')}><Share2/> Invite member</Button>}
    </div>}
    <nav aria-label="Family sections" className="flex gap-2 overflow-x-auto border-b border-line pb-3">{tabs.map(t=><Button key={t} size="sm" variant={tab===t?'primary':'ghost'} onClick={()=>setTab(t)}>{t}</Button>)}</nav>
    {m.error&&<p role="alert" className="text-danger">{errorMessage(m.error)}</p>}
    {tab==='Payments'&&admin&&<FamilyCaptures id={g.id}/>}
    {tab==='Overview'&&<div className="space-y-5">
      {admin&&<AdminSummary family={g}/>}
      {admin&&can('family.configure')&&['ACTIVE','PAUSED'].includes(g.status)&&<section className="space-y-3 border border-line p-5"><h2 className="font-display text-2xl">Group status</h2><Input aria-label="Status change reason" placeholder="Reason for changing status" value={note} onChange={e=>setNote(e.target.value)}/><div className="flex gap-3">{(g.status==='ACTIVE'?['PAUSED','CANCELLED']:['ACTIVE','CANCELLED','EXPIRED']).map(status=><Button key={status} variant="outline" disabled={m.isPending||note.length<5} onClick={()=>void act(`${base}/${id}/status`,{status,reason:note})}>{status.toLowerCase()}</Button>)}</div></section>}
      {active&&g.nextMilestone&&<MilestoneCard family={g}/>}
      {contributing&&<FamilyPayment family={g}/>}
      {active&&<div className="grid gap-5 lg:grid-cols-2">
        <section className="border border-line p-6"><div className="flex items-baseline justify-between"><h2 className="font-display text-2xl">Recent contributions</h2><Button variant="link" onClick={()=>setTab('Contributions')}>View all</Button></div>
          {!g.contributions.length?<p className="mt-4 text-sm text-muted">Your family's first contribution starts your shared gold journey.</p>:<ul className="mt-3 divide-y divide-line">{g.contributions.slice(0,5).map(c=><li key={c.id} className="flex items-center justify-between py-3 text-sm"><span><span className="font-medium">{c.member?.customer.fullName}</span><span className="block text-xs text-muted">{day(c.createdAt)}</span></span><span className="tabular">{inr(c.amount)}{c.goldWeight&&<span className="block text-right text-xs text-muted">{c.goldWeight} g</span>}</span></li>)}</ul>}
        </section>
        <section className="border border-line p-6"><div className="flex items-baseline justify-between"><h2 className="font-display text-2xl">Family members</h2><Button variant="link" onClick={()=>setTab('Members')}>{owner?'Manage':'View all'}</Button></div>
          <ul className="mt-3 divide-y divide-line">{activeMembers.map(x=><li key={x.id} className="flex items-center justify-between py-3 text-sm"><span className="font-medium">{x.customer.fullName}</span><span className="text-xs uppercase tracking-wider text-muted">{x.role.toLowerCase()}</span></li>)}</ul>
        </section>
      </div>}
      <section className="border border-line p-6"><h2 className="font-display text-2xl">{admin?'Agreed plan':'Your agreed plan'}</h2><p className="my-3">{g.rulesSnapshot.name}{g.schemeName?` · ${g.schemeName}`:''}</p><p className="whitespace-pre-wrap text-sm text-muted">{g.rulesSnapshot.terms}</p></section></div>}
    {tab==='Members'&&<div className="space-y-5">{g.members.map(member=><div key={member.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-4"><div><p className="font-medium">{member.customer.fullName}</p><p className="text-sm text-muted">{member.role.toLowerCase()} · {member.status.toLowerCase()} · Joined {day(member.joinedAt)}</p></div><div className="flex flex-wrap gap-2">{!admin&&active&&owner&&member.role!=='OWNER'&&member.status==='ACTIVE'&&<Button variant="ghost" disabled={m.isPending} onClick={()=>void m.mutateAsync({url:`/family/${id}/members/${member.id}/role`,data:{role:member.role==='MANAGER'?'MEMBER':'MANAGER'}}).catch(()=>{/* shown above */})}>{member.role==='MANAGER'?'Make member':'Make manager'}</Button>}{!admin&&active&&member.role!=='OWNER'&&member.status==='ACTIVE'&&(owner||member.id===g.membership?.id)&&<Button variant="outline" disabled={m.isPending} onClick={()=>setLeaving({id:member.id,self:member.id===g.membership?.id})}>{member.id===g.membership?.id?'Leave family':'Remove member'}</Button>}</div></div>)}{!admin&&inviter&&active&&<FamilyInvites id={g.id} owner={owner}/>}
      <ConfirmationDialog open={!!leaving} onOpenChange={o=>!o&&setLeaving(null)} tone="danger" title={leaving?.self?'Leave this family?':'Remove this member?'} description="Previous contributions remain part of the family's savings history and cannot be withdrawn individually." confirmLabel={leaving?.self?'Leave family':'Remove member'} loading={m.isPending} onConfirm={()=>{if(leaving)void act(`/family/${id}/members/${leaving.id}/remove`).then(()=>setLeaving(null));}}/>
    </div>}
    {tab==='Contributions'&&<FamilyHistory key="contributions" family={g} kind="contributions" admin={admin}/>}
    {tab==='Ledger'&&<FamilyHistory key="ledger" family={g} kind="ledger" admin={admin}/>}
    {tab==='Rewards'&&<div className="space-y-4">{!g.rewards.length&&<EmptyState icon={Gift} title="Good things grow together" description="Your family rewards will appear here when you earn them."/>}{g.rewards.map(r=><section key={r.id} className="space-y-3 border border-line p-5"><p className="eyebrow">{r.status.replaceAll('_',' ')}</p><h2 className="font-display text-2xl">{r.giftSnapshot.name}</h2><p>{r.reason} · {day(r.earnedAt)}</p><p className="text-sm text-muted">{r.giftSnapshot.terms}</p>{r.fulfillments.map((f,i)=><p key={i} className="text-sm">{day(f.createdAt)} · {f.status} · {f.notes}</p>)}{admin&&can('family.fulfill')&&<RewardActions base={base} groupId={g.id} status={r.status} rewardId={r.id} pending={m.isPending} onAct={act} note={note} setNote={setNote} reference={reference} setReference={setReference}/>}</section>)}</div>}
    {tab==='Redemption'&&<div className="space-y-4"><p>Authorization: {g.rulesSnapshot.redemptionMode.replaceAll('_',' ').toLowerCase()}. Your showroom records approval and fulfillment.</p>{!admin&&owner&&active&&new Date(g.maturityDate)<=new Date()&&Number(g.balance)>0&&!g.redemptions.some(r=>['REQUESTED','APPROVED','COMPLETED'].includes(r.status))&&<Button loading={m.isPending} onClick={()=>void act(`${base}/${id}/redemptions`)}>Request family redemption</Button>}{!g.redemptions.length&&<EmptyState title="No redemption requests" description="Your family can request redemption when the plan matures."/>}{g.redemptions.map(r=><section key={r.id} className="space-y-3 border border-line p-5"><h2>{inr(r.amount)} · {r.status}</h2><p>{r.approvalCustomerIds.length} of {r.requiredApprovals} required approvals received</p>{!admin&&active&&r.status==='REQUESTED'&&<Button loading={m.isPending} onClick={()=>void act(`${base}/${id}/redemptions/${r.id}/consent`)}>Give my consent</Button>}{admin&&can('family.redeem')&&['REQUESTED','APPROVED'].includes(r.status)&&<div className="space-y-2"><Input aria-label="Redemption notes" placeholder="Review notes" value={note} onChange={e=>setNote(e.target.value)}/><Input aria-label="Invoice reference" placeholder="Showroom invoice reference" value={reference} onChange={e=>setReference(e.target.value)}/>{(r.status==='REQUESTED'?['APPROVED','REJECTED']:['COMPLETED']).map(status=><Button key={status} disabled={m.isPending||note.length<5} onClick={()=>void act(`${base}/${id}/redemptions/${r.id}`,{status,notes:note,reference:reference||undefined})}>{status.toLowerCase()}</Button>)}</div>}</section>)}</div>}
    {tab==='Notifications'&&admin&&<FamilyTrail id={g.id} kind="notifications"/>}
    {tab==='Audit'&&admin&&<FamilyTrail id={g.id} kind="audit"/>}
  </div>;
}

export function Metric({label,value}:{label:string;value:string}){return <div className="border border-line bg-surface p-4 sm:p-5"><p className="text-xs text-muted sm:text-sm">{label}</p><p className="mt-2 font-display text-2xl sm:text-3xl">{value}</p></div>;}

function MilestoneCard({family:g}:{family:Family}){
  const saved=Number(g.totals?._sum.amount??0),target=Number(g.nextMilestone);const pct=Math.min(100,Math.floor(saved/target*100));
  return <section className="border border-line bg-surface p-6">
    <div className="flex flex-wrap items-baseline justify-between gap-2"><p className="eyebrow">Family milestone</p><p className="text-sm text-muted tabular">{pct}%</p></div>
    <p className="my-3 font-display text-3xl tabular">{inr(saved)} <span className="text-muted">/ {inr(target)}</span></p>
    <div role="progressbar" aria-label="Family milestone progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} className="h-1.5 overflow-hidden rounded-full bg-surface-2"><motion.div className="h-full bg-brand" initial={{width:0}} animate={{width:`${pct}%`}} transition={{duration:0.8,ease:'easeOut'}}/></div>
    <p className="mt-3 text-sm text-muted">Next milestone: {inr(target)}{g.nextMilestoneReward&&<> · Reward: <span className="text-ink">{g.nextMilestoneReward}</span></>}</p>
  </section>;
}

/** Shown once per newly reached milestone on this device. */
function MilestoneCelebration({family:g}:{family:Family}){
  const latest=g.reachedMilestones?.length?g.reachedMilestones[g.reachedMilestones.length-1]:null;const [open,setOpen]=useState(false);
  useEffect(()=>{if(!latest)return;try{const seen=Number(localStorage.getItem(MILESTONE_SEEN(g.id))??0);if(Number(latest)>seen)setOpen(true);}catch{/* storage unavailable: skip the celebration */}},[g.id,latest]);
  function close(){setOpen(false);try{if(latest)localStorage.setItem(MILESTONE_SEEN(g.id),latest);}catch{/* ignore */}}
  const earned=g.rewards.find(r=>r.status!=='CANCELLED'&&r.reason&&Date.now()-new Date(r.earnedAt).getTime()<30*86400000);
  return <AnimatePresence>{open&&latest&&<motion.div role="dialog" aria-modal="true" aria-labelledby="milestone-title" className="fixed inset-0 z-50 grid place-items-center bg-night/60 p-4" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} onClick={close}>
    <motion.div className="relative w-full max-w-md border border-brand/40 bg-surface p-8 text-center shadow-soft" initial={{scale:0.94,y:12}} animate={{scale:1,y:0}} exit={{scale:0.96,opacity:0}} transition={{type:'spring',stiffness:220,damping:24}} onClick={e=>e.stopPropagation()}>
      <button aria-label="Close" className="absolute right-3 top-3 rounded-full p-2 text-muted hover:bg-surface-2" onClick={close}><X className="size-4"/></button>
      <motion.div initial={{rotate:-20,opacity:0}} animate={{rotate:0,opacity:1}} transition={{delay:0.15}}><Sparkles className="mx-auto size-10 text-brand"/></motion.div>
      <p className="eyebrow mt-5">Congratulations</p>
      <h2 id="milestone-title" className="mt-2 font-display text-3xl leading-tight">Your family has reached {inr(latest)} in gold savings.</h2>
      {earned&&<p className="mt-4 text-sm">Your reward has been unlocked: <span className="font-semibold">{earned.giftSnapshot.name}</span></p>}
      <Button className="mt-7" variant="gold" onClick={close}>Continue</Button>
    </motion.div>
  </motion.div>}</AnimatePresence>;
}

function AdminSummary({family:g}:{family:Family}){
  const owner=g.members.find(x=>x.role==='OWNER');const pendingRewards=g.rewards.filter(r=>['EARNED','PENDING','APPROVED','PREPARED'].includes(r.status)).length;const redemption=g.redemptions[0];
  const rows:[string,string][]=[['Owner',owner?.customer.fullName??'—'],['Family type',familyTypeLabel(g.familyType)],['Plan / scheme',`${g.rulesSnapshot.name}${g.schemeName?` · ${g.schemeName}`:''}`],['Total saved',inr(g.totals?._sum.amount)],['Total contributions',String(g.totals?._count??0)],['Last contribution',g.contributions[0]?day(g.contributions[0].createdAt):'—'],['Maturity date',day(g.maturityDate)],['Rewards earned',String(g.rewards.length)],['Rewards pending',String(pendingRewards)],['Redemption',redemption?`${redemption.status.toLowerCase()} · ${inr(redemption.amount)}`:'None']];
  return <dl className="grid gap-x-8 gap-y-3 border border-line p-5 text-sm sm:grid-cols-2">{rows.map(([k,v])=><div key={k} className="flex justify-between gap-4 border-b border-line/60 pb-2"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>)}</dl>;
}

function RewardActions({base,groupId,rewardId,status,pending,onAct,note,setNote,reference,setReference}:{base:string;groupId:string;rewardId:string;status:string;pending:boolean;onAct:(url:string,data?:unknown)=>Promise<boolean>;note:string;setNote:(v:string)=>void;reference:string;setReference:(v:string)=>void}){
  const next=({EARNED:['PENDING','APPROVED','CANCELLED','EXPIRED'],PENDING:['APPROVED','CANCELLED','EXPIRED'],APPROVED:['PREPARED','CANCELLED'],PREPARED:['DELIVERED','CANCELLED'],DELIVERED:['FULFILLED']} as Record<string,string[]>)[status]??[];
  if(!next.length)return null;
  return <div className="space-y-2"><Input aria-label="Fulfillment notes" placeholder="Reason / fulfillment notes" value={note} onChange={e=>setNote(e.target.value)}/><Input aria-label="Fulfillment reference" placeholder="Delivery or collection reference" value={reference} onChange={e=>setReference(e.target.value)}/><div className="flex flex-wrap gap-2">{next.map(s=><Button key={s} size="sm" variant={s==='CANCELLED'||s==='EXPIRED'?'outline':'primary'} disabled={pending||note.length<5||(['DELIVERED','FULFILLED'].includes(s)&&!reference.trim())} onClick={()=>void onAct(`${base}/${groupId}/rewards/${rewardId}`,{status:s,notes:note,reference:reference||undefined})}>{s==='DELIVERED'?'delivered / collected':s.toLowerCase()}</Button>)}</div></div>;
}

function FamilyTrail({id,kind}:{id:string;kind:'audit'|'notifications'}){
  type Entry={id:string;createdAt:string;action?:string;actorName?:string|null;actorType?:string;title?:string;body?:string;readAt?:string|null;customer?:{fullName:string}};
  const q=useFamilyQuery<Entry[]>(`/admin/family/${id}/${kind}`,true);
  if(q.isPending)return <CardSkeleton/>;if(q.isError)return <ErrorState error={q.error} onRetry={()=>q.refetch()}/>;
  if(!q.data.length)return <EmptyState title={kind==='audit'?'No audit entries':'No notifications sent'}/>;
  return <div className="overflow-auto"><table className="w-full text-left text-sm"><thead><tr>{(kind==='audit'?['When','Action','By']:['When','Recipient','Message','Read']).map(x=><th key={x} className="p-3">{x}</th>)}</tr></thead><tbody>{q.data.map(e=><tr key={e.id} className="border-t border-line align-top">
    <td className="whitespace-nowrap p-3">{new Date(e.createdAt).toLocaleString('en-IN',{dateStyle:'medium',timeStyle:'short'})}</td>
    {kind==='audit'?<><td className="p-3 font-mono text-xs">{e.action}</td><td className="p-3">{e.actorName??e.actorType?.toLowerCase()}</td></>:<><td className="p-3">{e.customer?.fullName}</td><td className="p-3"><p className="font-medium">{e.title}</p><p className="text-muted">{e.body}</p></td><td className="p-3">{e.readAt?'Yes':'No'}</td></>}
  </tr>)}</tbody></table></div>;
}

function FamilyInvites({id,owner}:{id:string;owner:boolean}){
  const m=useFamilyMutation<{token:string;id:string}>();const q=useFamilyQuery<{id:string;status:string;expiresAt:string}[]>(`/family/${id}/invitations`);const [mobile,setMobile]=useState('');const [link,setLink]=useState('');const [qr,setQr]=useState('');const [error,setError]=useState('');const [name,setName]=useState('');const [sent,setSent]=useState('');
  async function invite(e:React.FormEvent){e.preventDefault();setError('');setSent('');try{const r=await m.mutateAsync({url:`/family/${id}/invitations`,data:mobile?{mobile}:{}});const url=`${window.location.origin}/family/invitation?token=${encodeURIComponent(r.token)}`;setLink(url);setQr(await QRCode.toDataURL(url,{width:256,margin:2}));if(mobile)setSent(mobile);setMobile('');}catch(e){setError(errorMessage(e));}}
  async function share(){if(!link)return;try{if(navigator.share)await navigator.share({title:'Join our Family Gold Savings Group',text:'Join our Family Gold Savings Group',url:link});else{await navigator.clipboard.writeText(link);setError('');}}catch{/* user cancelled share */}}
  return <section className="space-y-4 border border-line p-6"><h2 className="font-display text-2xl">Invite your family</h2><p className="text-sm text-muted">Each invitation can be accepted once and expires in 72 hours. With a mobile number, only that customer can accept, and they also see it in their Family Gold page after signing in with OTP.</p><form onSubmit={invite} className="flex flex-wrap gap-3"><Input className="flex-1" aria-label="Invitee mobile number" value={mobile} onChange={e=>setMobile(e.target.value)} placeholder="Mobile number (optional)" inputMode="numeric" pattern="[6-9][0-9]{9}"/><Button loading={m.isPending}>Create invitation</Button></form>
    {sent&&<p role="status" className="text-sm">Invitation sent to {sent}. They can accept it from Family Gold after signing in.</p>}
    {link&&<div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-center">{qr&&<img src={qr} alt="QR code for the secure family invitation" className="size-48 border border-line"/>}<div className="space-y-3"><Input aria-label="Secure invitation link" readOnly value={link} onFocus={e=>e.currentTarget.select()}/><div className="flex flex-wrap gap-2"><Button variant="outline" onClick={()=>void share()}><Share2/> Share invitation</Button><Button variant="outline" onClick={()=>void navigator.clipboard.writeText(link).catch(()=>setError('Select and copy the invitation link above.'))}>Copy link</Button>{qr&&<Button asChild variant="ghost"><a href={qr} download="family-invitation-qr.png">Download QR</a></Button>}</div><p className="text-xs text-muted">The QR code holds only a single-use invitation token, never financial details.</p></div></div>}
    {error&&<p role="alert" className="text-danger">{error}</p>}{q.isError&&<ErrorState error={q.error} onRetry={()=>q.refetch()}/>}{q.data?.filter(i=>i.status==='INVITED').map(i=><div key={i.id} className="flex items-center justify-between gap-3 text-sm"><span>Open invitation · expires {day(i.expiresAt)}</span><Button size="sm" variant="outline" onClick={()=>void m.mutateAsync({url:`/family/${id}/invitations/${i.id}/revoke`}).then(()=>{setLink('');setQr('');}).catch(e=>setError(errorMessage(e)))}>Revoke</Button></div>)}
    {owner&&<form className="flex gap-3 border-t border-line pt-4" onSubmit={e=>{e.preventDefault();void m.mutateAsync({url:`/family/${id}`,method:'PATCH',data:{name}}).then(()=>setName('')).catch(e=>setError(errorMessage(e)));}}><Input required minLength={3} maxLength={160} aria-label="New family name" placeholder="New family display name" value={name} onChange={e=>setName(e.target.value)}/><Button variant="outline" loading={m.isPending}>Rename</Button></form>}
  </section>;
}

function FamilyCaptures({id}:{id:string}){
  const q=useFamilyQuery<{id:string;providerPaymentId:string;amount:string;currency:string;applied:boolean;requiresAttention:boolean;refund:{status:string}|null}[]>(`/admin/family/${id}/captures`,true);const m=useFamilyMutation(true);const can=useCan();const [reason,setReason]=useState('');const [target,setTarget]=useState<string|null>(null);
  return <section className="space-y-4"><h2 className="font-display text-2xl">Verified captures & refunds</h2><Input aria-label="Refund reason" placeholder="Reason for refund (at least 5 characters)" value={reason} onChange={e=>setReason(e.target.value)}/>{m.error&&<p role="alert" className="text-danger">{errorMessage(m.error)}</p>}{q.isPending?<CardSkeleton/>:q.isError?<ErrorState error={q.error} onRetry={()=>q.refetch()}/>:!q.data.length?<EmptyState title="No captured payments yet"/>:q.data.map(c=><div key={c.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-4"><div><p>{inr(c.amount)} · {c.currency} · {c.applied?'Credited':'Needs review'}</p><p className="font-mono text-xs text-muted">{c.providerPaymentId}</p>{c.refund&&<p className="text-sm">Refund: {c.refund.status}</p>}</div>{!c.refund&&can('payments.refund')&&<Button variant="outline" disabled={m.isPending||reason.length<5} onClick={()=>setTarget(c.id)}>Refund</Button>}</div>)}
    <ConfirmationDialog open={!!target} onOpenChange={o=>!o&&setTarget(null)} tone="danger" title="Refund this captured payment?" description="The refund is sent through the payment gateway. A credited contribution is reversed in the family ledger with a refund entry; history is never deleted." confirmLabel="Refund" loading={m.isPending} onConfirm={()=>{if(target)void m.mutateAsync({url:`/admin/family/${id}/captures/${target}/refund`,data:{reason}}).then(()=>setTarget(null)).catch(()=>setTarget(null));}}/>
  </section>;
}
