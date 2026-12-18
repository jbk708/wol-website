import { useState } from "react";

export default function CopyButton({
  label,
  text,
}: {
  label: string;
  text: string;
}) {
  const [copied, setCopied] = useState(false);

  function copy() {
    navigator.clipboard.writeText(text).then(() => setCopied(true));
  }

  return (
    <button type="button" aria-label={label} title={text} onClick={copy}>
      {copied ? "Copied" : "Copy"}
    </button>
  );
}
