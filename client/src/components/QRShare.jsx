import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import "./QRShare.css";

export default function QRShare({ viewerUrl }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(viewerUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="qr-share">
      <div className="qr-box">
        <QRCodeSVG value={viewerUrl} size={88} />
      </div>
      <div className="qr-info">
        <p className="qr-label">Viewer link</p>
        <p className="qr-url">{viewerUrl}</p>
        <button onClick={copy} className="qr-copy">
          {copied ? "Copied!" : "Copy link"}
        </button>
      </div>
    </div>
  );
}
