export const CITIES = ["Bengaluru", "Mumbai", "Delhi", "Hyderabad", "Chennai", "Pune"] as const;

export const DIETS = [
  { id: "veg", label: "Vegetarian", hint: "No egg, meat, or fish" },
  { id: "eggetarian", label: "Eggetarian", hint: "Vegetarian food and egg" },
  { id: "jain", label: "Jain", hint: "Jain-friendly vegetarian dishes" },
  { id: "nonveg", label: "Non-vegetarian", hint: "Vegetarian, egg, and meat" },
] as const;

export const ALLERGENS = [
  { id: "peanut", label: "Peanuts" },
  { id: "tree_nut", label: "Tree nuts" },
  { id: "dairy", label: "Dairy" },
  { id: "gluten", label: "Gluten" },
  { id: "soy", label: "Soy" },
  { id: "egg", label: "Eggs" },
  { id: "shellfish", label: "Shellfish" },
] as const;

export const BUDGETS = [
  { id: "150", amount: 150, label: "Under ₹150", hint: "Budget friendly" },
  { id: "300", amount: 300, label: "₹150–₹300", hint: "Everyday" },
  { id: "500", amount: 500, label: "₹300–₹500", hint: "Flexible" },
  { id: "1000", amount: 1000, label: "₹500–₹1,000", hint: "Premium" },
] as const;

export type DietId = (typeof DIETS)[number]["id"];

export function budgetChoice(amount: number | null): string {
  if (!amount) return "custom";
  return BUDGETS.some((item) => item.amount === amount) ? String(amount) : "custom";
}

export function authMessage(code: string): string {
  const messages: Record<string, string> = {
    BAD_CREDENTIALS: "Email or password is incorrect.",
    EMAIL_TAKEN: "That email is already registered.",
    BAD_PROFILE: "Check the diet, city, and budget, then try again.",
    UNAUTHENTICATED: "Sign in again to continue.",
    "Request failed": "Something went wrong. Try again.",
    MAP_LOOKUP_FAILED: "Could not look up that location on OpenStreetMap. Try again.",
  };
  return messages[code] ?? code;
}
