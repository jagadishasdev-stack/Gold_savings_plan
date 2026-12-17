import { z } from 'zod';

export const registerSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, 'Enter your full name')
    .max(160)
    .regex(/^[\p{L}\p{M} .'-]+$/u, 'Name may only contain letters, spaces and . \' -'),
  email: z.union([z.literal(''), z.string().trim().email('Enter a valid email')]),
  pincode: z.union([z.literal(''), z.string().regex(/^[1-9]\d{5}$/, 'Enter a valid 6-digit PIN code')]),
});
export type RegisterValues = z.infer<typeof registerSchema>;

export const profileSchema = registerSchema;
export type ProfileValues = RegisterValues;

export const mobileSchema = z.string().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number');
