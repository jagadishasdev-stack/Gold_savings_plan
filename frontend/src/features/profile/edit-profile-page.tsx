import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ApiError, errorMessage } from '@/api/errors';
import { FormField } from '@/components/common/form-field';
import { PageHeader } from '@/components/common/page';
import { CardSkeleton, ErrorState } from '@/components/common/states';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { AffixInput, Input } from '@/components/ui/input';
import { profileSchema, type ProfileValues } from '@/schemas/auth.schema';
import { useMe, useUpdateMe } from './api';

export default function EditProfilePage() {
  const me = useMe();
  const update = useUpdateMe();
  const navigate = useNavigate();
  const form = useForm<ProfileValues>({ resolver: zodResolver(profileSchema) });

  useEffect(() => {
    if (me.data) form.reset({ fullName: me.data.fullName, email: me.data.email ?? '', pincode: me.data.pincode ?? '' });
  }, [me.data, form]);

  const submit = form.handleSubmit(async (v) => {
    try {
      await update.mutateAsync({ fullName: v.fullName, email: v.email || null, pincode: v.pincode || null });
      toast.success('Profile updated');
      navigate('/profile');
    } catch (e) {
      if (e instanceof ApiError && e.errors.length) e.errors.forEach((fe) => form.setError(fe.field as keyof ProfileValues, { message: fe.messages[0] }));
      else form.setError('root', { message: errorMessage(e) });
    }
  });

  const { errors, isDirty } = form.formState;
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader back="/profile" title="Edit profile" />
      {me.isPending ? (
        <CardSkeleton />
      ) : me.isError ? (
        <ErrorState error={me.error} onRetry={() => me.refetch()} />
      ) : (
        <Card className="p-6 sm:p-8">
          <form onSubmit={submit} className="space-y-5" noValidate>
            <FormField label="Full name" required error={errors.fullName?.message}>
              <Input autoComplete="name" {...form.register('fullName')} />
            </FormField>
            <FormField label="Mobile number" hint="Your mobile number is your login and cannot be changed here. Please contact the store.">
              <AffixInput prefix="+91" value={me.data.mobile} disabled readOnly />
            </FormField>
            <FormField label="Email" optional error={errors.email?.message}>
              <Input type="email" autoComplete="email" {...form.register('email')} />
            </FormField>
            <FormField label="PIN code" optional error={errors.pincode?.message}>
              <Input inputMode="numeric" maxLength={6} autoComplete="postal-code" {...form.register('pincode')} />
            </FormField>
            {errors.root && (
              <p role="alert" className="rounded-lg bg-danger-soft px-4 py-3 text-sm text-danger">
                {errors.root.message}
              </p>
            )}
            <div className="flex gap-3 pt-2">
              <Button type="submit" size="lg" loading={update.isPending} disabled={!isDirty}>
                Save changes
              </Button>
              <Button type="button" variant="outline" size="lg" onClick={() => navigate('/profile')}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
