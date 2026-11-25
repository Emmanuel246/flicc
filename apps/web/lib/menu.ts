/**
 * Invented demo menus for the kiosk item grid (PRD 6.1 allows an invented
 * shop). Prices are integer base units (6 decimals). Merchants without a
 * menu fall back to the generic one.
 */
export interface MenuItem {
  id: string;
  name: string;
  price: number;
  emoji: string;
}

const U = 1_000_000;

const CAFE: MenuItem[] = [
  { id: "espresso", name: "Espresso", price: 2.5 * U, emoji: "☕" },
  { id: "latte", name: "Latte", price: 3.5 * U, emoji: "🥛" },
  { id: "zobo", name: "Zobo", price: 1.5 * U, emoji: "🍹" },
  { id: "croissant", name: "Croissant", price: 2 * U, emoji: "🥐" },
  { id: "puff", name: "Puff-puff", price: 1 * U, emoji: "🍩" },
  { id: "meatpie", name: "Meat pie", price: 2.25 * U, emoji: "🥧" },
];

const KIOSK: MenuItem[] = [
  { id: "water", name: "Water", price: 0.5 * U, emoji: "💧" },
  { id: "suya", name: "Suya", price: 4 * U, emoji: "🍢" },
  { id: "jollof", name: "Jollof rice", price: 6 * U, emoji: "🍛" },
  { id: "chinchin", name: "Chin chin", price: 1.25 * U, emoji: "🥨" },
  { id: "plantain", name: "Plantain chips", price: 1.5 * U, emoji: "🍌" },
  { id: "malt", name: "Malt drink", price: 1.75 * U, emoji: "🥤" },
];

const MENUS: Record<string, MenuItem[]> = { "coffee-shop": CAFE, "kiosk-lagos": KIOSK };

export function menuFor(merchantId: string | null | undefined): MenuItem[] {
  return (merchantId && MENUS[merchantId]) || CAFE;
}

export const TIP_OPTIONS = [0, 5, 10, 15] as const;

/** Tip in base units, integer math only. */
export function tipAmount(subtotal: number, pct: number): number {
  return Math.round((subtotal * pct) / 100);
}
