import { useEffect, useState } from "react";
import type { Announcement } from "../../admin.ts";
import { fetchJson, sendJson } from "../../api.ts";

export default function AnnouncementEditor({
  csrfToken,
}: {
  csrfToken: string;
}) {
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");

  useEffect(() => {
    fetchJson<Announcement>("/api/announcement")
      .then((data) => setText(data.text))
      .catch((e: Error) => setMessage(e.message));
  }, []);

  function save(newText: string) {
    sendJson("PUT", "/api/admin/announcement", { text: newText }, csrfToken)
      .then(() => {
        setText(newText);
        setMessage(
          newText
            ? "Saved. Each page shows the banner the next time it loads."
            : "Cleared. Pages no longer show a banner.",
        );
      })
      .catch((e: Error) => setMessage(e.message));
  }

  return (
    <section className="admin-section admin-announcement">
      <h2>Announcement banner</h2>
      <p className="help">
        The banner shows at the top of every page. Use plain text or simple
        markdown, for example <code>**bold**</code> or{" "}
        <code>[a link](/downloads)</code>. HTML is not allowed.
      </p>
      <label htmlFor="announcement-text">Banner text</label>
      <textarea
        id="announcement-text"
        value={text}
        maxLength={1000}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="admin-row">
        <button type="button" onClick={() => save(text)}>
          Save banner
        </button>
        <button type="button" onClick={() => save("")}>
          Remove banner
        </button>
      </div>
      {message && <p role="status">{message}</p>}
    </section>
  );
}
