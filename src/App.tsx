import { BrowserRouter, Route, Routes } from 'react-router-dom';
import { I18nProvider } from './lib/i18n';
import { StoreProvider } from './lib/store';
import { Layout } from './components/Layout';
import { Home } from './pages/Home';
import { MatchLive } from './pages/MatchLive';
import { ScorerEntry } from './pages/ScorerEntry';
import { ScorerConsole } from './pages/ScorerConsole';
import { MatchSetup } from './pages/MatchSetup';
import { AdminEntry } from './pages/AdminEntry';
import { AdminDashboard } from './pages/AdminDashboard';
import { AdminSetup } from './pages/AdminSetup';

export default function App() {
  return (
    <I18nProvider>
      <StoreProvider>
        <BrowserRouter>
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={<Home />} />
              <Route path="/m/:id" element={<MatchLive />} />
              <Route path="/score" element={<ScorerEntry />} />
              <Route path="/score/:id" element={<ScorerEntry />} />
              <Route path="/score/:id/setup" element={<MatchSetup />} />
              <Route path="/score/:id/console" element={<ScorerConsole />} />
              <Route path="/admin" element={<AdminEntry />} />
              <Route path="/admin/dashboard" element={<AdminDashboard />} />
              <Route path="/admin/setup" element={<AdminSetup />} />
            </Route>
          </Routes>
        </BrowserRouter>
      </StoreProvider>
    </I18nProvider>
  );
}
