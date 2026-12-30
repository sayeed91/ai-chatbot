// The shop this Worker runs for. Change shop.config.json, not this file.

import config from "../../shop.config.json" with { type: "json" };
import type { ShopConfig } from "./config.ts";

export const shop = config as ShopConfig;
