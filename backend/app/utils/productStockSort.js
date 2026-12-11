/** Sum of variant stock, or the product's own stock when it has no variants. */
export function getTotalStock(product) {
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  if (variants.length === 0) {
    return Math.max(0, Number(product?.stock) || 0);
  }
  return variants.reduce((sum, v) => sum + Math.max(0, Number(v?.stock) || 0), 0);
}

/**
 * Highest total stock first, so out-of-stock products end up last.
 * The sort is stable: ties keep their incoming order.
 */
export function sortByTotalStockDesc(products = []) {
  return [...products].sort((a, b) => getTotalStock(b) - getTotalStock(a));
}
