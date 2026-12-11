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

function discountOf({ price, salePrice } = {}) {
  const mrp = Number(price) || 0;
  const sale = Number(salePrice) || 0;
  return mrp > 0 && sale > 0 && sale < mrp ? (mrp - sale) / mrp : 0;
}

/** Biggest discount (0–1) among the things that can actually be bought. */
export function getBestInStockDiscount(product) {
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  const sellable = variants.length > 0 ? variants : [product];
  return Math.max(
    0,
    ...sellable.filter((item) => Number(item?.stock) > 0).map(discountOf),
  );
}

/** Only discounted, in-stock products; biggest discount first, ties stable. */
export function rankByDiscount(products = []) {
  return products
    .map((product) => ({ product, discount: getBestInStockDiscount(product) }))
    .filter(({ discount }) => discount > 0)
    .sort((a, b) => b.discount - a.discount)
    .map(({ product }) => product);
}
