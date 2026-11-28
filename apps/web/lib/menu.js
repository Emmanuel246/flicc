const U = 1_000_000;
const CAFE = [
    { id: "espresso", name: "Espresso", price: 2.5 * U },
    { id: "latte", name: "Latte", price: 3.5 * U },
    { id: "zobo", name: "Zobo", price: 1.5 * U },
    { id: "croissant", name: "Croissant", price: 2 * U },
    { id: "puff", name: "Puff-puff", price: 1 * U },
    { id: "meatpie", name: "Meat pie", price: 2.25 * U },
];
const KIOSK = [
    { id: "water", name: "Water", price: 0.5 * U },
    { id: "suya", name: "Suya", price: 4 * U },
    { id: "jollof", name: "Jollof rice", price: 6 * U },
    { id: "chinchin", name: "Chin chin", price: 1.25 * U },
    { id: "plantain", name: "Plantain chips", price: 1.5 * U },
    { id: "malt", name: "Malt drink", price: 1.75 * U },
];
const MENUS = { "coffee-shop": CAFE, "kiosk-lagos": KIOSK };
export function menuFor(merchantId) {
    return (merchantId && MENUS[merchantId]) || CAFE;
}
export const TIP_OPTIONS = [0, 5, 10, 15];
/** Tip in base units, integer math only. */
export function tipAmount(subtotal, pct) {
    return Math.round((subtotal * pct) / 100);
}
