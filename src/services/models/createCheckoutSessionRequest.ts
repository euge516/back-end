import { CreateProductDto } from "../../domain";

export interface CreateCheckoutSessionRequest {
  priceId: string;
  quantity?: number;
  customerEmail?: string;
  successUrl: string;
  cancelUrl: string;
  products: Array<CreateProductDto>;
  metadata?: Record<string, string>;
}