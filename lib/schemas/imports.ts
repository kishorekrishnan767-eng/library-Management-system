import { z } from "zod";

export const studentImportRowSchema = z.object({
  register_no: z.string().trim().min(1),
  name: z.string().trim().min(1).max(200),
  email: z.email(),
  phone: z.string().optional(),
  programme: z.string().optional(),
  department: z.string().optional(),
  year: z.coerce.number().int().min(1).max(6).optional().or(z.literal("")),
  semester: z.coerce.number().int().min(1).max(12).optional().or(z.literal("")),
  section: z.string().optional(),
  batch: z.string().optional(),
});

export const bookImportRowSchema = z.object({
  title: z.string().trim().min(1).max(500),
  author: z.string().optional(),
  isbn: z.string().optional(),
  category: z.string().optional(),
  publisher: z.string().optional(),
  edition: z.string().optional(),
  year: z.coerce.number().int().min(0).max(2200).optional().or(z.literal("")),
  price: z.coerce.number().min(0).optional().or(z.literal("")),
  shelf_location: z.string().optional(),
  copies: z.coerce.number().int().min(0).max(500),
});

export type StudentImportRow = z.infer<typeof studentImportRowSchema>;
export type BookImportRow = z.infer<typeof bookImportRowSchema>;
