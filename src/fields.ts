// Static form-field constraints for the standalone build.
//
// These mirror the validation limits enforced by the data layer
// (lengths, numeric ranges, required flags) so inputs and validation
// can never disagree. Each entry is spread onto the input it feeds,
// e.g. <input {...FIELDS.placeOrder.fullName} />.

type FieldAttrs = {
  maxLength?: number;
  min?: number;
  max?: number;
  step?: number;
  required?: boolean;
};

const text = (maxLength: number, required = true): FieldAttrs => ({ maxLength, required });
const num = (min: number, max: number, required = true): FieldAttrs => ({ min, max, step: 1, required });
const optionalText = (maxLength: number): FieldAttrs => ({ maxLength, required: false });

export const FIELDS = {
  subscribeNewsletter: { email: text(120) },
  listProducts: { search: optionalText(120) },
  addReview: { title: optionalText(80), body: text(1000) },
  placeOrder: {
    fullName: text(80),
    phone: text(30),
    email: text(120),
    street: text(200),
    city: text(60),
    postalCode: optionalText(12),
    instructions: optionalText(300),
  },
  // Coupon code is optional: an empty coupon box must never block checkout.
  validateCoupon: { code: optionalText(40) },
  askStoreAssistant: { message: text(500) },
  trackOrder: { orderNumber: text(40), contact: text(120) },
  login: { email: text(120), password: text(200) },
  register: {
    fullName: text(80),
    email: text(120),
    phone: text(30),
    password: { maxLength: 200, minLength: 8, required: true } as FieldAttrs & { minLength: number },
  },
  requestPasswordReset: { email: text(120) },
  resetPassword: {
    newPassword: { maxLength: 200, minLength: 8, required: true } as FieldAttrs & { minLength: number },
  },
  updateProfile: { fullName: text(80), phone: text(30) },
  addAddress: {
    label: optionalText(30),
    fullName: text(80),
    phone: text(30),
    city: text(60),
    street: text(200),
    postalCode: optionalText(12),
    instructions: optionalText(300),
  },
  changePassword: {
    currentPassword: text(200),
    newPassword: { maxLength: 200, minLength: 8, required: true } as FieldAttrs & { minLength: number },
  },
  submitContactMessage: {
    name: text(80),
    email: text(120),
    subject: optionalText(120),
    message: text(2000),
  },
  adminSetupFirstAdmin: {
    fullName: text(80),
    phone: text(30),
    email: text(120),
    password: { maxLength: 200, minLength: 8, required: true } as FieldAttrs & { minLength: number },
  },
  adminLogin: { email: text(120), password: text(200) },
  adminCreateProduct: {
    name: text(120),
    description: optionalText(4000),
    material: optionalText(200),
    colour: optionalText(80),
    price: num(0, 10_000_000),
    salePrice: num(0, 10_000_000, false),
    stock: num(0, 100_000, false),
  },
  adminListProducts: { search: optionalText(120) },
  adminListOrders: { search: optionalText(120) },
  adminUpdateOrderStatus: {
    etaMinDays: num(1, 60, false),
    etaMaxDays: num(1, 60, false),
    trackingMessage: optionalText(500),
  },
  adminListCustomers: { search: optionalText(120) },
  adminSaveCategory: {
    name: text(80),
    description: optionalText(500),
    sortOrder: num(0, 1000, false),
  },
  adminSaveStory: {
    title: text(120),
    caption: optionalText(500),
    mediaUrl: optionalText(1000),
    sortOrder: num(0, 1000, false),
  },
  adminSaveCoupon: {
    code: text(40),
    description: optionalText(200),
    discountValue: num(0, 10_000_000),
    minSubtotal: num(0, 10_000_000, false),
    usageLimit: num(1, 1_000_000, false),
  },
};
