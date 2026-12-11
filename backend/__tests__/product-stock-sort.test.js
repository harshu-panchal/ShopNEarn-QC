import { getTotalStock, rankByDiscount, sortByTotalStockDesc } from "../app/utils/productStockSort.js";

describe("product stock sort", () => {
  it("sums variant stock, falling back to product stock without variants", () => {
    expect(getTotalStock({ stock: 99, variants: [{ stock: 2 }, { stock: 3 }] })).toBe(5);
    expect(getTotalStock({ stock: 7, variants: [] })).toBe(7);
    expect(getTotalStock({ variants: [{ stock: -4 }, {}] })).toBe(0);
  });

  it("orders by total stock, keeps ties in order and puts out-of-stock last", () => {
    const sorted = sortByTotalStockDesc([
      { id: "out-new", stock: 0 },
      { id: "low", stock: 1 },
      { id: "high", variants: [{ stock: 4 }, { stock: 6 }] },
      { id: "out-old", stock: 0 },
    ]);
    expect(sorted.map((p) => p.id)).toEqual(["high", "low", "out-new", "out-old"]);
  });
});

describe("top-discount ranking", () => {
  it("keeps only discounted in-stock products, biggest discount first", () => {
    const ranked = rankByDiscount([
      { id: "ten", stock: 3, price: 100, salePrice: 90 },
      { id: "no-discount", stock: 3, price: 100, salePrice: 0 },
      { id: "sold-out", stock: 0, price: 100, salePrice: 10 },
      {
        id: "variant",
        variants: [
          { stock: 0, price: 100, salePrice: 5 },
          { stock: 2, price: 100, salePrice: 60 },
        ],
      },
    ]);
    expect(ranked.map((p) => p.id)).toEqual(["variant", "ten"]);
  });
});
