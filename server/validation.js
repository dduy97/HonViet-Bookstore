import { bookNumbers, numberError, validPublicationYear } from './book-fields.ts';
import { z } from 'zod';
import { normalizePhone, validPhone, phoneMessage } from './phone.ts';

const normalizedPhone = z.string().max(32, phoneMessage).transform(normalizePhone);
export const phoneSchema = normalizedPhone.refine(validPhone, phoneMessage);
export const optionalPhoneSchema = normalizedPhone.refine(
  (value) => !value || validPhone(value),
  phoneMessage,
);

const string = (min, max) => z.string().trim().min(min).max(max);
const passwordBytes = (value) => Buffer.byteLength(value, 'utf8') <= 72;
export const loginSchema = z.object({
  email: z
    .email()
    .max(254)
    .transform((v) => v.toLowerCase()),
  password: z.string().min(1).max(128).refine(passwordBytes, 'Mật khẩu tối đa 72 byte UTF-8.'),
  remember: z.boolean().optional(),
  adminOnly: z.boolean().optional(),
  readerOnly: z.boolean().optional(),
});
export const registerSchema = loginSchema.extend({
  name: string(2, 80),
  password: z.string().min(8).max(128).refine(passwordBytes, 'Mật khẩu tối đa 72 byte UTF-8.'),
});
export const couponCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .max(32)
  .regex(/^[A-Z0-9_-]*$/);
export const cancellationReason = string(3, 500);
export const orderStatusSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('cancelled'), reason: cancellationReason }),
  z.object({ status: z.enum(['confirmed', 'shipping', 'completed']) }),
]);
export const quoteSchema = z.object({
  couponCode: couponCodeSchema.optional(),
  city: string(0, 80).optional(),
  deliveryMethod: z.enum(['standard', 'express']).optional(),
  items: z
    .array(
      z.object({
        bookId: string(1, 150),
        quantity: z.number().int().min(1).max(20),
        expectedPrice: z.number().int().positive().optional(),
      }),
    )
    .min(1)
    .max(50),
});
export const orderSchema = quoteSchema.omit({ city: true }).extend({
  paymentMethod: z.enum(['cod', 'qr']).default('cod'),
  customer: z.object({
    name: string(2, 80),
    phone: phoneSchema,
    email: z.union([z.email().max(254), z.literal('')]).default(''),
    address: string(10, 300),
    city: string(2, 80),
  }),
  expectedTotal: z.number().int().nonnegative().optional(),
  note: string(0, 500).default(''),
});
const amount = (field) => z.number().int().min(bookNumbers[field].min).max(bookNumbers[field].max);
const measurement = (field) =>
  string(0, 10)
    .superRefine((value, ctx) => {
      const error = value && numberError(field, value);
      if (error) ctx.addIssue({ code: 'custom', message: error });
    })
    .default('');
export const bookSchema = z
  .object({
    title: string(2, 300),
    category: string(2, 80),
    author: string(0, 150).default(''),
    price: amount('price'),
    originalPrice: amount('originalPrice'),
    image: z
      .string()
      .max(2000)
      .refine(
        (v) =>
          /^\/covers\/[a-zA-Z0-9._-]+$/.test(v) ||
          /^\/api\/media\/[0-9a-f-]{36}\.webp$/.test(v) ||
          z.url({ protocol: /^https$/ }).safeParse(v).success,
        'Chọn ảnh trên máy hoặc nhập đường dẫn HTTPS hợp lệ.',
      ),
    description: string(0, 100000).default(''),
    publisher: string(0, 150).default(''),
    supplier: string(0, 150).default(''),
    sku: string(0, 80).default(''),
    translator: string(0, 150).default(''),
    publicationYear: string(0, 7)
      .refine(
        (v) => !v || validPublicationYear(v),
        'Nhập năm xuất bản hợp lệ theo dạng YYYY hoặc MM/YYYY.',
      )
      .default(''),
    pages: measurement('pages'),
    weight: measurement('weight'),
    dimensions: string(0, 80).default(''),
    format: string(0, 80).default(''),
    language: string(0, 80).default(''),
    featured: z.boolean().default(false),
  })
  .refine((v) => v.originalPrice >= v.price, 'Giá bìa phải lớn hơn hoặc bằng giá bán');
export const stockSchema = z.object({
  delta: z
    .number()
    .int()
    .min(-100000)
    .max(100000)
    .refine((v) => v !== 0),
  reason: string(5, 300),
});
export function validate(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success)
    throw Object.assign(
      new Error(result.error.issues.map((v) => `${v.path.join('.')}: ${v.message}`).join('; ')),
      { status: 400 },
    );
  return result.data;
}
