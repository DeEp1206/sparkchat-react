import { Routes, Route, Navigate } from "react-router-dom";
import HomePage from "./pages/HomePage.jsx";
import DashboardPage from "./pages/DashboardPage.jsx";
import ViewerPage from "./pages/ViewerPage.jsx";
import StreamOverlayPage from "./pages/StreamOverlayPage.jsx";
import SupporterAuthPage from "./pages/SupporterAuthPage.jsx";
import SupporterHomePage from "./pages/SupporterHomePage.jsx";
import CreatorProfilePage from "./pages/CreatorProfilePage.jsx";
import PasswordResetPage from "./pages/PasswordResetPage.jsx";
import AdminPage from "./pages/AdminPage.jsx";
import HomeBrandLink from "./components/HomeBrandLink.jsx";

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<SupporterHomePage view="directory" />} />
      <Route path="/streamer" element={<HomePage />} />
      <Route path="/dashboard/:streamId" element={<DashboardPage />} />
      <Route path="/watch/:slug" element={<ViewerPage />} />
      <Route path="/overlay/:slug" element={<StreamOverlayPage />} />
      <Route path="/supporter/auth" element={<SupporterAuthPage />} />
      <Route path="/supporter/home" element={<Navigate to="/" replace />} />
      <Route path="/creator/:creatorId" element={<CreatorProfilePage />} />
      <Route path="/forgot-password" element={<PasswordResetPage />} />
      <Route path="/admin" element={<AdminPage />} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}

function NotFound() {
  return (
    <>
      <HomeBrandLink />
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <p style={{ color: "rgba(255,255,255,0.5)" }}>Page not found.</p>
      </div>
    </>
  );
}
