import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import AppLayout from "./components/layout/AppLayout";
import ProtectedRoute from "./components/layout/ProtectedRoute";
import PublicOnlyRoute from "./components/layout/PublicOnlyRoute";
import { AuthProvider } from "./context/AuthContext";
import DashboardPage from "./pages/DashboardPage";
import ExpensesPage from "./pages/ExpensesPage";
import GroupBalancesPage from "./pages/GroupBalancesPage";
import GroupDetailsPage from "./pages/GroupDetailsPage";
import GroupExpensesPage from "./pages/GroupExpensesPage";
import GroupsPage from "./pages/GroupsPage";
import LoginPage from "./pages/LoginPage";
import ProfilePage from "./pages/ProfilePage";
import RegisterPage from "./pages/RegisterPage";
import SettlementsPage from "./pages/SettlementsPage";
import SplitExpensePage from "./pages/SplitExpensePage";
import TransactionHistoryPage from "./pages/TransactionHistoryPage";

function ProtectedLayout({ children }) {
  return (
    <ProtectedRoute>
      <AppLayout>{children}</AppLayout>
    </ProtectedRoute>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route
            path="/login"
            element={
              <PublicOnlyRoute>
                <LoginPage />
              </PublicOnlyRoute>
            }
          />
          <Route
            path="/register"
            element={
              <PublicOnlyRoute>
                <RegisterPage />
              </PublicOnlyRoute>
            }
          />

          <Route
            path="/"
            element={
              <ProtectedLayout>
                <DashboardPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/groups"
            element={
              <ProtectedLayout>
                <GroupsPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/groups/:groupId"
            element={
              <ProtectedLayout>
                <GroupDetailsPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/groups/:groupId/expenses"
            element={
              <ProtectedLayout>
                <GroupExpensesPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/groups/:groupId/expenses/:expenseId/split"
            element={
              <ProtectedLayout>
                <SplitExpensePage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedLayout>
                <ProfilePage />
              </ProtectedLayout>
            }
          />

          <Route
            path="/expenses"
            element={
              <ProtectedLayout>
                <ExpensesPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/split"
            element={
              <ProtectedLayout>
                <SplitExpensePage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/balances"
            element={
              <ProtectedLayout>
                <GroupBalancesPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/groups/:groupId/balances"
            element={
              <ProtectedLayout>
                <GroupBalancesPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/settlements"
            element={
              <ProtectedLayout>
                <SettlementsPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/groups/:groupId/settlements"
            element={
              <ProtectedLayout>
                <SettlementsPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/history"
            element={
              <ProtectedLayout>
                <TransactionHistoryPage />
              </ProtectedLayout>
            }
          />
          <Route
            path="/groups/:groupId/history"
            element={
              <ProtectedLayout>
                <TransactionHistoryPage />
              </ProtectedLayout>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
