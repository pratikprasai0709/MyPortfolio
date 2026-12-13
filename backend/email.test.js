const assert = require("node:assert/strict");
const { afterEach, test } = require("node:test");
const { sendContactNotification } = require("./email");

const environmentKeys = [
  "RESEND_API_KEY",
  "CONTACT_FROM_EMAIL",
  "CONTACT_TO_EMAIL",
  "ADMIN_EMAIL",
];
const originalEnvironment = Object.fromEntries(environmentKeys.map((key) => [key, process.env[key]]));
const originalFetch = global.fetch;

afterEach(() => {
  for (const key of environmentKeys) {
    if (originalEnvironment[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnvironment[key];
  }
  global.fetch = originalFetch;
});

test("skips email when provider configuration is incomplete", async () => {
  delete process.env.RESEND_API_KEY;
  delete process.env.CONTACT_FROM_EMAIL;
  delete process.env.CONTACT_TO_EMAIL;
  delete process.env.ADMIN_EMAIL;
  global.fetch = () => { throw new Error("fetch should not be called"); };

  const sent = await sendContactNotification({ name: "Visitor", email: "visitor@example.com", message: "Hello there" });

  assert.equal(sent, false);
});

test("sends a safe notification to the contact inbox", async () => {
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.CONTACT_FROM_EMAIL = "Portfolio <hello@example.com>";
  process.env.CONTACT_TO_EMAIL = "";
  process.env.ADMIN_EMAIL = "owner@example.com";
  let request;
  global.fetch = async (url, options) => {
    request = { url, options };
    return { ok: true, status: 200 };
  };

  const sent = await sendContactNotification({
    name: "<Visitor>",
    email: "visitor@example.com",
    message: "Hi <script>alert(1)</script>\nThanks",
  });

  const body = JSON.parse(request.options.body);
  assert.equal(sent, true);
  assert.equal(request.url, "https://api.resend.com/emails");
  assert.equal(request.options.headers.Authorization, "Bearer re_test_key");
  assert.deepEqual(body.to, ["owner@example.com"]);
  assert.equal(body.reply_to, "visitor@example.com");
  assert.match(body.html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.match(body.text, /<script>alert\(1\)<\/script>/);
});

test("reports provider rejection to the caller", async () => {
  process.env.RESEND_API_KEY = "re_test_key";
  process.env.CONTACT_FROM_EMAIL = "Portfolio <hello@example.com>";
  process.env.CONTACT_TO_EMAIL = "owner@example.com";
  global.fetch = async () => ({ ok: false, status: 422 });

  await assert.rejects(
    sendContactNotification({ name: "Visitor", email: "visitor@example.com", message: "Hello there" }),
    /HTTP 422/,
  );
});
