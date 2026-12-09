import { Route, Routes } from 'react-router-dom';
import { AuthProvider, ProtectedRoute } from './components/auth/AuthProvider';
import { AppLayout } from './components/layout/AppLayout';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { NotFoundPage } from './pages/NotFoundPage';
import { AuditLogsPage } from './pages/system/AuditLogsPage';
import { RolesPage } from './pages/system/RolesPage';
import { SystemSettingsPage } from './pages/system/SystemSettingsPage';
import { UsersPage } from './pages/system/UsersPage';
import { ProductDetailPage } from './pages/products/ProductDetailPage';
import { ProductsPage } from './pages/products/ProductsPage';
import { DeviceDetailPage } from './pages/devices/DeviceDetailPage';
import { DeviceGroupsPage } from './pages/devices/DeviceGroupsPage';
import { DevicesPage } from './pages/devices/DevicesPage';
import { AlarmRecordsPage } from './pages/alarms/AlarmRecordsPage';
import { AlarmRulesPage } from './pages/alarms/AlarmRulesPage';
import { NotifyChannelsPage } from './pages/alarms/NotifyChannelsPage';
import { RuleDesignerPage } from './pages/alarms/RuleDesignerPage';
import { ScenesPage } from './pages/scenes/ScenesPage';
import { SceneDetailPage } from './pages/scenes/SceneDetailPage';
import { TelemetryPage } from './pages/telemetry/TelemetryPage';
import { ReportsPage } from './pages/reports/ReportsPage';
import { WebhooksPage } from './pages/webhooks/WebhooksPage';
import { ApiKeysPage } from './pages/api-keys/ApiKeysPage';
import { ResourcesPage } from './pages/resources/ResourcesPage';
import { OtaPage } from './pages/ota/OtaPage';
import { PublicScenePage } from './pages/share/PublicScenePage';
import { AiPage } from './pages/ai/AiPage';

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="/share/scene/:token" element={<PublicScenePage />} />
        <Route
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<DashboardPage />} />
          <Route path="products" element={<ProductsPage />} />
          <Route path="products/:id" element={<ProductDetailPage />} />
          <Route path="devices" element={<DevicesPage />} />
          <Route path="devices/:id" element={<DeviceDetailPage />} />
          <Route path="device-groups" element={<DeviceGroupsPage />} />
          <Route path="resources" element={<ResourcesPage />} />
          <Route path="ota" element={<OtaPage />} />
          <Route path="ai" element={<AiPage />} />
          <Route path="scenes" element={<ScenesPage />} />
          <Route path="scenes/:id" element={<SceneDetailPage />} />
          <Route path="telemetry" element={<TelemetryPage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="webhooks" element={<WebhooksPage />} />
          <Route path="api-keys" element={<ApiKeysPage />} />
          <Route path="alarms" element={<AlarmRecordsPage />} />
          <Route path="alarms/rules" element={<AlarmRulesPage />} />
          <Route path="alarms/designer" element={<RuleDesignerPage />} />
          <Route path="alarms/channels" element={<NotifyChannelsPage />} />
          <Route path="system/users" element={<UsersPage />} />
          <Route path="system/roles" element={<RolesPage />} />
          <Route path="system/audit" element={<AuditLogsPage />} />
          <Route path="system/settings" element={<SystemSettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Routes>
    </AuthProvider>
  );
}
