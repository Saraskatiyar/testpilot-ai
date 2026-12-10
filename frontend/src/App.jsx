import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import Layout from "./components/Layout";
import ProtectedRoute from "./components/ProtectedRoute";
import { AuthProvider } from "./context/AuthContext";
import DashboardPage from "./pages/DashboardPage";
import ApiTestsPage from "./pages/ApiTestsPage";
import PerformancePage from "./pages/PerformancePage";
import LoginPage from "./pages/LoginPage";
import RequirementDetailPage from "./pages/RequirementDetailPage";
import RequirementsPage from "./pages/RequirementsPage";
import SignupPage from "./pages/SignupPage";

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/signup" element={<SignupPage />} />
          <Route
            element={
              <ProtectedRoute>
                <Layout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route path="requirements" element={<RequirementsPage />} />
            <Route
              path="requirements/:id"
              element={<RequirementDetailPage />}
            />
            <Route path="api-tests" element={<ApiTestsPage />} />
            <Route path="performance" element={<PerformancePage />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
