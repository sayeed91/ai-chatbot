import assert from "node:assert/strict";
import { test } from "node:test";
import { commentKind, privateText, readComments } from "../src/comments.ts";
import { demoShop } from "./helpers.ts";

const shop = demoShop();

test("new comments are read; our own, old and edited ones are not", () => {
  const now = Date.UTC(2026, 0, 15);
  const body = (value: object) => ({
    object: "page",
    entry: [{ id: "900", changes: [{ field: "feed", value: { item: "comment", verb: "add", comment_id: "c1", post_id: "p1", from: { id: "5", name: "Sam" }, message: "price?", created_time: now / 1000, ...value } }] }],
  });
  assert.equal(readComments(body({}), now)[0].text, "price?");
  for (const change of [{ from: { id: "900" } }, { from: undefined }, { verb: "edited" }, { created_time: now / 1000 - 90_000 }]) {
    assert.deepEqual(readComments(body(change), now), []);
  }
  const instagram = { object: "instagram", entry: [{ id: "900", changes: [{ field: "comments", value: { id: "c2", text: "how much?", media: { id: "p2" }, from: { id: "6", username: "sam" } } }] }] };
  assert.deepEqual(readComments(instagram)[0], { channel: "instagram", commentId: "c2", postId: "p2", authorId: "6", authorName: "sam", text: "how much?" });
});

test("questions are answered, complaints go to the team, the rest is left alone", () => {
  assert.equal(commentKind(shop, "how much is it"), "interest");
  assert.equal(commentKind(shop, "Price please"), "interest");
  assert.equal(commentKind(shop, "Fake page! what price"), "complaint");
  assert.equal(commentKind(shop, "nice badge"), "other");
});

test("the private message is about the product in the comment or the post", () => {
  assert.match(privateText(shop, "price?", "Our new mug is here"), /Ceramic Mug: \$12 – \$14/);
  assert.match(privateText(shop, "price?", ""), /Ceramic Mug[\s\S]*Dotted Notebook[\s\S]*Gift Box/);
});
