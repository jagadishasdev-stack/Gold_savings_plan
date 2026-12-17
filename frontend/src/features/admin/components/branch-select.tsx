import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useBranding } from '@/hooks/use-branding';
import { useSession } from '@/store/session.store';

/** Branch filter; hidden for branch-scoped staff (the API scopes them anyway). */
export function BranchFilter({ value, onChange, all = true }: { value?: string; onChange: (v: string) => void; all?: boolean }) {
  const { branches } = useBranding();
  const scoped = useSession((s) => !!s.staff.profile?.branchId);
  if (scoped) return null;
  return (
    <Select value={value || 'ALL'} onValueChange={onChange}>
      <SelectTrigger size="sm" className="sm:w-48" aria-label="Branch">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {all && <SelectItem value="ALL">All branches</SelectItem>}
        {branches.map((b) => (
          <SelectItem key={b.id} value={b.id}>
            {b.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function SimpleSelect({ value, onChange, options, label, className = 'sm:w-44' }: { value: string; onChange: (v: string) => void; options: [string, string][]; label: string; className?: string }) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger size="sm" className={className} aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map(([v, l]) => (
          <SelectItem key={v} value={v}>
            {l}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
