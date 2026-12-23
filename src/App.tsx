import { BrowserRouter, Route, Routes, useParams } from 'react-router-dom';
import { I18nProvider } from './lib/i18n';
import { AuthProvider } from './lib/auth';
import { StoreProvider } from './lib/store';
import { Layout } from './components/Layout';
import { AllMatches } from './pages/AllMatches';
import { Home } from './pages/Home';
import { MyEvents } from './pages/MyEvents';
import { MatchLive } from './pages/MatchLive';
import { ScorerEntry } from './pages/ScorerEntry';
import { ScorerConsole } from './pages/ScorerConsole';
import { MatchSetup } from './pages/MatchSetup';
import { AdminEntry } from './pages/AdminEntry';
import { AdminDashboard } from './pages/AdminDashboard';
import { AdminSetup } from './pages/AdminSetup';
import { CreateHub } from './pages/CreateHub';
import { CreateTournament } from './pages/CreateTournament';
import { CreateMatch } from './pages/CreateMatch';
import { SignInPage } from './pages/SignInPage';
import { RequireSignIn } from './components/RequireSignIn';

function AppRoutes() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<AllMatches />} />
        <Route path="/m/:id" element={<MatchLive />} />
        <Route path="/score" element={<ScorerEntry />} />
        <Route path="/score/:id" element={<ScorerEntry />} />
        <Route path="/score/:id/setup" element={<MatchSetup />} />
        <Route path="/score/:id/console" element={<ScorerConsole />} />
        <Route path="/admin" element={<AdminEntry />} />
        <Route path="/admin/dashboard" element={<AdminDashboard />} />
        <Route path="/admin/setup" element={<AdminSetup />} />
        <Route path="/signin" element={<SignInPage />} />
        <Route path="/mine" element={<RequireSignIn><MyEvents /></RequireSignIn>} />
        <Route path="/new" element={<RequireSignIn><CreateHub /></RequireSignIn>} />
        <Route path="/new/tournament" element={<RequireSignIn><CreateTournament /></RequireSignIn>} />
        <Route path="/new/match" element={<RequireSignIn><CreateMatch /></RequireSignIn>} />
        <Route path="/t/:slug" element={<Home />} />
        <Route path="/t/:slug/signin" element={<SignInPage />} />
        <Route path="/t/:slug/mine" element={<RequireSignIn><MyEvents /></RequireSignIn>} />
        <Route path="/t/:slug/new" element={<RequireSignIn><CreateHub /></RequireSignIn>} />
        <Route path="/t/:slug/new/tournament" element={<RequireSignIn><CreateTournament /></RequireSignIn>} />
        <Route path="/t/:slug/new/match" element={<RequireSignIn><CreateMatch /></RequireSignIn>} />
        <Route path="/t/:slug/m/:id" element={<MatchLive />} />
        <Route path="/t/:slug/score" element={<ScorerEntry />} />
        <Route path="/t/:slug/score/:id" element={<ScorerEntry />} />
        <Route path="/t/:slug/score/:id/setup" element={<MatchSetup />} />
        <Route path="/t/:slug/score/:id/console" element={<ScorerConsole />} />
        <Route path="/t/:slug/admin" element={<AdminEntry />} />
        <Route path="/t/:slug/admin/dashboard" element={<AdminDashboard />} />
        <Route path="/t/:slug/admin/setup" element={<AdminSetup />} />
      </Route>
    </Routes>
  );
}

function TournamentStore() {
  const { slug = 'default' } = useParams();
  // Remount on slug change so pending writes never land in another tournament.
  return <StoreProvider key={slug}><AppRoutes /></StoreProvider>;
}

export default function App() {
  return (
    <I18nProvider>
      <AuthProvider>
        <BrowserRouter>
        <Routes>
          <Route path="/t/:slug/*" element={<TournamentStore />} />
          <Route path="/*" element={<StoreProvider><AppRoutes /></StoreProvider>} />
        </Routes>
        </BrowserRouter>
      </AuthProvider>
    </I18nProvider>
  );
}
