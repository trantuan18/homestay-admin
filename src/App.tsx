import { useLayoutEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "react-hot-toast";
import { MainLayout } from "./layouts/MainLayout";
import { LoginPage } from "./features/auth/LoginPage";
import { DashboardPage } from "./features/dashboard/DashboardPage";
import { PropertiesPage } from "./features/properties/PropertiesPage";
import { RoomsPage } from "./features/rooms/RoomsPage";
import { PricingPlansPage } from "./features/pricing/PricingPlansPage";
import { BookingsPage } from "./features/bookings/BookingsPage";
import { CleaningPage } from "./features/cleaning/CleaningPage";
import { PaymentsPage } from "./features/payments/PaymentsPage";
import { UsersPage } from "./features/users/UsersPage";
import { AnalyticsPage } from "./features/analytics/AnalyticsPage";
import { AuditLogsPage } from "./features/audit-logs/AuditLogsPage";
import { ErrorBoundary } from "./components/ui/ErrorBoundary";
import { queryClient } from "./services/query";
import { useUIStore } from "./store/ui";
import "./i18n";
import "./styles/theme.css";
import "./styles/app.css";
function Protected() {
  if (!localStorage.getItem("access_token"))
    return <Navigate to="/login" replace />;
  return (
    <MainLayout>
      <Routes>
        <Route index element={<DashboardPage />} />
        <Route path="properties" element={<PropertiesPage />} />
        <Route path="rooms" element={<RoomsPage />} />
        <Route path="pricing-plans" element={<PricingPlansPage />} />
        <Route path="bookings" element={<BookingsPage />} />
        <Route path="calendar" element={<DashboardPage key="calendar" calendarOnly />} />
        <Route path="cleaning" element={<CleaningPage />} />
        <Route path="payments" element={<PaymentsPage />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="analytics" element={<AnalyticsPage />} />
        <Route path="audit-logs" element={<AuditLogsPage />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
    </MainLayout>
  );
}
export default function App() {
  const dark = useUIStore((state) => state.dark);
  useLayoutEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/admin/*" element={<Protected />} />
            <Route path="*" element={<Navigate to="/admin" replace />} />
          </Routes>
        </BrowserRouter>
        <Toaster
          position="top-right"
          toastOptions={{
            style: {
              background: "var(--color-surface)",
              color: "var(--color-text)",
              border: "1px solid var(--color-border)",
            },
          }}
        />
      </QueryClientProvider>
    </ErrorBoundary>
  );
}
