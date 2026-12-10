// Shared data shapes for YOUR JEWEL HOUSE.
//
// These mirror the response shapes the storefront and Admin Panel were
// built against. Supabase rows use UUID primary keys; the service layer
// (src/services/api.ts) maps each UUID to a stable numeric id so the UI
// keeps working with the numeric ids it was designed around.

export interface SessionCustomer {
  id: number;
  fullName: string;
  email: string;
  phone: string;
}

export interface AdminSession {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  isAdmin: boolean;
}

export interface Product {
  id: number;
  slug: string;
  name: string;
  categorySlug: string;
  categoryName: string;
  description: string;
  material: string;
  colour: string;
  specifications: Record<string, string>;
  price: number;
  salePrice: number | null;
  stock: number;
  unlimitedOrders: boolean;
  // Admin payment choice for this product: "cod" = Cash on Delivery
  // (pay when the order arrives), "advance" = payment first, before
  // dispatch.
  paymentOption: "cod" | "advance";
  isFeatured: boolean;
  isBestseller: boolean;
  images: string[];
  ratingAvg: number;
  ratingCount: number;
  createdAt: string;
}

// One product photo as the Admin Panel works with it: a library
// picture (key), an uploaded file (blobKey + its public url), or a
// public image URL (url). A product carries 1–4 photos.
export interface ProductImageRef {
  key: string;
  url: string;
  blobKey: string | null;
}

export interface AdminProduct extends Product {
  categoryId: number;
  isPublished: boolean;
  imageRefs: ProductImageRef[];
  updatedAt: string;
}

export interface StorefrontCategory {
  slug: string;
  name: string;
  description: string;
  imageKey: string;
  productCount: number;
}

export interface AdminCategory {
  id: number;
  slug: string;
  name: string;
  description: string;
  imageKey: string;
  sortOrder: number;
  productCount: number;
}

export interface Review {
  id: number;
  authorName: string;
  rating: number;
  title: string;
  body: string;
  createdAt: string;
}

export interface OrderItem {
  productId: number;
  // Stable catalogue slug — the Meta Pixel content ID, matching
  // ViewContent/AddToCart/InitiateCheckout.
  productSlug: string;
  productName: string;
  imageKey: string;
  unitPrice: number;
  quantity: number;
}

export interface Order {
  id: number;
  orderNumber: string;
  customerName: string;
  email: string;
  phone: string;
  street: string;
  city: string;
  postalCode: string;
  instructions: string;
  subtotal: number;
  discount: number;
  couponCode: string | null;
  deliveryFee: number;
  total: number;
  paymentMethod: string;
  paymentStatus: string;
  status: string;
  dispatchedAt: string | null;
  deliveredAt: string | null;
  etaMinDays: number | null;
  etaMaxDays: number | null;
  trackingMessage: string;
  supabaseSaved: boolean;
  supabaseNote: string;
  createdAt: string;
  items: OrderItem[];
}

export interface Address {
  id: number;
  label: string;
  fullName: string;
  phone: string;
  street: string;
  city: string;
  postalCode: string;
  instructions: string;
  isDefault: boolean;
}

export interface Coupon {
  id: number;
  code: string;
  description: string;
  discountType: string;
  discountValue: number;
  minSubtotal: number;
  isActive: boolean;
  expiresAt: string | null;
  firstOrderOnly: boolean;
  usageLimit: number | null;
  usedCount: number;
}

export interface AdminCustomer {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  isAdmin: boolean;
  orderCount: number;
  totalSpent: number;
  createdAt: string;
}

export interface AdminReview extends Review {
  productId: number;
  productName: string;
}

export interface InboxMessage {
  id: number;
  name: string;
  email: string;
  subject: string;
  message: string;
  createdAt: string;
}

export interface Subscriber {
  id: number;
  email: string;
  createdAt: string;
}

export interface DashboardData {
  totalRevenue: number;
  totalOrders: number;
  totalProducts: number;
  totalCustomers: number;
  pendingOrders: number;
  completedOrders: number;
  cancelledOrders: number;
  lowStockCount: number;
  outOfStockCount: number;
  totalReviews: number;
  newsletterCount: number;
  unreadMessages: number;
  averageOrderValue: number;
  lowStockProducts: AdminProduct[];
  recentOrders: Order[];
  revenueByDay: Array<{ date: string; label: string; revenue: number; orders: number }>;
  ordersByStatus: Array<{ status: string; count: number }>;
  categoryPerformance: Array<{ name: string; slug: string; products: number; unitsSold: number; revenue: number }>;
  topProducts: Array<{ productId: number; name: string; imageKey: string; unitsSold: number; revenue: number }>;
}

export interface Story {
  id: number;
  title: string;
  caption: string;
  mediaType: "image" | "video";
  mediaKey: string;
  mediaUrl: string;
  mediaBlobKey: string | null;
  linkType: "none" | "product" | "category";
  linkSlug: string;
  linkLabel: string;
  isPublished: boolean;
  sortOrder: number;
  createdAt: string;
}

// Admin-only story shape: adds the view count, which customers never
// receive (the public Story above deliberately has no viewCount).
export interface AdminStory extends Story {
  viewCount: number;
}

export interface SupabaseTableStatus {
  name: string;
  exists: boolean;
  rows: number | null;
}

export interface SupabaseStatus {
  projectUrl: string;
  projectRef: string;
  reachable: boolean;
  authReachable: boolean;
  schemaReady: boolean;
  placeOrderReady: boolean;
  tables: SupabaseTableStatus[];
  message: string;
}
