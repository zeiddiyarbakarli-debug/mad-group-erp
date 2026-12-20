export type MovementLike = { movement_type: string; quantity: number | string };

/** Receipts add, issues subtract, adjustments carry their own sign, delivery confirmations change nothing. */
export function movementDelta(movement: MovementLike) {
  const quantity = Number(movement.quantity);
  if (movement.movement_type === "receipt") return quantity;
  if (movement.movement_type === "issue") return -quantity;
  if (movement.movement_type === "adjustment") return quantity;
  return 0;
}

/** Current stock is always the sum of movements; it is never typed in. */
export const stockFromMovements = (movements: readonly MovementLike[]) =>
  movements.reduce((sum, movement) => sum + movementDelta(movement), 0);

export const isLowStock = (stock: number | string, reorderLevel: number | string) =>
  Number(stock) <= Number(reorderLevel);
