/**
 * Resolve sellable quantity for a product line.
 * Variant lines are limited by both variant stock and master product.stock
 * because checkout reserves against both counters atomically.
 */
export function getAvailableStock(product, variantSku = "") {
  if (!product) return 0;

  let masterStock = Math.max(0, Number(product?.stock || 0));
  const variants = Array.isArray(product?.variants) ? product.variants : [];

  if (variants.length > 0) {
    const variantSum = variants.reduce(
      (sum, v) => sum + Math.max(0, Number(v?.stock || 0)),
      0,
    );
    masterStock = Math.max(masterStock, variantSum);
  }

  const normalized = String(variantSku || "").trim();
  if (normalized) {
    const hit = variants.find((variant) => {
      const sku = String(variant?.sku || "").trim();
      const name = String(variant?.name || "").trim();
      return (sku && sku === normalized) || name === normalized;
    });
    if (!hit) {
      if (variants.length === 1) {
        return Math.max(0, Number(variants[0].stock || 0));
      }
      return masterStock;
    }
    const variantStock = Math.max(0, Number(hit.stock || 0));
    return Math.min(variantStock, masterStock);
  }

  return masterStock;
}

export function isAtStockLimit(product, variantSku, quantity) {
  const available = getAvailableStock(product, variantSku);
  return Number(quantity || 0) >= available;
}

export function stockLimitToastMessage(product, variantSku, available, alreadyInCart = 0) {
  const name = product?.name || "This product";
  const stock = available ?? getAvailableStock(product, variantSku);
  if (stock <= 0) {
    return `${name} is out of stock`;
  }
  if (alreadyInCart >= stock) {
    return `You already have all ${stock} available unit(s) of ${name} in your cart`;
  }
  return `Only ${stock} unit(s) of ${name} available`;
}

export function getProductSellingPrice(product, variantSku = "") {
  if (!product) return 0;
  const normalized = String(variantSku || "").trim();
  if (normalized && Array.isArray(product.variants)) {
    const hit = product.variants.find((variant) => {
      const sku = String(variant?.sku || "").trim();
      const name = String(variant?.name || "").trim();
      return (sku && sku === normalized) || name === normalized;
    });
    if (hit) {
      const vsp = Number(hit.salePrice);
      const vp = Number(hit.price);
      if (!isNaN(vsp) && vsp > 0) return vsp;
      if (!isNaN(vp) && vp > 0) return vp;
    }
  }

  if (Array.isArray(product.variants) && product.variants.length > 0) {
    const v = product.variants.find((item) => Number(item?.salePrice) > 0) ||
              product.variants.find((item) => Number(item?.price) > 0) ||
              product.variants[0];
    if (v) {
      const vsp = Number(v.salePrice);
      const vp = Number(v.price);
      if (!isNaN(vsp) && vsp > 0) return vsp;
      if (!isNaN(vp) && vp > 0) return vp;
    }
  }

  const sp = Number(product.salePrice);
  if (!isNaN(sp) && sp > 0) return sp;

  const mrp = Number(product.price);
  return (!isNaN(mrp) && mrp > 0) ? mrp : 0;
}

export function getProductMrp(product, variantSku = "") {
  if (!product) return 0;
  const normalized = String(variantSku || "").trim();
  if (normalized && Array.isArray(product.variants)) {
    const hit = product.variants.find((variant) => {
      const sku = String(variant?.sku || "").trim();
      const name = String(variant?.name || "").trim();
      return (sku && sku === normalized) || name === normalized;
    });
    if (hit) {
      const vp = Number(hit.price);
      if (!isNaN(vp) && vp > 0) return vp;
    }
  }

  if (Array.isArray(product.variants) && product.variants.length > 0) {
    const v = product.variants.find((item) => Number(item?.price) > 0) || product.variants[0];
    if (v) {
      const vp = Number(v.price);
      if (!isNaN(vp) && vp > 0) return vp;
    }
  }

  const mrp = Number(product.price);
  return (!isNaN(mrp) && mrp > 0) ? mrp : 0;
}

/**
 * The variant a card / detail view should open on: `preferred` if it can
 * be bought, otherwise the first variant that has stock. When none do,
 * `preferred` is kept so the product still reads as out of stock.
 */
export function pickInStockVariant(product, preferred) {
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  const hasStock = (variant) =>
    getAvailableStock(product, variant?.sku || variant?.name) > 0;
  if (preferred && hasStock(preferred)) return preferred;
  return variants.find(hasStock) || preferred || variants[0] || null;
}

/**
 * For deal listings: present the product as its most-discounted in-stock
 * variant. That variant is moved first and its prices copied onto the
 * product, so the card and the detail sheet both open on it.
 */
export function focusBestDiscountVariant(product) {
  const variants = Array.isArray(product?.variants) ? product.variants : [];
  const discountOf = (v) => {
    const mrp = Number(v?.price) || 0;
    const sale = Number(v?.salePrice) || 0;
    return mrp > 0 && sale > 0 && sale < mrp ? (mrp - sale) / mrp : 0;
  };
  const [best] = variants
    .filter((v) => Number(v?.stock) > 0 && discountOf(v) > 0)
    .sort((a, b) => discountOf(b) - discountOf(a));
  if (!best) return product;
  return {
    ...product,
    price: Number(best.salePrice),
    originalPrice: Number(best.price),
    variants: [best, ...variants.filter((v) => v !== best)],
  };
}
