// Finding products, and the product list the AI reads.

import type { Product, ProductOption, ShopConfig } from "./config.ts";
import { formatMoney } from "./money.ts";

export interface CatalogItem {
  product: Product;
  option?: ProductOption;
  title: string;
  price: number;
  inStock: boolean;
  image: string;
}

/** The product or option with this id. */
export function findItem(config: ShopConfig, id: string): CatalogItem | null {
  for (const product of config.products) {
    if (product.id === id) {
      return { product, title: product.name, price: product.price, inStock: product.inStock, image: product.image ?? "" };
    }
    const option = product.options?.find((o) => o.id === id);
    if (option) {
      return {
        product,
        option,
        title: `${product.name} (${option.label})`,
        price: option.price,
        inStock: product.inStock && option.inStock,
        image: option.image || product.image || "",
      };
    }
  }
  return null;
}

/** The only product a text names, or null when it names none or several. */
export function productInText(config: ShopConfig, text: string): Product | null {
  const lower = text.normalize("NFC").toLowerCase();
  const named = config.products.filter((product) =>
    [product.name, ...(product.keywords ?? [])].some((word) => word && lower.includes(word.normalize("NFC").toLowerCase())),
  );
  return named.length === 1 ? named[0] : null;
}

/** "Ceramic Mug: $12 – $14" */
export function priceLine(config: ShopConfig, product: Product): string {
  const prices = product.options?.length ? product.options.map((option) => option.price) : [product.price];
  const low = Math.min(...prices);
  const high = Math.max(...prices);
  return `${product.name}: ${formatMoney(config, low)}${high > low ? ` – ${formatMoney(config, high)}` : ""}`;
}

export function catalogText(config: ShopConfig): string {
  const stock = (inStock: boolean) => (inStock ? "" : " | OUT OF STOCK");
  return config.products
    .map((product) => {
      const options = product.options ?? [];
      const price = options.length ? "" : ` | ${formatMoney(config, product.price)}`;
      const head = `[${product.id}] ${product.name}${price}${stock(product.inStock)}\n  ${product.description}`;
      const lines = options.map((o) => `  - [${o.id}] ${o.label}: ${formatMoney(config, o.price)}${stock(product.inStock && o.inStock)}`);
      return [head, ...lines].join("\n");
    })
    .join("\n");
}
