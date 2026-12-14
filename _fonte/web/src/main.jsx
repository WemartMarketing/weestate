import { StrictMode, lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import './styles.css';
import SiteLayout from './components/SiteLayout.jsx';
import Explore from './pages/Explore.jsx';
import { Entrar, Cadastro } from './pages/Auth.jsx';

const Development = lazy(() => import('./pages/Development.jsx'));
const AdminLayout = lazy(() => import('./pages/admin/AdminLayout.jsx'));
const Dashboard = lazy(() => import('./pages/admin/Dashboard.jsx'));
const DevList = lazy(() => import('./pages/admin/DevList.jsx'));
const DevEdit = lazy(() => import('./pages/admin/DevEdit.jsx'));
const Import = lazy(() => import('./pages/admin/Import.jsx'));
const Sync = lazy(() => import('./pages/admin/Sync.jsx'));
const UsersPage = lazy(() => import('./pages/admin/UsersPage.jsx'));
const Audit = lazy(() => import('./pages/admin/Audit.jsx'));

function NotFound() {
  return <main className="container"><div className="empty"><h3>Página não encontrada</h3><a className="btn" href="/">Ir para o início</a></div></main>;
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <Suspense fallback={null}>
        <Routes>
          <Route element={<SiteLayout />}>
            <Route index element={<Explore />} />
            <Route path="empreendimentos/:slug" element={<Development />} />
            <Route path="entrar" element={<Entrar />} />
            <Route path="cadastro" element={<Cadastro />} />
            <Route path="*" element={<NotFound />} />
          </Route>
          <Route path="admin" element={<AdminLayout />}>
            <Route index element={<Dashboard />} />
            <Route path="empreendimentos" element={<DevList />} />
            <Route path="empreendimentos/:id" element={<DevEdit />} />
            <Route path="importar" element={<Import />} />
            <Route path="sincronizacao" element={<Sync />} />
            <Route path="historico" element={<Audit />} />
            <Route path="usuarios" element={<UsersPage />} />
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  </StrictMode>
);
