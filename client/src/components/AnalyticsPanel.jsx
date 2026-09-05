import { useMemo } from "react";
import "./AnalyticsPanel.css";

export default function AnalyticsPanel({ superChats }) {
  const stats = useMemo(() => {
    // Demo and moderated-out messages never count toward real revenue or
    // supporter metrics — the analytics-side half of keeping demo mode
    // clearly separate from real payment records.
    const real = superChats.filter((s) => !s.isDemo && !s.isDeleted);
    const totalRevenue = real.reduce((sum, s) => sum + s.amountRupees, 0);

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayRevenue = real.filter((s) => new Date(s.createdAt) >= startOfToday).reduce((sum, s) => sum + s.amountRupees, 0);

    const supporters = new Set(real.map((s) => s.viewerName.trim().toLowerCase())).size;
    const avg = real.length ? Math.round(totalRevenue / real.length) : 0;
    const highest = real.reduce((max, s) => Math.max(max, s.amountRupees), 0);

    return { totalSuperChats: real.length, totalRevenue, todayRevenue, supporters, avg, highest };
  }, [superChats]);

  const cards = [
    { label: "Total Super Chats", value: String(stats.totalSuperChats) },
    { label: "Total Revenue", value: `₹${stats.totalRevenue.toLocaleString("en-IN")}` },
    { label: "Today's Revenue", value: `₹${stats.todayRevenue.toLocaleString("en-IN")}` },
    { label: "Supporters", value: String(stats.supporters) },
    { label: "Average Super Chat", value: `₹${stats.avg.toLocaleString("en-IN")}` },
    { label: "Highest Super Chat", value: `₹${stats.highest.toLocaleString("en-IN")}` },
  ];

  return (
    <div className="analytics-grid">
      {cards.map((c) => (
        <div key={c.label} className="analytics-card">
          <p className="analytics-label">{c.label}</p>
          <p className="analytics-value">{c.value}</p>
        </div>
      ))}
    </div>
  );
}
