// Timings and limits that are the same for every shop. What differs per shop is in shop.config.json.

export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

/** Meta's Graph API version, used for all three channels. */
export const GRAPH_URL = "https://graph.facebook.com/v27.0";

/** Wait this long after a customer's last message, so "hi" + "price?" gets one answer, not two. */
export const REPLY_DELAY = 4 * SECOND;

/** If the Worker is stopped while writing a reply, the messages are tried again after this long. */
export const RETRY_AFTER = 3 * MINUTE;

/** Pause between the short messages of one reply. */
export const PART_GAP = 1200;

/** A message from the shop this soon after the customer's is an automatic one, not a person. */
export const AUTO_REPLY_WINDOW = 10 * SECOND;

/** After calling the team, the bot waits this long for a person before it answers again. */
export const TEAM_WAIT = 10 * MINUTE;

/** Meta allows free replies for 24 hours after the customer's last message. Stay inside it. */
export const REPLY_WINDOW = 23 * HOUR;

/** How many earlier messages the AI sees. */
export const MAX_HISTORY = 40;

/** Most AI calls for one reply. */
export const MAX_ROUNDS = 6;
