import { useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import "./QRShare.css";

export default function QRShare({ viewerUrl, overlayUrl }) {
  const [copied, setCopied] = useState("");

  async function copy(url, target) {
    await navigator.clipboard.writeText(url);
    setCopied(target);
    setTimeout(() => setCopied(""), 1500);
  }

  return (
    <div className="qr-share">
      <div className="qr-box">
        <QRCodeSVG value={viewerUrl} size={88} />
      </div>
      <div className="qr-info">
        <div className="qr-link-group">
          <p className="qr-label">Viewer link</p>
          <p className="qr-url">{viewerUrl}</p>
          <button onClick={() => copy(viewerUrl, "viewer")} className="qr-copy">
            {copied === "viewer" ? "Copied!" : "Copy link"}
          </button>
        </div>
        {overlayUrl && <div className="qr-link-group">
          <p className="qr-label">Transparent overlay for OBS</p>
          <p className="qr-url">{overlayUrl}</p>
          <button onClick={() => copy(overlayUrl, "overlay")} className="qr-copy">
            {copied === "overlay" ? "Copied!" : "Copy overlay link"}
          </button>
        </div>}
      </div>
    </div>
  );
}
