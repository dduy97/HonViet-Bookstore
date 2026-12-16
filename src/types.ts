export interface Book {
  cost?: number | null;
  threshold?: number;
  id: string;
  sku: string;
  slug: string;
  title: string;
  category: string;
  author: string;
  translator: string;
  price: number;
  originalPrice: number;
  stock: number;
  image: string;
  displayImage?: string;
  description: string;
  publisher: string;
  supplier: string;
  publicationYear: string;
  pages: string;
  weight: string;
  dimensions: string;
  format: string;
  language: string;
  rating: number | null;
  reviewCount: number;
  featured: boolean;
  active: boolean;
  sourceUrl: string;
  scrapedAt: string | null;
  updatedAt?: string;
  basePrice?: number;
  sold?: number;
  demoSold?: number;
  flashSale?: {
    demo?: boolean;
    id: string;
    endsAt: string;
    quota: number;
    used: number;
    sold?: number;
    remaining: number;
  } | null;
  extraDetails?: Record<string, string>;
  gallery?: { image: string; source: string }[];
  sourceImage?: string;
}
export interface User {
  adminOwner?: boolean;
  permissions?: string[];
  avatar?: string;
  hasPassword?: boolean;
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'customer';
}
export interface Category {
  name: string;
  defaultName?: string;
  count: number;
  parentName?: string | null;
  totalCount?: number;
}
export interface CartItem {
  book: Book;
  quantity: number;
  selected?: boolean;
}
export interface Customer {
  name: string;
  phone: string;
  email: string;
  address: string;
  city: string;
}
export interface SavedAddress {
  id: string;
  label: string;
  recipient: string;
  phone: string;
  city: string;
  address: string;
}
export interface DeliveryOption {
  id: 'standard' | 'express';
  label: string;
  price: number;
  eta: string;
}
export interface PriceQuote {
  subtotal: number;
  shipping: number;
  discount: number;
  total: number;
  couponCode: string | null;
  delivery: DeliveryOption;
  deliveries: DeliveryOption[];
}
export interface Order {
  expiresAt?: string | null;
  refundedAt?: string | null;
  afterSale?: {
    kind: 'return' | 'exchange';
    state: 'requested' | 'approved' | 'rejected' | 'returned' | 'exchanged';
    reason: string;
    note: string;
    updated_at: string;
  } | null;
  cancellation?: { by: 'customer' | 'store' | 'system'; reason: string; at: string } | null;
  timeline?: {
    type: 'status' | 'payment_reported' | 'payment_received' | 'refund_required' | 'refunded';
    status?: string;
    at: string;
  }[];
  payment?: {
    method: 'cod' | 'qr' | 'free';
    status: 'pending' | 'reported' | 'paid' | 'refund_required' | 'refunded';
    reference?: string;
    bank?: string | null;
    account?: string | null;
    holder?: string | null;
    reportedAt?: string | null;
    paidAt?: string | null;
  };
  id: string;
  customer: Customer;
  items: { bookId: string; title: string; image: string; price: number; quantity: number }[];
  subtotal: number;
  shipping: number;
  total: number;
  discount?: number;
  couponCode?: string | null;
  delivery?: DeliveryOption | null;
  status: string;
  note: string;
  created_at: string;
  updated_at: string;
  user_id: string | null;
}
export interface BookPage {
  items: Book[];
  total: number;
  page: number;
  pages: number;
}
export interface OrderReceipt {
  order: Order;
  accessToken: string;
  repeated: boolean;
}
export interface Overview {
  grossProfit: number;
  missingCosts: number;
  periodStart: string;
  periodEnd: string;
  completedOrders: number;
  soldUnits: number;
  topBooks: { id: string; title: string; category: string; quantity: number; amount: number }[];
  categorySales: (Category & { amount: number })[];
  demoOrders: number;
  books: number;
  units: number;
  lowStock: number;
  revenue: number;
  orders: number;
  pending: number;
  customers: number;
  recentOrders: Order[];
  days: { date: string; revenue: number }[];
  categoryCounts: Category[];
}
export const statusNames: Record<string, string> = {
  pending: 'Chờ xác nhận',
  confirmed: 'Đã xác nhận',
  shipping: 'Đang giao hàng',
  completed: 'Hoàn thành',
  cancelled: 'Đã hủy',
};
export const statusSteps: Record<string, string[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['shipping', 'cancelled'],
  shipping: ['completed'],
  completed: [],
  cancelled: [],
};
