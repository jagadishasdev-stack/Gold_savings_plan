import { useState } from 'react';
import { Clock, Globe, Mail, MapPin, MessageCircle, Phone } from 'lucide-react';
import { toast } from 'sonner';
import { errorMessage } from '@/api/errors';
import { FormField } from '@/components/common/form-field';
import { PageHeader, SectionHeading } from '@/components/common/page';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input, Textarea } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useBranding } from '@/hooks/use-branding';
import { useSupportRequest } from './api';

const tel = (n: string) => `tel:${n.replace(/[^\d+]/g, '')}`;
const wa = (n: string) => `https://wa.me/${n.replace(/\D/g, '')}`;

export default function ContactPage() {
  const b = useBranding();
  const support = useSupportRequest();
  const [form, setForm] = useState({ category: 'PAYMENT', subject: '', message: '' });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await support.mutateAsync(form);
      toast.success('Thank you. Our team will get back to you shortly.');
      setForm({ category: 'PAYMENT', subject: '', message: '' });
    } catch (err) {
      toast.error(errorMessage(err));
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader back="/profile" eyebrow="We're here to help" title="Contact the showroom" />
      <div className="grid gap-3 sm:grid-cols-3">
        {b.supportPhone && (
          <a href={tel(b.supportPhone)} className="rounded-xl border border-line bg-surface p-5 transition-shadow hover:shadow-lift">
            <Phone className="size-5 text-brand-ink" strokeWidth={1.6} />
            <p className="mt-3 font-semibold text-ink">Call us</p>
            <p className="text-sm text-muted">{b.supportPhone}</p>
          </a>
        )}
        {b.whatsappNumber && (
          <a href={wa(b.whatsappNumber)} target="_blank" rel="noopener noreferrer" className="rounded-xl border border-line bg-surface p-5 transition-shadow hover:shadow-lift">
            <MessageCircle className="size-5 text-brand-ink" strokeWidth={1.6} />
            <p className="mt-3 font-semibold text-ink">WhatsApp</p>
            <p className="text-sm text-muted">{b.whatsappNumber}</p>
          </a>
        )}
        {b.supportEmail && (
          <a href={`mailto:${b.supportEmail}`} className="rounded-xl border border-line bg-surface p-5 transition-shadow hover:shadow-lift">
            <Mail className="size-5 text-brand-ink" strokeWidth={1.6} />
            <p className="mt-3 font-semibold text-ink">Email</p>
            <p className="truncate text-sm text-muted">{b.supportEmail}</p>
          </a>
        )}
      </div>
      {b.websiteUrl && (
        <a href={b.websiteUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-ink hover:underline">
          <Globe className="size-4" /> {b.websiteUrl.replace(/^https?:\/\//, '')}
        </a>
      )}

      <section className="mt-10">
        <SectionHeading eyebrow="Visit us" title="Our showrooms" />
        <div className="grid gap-4 sm:grid-cols-2">
          {b.branches.map((br) => (
            <Card key={br.id} className="p-5">
              <p className="font-display text-xl font-semibold text-ink">{br.name}</p>
              <p className="mt-2 flex gap-2 text-sm text-ink-2">
                <MapPin className="mt-0.5 size-4 shrink-0 text-muted" /> {br.address}, {br.city} {br.pincode}
              </p>
              {br.openingHours && (
                <p className="mt-1.5 flex gap-2 text-sm text-ink-2">
                  <Clock className="mt-0.5 size-4 shrink-0 text-muted" /> {br.openingHours}
                </p>
              )}
              {br.phone && (
                <Button asChild variant="outline" size="sm" className="mt-4">
                  <a href={tel(br.phone)}>
                    <Phone /> {br.phone}
                  </a>
                </Button>
              )}
            </Card>
          ))}
        </div>
      </section>

      <section className="mt-10">
        <SectionHeading eyebrow="Write to us" title="Send a message" />
        <Card className="p-6 sm:p-8">
          <form onSubmit={submit} className="grid gap-5 sm:grid-cols-2">
            <FormField label="Topic">
              <Select value={form.category} onValueChange={(v) => setForm((f) => ({ ...f, category: v }))}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[['PAYMENT', 'Payments'], ['SCHEME', 'Schemes'], ['REDEMPTION', 'Redemption'], ['ACCOUNT', 'My account'], ['OTHER', 'Something else']].map(([v, l]) => (
                    <SelectItem key={v} value={v}>
                      {l}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Subject" required>
              <Input value={form.subject} minLength={3} maxLength={200} required onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} />
            </FormField>
            <FormField label="Message" required className="sm:col-span-2">
              <Textarea value={form.message} minLength={10} maxLength={2000} required rows={5} onChange={(e) => setForm((f) => ({ ...f, message: e.target.value }))} />
            </FormField>
            <div className="sm:col-span-2">
              <Button type="submit" size="lg" loading={support.isPending} disabled={form.subject.trim().length < 3 || form.message.trim().length < 10}>
                Send message
              </Button>
            </div>
          </form>
        </Card>
      </section>
    </div>
  );
}
