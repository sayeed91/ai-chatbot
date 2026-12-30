// Used by the inbox and the test chat: talking to the Worker, building page elements, and the login screen.

/** Calls /api/<path>. Throws an Error with a readable message when something is wrong. */
export async function api(path, body, contentType = "application/json") {
  const isFile = body instanceof Blob;
  const response = await fetch(`/api/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: body === undefined ? {} : { "x-inbox": "1", "content-type": contentType },
    body: body === undefined || isFile ? body : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (response.ok) return data;
  if (response.status === 401 && path !== "login") showLogin();
  throw new Error(data.error || `Something went wrong (${response.status})`);
}

/** el("p", { className: "note" }, "Hello"): text is always added as text, never as HTML. */
export function el(tag, properties = {}, ...children) {
  const element = Object.assign(document.createElement(tag), properties);
  element.append(...children.filter((child) => child !== null && child !== undefined && child !== false));
  return element;
}

export const find = (selector) => document.querySelector(selector);

export function showMessage(text) {
  const box = find("#message");
  box.textContent = text;
  box.hidden = false;
  clearTimeout(showMessage.timer);
  showMessage.timer = setTimeout(() => (box.hidden = true), 5000);
}

/** Runs an action and shows the reason if it fails. */
export async function attempt(action) {
  try {
    return await action();
  } catch (error) {
    showMessage(error.message);
    return null;
  }
}

export function showLogin() {
  find("#login").hidden = false;
  find("#app").hidden = true;
  find("#login input").focus();
}

/** Starts the page: `start` runs once the person is logged in. */
export async function whenLoggedIn(start) {
  const open = async () => {
    const shop = await api("shop");
    find("#login").hidden = true;
    find("#app").hidden = false;
    await start(shop);
  };
  find("#login").addEventListener("submit", async (event) => {
    event.preventDefault();
    await attempt(async () => {
      await api("login", { password: find("#login input").value });
      find("#login input").value = "";
      await open();
    });
  });
  try {
    await open();
  } catch (error) {
    if (find("#login").hidden) showMessage(error.message);
  }
}
