import React, { useRef, useState } from "react";

function Contact() {
  const form = useRef(null);
  const [status, setStatus] = useState({ type: "", message: "" });
  const [sending, setSending] = useState(false);

  const sendEmail = async (event) => {
    event.preventDefault();
    setSending(true);
    setStatus({ type: "", message: "" });

    try {
      const values = Object.fromEntries(new FormData(form.current).entries());
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: values.user_name,
          email: values.user_email,
          message: values.message,
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Your message could not be sent.");
      form.current.reset();
      setStatus({ type: "success", message: "Thanks! Your message has been received." });
    } catch (error) {
      setStatus({
        type: "error",
        message: error.message || "Your message could not be sent. Please try again in a moment.",
      });
    } finally {
      setSending(false);
    }
  };

  return (
    <section id="contact" className="contact-container" aria-labelledby="contact-title">
      <h1 id="contact-title">Contact Me</h1>
      <div className="contact-message">
        <p>Have a project or a question? Send me a message.</p>
      </div>

      <form ref={form} className="contact-forms" onSubmit={sendEmail}>
        <label className="visually-hidden" htmlFor="contact-name">Your name</label>
        <input
          id="contact-name"
          type="text"
          className="input"
          name="user_name"
          placeholder="Name"
          autoComplete="name"
          required
        />
        <label className="visually-hidden" htmlFor="contact-email">Your email address</label>
        <input
          id="contact-email"
          type="email"
          className="input"
          name="user_email"
          placeholder="Email"
          autoComplete="email"
          required
        />
        <label className="visually-hidden" htmlFor="contact-message">Your message</label>
        <textarea
          id="contact-message"
          className="input"
          name="message"
          rows="5"
          placeholder="Your message"
          minLength={10}
          required
        />

        <div className="btn-wrapper">
          <button className="btn" type="submit" disabled={sending}>
            {sending ? "Sending…" : "Submit"}
          </button>
        </div>
        <p
          className={`form-status${status.type ? ` ${status.type}` : ""}`}
          role="status"
          aria-live="polite"
        >
          {status.message}
        </p>
      </form>
    </section>
  );
}

export default Contact;

