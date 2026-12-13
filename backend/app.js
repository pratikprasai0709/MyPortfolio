const bcrypt = require("bcryptjs");
const cookieParser = require("cookie-parser");
const express = require("express");
const { rateLimit } = require("express-rate-limit");
const helmet = require("helmet");
const jwt = require("jsonwebtoken");
const { z } = require("zod");
const { connectDatabase } = require("./database");
const { sendContactNotification } = require("./email");
const Message = require("./models/Message");
const Project = require("./models/Project");

const app = express();
const router = express.Router();
const isProduction = process.env.NODE_ENV === "production";
const sessionCookie = "portfolio_admin";
const sessionLifetimeSeconds = 8 * 60 * 60;

app.disable("x-powered-by");
app.set("trust proxy", 1);
app.use(helmet({ crossOriginResourcePolicy: { policy: "same-site" } }));
app.use(express.json({ limit: "2mb", type: "application/json" }));
app.use(cookieParser());

const contactLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many messages were sent. Please try again later." },
});

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: { error: "Too many sign-in attempts. Please try again later." },
});

const projectSchema = z.object({
  title: z.string().trim().min(1).max(120),
  label: z.string().trim().max(80).default("Project"),
  description: z.string().trim().min(1).max(1200),
  imageUrl: z.string().trim().max(1_230_000).default("").refine(isSafeLink, "Use an https URL, a site-relative path, or upload a JPEG, PNG, or WebP image."),
  projectUrl: z.string().trim().max(1000).default("").refine(isSafeLink, "Use an https URL or a site-relative path."),
  published: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(0),
});

const contactSchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.string().trim().email().max(254),
  message: z.string().trim().min(10).max(5000),
});

function isSafeLink(value) {
  if (!value) return true;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  const webpPrefix = "data:image/webp;base64,";
  if (value.startsWith(webpPrefix)) {
    const encoded = value.slice(webpPrefix.length);
    if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) return false;
    const image = Buffer.from(encoded, "base64");
    return image.length <= 900 * 1024
      && image.toString("ascii", 0, 4) === "RIFF"
      && image.toString("ascii", 8, 12) === "WEBP";
  }
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function validate(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const error = new Error(result.error.issues[0]?.message || "Please check the submitted fields.");
    error.status = 400;
    throw error;
  }
  return result.data;
}

function publicProject(project) {
  return {
    id: project._id,
    title: project.title,
    label: project.label,
    description: project.description,
    imageUrl: project.imageUrl,
    projectUrl: project.projectUrl,
  };
}

function createSessionToken(email) {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    const error = new Error("Admin authentication is not configured. Set a JWT_SECRET of at least 32 characters.");
    error.status = 503;
    throw error;
  }

  return jwt.sign({ sub: email.toLowerCase() }, secret, { expiresIn: sessionLifetimeSeconds });
}

function requireAdmin(req, res, next) {
  const secret = process.env.JWT_SECRET;
  const token = req.cookies[sessionCookie];
  if (!secret || !token) return res.status(401).json({ error: "Please sign in to continue." });

  try {
    const payload = jwt.verify(token, secret);
    if (payload.sub !== process.env.ADMIN_EMAIL?.trim().toLowerCase()) {
      return res.status(401).json({ error: "Your admin session is no longer valid." });
    }
    req.adminEmail = payload.sub;
    return next();
  } catch {
    return res.status(401).json({ error: "Please sign in to continue." });
  }
}

function setSessionCookie(res, token) {
  res.cookie(sessionCookie, token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: "strict",
    maxAge: sessionLifetimeSeconds * 1000,
    path: "/",
  });
}

function clearSessionCookie(res) {
  res.clearCookie(sessionCookie, {
    httpOnly: true,
    secure: isProduction,
    sameSite: "strict",
    path: "/",
  });
}

// Normalize Vercel and local paths, then support ID-based updates through
// the static Vercel collection-function routes.
app.use((req, res, next) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api") url.pathname = "/";
  else if (url.pathname.startsWith("/api/")) url.pathname = url.pathname.slice(4);

  if (["PATCH", "DELETE"].includes(req.method)
    && ["/admin/projects", "/admin/messages"].includes(url.pathname)) {
    const id = url.searchParams.get("id");
    if (!id || !/^[a-f\d]{24}$/i.test(id)) {
      return res.status(400).json({ error: "A valid item ID is required." });
    }
    url.pathname = `${url.pathname}/${id}`;
  }

  req.url = `${url.pathname}${url.search}`;
  next();
});

router.get("/health", (req, res) => {
  res.json({ ok: true, database: require("mongoose").connection.readyState === 1 ? "connected" : "disconnected" });
});

router.get("/projects", async (req, res, next) => {
  try {
    await connectDatabase();
    const projects = await Project.find({ published: true }).sort({ sortOrder: 1, createdAt: -1 }).lean();
    res.set("Cache-Control", "public, max-age=0, s-maxage=60, stale-while-revalidate=300");
    res.json(projects.map(publicProject));
  } catch (error) {
    next(error);
  }
});

router.post("/contact", contactLimiter, async (req, res, next) => {
  try {
    if (!req.is("application/json")) return res.status(415).json({ error: "Send the contact form as JSON." });
    const data = validate(contactSchema, req.body);
    await connectDatabase();
    const saved = await Message.create(data);
    try {
      await sendContactNotification(data);
    } catch {
      console.error("Contact message was saved, but its email notification could not be sent.");
    }
    res.status(201).json({ ok: true, id: saved._id });
  } catch (error) {
    next(error);
  }
});

router.post("/auth/login", loginLimiter, async (req, res, next) => {
  try {
    if (!req.is("application/json")) return res.status(415).json({ error: "Send sign-in details as JSON." });
    const { email, password } = req.body || {};
    const configuredEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const passwordHash = process.env.ADMIN_PASSWORD_HASH;
    if (!configuredEmail || !passwordHash) {
      return res.status(503).json({ error: "Admin sign-in is not configured. Set ADMIN_EMAIL and ADMIN_PASSWORD_HASH." });
    }

    const emailMatches = typeof email === "string" && email.trim().toLowerCase() === configuredEmail;
    const passwordMatches = typeof password === "string" && await bcrypt.compare(password, passwordHash);
    if (!emailMatches || !passwordMatches) return res.status(401).json({ error: "Email or password is incorrect." });

    const token = createSessionToken(configuredEmail);
    setSessionCookie(res, token);
    res.json({ ok: true, email: configuredEmail });
  } catch (error) {
    next(error);
  }
});

router.get("/auth/me", requireAdmin, (req, res) => {
  res.set("Cache-Control", "no-store").json({ email: req.adminEmail });
});

router.post("/auth/logout", (req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

router.use("/admin", requireAdmin);

router.get("/admin/summary", async (req, res, next) => {
  try {
    await connectDatabase();
    const [projectCount, publishedCount, newMessageCount, messageCount, latestMessages] = await Promise.all([
      Project.countDocuments(),
      Project.countDocuments({ published: true }),
      Message.countDocuments({ status: "new" }),
      Message.countDocuments(),
      Message.find().sort({ createdAt: -1 }).limit(5).lean(),
    ]);
    res.set("Cache-Control", "no-store").json({
      projectCount,
      publishedCount,
      newMessageCount,
      messageCount,
      latestMessages,
    });
  } catch (error) {
    next(error);
  }
});

router.get("/admin/projects", async (req, res, next) => {
  try {
    await connectDatabase();
    const projects = await Project.find().sort({ sortOrder: 1, createdAt: -1 }).lean();
    res.set("Cache-Control", "no-store").json(projects);
  } catch (error) {
    next(error);
  }
});

router.post("/admin/projects", async (req, res, next) => {
  try {
    if (!req.is("application/json")) return res.status(415).json({ error: "Send project details as JSON." });
    await connectDatabase();
    const project = await Project.create(validate(projectSchema, req.body));
    res.status(201).json(project);
  } catch (error) {
    next(error);
  }
});

router.patch("/admin/projects/:id", async (req, res, next) => {
  try {
    if (!req.is("application/json")) return res.status(415).json({ error: "Send project details as JSON." });
    await connectDatabase();
    const project = await Project.findByIdAndUpdate(
      req.params.id,
      validate(projectSchema, req.body),
      { new: true, runValidators: true },
    );
    if (!project) return res.status(404).json({ error: "Project not found." });
    res.json(project);
  } catch (error) {
    next(error);
  }
});

router.delete("/admin/projects/:id", async (req, res, next) => {
  try {
    await connectDatabase();
    const project = await Project.findByIdAndDelete(req.params.id);
    if (!project) return res.status(404).json({ error: "Project not found." });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

router.get("/admin/messages", async (req, res, next) => {
  try {
    await connectDatabase();
    const filter = ["new", "read", "archived"].includes(req.query.status) ? { status: req.query.status } : {};
    const messages = await Message.find(filter).sort({ createdAt: -1 }).limit(200).lean();
    res.set("Cache-Control", "no-store").json(messages);
  } catch (error) {
    next(error);
  }
});

router.patch("/admin/messages/:id", async (req, res, next) => {
  try {
    if (!req.is("application/json")) return res.status(415).json({ error: "Send message status as JSON." });
    const status = z.enum(["new", "read", "archived"]).safeParse(req.body?.status);
    if (!status.success) return res.status(400).json({ error: "Choose a valid message status." });
    await connectDatabase();
    const message = await Message.findByIdAndUpdate(req.params.id, { status: status.data }, { new: true, runValidators: true });
    if (!message) return res.status(404).json({ error: "Message not found." });
    res.json(message);
  } catch (error) {
    next(error);
  }
});

router.delete("/admin/messages/:id", async (req, res, next) => {
  try {
    await connectDatabase();
    const message = await Message.findByIdAndDelete(req.params.id);
    if (!message) return res.status(404).json({ error: "Message not found." });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

app.use("/", router);

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  if (error.name === "CastError") return res.status(400).json({ error: "The supplied ID is invalid." });
  if (error.name === "ValidationError") return res.status(400).json({ error: "The submitted data is invalid." });

  const status = Number.isInteger(error.status) ? error.status : 500;
  if (status >= 500) console.error("API request failed:", error.message);
  return res.status(status).json({
    error: status === 500 ? "The request could not be completed. Please try again." : error.message,
  });
});

module.exports = app;
