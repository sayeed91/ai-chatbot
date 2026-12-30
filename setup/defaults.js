// What the shop form starts with: the countries, and a shop with nothing filled in yet.
// A country that isn't here works too: fill in "Currency, time and phone numbers" in the form.

const COUNTRIES = {
  Australia: { timezone: "Australia/Sydney", symbol: "$", words: ["dollars", "AUD"], callingCode: "61", pattern: "^04\\d{8}$", example: "04XX XXX XXX" },
  Bangladesh: { timezone: "Asia/Dhaka", symbol: "Tk", words: ["taka", "BDT", "\u09f3"], callingCode: "880", pattern: "^01[3-9]\\d{8}$", example: "01XXXXXXXXX" },
  Canada: { timezone: "America/Toronto", symbol: "$", words: ["dollars", "CAD"], callingCode: "1", pattern: "^[2-9]\\d{9}$", example: "416-555-0123" },
  Egypt: { timezone: "Africa/Cairo", symbol: "EGP", words: ["pounds", "LE"], callingCode: "20", pattern: "^01\\d{9}$", example: "01XXXXXXXXX" },
  France: { timezone: "Europe/Paris", symbol: "€", words: ["euro", "euros", "EUR"], callingCode: "33", pattern: "^0[1-9]\\d{8}$", example: "06 XX XX XX XX" },
  Germany: { timezone: "Europe/Berlin", symbol: "€", words: ["euro", "euros", "EUR"], callingCode: "49", pattern: "^0[1-9]\\d{6,11}$", example: "015X XXXXXXX" },
  India: { timezone: "Asia/Kolkata", symbol: "₹", words: ["rupees", "rs", "INR"], callingCode: "91", pattern: "^[6-9]\\d{9}$", example: "9XXXXXXXXX" },
  Indonesia: { timezone: "Asia/Jakarta", symbol: "Rp", words: ["rupiah", "IDR"], callingCode: "62", pattern: "^08\\d{8,11}$", example: "08XXXXXXXXXX" },
  Kenya: { timezone: "Africa/Nairobi", symbol: "KSh", words: ["shillings", "KES"], callingCode: "254", pattern: "^0[17]\\d{8}$", example: "07XXXXXXXX" },
  Malaysia: { timezone: "Asia/Kuala_Lumpur", symbol: "RM", words: ["ringgit", "MYR"], callingCode: "60", pattern: "^01\\d{8,9}$", example: "01XXXXXXXX" },
  Nepal: { timezone: "Asia/Kathmandu", symbol: "Rs", words: ["rupees", "NPR"], callingCode: "977", pattern: "^9\\d{9}$", example: "98XXXXXXXX" },
  Nigeria: { timezone: "Africa/Lagos", symbol: "₦", words: ["naira", "NGN"], callingCode: "234", pattern: "^0[789]\\d{9}$", example: "080XXXXXXXX" },
  Pakistan: { timezone: "Asia/Karachi", symbol: "Rs", words: ["rupees", "PKR"], callingCode: "92", pattern: "^03\\d{9}$", example: "03XXXXXXXXX" },
  Philippines: { timezone: "Asia/Manila", symbol: "₱", words: ["pesos", "PHP"], callingCode: "63", pattern: "^09\\d{9}$", example: "09XXXXXXXXX" },
  "Saudi Arabia": { timezone: "Asia/Riyadh", symbol: "SAR", words: ["riyal", "riyals", "SR"], callingCode: "966", pattern: "^05\\d{8}$", example: "05XXXXXXXX" },
  Singapore: { timezone: "Asia/Singapore", symbol: "$", words: ["dollars", "SGD"], callingCode: "65", pattern: "^[89]\\d{7}$", example: "8XXXXXXX" },
  "South Africa": { timezone: "Africa/Johannesburg", symbol: "R", words: ["rand", "ZAR"], callingCode: "27", pattern: "^0[6-8]\\d{8}$", example: "08XXXXXXXX" },
  "Sri Lanka": { timezone: "Asia/Colombo", symbol: "Rs", words: ["rupees", "LKR"], callingCode: "94", pattern: "^07\\d{8}$", example: "07XXXXXXXX" },
  "United Arab Emirates": { timezone: "Asia/Dubai", symbol: "AED", words: ["dirham", "dirhams"], callingCode: "971", pattern: "^05\\d{8}$", example: "05XXXXXXXX" },
  "United Kingdom": { timezone: "Europe/London", symbol: "£", words: ["pounds", "GBP"], callingCode: "44", pattern: "^07\\d{9}$", example: "07XXXXXXXXX" },
  "United States": { timezone: "America/New_York", symbol: "$", words: ["dollars", "USD"], callingCode: "1", pattern: "^[2-9]\\d{9}$", example: "202-555-0123" },
};

/** For a country without its own pattern: any number of a possible length. */
const ANY_PHONE = { pattern: "^\\d{6,14}$", example: "your full phone number" };

function emptyShop() {
  return {
    shop: { name: "", description: "", website: "", phone: "", timezone: "", currency: { symbol: "", words: [] }, customerPhone: { callingCode: "", ...ANY_PHONE } },
    assistant: {
      language: "Simple English. If the customer writes another language, answer in that language.",
      tone: "Warm, polite and short, like a helpful person in the shop.",
      rules: ["Never offer a discount. If someone asks for a lower price, say politely that prices are fixed.", "Do not promise an exact delivery date."],
    },
    products: [],
    delivery: { areas: [], freeFrom: null, time: "" },
    payment: "Cash on delivery. The customer pays when the parcel arrives.",
    faq: [],
    orders: { numberPrefix: "" },
    messages: {
      orderConfirmed:
        "Thank you! We have your order.\n\nOrder number: {number}\n{items}\nDelivery: {delivery}\nTotal: {total}\n\nName: {name}\nPhone: {phone}\nAddress: {address}",
      handoff: "Someone from our team will reply to you soon.",
      error: "Sorry, something went wrong. Someone from our team will reply to you soon.",
      followUp: "If you have any more questions, just write. To order, send your name, phone number and address.",
      commentPrivate: "Hello, and thank you for your comment.\n\n{product}\n\nWhich one would you like?",
      commentPublic: ["We have sent you the details in a message.", "Details are in your inbox. Please check your message requests too."],
    },
    quickReplies: ["Hello! How can we help?", "Your order has been sent.", "Thank you!"],
    comments: {
      enabled: false,
      interestWords: ["price", "cost", "how much", "order", "buy", "available", "details", "inbox", "?"],
      complaintWords: ["fake", "fraud", "scam", "refund", "complaint", "broken", "bad", "never arrived"],
    },
    followUp: { enabled: true, afterHours: 4, quietFrom: 22, quietUntil: 8 },
    bot: { mode: "test", testers: [], pauseHours: 12 },
    channels: {
      whatsapp: { number: "", phoneNumberId: "", accountId: "" },
      messenger: { pageName: "", pageId: "" },
      instagram: { username: "", accountId: "" },
    },
  };
}
