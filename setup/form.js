// The shop form. With `npm run form` it reads and saves shop.config.json itself.
// Opened as a plain file it works too, and then gives you shop.config.json as a download.

const find = (selector, inside = document) => inside.querySelector(selector);
const isServed = location.protocol !== "file:";
const form = find("#form");
let config = emptyShop();

// ---- Lists: products, options, areas, questions ----

const LISTS = {
  product: { inside: () => find("#products") },
  area: { inside: () => find("#areas") },
  question: { inside: () => find("#faq") },
  option: { inside: (button) => find("[data-options]", button.closest(".item")) },
};

/** Adds one item to a list and fills it in. `id` is kept, so that an item keeps its id when its name changes. */
function addItem(kind, box, values = {}) {
  const item = find(`#${kind}`).content.firstElementChild.cloneNode(true);
  item.dataset.id = values.id ?? "";
  for (const input of item.querySelectorAll("[name]")) {
    const value = values[input.name];
    if (value === undefined) continue;
    if (input.type === "checkbox") input.checked = value;
    else input.value = Array.isArray(value) ? value.join(", ") : value;
  }
  for (const option of values.options ?? []) addItem("option", find("[data-options]", item), option);
  box.append(item);
  if (kind === "product") showTitle(item);
  return item;
}

/** A product is closed until someone opens it. Its first line says which one it is. */
function showTitle(item) {
  const { name, price, inStock } = readItem(item);
  const options = find("[data-options]", item).children.length;
  const facts = [price === null ? "" : `${config.shop.currency.symbol} ${price}`, options ? `${options} colours or sizes` : "", inStock ? "" : "out of stock"];
  find("[data-title]", item).textContent = [name || "New product", ...facts.filter(Boolean)].join(" · ");
}

function showProducts() {
  const box = LISTS.product.inside();
  box.replaceChildren();
  for (const product of config.products) addItem("product", box, product);
  countProducts();
}

function countProducts() {
  const count = LISTS.product.inside().children.length;
  find("#replace").hidden = !count;
  find("#product-tools").hidden = count < 2;
  find("#product-count").textContent = `${count} products`;
  find("#product-search").hidden = count < 10;
}

/** The values of an item's own fields, without those of the items inside it. */
function readItem(item) {
  const own = [...item.querySelectorAll("[name]")].filter((input) => input.closest(".item") === item);
  return Object.fromEntries(own.map((input) => [input.name, readInput(input)]));
}

function readInput(input) {
  if (input.type === "checkbox") return input.checked;
  if (input.type === "number") return input.value === "" ? null : Number(input.value);
  return input.value.trim();
}

/** An id from a name: "Blue Mug" → "blue-mug". Names in other scripts get a number. */
function makeId(name, prefix, used) {
  const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  let id = base || `${prefix}-1`;
  for (let number = 2; used.has(id); number++) id = `${base || prefix}-${number}`;
  used.add(id);
  return id;
}

// ---- Between the form and the settings ----

const words = (text) => text.split(",").map((word) => word.trim()).filter(Boolean);
const lines = (text) => text.split("\n").map((line) => line.trim()).filter(Boolean);
const fields = () => [...form.querySelectorAll("[name]")].filter((input) => !input.closest(".item"));

function fieldValue(path) {
  return path.split(".").reduce((value, key) => value?.[key], config);
}

function setField(path, value) {
  const keys = path.split(".");
  const last = keys.pop();
  keys.reduce((object, key) => object[key], config)[last] = value;
}

function show() {
  for (const input of fields()) {
    const value = fieldValue(input.name);
    if (input.type === "checkbox") input.checked = value;
    else input.value = Array.isArray(value) ? value.join("words" in input.dataset ? ", " : "\n") : (value ?? "");
  }
  showProducts();
  const lists = { area: config.delivery.areas, question: config.faq };
  for (const [kind, items] of Object.entries(lists)) {
    const box = LISTS[kind].inside();
    box.replaceChildren();
    for (const item of items) addItem(kind, box, item);
    if (!items.length && kind === "area") addItem(kind, box);
  }
  const country = Object.keys(COUNTRIES).find((name) => COUNTRIES[name].timezone === config.shop.timezone && COUNTRIES[name].callingCode === config.shop.customerPhone.callingCode);
  find("#country").value = country ?? "";
  find("#region").open = !country;
  find("#demo").hidden = config.shop.name !== "Demo Shop";
  showSources();
}

function read() {
  for (const input of fields()) {
    const { dataset, value } = input;
    setField(input.name, "list" in dataset ? lines(value) : "words" in dataset ? words(value) : readInput(input));
  }
  const phone = config.shop.customerPhone;
  const known = Object.values(COUNTRIES).find(({ callingCode, pattern }) => callingCode === phone.callingCode && pattern === phone.pattern);
  if (!known && Object.values(COUNTRIES).some(({ pattern }) => pattern === phone.pattern)) Object.assign(phone, ANY_PHONE); // the code was changed by hand

  const items = (kind) => [...LISTS[kind].inside().children];
  const saved = new Map(config.products.flatMap((product) => product.options ?? []).map((option) => [option.id, option]));
  const used = new Set([...form.querySelectorAll(".item")].map((item) => item.dataset.id).filter(Boolean));

  config.products = items("product").map((item) => {
    const { keywords, ...product } = readItem(item);
    const id = item.dataset.id || makeId(product.name, "product", used);
    const options = [...find("[data-options]", item).children].map((option) => {
      const values = readItem(option);
      const optionId = option.dataset.id || makeId(`${id}-${values.label}`, `${id}-option`, used);
      return { ...saved.get(optionId), id: optionId, ...values }; // an option may have a photo the form doesn't show
    });
    return { id, ...product, keywords: words(keywords), options };
  });
  config.delivery.areas = items("area").map((item) => {
    const area = readItem(item);
    return { id: item.dataset.id || makeId(area.name, "area", used), ...area };
  });
  config.faq = items("question").map(readItem).filter(({ question, answer }) => question || answer);
  config.orders.numberPrefix ||= `${config.shop.name.replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase() || "ORD"}-`;
}

// ---- Saving ----

const say = (...content) => find("#result").replaceChildren(...content);

function showNextStep() {
  const text = document.createElement("p");
  const command = document.createElement("code");
  command.textContent = "Set up my shop";
  text.append(
    "Saved. Now open this folder in Claude Code and write: ",
    command,
  );
  say(text);
}

const paragraph = (text) => Object.assign(document.createElement("p"), { textContent: text });

function bulletList(texts) {
  const list = document.createElement("ul");
  list.append(...texts.map((text) => Object.assign(document.createElement("li"), { textContent: text })));
  return list;
}

function download() {
  const file = new Blob([`${JSON.stringify(config, null, 2)}\n`], { type: "application/json" });
  const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(file), download: "shop.config.json" });
  link.click();
  URL.revokeObjectURL(link.href);
  say(
    "shop.config.json was downloaded. Put it in the project folder in place of the old one, then open the folder in Claude Code and write: Set up my shop",
  );
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  form.classList.add("submitted");
  const wrong = [...form.elements].find((input) => !input.checkValidity());
  if (wrong) {
    for (let closed = wrong.closest("details"); closed; closed = closed.parentElement.closest("details")) closed.open = true;
    find("#product-search input").value = "";
    searchProducts();
    say("Some fields are empty or wrong. They are marked in red.");
    wrong.focus();
    return;
  }
  read();
  if (!config.products.length && !config.productSources?.length) return say("Add at least one product, or a file or link with your products.");
  if (!isServed) return download();
  try {
    const response = await fetch("/config", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(config) });
    const { problems } = await response.json();
    if (problems.length) say(bulletList(problems));
    else showNextStep();
  } catch {
    say("Not saved: the form is no longer running. Start it again with npm run form.");
  }
});

// ---- Buttons and choices ----

form.addEventListener("click", ({ target }) => {
  const kind = target.dataset?.add;
  if (kind) {
    const item = addItem(kind, LISTS[kind].inside(target));
    if (kind === "product") item.open = true;
    find("input", item).focus();
  }
  if (target.classList?.contains("remove")) target.closest(".item").remove();
  countProducts();
});

find("#products").addEventListener("input", ({ target }) => showTitle(target.closest("details.item")));

function searchProducts() {
  const wanted = find("#product-search input").value.trim().toLowerCase();
  for (const item of LISTS.product.inside().children) item.hidden = !find("[data-title]", item).textContent.toLowerCase().includes(wanted);
}

find("#product-search").addEventListener("input", searchProducts);
find("#product-search").addEventListener("keydown", (event) => event.key === "Enter" && event.preventDefault());

find("#clear").addEventListener("click", () => {
  config = emptyShop();
  find("#import-replace").checked = false;
  show();
  find("[name='shop.name']").focus();
});

find("#country").addEventListener("change", ({ target }) => {
  const { timezone, symbol, words, callingCode, pattern, example } = COUNTRIES[target.value];
  read(); // keep what is already filled in
  Object.assign(config.shop, { timezone, currency: { symbol, words: [...words] }, customerPhone: { callingCode, pattern, example } });
  show();
});

// ---- Many products at once ----

const TABLE = /\.(xlsx|csv|tsv)$/i;
const showImport = (...content) => find("#import-result").replaceChildren(...content.map((part) => (typeof part === "string" ? paragraph(part) : part)));

async function post(path, body) {
  const response = await fetch(path, { method: "POST", body });
  if (!response.ok) throw new Error(`The form answered with ${response.status}.`);
  return response.json();
}

function addFound(found) {
  const { products, added, updated, notes } = productImport.mergeProducts(config.shop, config.products, found, find("#import-replace").checked);
  config.products = products;
  showProducts();
  find("#import-replace").checked = false;
  showImport(`${added} added, ${updated} updated. Look through them below, then save this page.`, ...(notes.length ? [bulletList(notes)] : []));
}

/** Notes a file or link that needs Claude to read it. */
function addSource(source) {
  config.productSources = [...new Set([...(config.productSources ?? []), source])];
  // The demo shop's products aren't the shop's own.
  if (find("#import-replace").checked) config.products = [];
  find("#import-replace").checked = false;
  showProducts();
  showSources();
}

function showSources() {
  const sources = config.productSources ?? [];
  find("#waiting").hidden = !sources.length;
  find("#sources").replaceChildren(
    ...sources.map((source) => {
      const remove = Object.assign(document.createElement("button"), { type: "button", className: "button", textContent: "Remove" });
      remove.addEventListener("click", () => {
        config.productSources = config.productSources.filter((other) => other !== source);
        showSources();
      });
      const item = document.createElement("li");
      item.append(source, remove);
      return item;
    }),
  );
}

async function importFile(file) {
  if (TABLE.test(file.name)) return addFound(await productImport.readFile(file.name, new Uint8Array(await file.arrayBuffer())));
  if (isServed) {
  find("#example").href = "/example-products.csv";
    addSource((await post(`/file?${new URLSearchParams({ name: file.name })}`, file)).path);
    showImport(`${file.name} is ready for Claude. Fill in the rest and save this page.`);
  } else {
    addSource(`product-files/${file.name}`);
    showImport(`${file.name} is noted. A page opened like this can't copy files, so please put it in the project folder yourself, in a folder named product-files.`);
  }
}

async function importLink(link) {
  if (!isServed) {
    addSource(link);
    return showImport("The link is noted. Claude reads the products from it when it sets up your shop. To see them here right away, start this form with npm run form.");
  }
  showImport("Reading the products. A big website can take a few minutes.");
  const { found, problem } = await post("/import", JSON.stringify({ link }));
  if (found) return addFound(found);
  if (/\.\S/.test(link)) addSource(link);
  showImport(problem);
}

async function importProducts() {
  const [file] = find("#import-file").files;
  const link = find("#import-link").value.trim();
  if (Boolean(file) === Boolean(link)) return showImport(file ? "Choose a file or write a link, not both." : "Choose a file or write a link first.");
  const button = find("#import-start");
  read();
  button.disabled = true;
  try {
    await (file ? importFile(file) : importLink(link));
    find("#import-file").value = "";
    find("#import-link").value = "";
  } catch (error) {
    showImport(error instanceof TypeError ? "That didn't work. If you closed the form's window, start it again with npm run form." : error.message);
  } finally {
    button.disabled = false;
  }
}

find("#import-start").addEventListener("click", importProducts);
find("#import-link").addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  event.preventDefault(); // Enter would save the page
  importProducts();
});

// ---- Start ----

function fillChoices(select, names, first) {
  const placeholder = Object.assign(new Option(first, ""), { disabled: true, selected: true });
  select.append(placeholder, ...names.map((name) => new Option(name)));
}

find("#timezones").append(...Intl.supportedValuesOf("timeZone").map((name) => new Option(name)));
fillChoices(find("#country"), Object.keys(COUNTRIES), "Choose, or fill in the part below");
if (isServed) {
  fetch("/config")
    .then((response) => response.json())
    .then((saved) => {
      config = saved;
      find("#import-replace").checked = config.shop.name === "Demo Shop"; // the first import replaces the demo products
    })
    .finally(show);
} else {
  show();
}
