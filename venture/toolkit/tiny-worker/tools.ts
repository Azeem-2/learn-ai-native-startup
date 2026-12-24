// The worker's one tool. The bakery is made up.
export const CATEGORIES = [
  { code: "5000", name: "Ingredients", use: "flour, sugar, butter and other goods baked into products" },
  { code: "5100", name: "Packaging", use: "boxes, bags and labels" },
  { code: "6000", name: "Rent", use: "shop and storage rent" },
  { code: "6100", name: "Utilities", use: "electricity, gas, water and internet" },
  { code: "6200", name: "Equipment", use: "ovens, mixers and repairs" },
  { code: "6300", name: "Bank fees", use: "account and card charges" },
  { code: "6400", name: "Delivery", use: "couriers, fuel and van costs" },
  { code: "3000", name: "Owner drawings", use: "money the owner takes for personal use" },
  { code: "4000", name: "Sales", use: "money in from customers" },
  { code: "9999", name: "Ask a person", use: "anything unclear, personal or unusual" },
] as const;

export const lookupCategories = {
  name: "lookupCategories",
  description: "Returns this bakery's chart of accounts: each category's code, name and what it is used for. Call it before suggesting a category.",
  input_schema: { type: "object", properties: {}, additionalProperties: false },
  run: () => JSON.stringify(CATEGORIES),
};
