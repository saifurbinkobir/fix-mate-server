// Allowed values for service fields. Keeping them in one file means the
// API validates against the same lists the client uses.

export const SERVICE_CATEGORIES = [
  'Smartphone',
  'Laptop & PC',
  'AC',
  'Refrigerator',
  'TV',
  'Washing Machine',
  'Electrical',
];

export const SERVICE_MODES = ['Home Visit', 'Shop Drop-off'];

// Each sort option maps to a MongoDB sort object.
export const SERVICE_SORT_OPTIONS = {
  newest: { createdAt: -1 },
  'price-asc': { basePrice: 1 },
  'price-desc': { basePrice: -1 },
};

// Public requests can ask for a limited list (the home page asks for 6).
// We never allow more than this in one response.
export const MAX_PUBLIC_SERVICES = 50;
