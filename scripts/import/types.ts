// What an import finds, before it becomes part of shop.config.json.

export interface FoundOption {
  label: string;
  price: number;
  inStock: boolean;
  image: string;
}

export interface FoundProduct {
  name: string;
  description: string;
  price: number;
  inStock: boolean;
  image: string;
  url: string;
  keywords: string[];
  options: FoundOption[];
}

export interface Found {
  products: FoundProduct[];
  /** What was left out or needs a look, in plain words. */
  notes: string[];
  /** The currency the source names, such as "USD". */
  currency?: string;
}

/** Something the person can solve themself. The message says how. */
export class ImportProblem extends Error {}
