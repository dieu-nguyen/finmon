import { useEffect, useState } from "react";
import { Button, Panel, Spinner } from "../design-system";

export function Settings() {
  const [linkUrl, setLinkUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/me/telegram", { credentials: "include" })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => {
        if (body?.deep_link) setLinkUrl(body.deep_link);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="page">
      <h1 className="page-title">Settings</h1>
      <Panel>
        <h2>Telegram</h2>
        {loading ? <Spinner /> : null}
        {linkUrl ? (
          <p>
            Open <a href={linkUrl}>{linkUrl}</a> and press Start in Telegram.
          </p>
        ) : (
          <Button type="button" onClick={() => setLinkUrl("/api/me/telegram/link")}>
            Generate link
          </Button>
        )}
      </Panel>
    </div>
  );
}