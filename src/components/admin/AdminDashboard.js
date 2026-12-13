import React, { useCallback, useEffect, useMemo, useState } from "react";
import { FaArrowLeft, FaChartPie, FaEnvelope, FaFolderOpen, FaLock, FaPlus, FaSignOutAlt, FaTimes } from "react-icons/fa";

async function apiRequest(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    credentials: "include",
    ...options,
    headers: {
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
    },
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || "Something went wrong. Please try again.");
    error.status = response.status;
    throw error;
  }
  return data;
}

const blankProject = {
  title: "",
  label: "",
  description: "",
  imageUrl: "",
  projectUrl: "",
  published: true,
  sortOrder: 0,
};

const MAX_COMPRESSED_IMAGE_BYTES = 900 * 1024;

function compressProjectImage(file) {
  if (!file.type.match(/^image\/(jpeg|png|webp)$/)) {
    return Promise.reject(new Error("Choose a JPEG, PNG, or WebP image."));
  }
  if (file.size > 20 * 1024 * 1024) {
    return Promise.reject(new Error("Choose an image smaller than 20 MB."));
  }

  return new Promise((resolve, reject) => {
    const image = new Image();
    const source = URL.createObjectURL(file);
    image.onload = () => {
      URL.revokeObjectURL(source);
      const maxDimension = 1600;
      const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);

      const encode = (quality) => canvas.toBlob((blob) => {
        if (!blob) return reject(new Error("This image could not be processed. Try another file."));
        if (blob.size > MAX_COMPRESSED_IMAGE_BYTES && quality > 0.55) return encode(quality - 0.12);
        if (blob.size > MAX_COMPRESSED_IMAGE_BYTES) {
          return reject(new Error("This image is still too large after compression. Choose a smaller image."));
        }
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("This image could not be read. Try again."));
        reader.readAsDataURL(blob);
      }, "image/webp", quality);

      encode(0.82);
    };
    image.onerror = () => {
      URL.revokeObjectURL(source);
      reject(new Error("This image could not be opened. Try another file."));
    };
    image.src = source;
  });
}

function displayDate(date) {
  return new Date(date).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

function AdminDashboard() {
  const [auth, setAuth] = useState("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [section, setSection] = useState("overview");
  const [summary, setSummary] = useState(null);
  const [projects, setProjects] = useState([]);
  const [messages, setMessages] = useState([]);
  const [filter, setFilter] = useState("all");
  const [editing, setEditing] = useState(null);
  const [projectForm, setProjectForm] = useState(blankProject);
  const [imageFile, setImageFile] = useState(null);
  const [imagePreview, setImagePreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [editorOpen, setEditorOpen] = useState(false);

  useEffect(() => {
    if (!imageFile) {
      setImagePreview("");
      return undefined;
    }
    const previewUrl = URL.createObjectURL(imageFile);
    setImagePreview(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [imageFile]);

  const loadDashboard = useCallback(async () => {
    setError("");
    try {
      const [nextSummary, nextProjects, nextMessages] = await Promise.all([
        apiRequest("/admin/summary"),
        apiRequest("/admin/projects"),
        apiRequest("/admin/messages"),
      ]);
      setSummary(nextSummary);
      setProjects(nextProjects);
      setMessages(nextMessages);
    } catch (loadError) {
      setError(loadError.message);
    }
  }, []);

  useEffect(() => {
    apiRequest("/auth/me")
      .then((user) => { setEmail(user.email); setAuth("signed-in"); })
      .catch((authError) => setAuth(authError.status === 401 ? "signed-out" : "unavailable"));
  }, []);

  useEffect(() => {
    if (auth === "signed-in") loadDashboard();
  }, [auth, loadDashboard]);

  const visibleMessages = useMemo(() => (
    filter === "all" ? messages : messages.filter((message) => message.status === filter)
  ), [filter, messages]);

  async function handleLogin(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiRequest("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
      setPassword("");
      setAuth("signed-in");
    } catch (loginError) {
      setError(loginError.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await apiRequest("/auth/logout", { method: "POST", body: "{}" }).catch(() => {});
    setAuth("signed-out");
    setSummary(null);
    setProjects([]);
    setMessages([]);
  }

  function openProject(project = null) {
    setEditorOpen(true);
    setEditing(project?._id || null);
    setProjectForm(project ? {
      title: project.title,
      label: project.label || "",
      description: project.description,
      imageUrl: project.imageUrl || "",
      projectUrl: project.projectUrl || "",
      published: project.published,
      sortOrder: project.sortOrder || 0,
    } : blankProject);
    setImageFile(null);
    setNotice("");
  }

  async function saveProject(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const imageUrl = imageFile ? await compressProjectImage(imageFile) : projectForm.imageUrl;
      const saved = await apiRequest(editing
        ? `/admin/projects?id=${encodeURIComponent(editing)}`
        : "/admin/projects", {
        method: editing ? "PATCH" : "POST",
        body: JSON.stringify({ ...projectForm, imageUrl, sortOrder: Number(projectForm.sortOrder) || 0 }),
      });
      setProjects((current) => editing
        ? current.map((project) => project._id === saved._id ? saved : project)
        : [...current, saved].sort((a, b) => a.sortOrder - b.sortOrder));
      setSummary((current) => current ? {
        ...current,
        projectCount: current.projectCount + (editing ? 0 : 1),
        publishedCount: current.publishedCount + (editing
          ? Number(saved.published) - Number(projects.find((project) => project._id === editing)?.published)
          : Number(saved.published)),
      } : current);
      setEditing(null);
      setImageFile(null);
      setEditorOpen(false);
      setNotice(editing ? "Project updated." : "Project added.");
    } catch (saveError) {
      setError(saveError.message);
    } finally {
      setBusy(false);
    }
  }

  async function deleteProject(project) {
    if (!window.confirm(`Delete “${project.title}” from your portfolio?`)) return;
    setError("");
    try {
      await apiRequest(`/admin/projects?id=${encodeURIComponent(project._id)}`, { method: "DELETE" });
      setProjects((current) => current.filter((item) => item._id !== project._id));
      setSummary((current) => current ? {
        ...current,
        projectCount: Math.max(0, current.projectCount - 1),
        publishedCount: Math.max(0, current.publishedCount - Number(project.published)),
      } : current);
      setNotice("Project deleted.");
    } catch (deleteError) {
      setError(deleteError.message);
    }
  }

  async function updateMessage(message, status) {
    try {
      const saved = await apiRequest(`/admin/messages?id=${encodeURIComponent(message._id)}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setMessages((current) => current.map((item) => item._id === saved._id ? saved : item));
      setSummary((current) => current ? {
        ...current,
        newMessageCount: current.newMessageCount + Number(status === "new") - Number(message.status === "new"),
      } : current);
    } catch (updateError) {
      setError(updateError.message);
    }
  }

  async function deleteMessage(message) {
    if (!window.confirm(`Permanently delete the message from ${message.name}?`)) return;
    try {
      await apiRequest(`/admin/messages?id=${encodeURIComponent(message._id)}`, { method: "DELETE" });
      setMessages((current) => current.filter((item) => item._id !== message._id));
      setSummary((current) => current ? {
        ...current,
        messageCount: Math.max(0, current.messageCount - 1),
        newMessageCount: Math.max(0, current.newMessageCount - Number(message.status === "new")),
      } : current);
    } catch (deleteError) {
      setError(deleteError.message);
    }
  }

  if (auth === "checking") return <main className="admin-loading">Loading your workspace…</main>;

  if (auth !== "signed-in") {
    return (
      <main className="admin-login-page">
        <a className="admin-back-link" href="/"><FaArrowLeft aria-hidden="true" /> Back to portfolio</a>
        <section className="admin-login-card" aria-labelledby="admin-login-title">
          <div className="admin-login-mark"><FaLock aria-hidden="true" /></div>
          <p className="admin-eyebrow">PRATIK PRASAI · PORTFOLIO</p>
          <h1 id="admin-login-title">Admin sign in</h1>
          <p className="admin-muted">Manage your projects and review contact messages.</p>
          {auth === "unavailable" ? (
            <p className="admin-alert" role="alert">Admin service unavailable. Check that the backend is deployed and configured.</p>
          ) : null}
          {error ? <p className="admin-alert" role="alert">{error}</p> : null}
          <form className="admin-form" onSubmit={handleLogin}>
            <label htmlFor="admin-email">Email address</label>
            <input id="admin-email" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required />
            <label htmlFor="admin-password">Password</label>
            <input id="admin-password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required />
            <button className="admin-primary-button" type="submit" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
          </form>
        </section>
      </main>
    );
  }

  return (
    <main className="admin-shell">
      <aside className="admin-sidebar">
        <a className="admin-brand" href="/" aria-label="Return to portfolio">
          <span className="admin-brand-mark">P</span>
          <span>Portfolio<span className="admin-brand-subtitle">ADMIN WORKSPACE</span></span>
        </a>
        <nav className="admin-nav" aria-label="Admin sections">
          <button className={section === "overview" ? "active" : ""} onClick={() => setSection("overview")}><FaChartPie aria-hidden="true" /> Overview</button>
          <button className={section === "projects" ? "active" : ""} onClick={() => setSection("projects")}><FaFolderOpen aria-hidden="true" /> Projects</button>
          <button className={section === "messages" ? "active" : ""} onClick={() => setSection("messages")}><FaEnvelope aria-hidden="true" /> Messages {summary?.newMessageCount ? <span className="admin-nav-count">{summary.newMessageCount}</span> : null}</button>
        </nav>
        <div className="admin-sidebar-bottom">
          <a href="/"><FaArrowLeft aria-hidden="true" /> View portfolio</a>
          <button onClick={handleLogout}><FaSignOutAlt aria-hidden="true" /> Sign out</button>
        </div>
      </aside>

      <section className="admin-main">
        <header className="admin-topbar">
          <div><span className="admin-eyebrow">ADMINISTRATION</span><h1>{section === "overview" ? "Overview" : section === "projects" ? "Projects" : "Messages"}</h1></div>
          <div className="admin-user-chip"><span className="admin-online-dot" /> {email || "Administrator"}</div>
        </header>

        {error ? <p className="admin-alert admin-main-alert" role="alert">{error}</p> : null}
        {notice ? <p className="admin-notice" role="status">{notice}</p> : null}

        {section === "overview" ? (
          <div className="admin-content">
            <div className="admin-welcome"><div><p className="admin-eyebrow">YOUR SITE AT A GLANCE</p><h2>Welcome to your portfolio.</h2><p>Keep your work fresh and stay on top of new enquiries.</p></div><a href="/" target="_blank" rel="noreferrer">Open live site ↗</a></div>
            <div className="admin-stats-grid">
              <article className="admin-stat-card"><span>All projects</span><strong>{summary?.projectCount ?? "—"}</strong><small>{summary?.publishedCount ?? 0} published</small></article>
              <article className="admin-stat-card"><span>New messages</span><strong>{summary?.newMessageCount ?? "—"}</strong><small>Waiting for your review</small></article>
              <article className="admin-stat-card"><span>Total enquiries</span><strong>{summary?.messageCount ?? "—"}</strong><small>Stored in your database</small></article>
            </div>
            <section className="admin-panel"><div className="admin-panel-heading"><div><p className="admin-eyebrow">LATEST ENQUIRIES</p><h2>Recent messages</h2></div><button className="admin-text-button" onClick={() => setSection("messages")}>View all <span aria-hidden="true">→</span></button></div>
              {summary?.latestMessages?.length ? summary.latestMessages.map((message) => <MessageCard key={message._id} message={message} onStatus={updateMessage} onDelete={deleteMessage} compact />) : <p className="admin-empty">No messages yet. New contact form submissions will show here.</p>}
            </section>
          </div>
        ) : null}

        {section === "projects" ? (
          <div className="admin-content">
            <div className="admin-panel-heading admin-section-heading"><div><p className="admin-eyebrow">PORTFOLIO CONTENT</p><h2>Manage your projects</h2></div><button className="admin-primary-button admin-add-button" onClick={() => openProject()}><FaPlus aria-hidden="true" /> Add project</button></div>
            {editorOpen ? (
              <section className="admin-panel admin-project-editor">
                <div className="admin-panel-heading"><div><p className="admin-eyebrow">{editing ? "EDIT PROJECT" : "NEW PROJECT"}</p><h2>{editing ? "Update project" : "Add a project"}</h2></div><button className="admin-icon-button" onClick={() => { setEditorOpen(false); setEditing(null); }} aria-label="Close project editor"><FaTimes /></button></div>
                <form className="admin-form admin-project-form" onSubmit={saveProject}>
                  <label htmlFor="project-title">Project title</label><input id="project-title" maxLength="120" value={projectForm.title} onChange={(event) => setProjectForm({ ...projectForm, title: event.target.value })} required />
                  <label htmlFor="project-label">Category or label</label><input id="project-label" maxLength="80" placeholder="Web development · React" value={projectForm.label} onChange={(event) => setProjectForm({ ...projectForm, label: event.target.value })} />
                  <label htmlFor="project-description">Description</label><textarea id="project-description" maxLength="1200" rows="4" value={projectForm.description} onChange={(event) => setProjectForm({ ...projectForm, description: event.target.value })} required />
                  <label htmlFor="project-image">Upload preview image</label>
                  <input id="project-image" type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => {
                    const file = event.target.files?.[0] || null;
                    setImageFile(file);
                    if (file) setProjectForm((current) => ({ ...current, imageUrl: "" }));
                  }} />
                  <p className="admin-image-help">Choose a JPEG, PNG, or WebP up to 20 MB. It will be resized and saved with this project.</p>
                  {imageFile ? <p className="admin-image-selected">Selected: {imageFile.name}</p> : null}
                  <label htmlFor="project-image-url">Or use an image URL</label>
                  <input id="project-image-url" type="text" placeholder="https://… or /image.jpg" value={projectForm.imageUrl} onChange={(event) => {
                    setImageFile(null);
                    setProjectForm({ ...projectForm, imageUrl: event.target.value });
                  }} />
                  {(imagePreview || projectForm.imageUrl) ? <div className="admin-image-preview"><img src={imagePreview || projectForm.imageUrl} alt="Project preview" /></div> : null}
                  <label htmlFor="project-link">Project link or site path</label><input id="project-link" placeholder="https://… or /poster.pdf" value={projectForm.projectUrl} onChange={(event) => setProjectForm({ ...projectForm, projectUrl: event.target.value })} />
                  <div className="admin-form-row"><div><label htmlFor="project-order">Display order</label><input id="project-order" type="number" min="0" max="9999" value={projectForm.sortOrder} onChange={(event) => setProjectForm({ ...projectForm, sortOrder: event.target.value })} /></div><label className="admin-checkbox-label"><input type="checkbox" checked={projectForm.published} onChange={(event) => setProjectForm({ ...projectForm, published: event.target.checked })} /> Show on portfolio</label></div>
                  {error ? <p className="admin-alert" role="alert">{error}</p> : null}
                  <div className="admin-form-actions"><button type="button" className="admin-secondary-button" onClick={() => { setEditorOpen(false); setEditing(null); }}>Cancel</button><button className="admin-primary-button" disabled={busy}>{busy ? "Saving…" : editing ? "Save changes" : "Add project"}</button></div>
                </form>
              </section>
            ) : null}
            <section className="admin-project-list" aria-label="Portfolio projects">
              {projects.map((project) => <article className="admin-project-row" key={project._id}>
                <div className="admin-project-thumb">{project.imageUrl ? <img src={project.imageUrl} alt="" /> : <FaFolderOpen aria-hidden="true" />}</div>
                <div className="admin-project-info"><p className="admin-eyebrow">{project.label || "PROJECT"}</p><h3>{project.title}</h3><p>{project.description}</p></div>
                <span className={`admin-publish-pill ${project.published ? "published" : "draft"}`}>{project.published ? "Published" : "Draft"}</span>
                <div className="admin-row-actions"><button onClick={() => openProject(project)}>Edit</button><button className="danger" onClick={() => deleteProject(project)}>Delete</button></div>
              </article>)}
              {!projects.length ? <p className="admin-empty">No projects yet. Add a project to feature it on your portfolio.</p> : null}
            </section>
          </div>
        ) : null}

        {section === "messages" ? (
          <div className="admin-content">
            <div className="admin-panel-heading admin-section-heading"><div><p className="admin-eyebrow">INBOX</p><h2>Contact messages</h2></div><label className="admin-filter-label">Show <select value={filter} onChange={(event) => setFilter(event.target.value)}><option value="all">All messages</option><option value="new">New</option><option value="read">Read</option><option value="archived">Archived</option></select></label></div>
            <section className="admin-message-list" aria-label="Contact messages">
              {visibleMessages.map((message) => <MessageCard key={message._id} message={message} onStatus={updateMessage} onDelete={deleteMessage} />)}
              {!visibleMessages.length ? <p className="admin-empty">No messages in this view.</p> : null}
            </section>
          </div>
        ) : null}
      </section>
    </main>
  );
}

function MessageCard({ message, onStatus, onDelete, compact = false }) {
  return (
    <article className={`admin-message-card${message.status === "new" ? " is-new" : ""}${compact ? " is-compact" : ""}`}>
      <div className="admin-message-avatar" aria-hidden="true">{message.name?.charAt(0).toUpperCase() || "?"}</div>
      <div className="admin-message-body">
        <div className="admin-message-heading"><div><h3>{message.name}</h3><a href={`mailto:${message.email}`}>{message.email}</a></div><time dateTime={message.createdAt}>{displayDate(message.createdAt)}</time></div>
        <p>{message.message}</p>
        <div className="admin-message-actions"><span className={`admin-publish-pill ${message.status === "new" ? "published" : "draft"}`}>{message.status}</span>{message.status !== "read" ? <button onClick={() => onStatus(message, "read")}>Mark read</button> : null}{message.status !== "archived" ? <button onClick={() => onStatus(message, "archived")}>Archive</button> : <button onClick={() => onStatus(message, "new")}>Move to inbox</button>}<button className="danger" onClick={() => onDelete(message)}>Delete</button></div>
      </div>
    </article>
  );
}

export default AdminDashboard;
