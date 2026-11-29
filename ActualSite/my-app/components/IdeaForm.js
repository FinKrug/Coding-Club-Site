"use client";

// The "Share an idea" form on /ideas. Posts to /api/ideas and opens the new
// idea's page. Errors show inline so nothing typed is lost.

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function IdeaForm({ categories, titleMax, descriptionMax }) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState(categories[0]?.key || "feature");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/ideas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, description, category }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (data.signIn) {
          router.push("/login?returnTo=/ideas");
          return;
        }
        setError(data.error || "Something went wrong. Please try again.");
        return;
      }
      router.push(`/ideas/${data.id}?posted=1`);
    } catch (err) {
      setError(`Couldn't reach the server. (${err.message})`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="idea-form" onSubmit={submit}>
      <label className="auth-field">
        <span>Title</span>
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          maxLength={titleMax}
          placeholder="e.g. Dark/light theme toggle"
          required
        />
      </label>
      <label className="auth-field">
        <span>What should it do?</span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={descriptionMax}
          rows={5}
          placeholder="Describe the idea and why it would help club members."
          required
        />
        <small>
          {description.length} / {descriptionMax}
        </small>
      </label>
      <label className="auth-field">
        <span>Kind of idea</span>
        <select value={category} onChange={(e) => setCategory(e.target.value)}>
          {categories.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      {error && <p className="auth-error">{error}</p>}
      <button type="submit" className="btn-primary" disabled={busy}>
        {busy ? "Posting..." : "Post idea"}
      </button>
    </form>
  );
}
