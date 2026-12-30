import assert from "node:assert/strict";
import { test } from "node:test";
import { splitReply } from "../src/brain/conversation.ts";
import { HOUR, MINUTE } from "../src/constants.ts";
import { demoShop, says, startChat, uses } from "./helpers.ts";

const ORDER = { items: [{ id: "mug-blue", quantity: 2 }], area: "city", name: "Sam Lee", phone: "2025550123", address: "12 Main Street, Springfield", note: "" };

/** Every tool call in the history must have its result right after it, or the AI refuses the next request. */
function assertHistoryIsValid(history: { role: string; content: unknown }[]) {
  history.forEach(({ content }, index) => {
    if (!Array.isArray(content)) return;
    for (const block of content.filter((b) => b.type === "tool_use")) {
      const next = history[index + 1]?.content;
      assert.ok(Array.isArray(next) && next.some((b) => b.tool_use_id === block.id), `no result for ${block.name}`);
    }
  });
}

test("messages sent quickly after each other get one answer", async () => {
  const chat = startChat([says("Hello!\n\nThe mug is $12.")]);
  await chat.write("hi");
  await chat.write("mug price?");
  await chat.wait(4000);
  assert.deepEqual(chat.sent, ["Hello!", "The mug is $12."]);
  assert.equal(chat.requests.length, 1);
  assert.equal(chat.state.replyAt, null);
});

test("a message that arrives while the AI is thinking is answered next, not lost", async () => {
  const chat = startChat([
    async () => {
      await chat.write("and the notebook?");
      return says("The mug is $12.");
    },
    says("The notebook is $8."),
  ]);
  await chat.ask("mug price?");
  await chat.wait(4000);
  assert.deepEqual(chat.sent, ["The mug is $12.", "The notebook is $8."]);
});

test("an order uses the shop's prices, is confirmed by the shop's text and is saved once", async () => {
  const chat = startChat([uses("place_order", ORDER), uses("place_order", ORDER), says("It is confirmed.")]);
  await chat.ask("yes, confirm");
  assert.equal(chat.orders.length, 1);
  assert.equal(chat.orders[0].total, 2 * 14 + 4);
  assert.match(chat.sent[0], /DS-1001[\s\S]*\$32/);
  assert.equal(chat.state.followUpAt, null);

  await chat.ask("yes");
  assert.equal(chat.orders.length, 1, "the same order isn't saved again");
  assertHistoryIsValid(chat.state.history);
});

test("an order with a made-up name is refused and the AI is told to ask", async () => {
  const chat = startChat([uses("place_order", { ...ORDER, name: "Customer" }), says("What is your name?")]);
  await chat.ask("order it");
  assert.equal(chat.orders.length, 0);
  assert.deepEqual(chat.sent, ["What is your name?"]);
});

test("if an order can't be saved, the customer hears it, the team is called and the chat still works", async () => {
  const chat = startChat([uses("place_order", ORDER), says("Yes?")]);
  chat.saveFails = true;
  await chat.ask("yes, confirm");
  assert.deepEqual(chat.sent, [demoShop().messages.error]);
  assert.equal(chat.teamCalls.length, 1);
  assertHistoryIsValid(chat.state.history);
  await chat.write("hello?");
  await chat.wait(11 * MINUTE);
  assert.equal(chat.sent.at(-1), "Yes?");
});

test("a wrong price is written again, and never reaches the customer", async () => {
  const chat = startChat([says("The mug is $13."), says("The mug is $12.")]);
  await chat.ask("price?");
  assert.deepEqual(chat.sent, ["The mug is $12."]);
});

test("two wrong prices in a row call the team", async () => {
  const chat = startChat([says("$13"), says("$\u0661\u0663")]);
  await chat.ask("price?");
  assert.deepEqual(chat.sent, [demoShop().messages.handoff]);
  assert.equal(chat.teamCalls.length, 1);
});

test("a total that calculate_total gave may be repeated, now and later", async () => {
  const input = { items: [{ id: "mug-blue", quantity: 1 }, { id: "notebook", quantity: 3 }], area: "country" };
  const chat = startChat([uses("calculate_total", input), says("Total $45. Is it right?"), says("Yes, $45.")]);
  await chat.ask("how much?");
  await chat.ask("45?");
  assert.deepEqual(chat.sent, ["Total $45. Is it right?", "Yes, $45."]);
});

test("after calling the team the bot waits, then answers again if nobody did", async () => {
  const chat = startChat([uses("handoff", { reason: "Wants a person" }), says("Can I help meanwhile?")]);
  await chat.ask("I want a person");
  await chat.write("hello?");
  await chat.wait(5000);
  assert.deepEqual(chat.sent, [demoShop().messages.handoff]);
  await chat.wait(10 * MINUTE);
  assert.equal(chat.sent.at(-1), "Can I help meanwhile?");
  assertHistoryIsValid(chat.state.history);
});

test("when a person answers, the bot is silent for the pause and then knows what was said", async () => {
  const chat = startChat([says("Back again")]);
  await chat.write("hi");
  await chat.conversation.teamWrote("I will help you");
  await chat.wait(4000);
  await chat.ask("thanks");
  assert.deepEqual(chat.sent, []);
  chat.now += 13 * HOUR;
  await chat.ask("one more thing");
  assert.deepEqual(chat.sent, ["Back again"]);
  assert.match(JSON.stringify(chat.requests[0].messages), /I will help you/);
});

test("if a person answers while the AI is thinking, the AI's answer is dropped", async () => {
  const chat = startChat([
    async () => {
      await chat.conversation.teamWrote("Hello from the team");
      return says("Hello from the bot");
    },
  ]);
  await chat.ask("hi");
  assert.deepEqual(chat.sent, []);
  assert.equal(JSON.stringify(chat.state.history).match(/"hi"/g)?.length, 1, "the message is in the history once");
});

test("an automatic reply set up at Meta doesn't silence the bot, a person does", async () => {
  const chat = startChat([says("Hello!")]);
  await chat.write("hi");
  assert.equal(await chat.conversation.shopWrote("We are open 9 to 5", chat.now + 1000), "automatic");
  await chat.wait(4000);
  assert.deepEqual(chat.sent, ["Hello!"]);
  assert.equal(await chat.conversation.shopWrote("I am here", chat.now + MINUTE), "person");
  assert.ok(chat.state.pausedUntil > chat.now);
});

test("turning the bot on answers what is waiting", async () => {
  const chat = startChat([uses("handoff", { reason: "?" }), says("Here I am")]);
  await chat.ask("person please");
  await chat.write("hello?");
  await chat.conversation.setBot(true);
  await chat.wait(4000);
  assert.equal(chat.sent.at(-1), "Here I am");
});

test("one reminder after a few quiet hours, not at night and not twice", async () => {
  const chat = startChat([says("Hello!"), says("Sure")]);
  await chat.ask("hi");
  await chat.wait(4 * HOUR);
  assert.equal(chat.sent.at(-1), demoShop().messages.followUp);
  await chat.ask("ok");
  await chat.wait(20 * HOUR);
  assert.equal(chat.sent.filter((text) => text === demoShop().messages.followUp).length, 1);

  const late = startChat([says("Hello!")]);
  late.now += 8 * HOUR; // 8 pm
  await late.ask("hi");
  await late.wait(4 * HOUR); // midnight
  assert.deepEqual(late.sent, ["Hello!"]);
  await late.wait(8 * HOUR);
  assert.equal(late.sent.at(-1), demoShop().messages.followUp);
});

test("the AI sees a photo once, and the history keeps only a note", async () => {
  const chat = startChat([says("Nice photo"), says("Yes")]);
  await chat.write("this one?", ["good", "broken"]);
  await chat.wait(4000);
  assert.match(JSON.stringify(chat.requests[0].messages), /"image"[\s\S]*could not be opened/);
  await chat.ask("and?");
  assert.doesNotMatch(JSON.stringify(chat.requests[1].messages), /"image"/);
});

test("a product photo is sent; without one the AI is told", async () => {
  const config = demoShop();
  config.products[0].image = "https://example.com/mug.jpg";
  const chat = startChat([uses("send_photo", { id: "mug" }), says("Here it is"), uses("send_photo", { id: "notebook" }), says("No photo, sorry")], config);
  await chat.ask("photo of the mug");
  await chat.ask("and the notebook");
  assert.deepEqual(chat.photos, ["https://example.com/mug.jpg"]);
  assert.match(JSON.stringify(chat.requests[3].messages), /There is no photo/);
});

test("when the AI is down the customer hears it and the team is called", async () => {
  const chat = startChat([new Error("503")]);
  await chat.ask("hi");
  assert.deepEqual(chat.sent, [demoShop().messages.error]);
  assert.match(chat.teamCalls[0], /503/);
});

test("a long reply becomes at most three plain messages", () => {
  assert.deepEqual(splitReply("**One**\n\nTwo\n\n# Three\n\nFour"), ["One", "Two", "Three\n\nFour"]);
});
