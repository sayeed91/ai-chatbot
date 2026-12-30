// What the AI can do besides writing: show a photo, work out a total, place an order, call the team.

import type { Tool } from "../ai/types.ts";
import type { ShopConfig } from "../shop/config.ts";

export function toolsFor(config: ShopConfig): Tool[] {
  const items = {
    type: "array",
    items: {
      type: "object",
      properties: {
        id: { type: "string", description: "Id from the CATALOG. For a product with options, the option's id." },
        quantity: { type: "integer" },
      },
      required: ["id", "quantity"],
      additionalProperties: false,
    },
  };
  const area = { type: "string", enum: config.delivery.areas.map((a) => a.id), description: "Delivery area, worked out from the address" };

  return [
    {
      name: "send_photo",
      description: "Send the customer the photo of a product or option, with its name and link.",
      strict: true,
      input_schema: {
        type: "object",
        properties: { id: { type: "string", description: "Product or option id from the CATALOG" } },
        required: ["id"],
        additionalProperties: false,
      },
    },
    {
      name: "calculate_total",
      description: "The exact total of an order with delivery. Always use it before you tell a total; never add up amounts yourself.",
      strict: true,
      input_schema: { type: "object", properties: { items, area }, required: ["items", "area"], additionalProperties: false },
    },
    {
      name: "place_order",
      description:
        "Place the order. Use it only after the customer has seen the summary with the total and said yes. " +
        "The customer gets the confirmation automatically. If something is missing, the answer says what to ask for.",
      strict: true,
      input_schema: {
        type: "object",
        properties: {
          items,
          area,
          name: { type: "string", description: "As the customer wrote it" },
          phone: { type: "string", description: "As the customer wrote it" },
          address: { type: "string", description: "Full delivery address, as the customer wrote it" },
          note: { type: "string", description: "Anything else they asked for, or an empty string" },
        },
        required: ["items", "area", "name", "phone", "address", "note"],
        additionalProperties: false,
      },
    },
    {
      name: "handoff",
      description: "Call a person from the team. The customer is told that someone will reply soon.",
      strict: true,
      input_schema: {
        type: "object",
        properties: { reason: { type: "string", description: "One short line for the team: what the customer needs" } },
        required: ["reason"],
        additionalProperties: false,
      },
    },
  ];
}
