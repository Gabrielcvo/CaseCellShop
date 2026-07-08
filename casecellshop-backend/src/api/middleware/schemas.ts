import { z } from 'zod';

export const ProductsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export const CheckoutRequestSchema = z.object({
  items: z
    .array(
      z.object({
        productId: z.string().min(1),
        quantity: z.number().int().positive({ message: 'Deve ser um inteiro maior que zero.' }),
      }),
    )
    .min(1, { message: 'Informe ao menos um item.' }),
});

export const IdempotencyKeySchema = z
  .string({ required_error: 'Header obrigatório.' })
  .uuid({ message: 'Deve ser um UUID válido.' });
